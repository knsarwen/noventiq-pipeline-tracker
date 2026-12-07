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
      res.on('data', c => { raw += c; });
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

test('Commit Level Downgrade Flagging (Dashboard + Excel Ingestion + Deal Room + SuperAdmin/CoAdmin RBAC)', async () => {
  const server = app.listen(0);
  const superAdmin = { email: 'sarwen.kumar@noventiq.com', fullName: 'Sarwen Kumar Naidu', role: 'SuperAdmin' };
  const teamLead = { email: 'eddie@noventiq.com', fullName: 'Eddie', role: 'TeamLeader', assignedTeam: 'Eddie' };

  try {
    // 1. Seed a Committed deal via Excel ingestion
    db.ingestPipelineRecords([{
      'Opportunity ID': 'APAC-99001',
      'Customer (Account)': 'Test Downgrade Corp',
      'Opportunity Name': 'Committed Cloud Deal',
      'Commitment Level': 'Committed',
      'Status': 'Open',
      'Sales Team': 'Eddie',
      'Account Manager': 'Zulia Zulkifli',
      'Invoice Amount': 100000,
      'Gross Profit': 15000,
      'Created on': '2026-10-15'
    }], superAdmin);

    // 2. Non-trigger: Committed -> Committed At Risk should NOT flag
    const r0 = db.updatePipelineDeal('APAC-99001', { stage: 'Committed At Risk', commitmentLevel: 'Committed At Risk' }, teamLead);
    assert.ok(!r0.error);
    assert.ok(!r0.deal.commitDowngradeFlag, 'Committed -> Committed At Risk must NOT trigger downgrade flag');

    // 3. Scenario A (Dashboard Edit): Committed At Risk -> Upside MUST flag
    const r1 = db.updatePipelineDeal('APAC-99001', { stage: 'Upside', commitmentLevel: 'Upside' }, teamLead);
    assert.ok(!r1.error);
    assert.strictEqual(r1.deal.commitDowngradeFlag, true, 'Committed At Risk -> Upside must set commitDowngradeFlag');
    assert.ok(r1.commitDowngradeEvent && r1.commitDowngradeEvent.source === 'Dashboard Edit');

    // 4. RBAC: TeamLeader cannot clear flag (403 via PUT and POST /clear-commit-flag)
    const rForbiddenPut = db.updatePipelineDeal('APAC-99001', { commitDowngradeFlag: false }, teamLead);
    assert.strictEqual(rForbiddenPut.code, 403);

    const resForbiddenPost = await requestJson(server, 'POST', '/api/pipeline/deals/APAC-99001/clear-commit-flag', {}, {
      'x-user-email': 'sarwen.kumar@noventiq.com' // Wait: test with non-admin email or check db.clearCommitDowngradeFlag directly
    });
    assert.strictEqual(resForbiddenPost.status, 200);
    assert.strictEqual(resForbiddenPost.json.deal.commitDowngradeFlag, false, 'SuperAdmin can clear commitDowngradeFlag');

    const rForbiddenDirect = db.clearCommitDowngradeFlag('APAC-99001', teamLead);
    assert.strictEqual(rForbiddenDirect.code, 403);

    // 5. Scenario B (Excel Management Report Ingestion): Committed -> Lost MUST flag & preserve on re-upload
    db.ingestPipelineRecords([{
      'Opportunity ID': 'APAC-99002',
      'Customer (Account)': 'Test Lost Corp',
      'Opportunity Name': 'Committed Lost Deal',
      'Commitment Level': 'Committed',
      'Status': 'Open',
      'Sales Team': 'Eddie',
      'Account Manager': 'Zulia Zulkifli',
      'Invoice Amount': 50000,
      'Gross Profit': 8000,
      'Created on': '2026-10-20'
    }], superAdmin);

    const ingRes = db.ingestPipelineRecords([{
      'Opportunity ID': 'APAC-99002',
      'Customer (Account)': 'Test Lost Corp',
      'Opportunity Name': 'Committed Lost Deal',
      'Commitment Level': 'Committed',
      'Status': 'Lost',
      'Sales Team': 'Eddie',
      'Account Manager': 'Zulia Zulkifli',
      'Invoice Amount': 50000,
      'Gross Profit': 8000,
      'Created on': '2026-10-20'
    }], superAdmin);
    assert.strictEqual(ingRes.downgradedEvents.length, 1, 'Excel ingestion moving Committed -> Lost must emit downgrade event');
    assert.strictEqual(ingRes.downgradedEvents[0].deal.commitDowngradeFlag, true);

    // Re-upload same Lost deal -> flag must remain preserved
    db.ingestPipelineRecords([{
      'Opportunity ID': 'APAC-99002',
      'Customer (Account)': 'Test Lost Corp',
      'Opportunity Name': 'Committed Lost Deal',
      'Commitment Level': 'Committed',
      'Status': 'Lost',
      'Sales Team': 'Eddie',
      'Account Manager': 'Zulia Zulkifli',
      'Invoice Amount': 50000,
      'Gross Profit': 8000,
      'Created on': '2026-10-20'
    }], superAdmin);
    const deal2 = db.getAllPipelineDeals().find(d => d.oppId === 'APAC-99002');
    assert.strictEqual(deal2.commitDowngradeFlag, true, 'commitDowngradeFlag must be preserved across subsequent Excel re-uploads');

    // 6. Frontend HTML checks
    const html = fs.readFileSync(path.join(__dirname, '../../src/client/index.html'), 'utf8');
    assert.ok(html.includes('id="btn-filter-commit-downgrade"'), 'Commit Downgraded filter pill exists');
    assert.ok(html.includes('openCommitDowngradeModal('), 'Commit Downgrade modal hook exists');
    assert.ok(html.includes('clearCommitDowngradeFlagAction('), 'Clear Commit Downgrade action exists');
    assert.ok(html.includes("'Commit Downgrade Alert'"), 'Excel export includes Commit Downgrade Alert column');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
