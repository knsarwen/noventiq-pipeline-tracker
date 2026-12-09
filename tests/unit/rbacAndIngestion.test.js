process.env.NODE_ENV = 'test';
const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('../../src/server/config/db');

// Test Personas
const superAdmin = db.getUserByEmail('admin@noventiq.com');
const coAdmin = db.getUserByEmail('coadmin@noventiq.com');
const gm = db.getUserByEmail('gm@noventiq.com');
const eddieLead = db.getUserByEmail('eddie@noventiq.com');
const lilyLead = db.getUserByEmail('lily@noventiq.com');
const syafiqAM = db.getUserByEmail('syafiq@noventiq.com');
const viewer = db.getUserByEmail('viewer@noventiq.com');

// Test Deals
const eddieSyafiqDeal = { id: 'APAC-EDDIE-1', oppId: 'APAC-EDDIE-1', am: 'Muhammad Syafiq Mahadzir', team: 'Eddie', revenue: 50000, profit: 10000, remarks: '' };
const lilyDeals = { id: 'APAC-LILY-1', oppId: 'APAC-LILY-1', am: 'Farah Amira', team: 'Lily', revenue: 80000, profit: 15000, remarks: '' };

// Seed in-memory test deals via official ingestion (no reliance on global seed file)
db.ingestPipelineRecords([
  { 'Opportunity ID': 'APAC-EDDIE-1', 'AM': 'Muhammad Syafiq Mahadzir', 'Owner': 'Muhammad Syafiq Mahadzir', 'Team': 'Eddie', 'Customer': 'Petronas', 'Opportunity Name': 'Test Eddie Deal', 'Invoice Amount': 50000, 'GP': 10000 },
  { 'Opportunity ID': 'APAC-LILY-1', 'AM': 'Farah Amira', 'Owner': 'Farah Amira', 'Team': 'Lily', 'Customer': 'Maybank', 'Opportunity Name': 'Test Lily Deal', 'Invoice Amount': 80000, 'GP': 15000 }
], superAdmin);

test('RBAC - Super Admin has Full Control across all deals and remarks', () => {
  assert.ok(superAdmin);
  assert.equal(db.canUserManageUsers(superAdmin), true);
  assert.equal(db.canUserIngestAndPromote(superAdmin), true);
  assert.equal(db.canUserEditDeal(superAdmin, eddieSyafiqDeal), true);
  assert.equal(db.canUserEditDeal(superAdmin, lilyDeals), true);
  assert.equal(db.canUserEditDeal(superAdmin, eddieSyafiqDeal, 'remarks'), true);
  assert.equal(db.canUserEditDeal(superAdmin, lilyDeals, 'remarks'), true);
});

test('RBAC - Co-Admin can edit all deals and remarks across all teams, but CANNOT manage users', () => {
  assert.ok(coAdmin);
  assert.equal(db.canUserManageUsers(coAdmin), false); // User Management is hidden & blocked
  assert.equal(db.canUserIngestAndPromote(coAdmin), true); // Can ingest competitor files and promote
  assert.equal(db.canUserEditDeal(coAdmin, eddieSyafiqDeal), true); // Can edit all deals across all teams
  assert.equal(db.canUserEditDeal(coAdmin, lilyDeals), true);
  assert.equal(db.canUserEditDeal(coAdmin, eddieSyafiqDeal, 'remarks'), true);
  assert.equal(db.canUserEditDeal(coAdmin, lilyDeals, 'remarks'), true);
});

test('RBAC - GM / Management can edit all deals and remarks across all teams, but CANNOT manage users or ingest', () => {
  assert.ok(gm);
  assert.equal(db.canUserManageUsers(gm), false);
  assert.equal(db.canUserIngestAndPromote(gm), false);
  assert.equal(db.canUserEditDeal(gm, eddieSyafiqDeal), true); // Can edit all deals
  assert.equal(db.canUserEditDeal(gm, lilyDeals), true);
  assert.equal(db.canUserEditDeal(gm, eddieSyafiqDeal, 'remarks'), true);
  assert.equal(db.canUserEditDeal(gm, lilyDeals, 'remarks'), true);
});

