process.env.NODE_ENV = 'test';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const app = require('../../src/server/index');
const db = require('../../src/server/config/db');

let server;
let baseUrl;

test.before(async () => {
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

test('Forecast Targets - Configuration & RBAC Enforcement', async () => {
  const superAdmin = { id: 'usr-001', email: 'admin@noventiq.com', role: 'SuperAdmin' };
  const coAdmin = { id: 'usr-002', email: 'coadmin@noventiq.com', role: 'CoAdmin' };
  const viewer = { id: 'usr-008', email: 'viewer@noventiq.com', role: 'Viewer' };

  // 1. Initial targets
  const initial = db.getTargets();
  assert.ok(initial.revTarget !== undefined);
  assert.ok(initial.gpTarget !== undefined);
  assert.ok(initial.qTargets !== undefined);

  // 2. Viewer cannot update targets directly in DB
  const viewerRes = db.updateTargets({ revTarget: 80000000, gpTarget: 6000000 }, viewer);
  assert.equal(viewerRes.code, 403);
  assert.ok(viewerRes.error.includes('Forbidden') || viewerRes.error.includes('Access Denied'));

  // 3. SuperAdmin can update targets
  const updateRes = db.updateTargets({
    revTarget: 85000000,
    gpTarget: 7000000,
    qTargets: { Q1: 1500000, Q2: 1800000, Q3: 1800000, Q4: 1900000 }
  }, superAdmin);
  assert.equal(updateRes.success, true);
  assert.equal(updateRes.targets.revTarget, 85000000);
  assert.equal(updateRes.targets.gpTarget, 7000000);
  assert.equal(updateRes.targets.qTargets.Q1, 1500000);

  // 3b. Verify setting targets to 0 works strictly without falling back to defaults
  const zeroUpdateRes = db.updateTargets({
    revTarget: 0,
    gpTarget: 0,
    qTargets: { Q1: 0, Q2: 0, Q3: 0, Q4: 0 }
  }, superAdmin);
  assert.equal(zeroUpdateRes.success, true);
  assert.equal(zeroUpdateRes.targets.revTarget, 0);
  assert.equal(zeroUpdateRes.targets.gpTarget, 0);
  assert.equal(zeroUpdateRes.targets.qTargets.Q1, 0);

  // 4. Verification via GET API (Confirms targets are 0)
  const getRes = await fetch(`${baseUrl}/api/system/targets`);
  assert.equal(getRes.status, 200);
  const getData = await getRes.json();
  assert.equal(getData.targets.revTarget, 0);
  assert.equal(getData.targets.gpTarget, 0);

  // 5. Verification via POST API as Super Admin
  await fetch(`${baseUrl}/api/auth/switch-persona`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ emailOrId: 'admin@noventiq.com' })
  });

  const postRes = await fetch(`${baseUrl}/api/system/targets`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      revTarget: 90000000,
      gpTarget: 7500000,
      qTargets: { Q1: 1600000, Q2: 1900000, Q3: 1900000, Q4: 2100000 }
    })
  });
  assert.equal(postRes.status, 200);
  const postData = await postRes.json();
  assert.equal(postData.targets.revTarget, 90000000);

  // 6. Verification via POST API as Viewer (Should be blocked 403)
  await fetch(`${baseUrl}/api/auth/switch-persona`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ emailOrId: 'viewer@noventiq.com' })
  });

  const blockedRes = await fetch(`${baseUrl}/api/system/targets`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ revTarget: 100000000, gpTarget: 9000000 })
  });
  assert.equal(blockedRes.status, 403);

  // Reset to clean test state
  await fetch(`${baseUrl}/api/auth/switch-persona`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ emailOrId: 'admin@noventiq.com' })
  });

  db.updateTargets({
    revTarget: 0,
    gpTarget: 0,
    qTargets: { Q1: 0, Q2: 0, Q3: 0, Q4: 0 }
  }, superAdmin);
});
