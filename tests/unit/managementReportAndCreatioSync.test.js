process.env.NODE_ENV = 'test';
const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('../../src/server/config/db');

test('Management Report 83-Column Preservation & Creatio Sync Verification', async (t) => {
  const superAdmin = { fullName: 'Sarwen Kumar Naidu', email: 'sarwen.kumar@noventiq.com', role: 'SuperAdmin' };

  await t.test('1. Ingestion preserves 83 columns in rawAttributes and details attributes', async () => {
    const sampleRecord = {
      'Id': 'guid-test-001',
      'Line ID': 'L-01',
      'Opportunity ID': 'APAC-TEST-001',
      'Status': 'Open',
      'Sales Team': 'Eddie',
      'Opportunity owner': 'Shukri Ali',
      'Customer (Account)': 'Test Corporate Bank',
      'Opportunity name': 'Test Cloud Migration',
      'Campaign': 'FY27-Cloud',
      'Est. Inv. Date': '2026-11-30',
      'Invoice amount, $': 50000,
      'Profit, $': 12000,
      'Commitment Level': 'Committed',
      'Solution Family': 'Software & Cloud',
      'Solution Sales': 'Jeremy Lim',
      'Account ID': 'ACC-9988',
      'Created on': '2026-10-01',
      'Solution Group': 'Business Solutions',
      'Main Line Item': 'M365 E5 Deployment',
      'Col_Custom_1': 'Extra Data 1',
      'Col_Custom_2': 'Extra Data 2'
    };

    const res = await db.ingestPipelineRecords([sampleRecord], superAdmin);
    assert.ok(res.success);

    const deal = db.getAllPipelineDeals().find(d => d.id === 'APAC-TEST-001');
    assert.ok(deal, 'Deal must be ingested into pipeline');
    assert.equal(deal.status, 'Open');
    assert.equal(deal.team, 'Eddie');
    assert.equal(deal.am, 'Shukri Ali');
    assert.equal(deal.customer, 'Test Corporate Bank');
    assert.equal(deal.invoiceAmount, 50000);
    assert.equal(deal.profit, 12000);
    assert.equal(deal.details.accountId, 'ACC-9988');
    assert.equal(deal.details.mainLineItem, 'M365 E5 Deployment');
    assert.ok(deal.rawAttributes, 'rawAttributes must be preserved');
    assert.equal(deal.rawAttributes['Col_Custom_1'], 'Extra Data 1');
    assert.equal(deal.rawAttributes['Col_Custom_2'], 'Extra Data 2');
  });

  await t.test('2. User modifications to New/Existing and Remarks are strictly preserved across re-uploads', async () => {
    const deal = db.getAllPipelineDeals().find(d => d.id === 'APAC-TEST-001');
    assert.ok(deal);

    // User updates New / Existing
    db.updatePipelineDeal(deal.id, { isNewCustomer: 'New Logo' }, superAdmin);
    // User adds remarks
    db.updatePipelineDeal(deal.id, { remarks: 'Customer signed letter of intent' }, superAdmin);

    assert.equal(deal.isNewCustomer, 'New Logo');
    assert.equal(deal.remarks, 'Customer signed letter of intent');

    // Re-upload same deal with updated invoice amount
    const updatedRecord = {
      'Id': 'guid-test-001',
      'Opportunity ID': 'APAC-TEST-001',
      'Customer (Account)': 'Test Corporate Bank',
      'Invoice amount, $': 65000, // increased amount
      'Profit, $': 15000
    };

    await db.ingestPipelineRecords([updatedRecord], superAdmin);

    const reloaded = db.getAllPipelineDeals().find(d => d.id === 'APAC-TEST-001');
    assert.equal(reloaded.invoiceAmount, 65000, 'Invoice amount updated from re-upload');
    assert.equal(reloaded.isNewCustomer, 'New Logo', 'New/Existing MUST be preserved across re-uploads');
    assert.equal(reloaded.remarks, 'Customer signed letter of intent', 'Remarks MUST be preserved across re-uploads');
    assert.ok(reloaded.remarksHistory.length > 0, 'Remarks timeline must be preserved');
  });

  await t.test('3. Operational edits trigger Creatio Sync Attention and Mark Synced resets row to normal', async () => {
    const deal = db.getAllPipelineDeals().find(d => d.id === 'APAC-TEST-001');
    assert.ok(deal);

    // Initial state: clear any sync flag
    db.markDealCreatioSynced(deal.id, superAdmin);
    assert.equal(deal.needsCreatioSync, false);

    // Edit an operational field (Status -> Won)
    db.updatePipelineDeal(deal.id, { status: 'Won' }, superAdmin);

    assert.equal(deal.status, 'Won');
    assert.equal(deal.needsCreatioSync, true, 'Row must be flagged for Creatio Sync after operational edit');
    assert.ok(deal.creatioDiff.some(d => d.field === 'status' && d.to === 'Won'), 'creatioDiff must record the change');

    // Re-uploading Excel with stale Status: 'Open' must preserve in-app 'Won' status while pending Creatio sync
    await db.ingestPipelineRecords([{
      'Id': 'guid-test-001',
      'Opportunity ID': 'APAC-TEST-001',
      'Customer (Account)': 'Test Corporate Bank',
      'Status': 'Open',
      'Invoice amount, $': 65000,
      'Profit, $': 15000
    }], superAdmin);
    const afterReupload = db.getAllPipelineDeals().find(d => d.id === 'APAC-TEST-001');
    assert.equal(afterReupload.status, 'Won', 'In-app Won status must be preserved across Excel re-upload when Excel still says Open');

    // Re-upload when Excel says 'In Progress' or 'Submitted' must also preserve manual 'Won' status
    db.ingestPipelineRecords([{
      'Opportunity ID': 'APAC-TEST-001',
      'Customer (Account)': 'Test Corp',
      'Opportunity name': 'Cloud Migration Phase 2',
      'Status': 'In Progress',
      'Invoice amount, $': 125000,
      'Profit, $': 25000
    }], superAdmin);
    assert.equal(db.getAllPipelineDeals().find(d => d.id === 'APAC-TEST-001').status, 'Won', 'In-app Won status must be preserved even when Excel says In Progress');

    // Opportunity Tracker re-upload must also preserve manual 'Won' status
    db.ingestOpportunityRecords([{
      'Opportunity ID': 'OPP-WON-1',
      'Customer (Account)': 'Test Corp',
      'Tenant Name': 'TestTenant',
      'Main Line Item': 'Azure',
      'Fiscal Quarter': 'FY27-Q3',
      'Status': 'Open',
      'Revenue': 50000
    }], superAdmin);
    db.updateOpportunity('OPP-WON-1', { status: 'Won' }, superAdmin);
    db.ingestOpportunityRecords([{
      'Opportunity ID': 'OPP-WON-1',
      'Customer (Account)': 'Test Corp',
      'Tenant Name': 'TestTenant',
      'Main Line Item': 'Azure',
      'Fiscal Quarter': 'FY27-Q3',
      'Status': 'Qualified',
      'Revenue': 50000
    }], superAdmin);
    assert.equal(db.getAllOpportunities().find(o => o.id === 'OPP-WON-1').status, 'Won', 'Opportunity manual Won status must survive Excel re-upload');

    // Self-heal: if SQL had status overwritten to 'Open' earlier while creatioDiff has status->Won, syncFromSqlData restores 'Won'
    afterReupload.status = 'Open';
    db.syncFromSqlData({
      pipelineDeals: [{ ...afterReupload, status: 'Open' }]
    });
    const healed = db.getAllPipelineDeals().find(d => d.id === 'APAC-TEST-001');
    assert.equal(healed.status, 'Won', 'syncFromSqlData must self-heal overwritten Status from creatioDiff');

    // AuditLogs fallback: if creatioDiff was empty while needsCreatioSync is true, syncFromSqlData still restores Won from auditLogs
    healed.status = 'Open';
    healed.creatioDiff = [];
    db.syncFromSqlData({
      pipelineDeals: [{ ...healed, status: 'Open', creatioDiff: [] }]
    });
    assert.equal(db.getAllPipelineDeals().find(d => d.id === 'APAC-TEST-001').status, 'Won', 'syncFromSqlData must self-heal overwritten Status from auditLogs fallback');

    // Sales rep marks deal as synced to Creatio
    const syncRes = db.markDealCreatioSynced(deal.id, superAdmin);
    assert.ok(syncRes.success);
    assert.equal(deal.needsCreatioSync, false, 'Row must return to normal after marking synced');
    assert.equal(deal.creatioSyncedBy, 'Sarwen Kumar Naidu');
    assert.ok(deal.creatioSyncedAt);
    assert.equal(deal.creatioDiff.length, 0, 'creatioDiff must be cleared');
  });

  await t.test('4. Frontend HTML contains exportPipelineExcel engine with all columns and Pending Creatio sync export', async () => {
    const fs = require('fs');
    const path = require('path');
    const html = fs.readFileSync(path.join(__dirname, '../../src/client/index.html'), 'utf8');

    assert.ok(html.includes('function exportPipelineExcel'), 'exportPipelineExcel function must be defined');
    assert.ok(html.includes('exportPipelineExcel(\'filtered\')'), 'Export all columns trigger must exist');
    assert.ok(html.includes('exportPipelineExcel(\'pendingCreatio\')'), 'Export Pending Creatio trigger must exist');
    assert.ok(html.includes('id="btn-top-export-creatio"'), 'Top export pending creatio button must exist');
    assert.ok(html.includes('id="top-creatio-count"'), 'Top creatio counter must exist');
    assert.ok(html.includes('Noventiq_Pending_Creatio_Sync_'), 'Pending creatio filename pattern must exist');
    assert.ok(html.includes('Noventiq_Pipeline_Master_Export_'), 'Master export filename pattern must exist');
  });
});