test('RBAC - Team Leaders can only see, edit, and add remarks for their own team deals (Other team deals locked)', () => {
  assert.ok(eddieLead);
  assert.ok(lilyLead);
  assert.equal(db.canUserManageUsers(eddieLead), false);
  assert.equal(db.canUserIngestAndPromote(eddieLead), false);

  // Eddie Lead: Can edit own team deals and add remarks to own team deals
  assert.equal(db.canUserEditDeal(eddieLead, eddieSyafiqDeal), true);
  assert.equal(db.canUserEditDeal(eddieLead, eddieSyafiqDeal, 'remarks'), true);

  // Eddie Lead: Cannot edit other team deals, and CANNOT add remarks to other team deals
  assert.equal(db.canUserEditDeal(eddieLead, lilyDeals), false);
  assert.equal(db.canUserEditDeal(eddieLead, lilyDeals, 'remarks'), false);

  // Lily Lead: Can edit Lily team deals, but cannot edit Eddie team deals
  assert.equal(db.canUserEditDeal(lilyLead, lilyDeals), true);
  assert.equal(db.canUserEditDeal(lilyLead, lilyDeals, 'remarks'), true);
  assert.equal(db.canUserEditDeal(lilyLead, eddieSyafiqDeal), false);
  assert.equal(db.canUserEditDeal(lilyLead, eddieSyafiqDeal, 'remarks'), false);

  // Scoped Data Visibility: Team Leader only sees their team deals
  const eddieScopedDeals = db.getPipelineDeals(eddieLead);
  assert.ok(eddieScopedDeals.length > 0);
  assert.ok(eddieScopedDeals.every(d => (d.team || '').toLowerCase() === 'eddie'));
});

test('RBAC - Account Manager can only see, edit, and add remarks for assigned deals (Other deals locked)', () => {
  assert.ok(syafiqAM);
  assert.equal(db.canUserManageUsers(syafiqAM), false);
  assert.equal(db.canUserIngestAndPromote(syafiqAM), false);

  // Syafiq AM: Can edit assigned deals and add remarks to assigned deals
  assert.equal(db.canUserEditDeal(syafiqAM, eddieSyafiqDeal), true);
  assert.equal(db.canUserEditDeal(syafiqAM, eddieSyafiqDeal, 'remarks'), true);

  // Syafiq AM: Cannot edit other deals, and CANNOT add remarks to other deals
  assert.equal(db.canUserEditDeal(syafiqAM, lilyDeals), false);
  assert.equal(db.canUserEditDeal(syafiqAM, lilyDeals, 'remarks'), false);

  // Scoped Data Visibility: AM only sees deals assigned to them
  const syafiqScopedDeals = db.getPipelineDeals(syafiqAM);
  assert.ok(syafiqScopedDeals.length > 0);
  assert.ok(syafiqScopedDeals.every(d => (d.am || '').toLowerCase() === syafiqAM.fullName.toLowerCase()));
});

test('RBAC - Executive Viewer is strictly Read-Only across all sections (inputs and remarks locked 🔒)', () => {
  assert.ok(viewer);
  assert.equal(db.canUserManageUsers(viewer), false);
  assert.equal(db.canUserIngestAndPromote(viewer), false);
  assert.equal(db.canUserEditDeal(viewer, eddieSyafiqDeal), false);
  assert.equal(db.canUserEditDeal(viewer, lilyDeals), false);
  assert.equal(db.canUserEditDeal(viewer, eddieSyafiqDeal, 'remarks'), false);
  assert.equal(db.canUserEditDeal(viewer, lilyDeals, 'remarks'), false);
});

test('Phase 2 Competitor Ingestion & Promotion by Authorized Roles', () => {
  const sampleRows = [
    {
      FiscalQuarter: 'FY27_Q4',
      ContractTerm: 'AT w/ MB',
      RevSumDivision: 'M365 E5 Commercial',
      EndDate: '2025-11-28',
      Revenue: 150000,
      Owner: 'Muhammad Syafiq Mahadzir',
      CustomerName: 'Petronas Digital Lab'
    }
  ];

  // Co-Admin can ingest
  const result = db.ingestCompetitorRecords(sampleRows, coAdmin);
  assert.equal(result.importedCount, 1);

  // Team Leader cannot ingest
  assert.throws(() => {
    db.ingestCompetitorRecords(sampleRows, eddieLead);
  }, /Access Denied/);

  // Promote opportunity
  const opps = db.getOpportunities(superAdmin, { all: true });
  const targetOpp = opps.find(o => o.customer === 'Petronas Digital Lab');
  assert.ok(targetOpp);

  const promoted = db.promoteOpportunityToPipeline(targetOpp.id, { creatioId: 'APAC-99001', confirmedRevenue: 160000 }, coAdmin);
  assert.equal(promoted.success, true);
  assert.equal(promoted.deal.id, 'APAC-99001');
  assert.equal(promoted.deal.revenue, 160000);
  assert.equal(promoted.deal.customer, 'Petronas Digital Lab');
});

