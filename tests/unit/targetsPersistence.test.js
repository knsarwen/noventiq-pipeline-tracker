process.env.NODE_ENV = 'test';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const http = require('http');

const app = require('../../src/server/index');
const db = require('../../src/server/config/db');

function requestJson(server, method, urlPath, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const payload = body !== undefined ? JSON.stringify(body) : null;
    const req = http.request({
      hostname: '127.0.0.1',
      port: addr.port,
      path: urlPath,
      method,
      headers: {
        ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}),
        ...headers
      }
    }, (res) => {
      let raw = '';
      res.on('data', chunk => { raw += chunk; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(raw); } catch (_) {}
        resolve({ status: res.statusCode, raw, json });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test('Targets & Actuals Persistence across /api/system/targets, /api/targets, and SQL Sync', async () => {
  const server = app.listen(0);
  const originalTargets = JSON.parse(JSON.stringify(db.getTargets()));

  try {
    // 1. Both /api/system/targets and /api/targets accept POST and return JSON
    const updatedPayload = {
      ...originalTargets,
      fiscalYear: 'FY27',
      revTarget: 80000000,
      gpTarget: 9000000,
      qTargets: { Q1: 2000000, Q2: 2200000, Q3: 2400000, Q4: 2400000 },
      teamTargets: {
        ...(originalTargets.teamTargets || {}),
        Eddie: { revTarget: 28000000, gpTarget: 3500000, qTargets: { Q1: 900000, Q2: 900000, Q3: 900000, Q4: 800000 } }
      },
      amTargets: { ...(originalTargets.amTargets || {}), 'Zulia Zulkifli': 1234567 },
      actualMarginMonthlyByTeam: { Eddie: { '2026-04': 250000 } },
      actualMarginQuarterlyByTeam: { Eddie: { Q1: 250000 } },
      actualMarginMonthlyByAM: { 'Zulia Zulkifli': { '2026-04': 110000 } },
      actualMarginQuarterlyByAM: { 'Zulia Zulkifli': { Q1: 110000 } }
    };

    const resPrimary = await requestJson(server, 'POST', '/api/system/targets', updatedPayload, {
      'x-user-email': 'sarwen.kumar@noventiq.com'
    });
    assert.strictEqual(resPrimary.status, 200);
    assert.ok(resPrimary.json && resPrimary.json.success, 'POST /api/system/targets returns JSON success');
    assert.strictEqual(resPrimary.json.targets.revTarget, 80000000);

    const aliasPayload = { ...updatedPayload, revTarget: 81000000 };
    const resAlias = await requestJson(server, 'POST', '/api/targets', aliasPayload, {
      'x-user-email': 'sarwen.kumar@noventiq.com'
    });
    assert.strictEqual(resAlias.status, 200);
    assert.ok(resAlias.json && resAlias.json.success, 'POST /api/targets alias returns JSON success');
    assert.strictEqual(resAlias.json.targets.revTarget, 81000000);

    // 2. GET endpoints reflect updated targets & scoped actuals
    const getRes = await requestJson(server, 'GET', '/api/system/targets');
    assert.strictEqual(getRes.status, 200);
    assert.strictEqual(getRes.json.targets.amTargets['Zulia Zulkifli'], 1234567);
    assert.strictEqual(getRes.json.targets.actualMarginMonthlyByTeam.Eddie['2026-04'], 250000);
    assert.strictEqual(getRes.json.targets.actualMarginMonthlyByAM['Zulia Zulkifli']['2026-04'], 110000);

    // 3. syncFromSqlData preserves all target & actual maps across simulated restarts
    db.syncFromSqlData({
      systemTargets: {
        revTarget: 82000000,
        actualMarginMonthlyByTeam: { Lily: { '2026-05': 300000 } },
        actualMarginQuarterlyByAM: { 'Effa Syedyusof': { Q1: 95000 } }
      }
    });
    const afterSync = db.getTargets();
    assert.strictEqual(afterSync.revTarget, 82000000);
    assert.strictEqual(afterSync.actualMarginMonthlyByTeam.Lily['2026-05'], 300000);
    assert.strictEqual(afterSync.actualMarginQuarterlyByAM['Effa Syedyusof'].Q1, 95000);
    assert.ok(afterSync.qTargets && afterSync.qTargets.Q1 !== undefined, 'qTargets preserved after SQL sync');

    // 4. Frontend HTML uses /api/system/targets and guards against HTML/non-OK responses
    const html = fs.readFileSync(path.join(__dirname, '../../src/client/index.html'), 'utf8');
    assert.ok(!html.includes("fetch('/api/targets'"), 'Frontend must not call unaliased /api/targets');
    assert.ok(html.includes("fetch('/api/system/targets'"), 'Frontend calls /api/system/targets');
    assert.ok(html.includes('id="btn-save-actuals"'), 'Tab 3 Save Actuals button has id');
    assert.ok(html.includes('Failed to save actuals:'), 'handleSaveActuals surfaces HTTP/DB errors instead of silent close');

    // 5. 3-level Fiscal Quarter -> Month tree, equal-split KPI scaling, and non-cumulative Actual Margin
    assert.ok(html.includes('QUARTER_MONTH_DEFS') && html.includes('class="fq-m-chk"'), 'Fiscal Quarter tree includes Month level (.fq-m-chk)');
    assert.ok(html.includes('fmSelected.length / 12'), 'Quota Revenue & Margin scale by equal split (N/12) when filtered');
    assert.ok(html.includes('No actuals recorded for selected period'), 'Actual Margin displays empty state when selected period has no actuals');
  } finally {
    db.updateTargets(originalTargets, { email: 'sarwen.kumar@noventiq.com', role: 'SuperAdmin' });
    await new Promise(resolve => server.close(resolve));
  }
});
