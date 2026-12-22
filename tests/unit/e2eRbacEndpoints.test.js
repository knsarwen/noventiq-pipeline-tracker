process.env.NODE_ENV = 'test';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const app = require('../../src/server/index');
const db = require('../../src/server/config/db');

let server;
let baseUrl;

test.before(async () => {
  // Populate in-memory deals via official ingestion for testing (no reliance on seed files)
  db.ingestPipelineRecords([
    { 'Opportunity ID': 'APAC-TEST-1', 'Status': 'Committed', 'Est. Inv. Date': '2026-11-15', 'AM': 'Muhammad Syafiq Mahadzir', 'Owner': 'Muhammad Syafiq Mahadzir', 'Solution Sales': 'Nurul Huda', 'Team': 'Eddie', 'Customer': 'Petronas Digital', 'Opportunity Name': 'M365 E5 Security Suite', 'Commitment Level': 'Committed', 'Solution Family': 'Cybersecurity', 'Invoice Amount': 120000, 'GP': 25000 },
    { 'Opportunity ID': 'APAC-TEST-2', 'Status': 'Committed', 'Est. Inv. Date': '2026-12-01', 'AM': 'Farah Amira', 'Owner': 'Farah Amira', 'Solution Sales': 'Ahmad Faiz', 'Team': 'Lily', 'Customer': 'Maybank Berhad', 'Opportunity Name': 'Azure Cloud Infrastructure Modernization', 'Commitment Level': 'Committed', 'Solution Family': 'Azure Cloud', 'Invoice Amount': 250000, 'GP': 50000 }
  ], { email: 'admin@noventiq.com', role: 'SuperAdmin' });

  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

// Helper for HTTP requests
async function apiRequest(method, endpoint, userEmail, body = null) {
  const url = `${baseUrl}${endpoint}`;
  const headers = { 'Content-Type': 'application/json' };
  if (userEmail) headers['x-user-email'] = userEmail;

  const options = {
    method,
    headers
  };
  if (body) options.body = JSON.stringify(body);

  const res = await fetch(url, options);
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// -------------------------------------------------------------
// 1. SUPER ADMIN END-TO-END RBAC TESTS
// -------------------------------------------------------------
test('E2E RBAC - Super Admin (admin@noventiq.com) has Full Control', async () => {
  const email = 'admin@noventiq.com';

  // 1. Can access User Management
  const usersRes = await apiRequest('GET', '/api/users', email);
  assert.equal(usersRes.status, 200);
  assert.ok(Array.isArray(usersRes.data.users));

  // 2. Can view all pipeline deals
  const dealsRes = await apiRequest('GET', '/api/pipeline/deals', email);
  assert.equal(dealsRes.status, 200);
  const deals = dealsRes.data.data || dealsRes.data.deals;
  assert.ok(deals.length > 0);

  // 3. Can ingest opportunity records
  const ingestRes = await apiRequest('POST', '/api/ingest/opportunity', email, {
    records: [{
      'Customer Name': 'E2E SuperAdmin Customer',
      'Fiscal Quarter': 'FY27_Q1',
      'Contract Term': '3 Year',
      'Rev Sum Division': 'Modern Work',
      'Renewal Value': 120000,
      'AM': 'Super Admin',
      'Team': 'Eddie'
    }]
  });
  assert.equal(ingestRes.status, 200);
  assert.equal(ingestRes.data.success, true);
});

// -------------------------------------------------------------
// 2. CO-ADMIN END-TO-END RBAC TESTS
// -------------------------------------------------------------
test('E2E RBAC - Co-Admin (coadmin@noventiq.com) can ingest & edit all, but CANNOT manage users', async () => {
  const email = 'coadmin@noventiq.com';

  // 1. CANNOT access User Management (403 Forbidden)
  const usersRes = await apiRequest('GET', '/api/users', email);
  assert.equal(usersRes.status, 403);
  assert.match(usersRes.data.error, /Access Denied/i);

  // 2. Can view all deals
  const dealsRes = await apiRequest('GET', '/api/pipeline/deals', email);
  assert.equal(dealsRes.status, 200);

  // 3. CAN ingest opportunity renewal files
  const ingestRes = await apiRequest('POST', '/api/ingest/opportunity', email, {
    records: [{
      'Customer Name': 'E2E CoAdmin Renewal',
      'Fiscal Quarter': 'FY27_Q2',
      'Contract Term': '1 Year',
      'Rev Sum Division': 'Azure Infra',
      'Renewal Value': 95000,
      'AM': 'Co-Admin',
      'Team': 'Lily'
    }]
  });
  assert.equal(ingestRes.status, 200);
  assert.equal(ingestRes.data.success, true);
});

// -------------------------------------------------------------
// 3. GM / MANAGEMENT END-TO-END RBAC TESTS
// -------------------------------------------------------------
test('E2E RBAC - GM / Management (gm@noventiq.com) can edit all deals, but CANNOT manage users or ingest', async () => {
  const email = 'gm@noventiq.com';

  // 1. CANNOT access User Management (403 Forbidden)
  const usersRes = await apiRequest('GET', '/api/users', email);
  assert.equal(usersRes.status, 403);

  // 2. CANNOT ingest files (403 Forbidden)
  const ingestRes = await apiRequest('POST', '/api/ingest/opportunity', email, {
    records: [{
      'Customer Name': 'Illegal GM Ingest',
      'Fiscal Quarter': 'FY27_Q1',
      'Renewal Value': 100000
    }]
  });
  assert.equal(ingestRes.status, 403);
  assert.match(ingestRes.data.error, /Access Denied/i);

  // 3. Can view all pipeline deals
  const dealsRes = await apiRequest('GET', '/api/pipeline/deals', email);
  assert.equal(dealsRes.status, 200);
  const deals = dealsRes.data.data || dealsRes.data.deals;
  assert.ok(deals.length > 0);

  // 4. Can edit any deal across all teams
  const sampleDeal = deals[0];
  const updateRes = await apiRequest('PUT', `/api/pipeline/deals/${sampleDeal.id}`, email, {
    remarks: 'GM executive remark for strategic review'
  });
  assert.equal(updateRes.status, 200);
});

// -------------------------------------------------------------
// 4. TEAM LEADER END-TO-END RBAC TESTS
// -------------------------------------------------------------
test('E2E RBAC - Team Leader Eddie (eddie@noventiq.com) only sees/edits own team deals; CANNOT ingest', async () => {
  const email = 'eddie@noventiq.com';

  // 1. CANNOT access User Management
  const usersRes = await apiRequest('GET', '/api/users', email);
  assert.equal(usersRes.status, 403);

  // 2. CANNOT ingest files
  const ingestRes = await apiRequest('POST', '/api/ingest/opportunity', email, { records: [{ a: 1 }] });
  assert.equal(ingestRes.status, 403);

  // 3. Deal Scoping: GET /api/pipeline/deals returns ONLY deals for team Eddie
  const dealsRes = await apiRequest('GET', '/api/pipeline/deals', email);
  assert.equal(dealsRes.status, 200);
  const deals = dealsRes.data.data || dealsRes.data.deals;
  assert.ok(deals.length > 0);
  const foreignDeals = deals.filter(d => (d.team || '').toLowerCase() !== 'eddie');
  assert.equal(foreignDeals.length, 0, 'Team Leader must NOT see deals from other teams');

  // 4. Can edit and add remarks to own team deal
  const ownDeal = deals[0];
  const editOwnRes = await apiRequest('PUT', `/api/pipeline/deals/${ownDeal.id}`, email, {
    remarks: 'Eddie Team Lead internal remark'
  });
  assert.equal(editOwnRes.status, 200);

  // 5. CANNOT edit or add remarks to a deal belonging to another team
  const allDeals = db.getAllPipelineDeals();
  const lilyDeal = allDeals.find(d => (d.team || '').toLowerCase() === 'lily');
  assert.ok(lilyDeal, 'Should find a deal in team Lily');

  const editOtherRes = await apiRequest('PUT', `/api/pipeline/deals/${lilyDeal.id}`, email, {
    remarks: 'Attempted unauthorized remark from Eddie'
  });
  assert.equal(editOtherRes.status, 403);
});

// -------------------------------------------------------------
// 5. ACCOUNT MANAGER END-TO-END RBAC TESTS
// -------------------------------------------------------------
test('E2E RBAC - Account Manager Syafiq (syafiq@noventiq.com) only sees/edits assigned deals; CANNOT ingest', async () => {
  const email = 'syafiq@noventiq.com';

  // 1. CANNOT access User Management or Ingestion
  assert.equal((await apiRequest('GET', '/api/users', email)).status, 403);
  assert.equal((await apiRequest('POST', '/api/ingest/opportunity', email, { records: [{ a: 1 }] })).status, 403);

  // 2. Deal Scoping: GET /api/pipeline/deals returns ONLY deals assigned to Syafiq
  const dealsRes = await apiRequest('GET', '/api/pipeline/deals', email);
  assert.equal(dealsRes.status, 200);
  const deals = dealsRes.data.data || dealsRes.data.deals;
  assert.ok(deals.length > 0);
  const otherAMDeals = deals.filter(d => (d.am || '').toLowerCase() !== 'muhammad syafiq mahadzir');
  assert.equal(otherAMDeals.length, 0, 'AM must NOT see deals assigned to other AMs');

  // 3. Can edit assigned deal
  const assignedDeal = deals[0];
  const editRes = await apiRequest('PUT', `/api/pipeline/deals/${assignedDeal.id}`, email, {
    remarks: 'Syafiq update: Customer confirmed PO schedule.'
  });
  assert.equal(editRes.status, 200);

  // 4. CANNOT edit or remark on another AM deal
  const allDeals = db.getAllPipelineDeals();
  const otherDeal = allDeals.find(d => (d.am || '').toLowerCase() !== 'muhammad syafiq mahadzir');
  assert.ok(otherDeal);

  const editOtherRes = await apiRequest('PUT', `/api/pipeline/deals/${otherDeal.id}`, email, {
    remarks: 'Unauthorized edit'
  });
  assert.equal(editOtherRes.status, 403);
});

// -------------------------------------------------------------
// 6. EXECUTIVE VIEWER END-TO-END RBAC TESTS
// -------------------------------------------------------------
test('E2E RBAC - Executive Viewer (viewer@noventiq.com) is Strictly Read-Only (locked 🔒)', async () => {
  const email = 'viewer@noventiq.com';

  // 1. CANNOT access User Management or Ingest
  assert.equal((await apiRequest('GET', '/api/users', email)).status, 403);
  assert.equal((await apiRequest('POST', '/api/ingest/opportunity', email, { records: [{ a: 1 }] })).status, 403);

  // 2. Can view deals for reporting/analytics
  const dealsRes = await apiRequest('GET', '/api/pipeline/deals', email);
  assert.equal(dealsRes.status, 200);
  const deals = dealsRes.data.data || dealsRes.data.deals;
  assert.ok(deals.length > 0);

  // 3. CANNOT edit deals or add remarks (Strictly locked 🔒)
  const sampleDeal = deals[0];
  const editDealRes = await apiRequest('PUT', `/api/pipeline/deals/${sampleDeal.id}`, email, {
    revenue: 999999
  });
  assert.equal(editDealRes.status, 403);

  const editRemarkRes = await apiRequest('PUT', `/api/pipeline/deals/${sampleDeal.id}`, email, {
    remarks: 'Attempted remark from viewer'
  });
  assert.equal(editRemarkRes.status, 403);
});

// -------------------------------------------------------------
// 7. ZERO-TRUST WHITELIST REJECTION TESTS
// -------------------------------------------------------------
test('E2E RBAC - Zero-Trust: Unprovisioned SSO users are strictly rejected (403)', async () => {
  const unlistedEmail = 'unlisted.colleague@noventiq.com';

  // 1. /api/auth/me returns 403 with authorized: false
  const authRes = await apiRequest('GET', '/api/auth/me', unlistedEmail);
  assert.equal(authRes.status, 403);
  assert.equal(authRes.data.authorized, false);
  assert.match(authRes.data.message, /not authorized/i);

  // 2. /api/pipeline/deals returns 403
  const dealsRes = await apiRequest('GET', '/api/pipeline/deals', unlistedEmail);
  assert.equal(dealsRes.status, 403);
  assert.match(dealsRes.data.error, /Access Denied/i);

  // 3. Super Admin provisions this colleague
  const provisionRes = await apiRequest('POST', '/api/users', 'sarwen.kumar@noventiq.com', {
    email: unlistedEmail,
    fullName: 'Unlisted Colleague',
    role: 'Viewer',
    assignedTeam: null
  });
  assert.equal(provisionRes.status, 201);

  // 4. Colleague now successfully passes auth
  const postProvisionAuth = await apiRequest('GET', '/api/auth/me', unlistedEmail);
  assert.equal(postProvisionAuth.status, 200);
  assert.equal(postProvisionAuth.data.authorized, true);
  assert.equal(postProvisionAuth.data.user.email, unlistedEmail);

  // 5. If Super Admin deactivates this user, access is revoked immediately
  const deactivateRes = await apiRequest('PUT', `/api/users/${provisionRes.data.user.id}`, 'sarwen.kumar@noventiq.com', {
    isActive: 0
  });
  assert.equal(deactivateRes.status, 200);

  const revokedAuth = await apiRequest('GET', '/api/auth/me', unlistedEmail);
  assert.equal(revokedAuth.status, 403);
  assert.equal(revokedAuth.data.authorized, false);
});

// -------------------------------------------------------------
// 8. PERSISTENCE & USER MANAGEMENT IMMUTABILITY TESTS
// -------------------------------------------------------------
test('E2E RBAC - User Management: Provisioned users persist permanently without reset', async () => {
  const testEmail1 = 'colleague.one@noventiq.com';
  const testEmail2 = 'colleague.two@noventiq.com';

  // Super Admin adds two colleagues
  const res1 = await apiRequest('POST', '/api/users', 'sarwen.kumar@noventiq.com', {
    email: testEmail1,
    fullName: 'Colleague One',
    role: 'AccountManager',
    assignedTeam: 'Eddie'
  });
  assert.equal(res1.status, 201);

  const res2 = await apiRequest('POST', '/api/users', 'sarwen.kumar@noventiq.com', {
    email: testEmail2,
    fullName: 'Colleague Two',
    role: 'TeamLeader',
    assignedTeam: 'Lily'
  });
  assert.equal(res2.status, 201);

  // Verify both colleagues are returned in /api/users
  const usersListRes = await apiRequest('GET', '/api/users', 'sarwen.kumar@noventiq.com');
  assert.equal(usersListRes.status, 200);
  const userEmails = usersListRes.data.users.map(u => u.email.toLowerCase());
  assert.ok(userEmails.includes(testEmail1));
  assert.ok(userEmails.includes(testEmail2));
  assert.ok(userEmails.includes('sarwen.kumar@noventiq.com'));
});

test('E2E RBAC - User Management: Inline fullName edit and deactivated user re-provisioning with same email', async () => {
  const email = 'nigel.test@noventiq.com';

  // 1. Provision user with wrong fullName
  const createRes = await apiRequest('POST', '/api/users', 'sarwen.kumar@noventiq.com', {
    email,
    fullName: 'Nigel Wrong',
    role: 'SolutionSales',
    assignedTeam: null
  });
  assert.equal(createRes.status, 201);
  const userId = createRes.data.user.id;

  // 2. Active user cannot be duplicated via POST /api/users
  const dupRes = await apiRequest('POST', '/api/users', 'sarwen.kumar@noventiq.com', {
    email,
    fullName: 'Nigel Duplicate',
    role: 'SolutionSales'
  });
  assert.equal(dupRes.status, 400);
  assert.match(dupRes.data.error, /already exists/i);

  // 3. Inline edit of fullName via PUT /api/users/:id works, and blank fullName is rejected
  const blankRes = await apiRequest('PUT', `/api/users/${userId}`, 'sarwen.kumar@noventiq.com', {
    fullName: '   '
  });
  assert.equal(blankRes.status, 400);

  const renameRes = await apiRequest('PUT', `/api/users/${userId}`, 'sarwen.kumar@noventiq.com', {
    fullName: 'Nigel Ng Corrected'
  });
  assert.equal(renameRes.status, 200);
  assert.equal(renameRes.data.user.fullName, 'Nigel Ng Corrected');

  // 4. Deactivate user, then re-provision with same email & new fullName -> reactivates & updates cleanly
  const deactRes = await apiRequest('PUT', `/api/users/${userId}`, 'sarwen.kumar@noventiq.com', {
    isActive: 0
  });
  assert.equal(deactRes.status, 200);
  assert.equal(deactRes.data.user.isActive, 0);

  const reprovRes = await apiRequest('POST', '/api/users', 'sarwen.kumar@noventiq.com', {
    email,
    fullName: 'Jia Jiun Ng',
    role: 'SolutionSales',
    assignedTeam: 'Eddie'
  });
  assert.equal(reprovRes.status, 201);
  assert.equal(reprovRes.data.user.id, userId);
  assert.equal(reprovRes.data.user.fullName, 'Jia Jiun Ng');
  assert.equal(reprovRes.data.user.isActive, 1);
  assert.equal(reprovRes.data.user.assignedTeam, 'Eddie');
});

test('E2E RBAC - Auth middleware awaits ensureSqlSynced before /api/auth/me cold-start check', () => {
  const fs = require('fs');
  const path = require('path');
  const serverJs = fs.readFileSync(path.join(__dirname, '../../src/server/index.js'), 'utf8');
  const authBlock = serverJs.slice(
    serverJs.indexOf('// Middleware to attach current user'),
    serverJs.indexOf('// Serve Static Frontend Assets')
  );
  assert.ok(/await\s+ensureSqlSynced\s*\(\s*\)/.test(authBlock), 'Auth middleware must await ensureSqlSynced() before db.getUserByEmail()');
});
