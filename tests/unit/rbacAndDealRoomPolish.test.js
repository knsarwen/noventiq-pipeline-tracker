process.env.NODE_ENV = 'test';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const http = require('http');

const app = require('../../src/server/index');
const db = require('../../src/server/config/db');
const adapter = require('../../src/server/dealroom-kit/adapters/pipelineAdapter');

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

test('RBAC ?view=all Isolation, Deal Room Mention Scoping, Note->Remark Sync, FY27 Default & Column Popover', async () => {
  const server = app.listen(0);
  try {
    // 1. Seed deals for 2 different AMs on 2 different teams
    db.ingestPipelineRecords([
      {
        'Opportunity ID': 'APAC-88101',
        'Customer (Account)': 'Syafiq Customer',
        'Opportunity Name': 'Syafiq Deal',
        'Commitment Level': 'Committed',
        'Status': 'Open',
        'Sales Team': 'Eddie',
        'Opportunity owner': 'Muhammad Syafiq Mahadzir',
        'Invoice Amount': 50000,
        'Gross Profit': 10000,
        'Created on': '2026-10-10'
      },
      {
        'Opportunity ID': 'APAC-88102',
        'Customer (Account)': 'Zulia Customer',
        'Opportunity Name': 'Zulia Deal',
        'Commitment Level': 'Upside',
        'Status': 'Open',
        'Sales Team': 'Lily',
        'Opportunity owner': 'Zulia Zulkifli',
        'Invoice Amount': 80000,
        'Gross Profit': 12000,
        'Created on': '2026-10-12'
      }
    ], { email: 'sarwen.kumar@noventiq.com', role: 'SuperAdmin' });

    // Ensure test users exist in DB
    db.createUser({ email: 'syafiq@noventiq.com', fullName: 'Muhammad Syafiq Mahadzir', role: 'AccountManager', assignedTeam: 'Eddie' }, 'sarwen.kumar@noventiq.com');
    db.createUser({ email: 'eddie@noventiq.com', fullName: 'Eddie', role: 'TeamLeader', assignedTeam: 'Eddie' }, 'sarwen.kumar@noventiq.com');

    // 2. ?view=all MUST NOT leak other AMs' or teams' deals to AccountManager or TeamLeader
    const amPipe = await requestJson(server, 'GET', '/api/pipeline/deals?view=all', undefined, { 'x-user-email': 'syafiq@noventiq.com' });
    assert.strictEqual(amPipe.status, 200);
    assert.ok(amPipe.json.data.every(d => String(d.am || '').toLowerCase() === 'muhammad syafiq mahadzir'), 'AM ?view=all only returns own deals');

    const tlPipe = await requestJson(server, 'GET', '/api/pipeline/deals?view=all', undefined, { 'x-user-email': 'eddie@noventiq.com' });
    assert.strictEqual(tlPipe.status, 200);
    assert.ok(tlPipe.json.data.every(d => String(d.team || '').toLowerCase() === 'eddie'), 'TeamLeader ?view=all only returns own team deals');

    // 3. Deal Room non-tagged note (no '@') auto-syncs to Add Follow-up / Remark
    const postRes = await requestJson(server, 'POST', '/api/dealroom/APAC-88101/comments', {
      commentText: 'Customer confirmed PO timeline for next week.',
      accountName: 'Syafiq Customer',
      entityId: 'APAC-88101'
    }, { 'x-user-email': 'syafiq@noventiq.com' });
    assert.strictEqual(postRes.status, 200, `Expected 200, got ${postRes.status}: ${JSON.stringify(postRes.json)}`);
    assert.ok(Array.isArray(postRes.json.remarkSyncedIds) && postRes.json.remarkSyncedIds.includes('APAC-88101'), 'Non-tagged note synced to deal remark');
    const updatedDeal = db.getAllPipelineDeals().find(d => d.oppId === 'APAC-88101');
    assert.strictEqual(updatedDeal.remarks, 'Customer confirmed PO timeline for next week.');

    // 4. isMentionGlobalRole strictly allows SuperAdmin, CoAdmin, GM/Management (not Viewer or Finance)
    assert.strictEqual(adapter.isMentionGlobalRole('SuperAdmin'), true);
    assert.strictEqual(adapter.isMentionGlobalRole('CoAdmin'), true);
    assert.strictEqual(adapter.isMentionGlobalRole('Management'), true);
    assert.strictEqual(adapter.isMentionGlobalRole('Viewer'), false);
    assert.strictEqual(adapter.isMentionGlobalRole('Finance'), false);

    // 5. Frontend HTML & DealRoom widget checks
    const html = fs.readFileSync(path.join(__dirname, '../../src/client/index.html'), 'utf8');
    assert.ok(!html.includes('id="pipeline-upload-zone" class="upload-zone"\n          style="background:#ffffff; border:1px solid #e2e8f0; border-radius:8px; padding:18px 24px; margin-bottom:16px; display:flex !important;'), 'pipeline-upload-zone defaults to display:none before syncRoleUI');
    assert.ok(html.includes("const isDefaultChecked = hasFY27 ? (fy === 'FY27') : true;"), 'Fiscal Quarter defaults to FY27 only');
    assert.ok(html.includes('window.__getScopedDataForExcelCol(tracker, colKey)'), 'Column filter popover respects active Universal Filters and excludes self column');
    assert.ok(html.includes('const tieBreakNumeric = (a, b) => {'), 'sortDataset uses deterministic numeric tie-breaker for secondary Revenue/GP sorting');
    assert.ok(html.includes("onchange=\"updateCell('pipeline', '${item.id}', 'solutionSales', this.value)\"") && html.includes("['SolutionSales', 'SolutionSalesLead', 'SolutionSalesManager'].includes(u.role)"), 'Solution Sales column uses directory-backed dropdown selector');
    assert.ok(html.includes('id="chk-prune-missing-pipeline" checked'), 'Remove deals missing from file defaults to checked for full Management Report uploads');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
