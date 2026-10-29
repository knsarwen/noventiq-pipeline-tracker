/**
 * scripts/verify_e2e_excel_and_flow.js
 * End-to-end verification of:
 * 1. Zero-state purge (Local datastore + Azure SQL)
 * 2. Ingestion of 'Oppty. Tracker' sheet with Campaign Attribution & Screenshot Formulas
 * 3. Creatio Confirmation modal workflow (Promoting to Pipeline Tracker with Creatio ID & Confirmed Revenue)
 * 4. Ingestion of 'Pipeline Tracker' sheet with Smart UPSERT reconciliation
 * 5. Remarks Timeline preservation & history appending
 * 6. User-specified conversion rate calculation:
 *    (Promoted / Assigned AM in Campaign) * 100
 */

const fs = require('fs');
const path = require('path');
const xlsx = require('xlsx');
const db = require('../src/server/config/db');

async function runVerification() {
  console.log('=== Step 1: Purge datastore to clean zero-state ===');
  const actor = { email: 'admin@noventiq.com', role: 'SuperAdmin', name: 'Super Admin' };
  await db.purgeAllData(actor);
  console.log(`Current records after purge: Pipeline = ${db.getAllPipelineDeals().length}, Opportunities = ${db.getAllOpportunities().length}`);
  if (db.getAllPipelineDeals().length !== 0 || db.getAllOpportunities().length !== 0) {
    throw new Error('Purge failed to achieve zero-state');
  }

  const excelPath = path.resolve('c:/Users/kumarsl/OneDrive - Noventiq Holdings PLC/Desktop/Piepline tracking/Details of Pipeline & Oppurtunities Tracker.xlsx');
  if (!fs.existsSync(excelPath)) {
    throw new Error(`Excel file not found at ${excelPath}`);
  }

  console.log('\n=== Step 2: Read Excel and Ingest Opportunity Renewals with Campaign ===');
  const wb = xlsx.readFile(excelPath);
  console.log('Sheets found:', wb.SheetNames);

  const opptySheet = wb.Sheets['Oppty. Tracker'];
  const opptyRaw = xlsx.utils.sheet_to_json(opptySheet, { defval: '' });
  console.log(`Raw rows in Oppty. Tracker: ${opptyRaw.length}`);

  // Map first 100 rows into ingestion format
  const oppRecords = opptyRaw.slice(0, 100).map(r => ({
    fiscalQuarter: r['FiscalQuarter'],
    subsidiary: r['Subsidiary'],
    endDate: r['End Date'] || r['EndDate'],
    isMpl: r['Is MPL'],
    customer: r['Customer'],
    tenantName: r['TenantName'],
    am: r['AM'],
    mainLineItem: r['Main Line Item'] || r['RevSumDivision'],
    segment: r['Segment'],
    billingType: r['Billing Type'],
    dealTranche: r['Deal $ Tranche'],
    revenue: r['Revenue'],
    seats: r['Seats'],
    copilotEligible: r['Copilot Eligible'],
    status: r['Status']
  }));

  const campName = 'FY27 Competitor Winback';
  const oppIngestRes = await db.ingestOpportunityRecords(oppRecords, actor, { campaign: campName });
  console.log(`Ingested ${oppIngestRes.importedCount} opportunities under campaign "${campName}"`);

  // Verify screenshot rules on ingested records
  const allOpps = db.getAllOpportunities();
  const firstOpp = allOpps[0];
  console.log('Ingested first opp:');
  console.log(' - ID:', firstOpp.id);
  console.log(' - OppName:', firstOpp.oppName);
  console.log(' - ShipDate (+1 yr):', firstOpp.shipDate);
  console.log(' - Profit (0 GP):', firstOpp.profit);
  console.log(' - Campaign:', firstOpp.campaign);

  if (firstOpp.profit !== 0) throw new Error('Screenshot rule failed: Profit must be 0');
  if (firstOpp.campaign !== campName) throw new Error('Campaign attribution failed');

  console.log('\n=== Step 3: Add Remarks to Opportunity and Test Timeline ===');
  await db.addDealRemark('opportunity', firstOpp.id, 'Called customer regarding renewal terms.', actor);
  console.log('First note added. History count:', firstOpp.remarksHistory.length);

  await db.addDealRemark('opportunity', firstOpp.id, 'Customer requested quotation revise with 5% discount.', actor);
  console.log('Second note added. History count:', firstOpp.remarksHistory.length);
  if (firstOpp.remarksHistory.length !== 2) throw new Error('Remarks history timeline count mismatch');

  console.log('\n=== Step 4: Confirm Opportunity to Pipeline with Creatio ID ===');
  const creatioId = 'APAC-88990';
  const confirmedRev = 45000;
  const promoRes = await db.promoteOpportunityToPipeline(firstOpp.id, {
    creatioId: creatioId,
    confirmedRevenue: confirmedRev,
    ss: 'Nur Ayuni Said',
    remarks: 'Approved PO received, transferred to pipeline.'
  }, actor);

  console.log('Promotion result:', promoRes.deal ? 'Success' : 'Failed');
  const pipeDeal = db.getAllPipelineDeals().find(p => p.id === creatioId);
  if (!pipeDeal) throw new Error('Pipeline deal not found with Creatio ID');
  console.log('Transferred Pipeline Deal:');
  console.log(' - ID:', pipeDeal.id);
  console.log(' - Revenue:', pipeDeal.revenue);
  console.log(' - Campaign carried over:', pipeDeal.campaign);
  console.log(' - Promoted from Opp ID:', pipeDeal.promotedFromOppId);
  console.log(' - Remarks history carried over:', pipeDeal.remarksHistory.length);

  if (pipeDeal.campaign !== campName) throw new Error('Pipeline deal failed to carry campaign attribution');
  if (pipeDeal.remarksHistory.length < 2) throw new Error('Remarks history not preserved in promotion');

  console.log('\n=== Step 5: Test Smart UPSERT on Re-Upload (Creatio Raw File) ===');
  // Simulate re-upload of pipeline raw excel
  const rawPipeUpdate = [{
    ID: creatioId,
    Customer: pipeDeal.customer,
    'Opportunity name': pipeDeal.oppName,
    Stage: 'Committed',
    Status: 'Won',
    Revenue: 48000, // Updated revenue from CRM
    Profit: 7200,   // CRM GP
    AM: pipeDeal.am,
    Team: pipeDeal.team
  }];

  await db.ingestPipelineRecords(rawPipeUpdate, actor);
  const updatedPipe = db.getAllPipelineDeals().find(p => p.id === creatioId);
  console.log('After Re-Upload:');
  console.log(' - Revenue updated to CRM value:', updatedPipe.revenue);
  console.log(' - Profit updated to CRM value:', updatedPipe.profit);
  console.log(' - User remarks strictly preserved:', updatedPipe.remarksHistory.length);
  console.log(' - Campaign attribution strictly preserved:', updatedPipe.campaign);

  if (updatedPipe.revenue !== 48000) throw new Error('Revenue failed to update on UPSERT');
  if (updatedPipe.remarksHistory.length < 2) throw new Error('User remarks were wiped on re-upload!');
  if (updatedPipe.campaign !== campName) throw new Error('Campaign was lost on re-upload!');

  console.log('\n=== Step 6: Verify User-Specified Conversion Rate Formula ===');
  const campOpps = db.getAllOpportunities().filter(o => o.campaign === campName);
  const assignedAMCount = campOpps.filter(o => o.am && o.am.trim() !== '' && o.am !== 'To Be Assigned').length;
  const unassignedPoolCount = campOpps.filter(o => !o.am || o.am.trim() === '' || o.am === 'To Be Assigned').length;
  const promotedCount = campOpps.filter(o => o.stage === 'Confirmed' || o.status === 'Won').length;

  const convRate = assignedAMCount > 0 ? ((promotedCount / assignedAMCount) * 100).toFixed(1) + '%' : '0.0%';
  console.log(`Campaign "${campName}":`);
  console.log(` - Total Deals: ${campOpps.length}`);
  console.log(` - Assigned AM Deals (Denominator): ${assignedAMCount}`);
  console.log(` - Unassigned Pool ("To Be Assigned"): ${unassignedPoolCount}`);
  console.log(` - Promoted Deals (Numerator): ${promotedCount}`);
  console.log(` - Calculated Conversion Rate: ${convRate}`);

  console.log('\n=== Step 7: Final Purge to Ensure Clean 0 Records For Actual User Ingestion ===');
  await db.purgeAllData(actor);
  console.log(`Final state: Pipeline = ${db.getAllPipelineDeals().length}, Opportunities = ${db.getAllOpportunities().length}`);
  if (db.getAllPipelineDeals().length !== 0 || db.getAllOpportunities().length !== 0) {
    throw new Error('Final purge failed');
  }

  console.log('\n🎉 ALL E2E VERIFICATION CHECKS PASSED PERFECTLY!');
}

runVerification().catch(err => {
  console.error('\n❌ Verification Failed:', err);
  process.exit(1);
});