test('Smart UPSERT, Creatio Confirmation, Remarks Timeline & Purge', async () => {
  const superAdmin = db.getUserByEmail('admin@noventiq.com');

  // 1. Ingest unassigned Opportunity
  const unassignedRow = [
    {
      FiscalQuarter: 'FY27_Q1',
      'Billing Type': '1YR Annual Term w/ Annual Billing',
      'Main Line Item': 'M365 Business Standard Commercial',
      EndDate: '2025-10-31',
      Revenue: 12000,
      AM: '', // To Be Assigned
      TenantName: 'Smart Upsert Corp',
      Customer: 'Smart Upsert Corp'
    }
  ];

  const ingest1 = db.ingestOpportunityRecords(unassignedRow, superAdmin, { campaignName: 'Q1 Winback' });
  assert.equal(ingest1.importedCount, 1);

  let opps = db.getOpportunities(superAdmin, { all: true });
  let opp = opps.find(o => o.tenantName === 'Smart Upsert Corp');
  assert.ok(opp);
  assert.equal(opp.am, '');
  assert.equal(opp.campaign, 'Q1 Winback');
  assert.ok(opp.oppName.includes('AT w/ AB - M365 Business Standard Commercial'));

  // 2. Re-upload with assigned AM (Muhammad Syafiq Mahadzir)
  const updatedRow = [
    {
      FiscalQuarter: 'FY27_Q1',
      'Billing Type': '1YR Annual Term w/ Annual Billing',
      'Main Line Item': 'M365 Business Standard Commercial',
      EndDate: '2025-10-31',
      Revenue: 12500,
      AM: 'Muhammad Syafiq Mahadzir',
      TenantName: 'Smart Upsert Corp',
      Customer: 'Smart Upsert Corp',
      Status: 'Quoted'
    }
  ];

  const ingest2 = db.ingestOpportunityRecords(updatedRow, superAdmin, { campaignName: 'Q1 Winback' });
  assert.equal(ingest2.updatedCount, 1);
  assert.equal(ingest2.importedCount, 0); // No duplicate created

  opp = db.getOpportunities(superAdmin, { all: true }).find(o => o.tenantName === 'Smart Upsert Corp');
  assert.equal(opp.am, 'Muhammad Syafiq Mahadzir');
  assert.equal(opp.team, 'Lily');
  assert.equal(opp.status, 'Quoted');
  assert.equal(opp.revenue, 12500);

  // 3. Confirm with Creatio ID
  const confirmResult = db.promoteOpportunityToPipeline(opp.id, {
    creatioId: 'APAC-88001',
    confirmedRevenue: 13000,
    remarks: 'Customer accepted quotation'
  }, superAdmin);

  assert.equal(confirmResult.success, true);
  assert.equal(confirmResult.deal.id, 'APAC-88001');
  assert.equal(confirmResult.deal.revenue, 13000);
  assert.equal(confirmResult.deal.profit, 0); // 0 GP per canonical guideline
  assert.equal(confirmResult.deal.ss, ''); // SS remains empty by default in pipeline
  assert.ok(confirmResult.deal.shipDate.includes('26')); // Ship Date set to 1 year after original date
  assert.equal(confirmResult.deal.campaign, 'Q1 Winback');

  // 4. Remarks Timeline
  const remarkRes1 = db.addDealRemark('pipeline', 'APAC-88001', 'Dispatched PO to distributor', superAdmin);
  assert.equal(remarkRes1.success, true);
  assert.ok(remarkRes1.remarksHistory.length >= 2);

  // 5. Smart Pipeline Ingestion (Creatio Re-upload preserves remarks)
  const creatioExport = [
    {
      ID: 'APAC-88001',
      Status: 'Won',
      'Ship Date': '2026-10-31',
      AM: 'Muhammad Syafiq Mahadzir',
      Team: 'Eddie',
      Customer: 'Smart Upsert Corp',
      Revenue: 13500,
      Profit: 1350,
      Stages: 'Committed'
    }
  ];

  const pipeIngest = db.ingestPipelineRecords(creatioExport, superAdmin);
  assert.equal(pipeIngest.updatedCount, 1);
  assert.equal(pipeIngest.importedCount, 0);

  const updatedDeal = db.getPipelineDeals(superAdmin, { all: true }).find(d => d.id === 'APAC-88001');
  assert.equal(updatedDeal.revenue, 13500);
  assert.equal(updatedDeal.profit, 1350);
  assert.equal(updatedDeal.campaign, 'Q1 Winback');
  assert.ok(updatedDeal.remarksHistory.length >= 2); // In-app remarks preserved!

  // 6. Zero-state Purge
  const purgeRes = await db.purgeAllData(superAdmin);
  assert.equal(purgeRes.success, true);
  assert.equal(db.getPipelineDeals(superAdmin, { all: true }).length, 0);
  assert.equal(db.getOpportunities(superAdmin, { all: true }).length, 0);
});

