const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('../../src/server/config/db');

test('RBAC - Super Admin can view and create users in database', () => {
  const admin = db.switchUserPersona('admin@noventiq.com');
  assert.equal(admin.role, 'Admin');

  const users = db.getUsers();
  assert.ok(users.length >= 6);

  // Create new user as admin
  const testEmail = 'new_am_' + Date.now() + '@noventiq.com';
  const created = db.createUser({
    email: testEmail,
    fullName: 'Test Account Manager',
    role: 'AccountManager',
    assignedTeam: 'Edwin'
  }, admin.email);

  assert.equal(created.email, testEmail);
  assert.equal(created.role, 'AccountManager');
});

test('RBAC - Deal Editing Permissions by Role', () => {
  // Deal belonging to Syafiq / Team Eddie
  const syafiqDeal = { id: 'D-TEST-1', am: 'Muhammad Syafiq Mahadzir', team: 'Eddie', revenue: 50000, profit: 10000 };
  // Deal belonging to Lily's team
  const lilyDeal = { id: 'D-TEST-2', am: 'Farah Amira', team: 'Lily', revenue: 80000, profit: 15000 };

  const admin = db.getUserByEmail('admin@noventiq.com');
  const eddie = db.getUserByEmail('eddie@noventiq.com');
  const syafiq = db.getUserByEmail('syafiq@noventiq.com');
  const viewer = db.getUserByEmail('viewer@noventiq.com');

  // Super Admin can edit all
  assert.equal(db.canUserEditDeal(admin, syafiqDeal), true);
  assert.equal(db.canUserEditDeal(admin, lilyDeal), true);

  // Eddie (Team Leader) can edit Eddie's team, but NOT Lily's team
  assert.equal(db.canUserEditDeal(eddie, syafiqDeal), true);
  assert.equal(db.canUserEditDeal(eddie, lilyDeal), false);

  // Syafiq (AM) can edit own deal, but NOT others
  assert.equal(db.canUserEditDeal(syafiq, syafiqDeal), true);
  assert.equal(db.canUserEditDeal(syafiq, lilyDeal), false);

  // Viewer cannot edit any deal
  assert.equal(db.canUserEditDeal(viewer, syafiqDeal), false);
  assert.equal(db.canUserEditDeal(viewer, lilyDeal), false);
});

test('Phase 2 Competitor Ingestion - Business Rules Verification', () => {
  const admin = db.getUserByEmail('admin@noventiq.com');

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

  const result = db.ingestCompetitorRecords(sampleRows, admin);
  assert.equal(result.importedCount, 1);

  const opps = db.getOpportunities();
  const ingested = opps.find(o => o.customer === 'Petronas Digital Lab');
  assert.ok(ingested);

  // Rule 1: Formula for Opportunity Name: [FQ] - [Term] - [Division]
  assert.equal(ingested.oppName, 'FY27_Q4 - AT w/ MB - M365 E5 Commercial');

  // Rule 2: Date +1 year (2025-11-28 -> 2026-11)
  assert.equal(ingested.shipDate, '2026-11');

  // Rule 3: Gross Profit = $0, Margin = 0.0%
  assert.equal(ingested.profit, 0);
  assert.equal(ingested.marginPct, 0);
  assert.equal(ingested.revenue, 150000);
});
