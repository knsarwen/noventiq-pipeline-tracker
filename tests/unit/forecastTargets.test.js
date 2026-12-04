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
  assert.ok(initial.amTargets !== undefined, 'amTargets dictionary should exist in initial targets');
  assert.equal(initial.amTargets['Zulia Zulkifli'], 670000, 'Zulia Zulkifli GP target should match FY27 KPI baseline ($670K)');
  assert.equal(initial.amTargets['Sharul Sofian Sharom'], 1550000, 'Sharul Sofian Sharom GP target should match baseline ($1.55M)');
  assert.equal(initial.amTargets['Amirul Yaman'], 1050000, 'Amirul Yaman GP target should match baseline ($1.05M)');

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

  // 7. Verification of updating individual AM targets via POST API as Super Admin
  await fetch(`${baseUrl}/api/auth/switch-persona`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ emailOrId: 'admin@noventiq.com' })
  });

  const amPostRes = await fetch(`${baseUrl}/api/system/targets`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      revTarget: 90000000,
      gpTarget: 7500000,
      amTargets: {
        'Zulia Zulkifli': 750000,
        'Sharul Sofian Sharom': 1600000
      }
    })
  });
  assert.equal(amPostRes.status, 200);
  const amPostData = await amPostRes.json();
  assert.equal(amPostData.targets.amTargets['Zulia Zulkifli'], 750000);
  assert.equal(amPostData.targets.amTargets['Sharul Sofian Sharom'], 1600000);

  // 8. Verification that frontend index.html includes AM target controls and logic
  const fs = require('node:fs');
  const path = require('node:path');
  const indexHtml = fs.readFileSync(path.join(__dirname, '../../src/client/index.html'), 'utf-8');
  assert.ok(indexHtml.replace(/\s+/g, ' ').includes('Individual Account Manager KPIs ($)'), 'HTML should have AM KPI section header');
  assert.ok(indexHtml.includes('switchKpiTab'), 'HTML should define switchKpiTab function');
  assert.ok(indexHtml.includes('getAMTargetGP'), 'HTML should define getAMTargetGP function');
  assert.ok(indexHtml.includes('getAMQuotaProfile'), 'HTML should define getAMQuotaProfile function');
  assert.ok(indexHtml.includes('getTeamQuotaProfile'), 'HTML should define getTeamQuotaProfile function');
  assert.ok(indexHtml.includes('target-input-am-zulia'), 'HTML should have input for Zulia Zulkifli');
  assert.ok(indexHtml.includes('btn-kpi-tab-edwin'), 'HTML should have Edwin tab');
  assert.ok(indexHtml.includes('btn-kpi-tab-lily'), 'HTML should have Lily tab');
  assert.ok(indexHtml.includes('btn-kpi-tab-eddie'), 'HTML should have Eddie tab');

  // 9. Verification of Amirul Yaman December Quota ($151,069) and Q3 Quota ($292,810)
  const amProfiles = db.getTargets().amQuotaProfiles;
  assert.ok(amProfiles && amProfiles['Amirul Yaman'], 'Amirul Yaman quota profile must exist');
  assert.equal(amProfiles['Amirul Yaman'].monthly['2026-12'], 151069, 'Amirul Yaman Dec 2026 monthly GP quota must equal $151,069');
  assert.equal(amProfiles['Amirul Yaman'].quarterly['Q3'], 292810, 'Amirul Yaman Q3 GP quota must equal $292,810');

  // 10. Verification of Commitment Level Sequence in Weighted Pipeline (Committed, At Risk, Upside, Uncommitted)
  const upsideIdx = indexHtml.indexOf("{ name: 'Upside'");
  const uncommittedIdx = indexHtml.indexOf("{ name: 'Uncommitted'");
  assert.ok(upsideIdx > 0 && uncommittedIdx > 0, 'Both Upside and Uncommitted must be in weighted rows');
  assert.ok(upsideIdx < uncommittedIdx, 'Upside (40%) must appear before Uncommitted (10%) in weighted table rows');

  // 11. Verification of Actual_FY27.xlsx Scoped Actuals Ingestion & Chart Integration
  assert.ok(indexHtml.includes('id="file-upload-actuals"'), 'HTML should include Actuals Excel upload input');
  assert.ok(indexHtml.includes('id="actuals-scope-select"'), 'HTML should include Country/Team/AM actuals scope selector');
  assert.ok(indexHtml.includes('actualMarginMonthlyByAM') && indexHtml.includes('actualMarginQuarterlyByTeam'), 'HTML chart should read scoped Team & AM actuals');

  const XLSX = require('xlsx');
  const actualsWbPath = path.join(__dirname, '../../Actual_FY27.xlsx');
  if (fs.existsSync(actualsWbPath)) {
    const wb = XLSX.readFile(actualsWbPath);
    const sheets = {};
    ['MY_Edwin', 'MY_Sales_Lily', 'MY_Sales_Eddie'].forEach(n => {
      if (wb.Sheets[n]) sheets[n] = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1 });
    });

    // Viewer blocked (403)
    const viewerActualRes = await fetch(`${baseUrl}/api/targets/upload-actuals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-user-email': 'viewer@noventiq.com' },
      body: JSON.stringify({ sheets })
    });
    assert.equal(viewerActualRes.status, 403, 'Viewer must be blocked from uploading Actuals');

    // Admin allowed (200)
    const adminActualRes = await fetch(`${baseUrl}/api/targets/upload-actuals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-user-email': 'admin@noventiq.com' },
      body: JSON.stringify({ sheets })
    });
    assert.equal(adminActualRes.status, 200, 'Super Admin can upload Actuals workbook');
    const actualData = await adminActualRes.json();
    assert.equal(actualData.summary.teamsProcessed, 3, 'All 3 team sheets processed');
    assert.equal(actualData.summary.amsProcessed, 13, 'All 13 AMs in Actual_FY27.xlsx processed');
    assert.ok(actualData.targets.actualMarginQuarterlyByAM['Lee Will'] && actualData.targets.actualMarginQuarterlyByAM['Lee Will'].Q1 > 348000, 'Alias Lee Will Liam -> Lee Will resolved with Q1 Actuals');
    assert.ok(actualData.targets.actualMarginQuarterlyByTeam['Edwin'] && actualData.targets.actualMarginQuarterlyByTeam['Edwin'].Q2 > 1178000, 'Team Edwin Q2 Actuals populated');
  }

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