test('Team Categorization - 0 or Blank Team categorized as Others', () => {
  const records = [
    { ID: 'APAC-TEAM-1', Status: 'Won', Team: '0', AM: 'Mei Hwey Tan', Revenue: 1000, Profit: 100 },
    { ID: 'APAC-TEAM-2', Status: 'Won', Team: '', AM: 'Jeremy Lim', Revenue: 2000, Profit: 200 },
    { ID: 'APAC-TEAM-3', Status: 'Won', Team: null, AM: 'Munir Rupiwin', Revenue: 3000, Profit: 300 },
    { ID: 'APAC-TEAM-4', Status: 'Won', Team: 'Edwin', AM: 'Zulia Zulkifli', Revenue: 4000, Profit: 400 },
    { ID: 'APAC-TEAM-5', Status: 'Won', Team: 'Eddie', AM: 'Effa Syedyusof', Revenue: 5000, Profit: 500 },
    { ID: 'APAC-TEAM-6', Status: 'Won', Team: 'Lily', AM: 'Lee Yvonne', Revenue: 6000, Profit: 600 }
  ];

  db.ingestPipelineRecords(records, superAdmin);
  const deals = db.getPipelineDeals(superAdmin, { all: true });

  const d1 = deals.find(d => d.id === 'APAC-TEAM-1');
  const d2 = deals.find(d => d.id === 'APAC-TEAM-2');
  const d3 = deals.find(d => d.id === 'APAC-TEAM-3');
  const d4 = deals.find(d => d.id === 'APAC-TEAM-4');
  const d5 = deals.find(d => d.id === 'APAC-TEAM-5');
  const d6 = deals.find(d => d.id === 'APAC-TEAM-6');

  assert.equal(d1.team, 'Others');
  assert.equal(d2.team, 'Others');
  assert.equal(d3.team, 'Others');
  assert.equal(d4.team, 'Edwin');
  assert.equal(d5.team, 'Eddie');
  assert.equal(d6.team, 'Lily');
});

test('Targeted Purge - purgeOpportunityData clears opportunities while preserving Pipeline Deals and Users', async () => {
  const superAdmin = db.getUserByEmail('admin@noventiq.com');
  const viewer = db.getUserByEmail('viewer@noventiq.com');

  // Seed 1 pipeline deal and 1 opportunity deal
  db.ingestPipelineRecords([{ ID: 'APAC-KEEP-1', Status: 'Won', Team: 'Lily', AM: 'Lee Yvonne', Revenue: 5000 }], superAdmin);
  db.ingestOpportunityRecords([{ Customer: 'Keep Corp', TenantName: 'Keep Corp', FiscalQuarter: 'FY27_Q1', Revenue: 10000 }], superAdmin);

  assert.ok(db.getAllPipelineDeals().length > 0);
  assert.ok(db.getAllOpportunities().length > 0);
  const initialPipelineCount = db.getAllPipelineDeals().length;

  // Viewer blocked
  const viewerRes = await db.purgeOpportunityData(viewer);
  assert.equal(viewerRes.code, 403);

  // SuperAdmin executes targeted purge
  const purgeRes = await db.purgeOpportunityData(superAdmin);
  assert.equal(purgeRes.success, true);
  assert.equal(db.getAllOpportunities().length, 0); // Opportunities reset to 0!
  assert.equal(db.getAllPipelineDeals().length, initialPipelineCount); // Pipeline deals strictly preserved!
});
