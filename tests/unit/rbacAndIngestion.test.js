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
const eddieSyafiqDeal = { id: 'D-EDDIE-1', am: 'Muhammad Syafiq Mahadzir', team: 'Eddie', revenue: 50000, profit: 10000, remarks: '' };
const lilyDeals = { id: 'D-LILY-1', am: 'Farah Amira', team: 'Lily', revenue: 80000, profit: 15000, remarks: '' };

// Seed in-memory test deals for scoped assertions
db.getAllPipelineDeals().length = 0;
db.getAllPipelineDeals().push(eddieSyafiqDeal, lilyDeals);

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

  const promoted = db.promoteOpportunityToPipeline(targetOpp.id, coAdmin);
  assert.equal(promoted.success, true);
  assert.equal(promoted.deal.customer, 'Petronas Digital Lab');
});
