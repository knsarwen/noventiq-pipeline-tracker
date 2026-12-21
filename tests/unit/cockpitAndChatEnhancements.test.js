process.env.NODE_ENV = 'test';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const db = require('../../src/server/config/db');
const app = require('../../src/server/index');

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function reqJson(baseUrl, pathUrl, method = 'GET', userEmail = 'sarwen.kumar@noventiq.com', body = null) {
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json', 'x-user-email': userEmail }
  };
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(`${baseUrl}${pathUrl}`, opts);
  const data = await res.json();
  return { status: res.status, data };
}

test('Cockpit Specific KPI Status column, Actual Revenue KPI & RBAC, Downgrade Chat History, and Latest Chat Sort', async (t) => {
  const rootDir = path.join(__dirname, '..', '..');
  const cockpitJs = fs.readFileSync(path.join(rootDir, 'src', 'client', 'js', 'executive-cockpit.js'), 'utf8');
  const indexHtml = fs.readFileSync(path.join(rootDir, 'src', 'client', 'index.html'), 'utf8');
  const targetsExcelJs = fs.readFileSync(path.join(rootDir, 'src', 'client', 'js', 'targets-excel.js'), 'utf8');
  const widgetJs = fs.readFileSync(path.join(rootDir, 'src', 'client', 'js', 'dealroom-widget.js'), 'utf8');

  await t.test('1. Specific KPI & Things To Check tables include Status column after # and highlight Won deals', () => {
    assert.ok(cockpitJs.includes("sortHeaderHtml(tblKey, 'status', 'Status', 'left')"), 'Specific KPI tables must have sortable Status header');
    assert.ok(cockpitJs.includes('function renderStatusBadge(deal)'), 'renderStatusBadge helper must exist');
    assert.ok(cockpitJs.includes('function canEditSpecificStatus()') && cockpitJs.includes("typeof currentUser !== 'undefined'") && cockpitJs.includes('handleSpecificStatusChange'), 'SuperAdmin/CoAdmin inline status editor must resolve currentUser and handle changes');
    assert.ok(indexHtml.includes('window.updateCell = updateCell'), 'window.updateCell must be exposed for inline status updates');
    assert.ok(cockpitJs.includes('#dcfce7') && cockpitJs.includes("low.includes('won')"), 'Won status must be highlighted with green pill badge');
    assert.ok(cockpitJs.includes('[10, 20, 30, 40, 50]'), 'Overall Number Show Rows must support Top 10, 20, 30, 40, 50');
    assert.ok(indexHtml.includes("String(item.oppId || item.id || '').toLowerCase().includes(search)"), 'Top search bar must match displayed oppId accurately');
    assert.ok(indexHtml.includes("waterfall-quarter-select').value : 'all'") && indexHtml.includes('Boolean(d.deferredFlag)'), 'Waterfall must default to all quarters and read deferredFlag for Deferred (-)');
    const azureSqlJs = fs.readFileSync(path.join(rootDir, 'src', 'server', 'config', 'azureSql.js'), 'utf8');
    assert.ok(azureSqlJs.includes('__sysMeta') && azureSqlJs.includes('meta.customerType') && azureSqlJs.includes('meta.projectManager'), 'azureSql.js must persist and hydrate customerType, projectManager, and deferredFlag via __sysMeta');
    assert.ok(cockpitJs.includes('colspan="11"') && cockpitJs.includes('colspan="12"'), 'Empty-state colspans must match updated column counts');
  });

  await t.test('2. Executive Overview has Actual Revenue card, Actual + Forecast subtitles, and Actuals Modal metric toggle', () => {
    assert.ok(indexHtml.includes('id="kpi-actual-rev"'), 'Actual Revenue KPI card must exist in index.html');
    assert.ok(indexHtml.includes("openActualsModal('rev')"), 'Actual Revenue card must open Actuals modal on rev metric');
    assert.ok(indexHtml.includes('id="actuals-metric-select"'), 'Actuals modal must have GP vs Revenue metric selector');
    assert.ok(!indexHtml.includes('Country Budget vs Actual Pipeline'), 'Old Revenue Performance subtitle must be replaced');
    assert.ok(!indexHtml.includes('Quota vs Actual + Forecast GP'), 'Old Margin Performance subtitle must be replaced');
    assert.ok(indexHtml.includes('isAllStagesSelected') && indexHtml.includes("commitmentLevel || d.stage || '').trim().toLowerCase() === 'committed'"), 'Default Forecast KPIs must filter strictly to Committed only');
    assert.ok(indexHtml.includes('function isFutureFy27Month') || indexHtml.includes('const isFutureFy27Month ='), 'Forecast KPIs must strictly require non-blank future FY27 Est. Inv. Date');
    assert.ok(indexHtml.includes('window._lastForecastRevDeals') && indexHtml.includes('window._lastForecastGpDeals'), 'showKPIModal must drill down into exact Forecast KPI deal lists');
    assert.ok(indexHtml.includes('function getExcelColVal(i, colKey)') && indexHtml.includes("'invoiceAmount'") && indexHtml.includes("colKey === 'solutionSales'"), 'getExcelColVal must support invoiceAmount/revenue and solutionSales/ss');
    assert.ok(indexHtml.includes("numCols = ['revenue', 'invoiceAmount', 'profit', 'cost', 'seats', 'marginPct']"), 'sortDataset must sort invoiceAmount numerically');
    assert.ok(widgetJs.includes('if (!scopeByRow)') && widgetJs.includes('!used.has(i) && lt === t'), 'dealroom-widget.js must preserve row-level SS/PM scoping and enforce strict 1-to-1 exact token matching');
    assert.ok(targetsExcelJs.includes("'Monthly_Actual_Revenue'"), 'targets-excel.js must support Monthly_Actual_Revenue sheet');
  });

  await t.test('3. db.js persists actualRevenue* and enforces RBAC scoping in getScopedTargets', () => {
    const admin = { email: 'sarwen.kumar@noventiq.com', role: 'SuperAdmin', fullName: 'Sarwen Kumar Naidu' };
    db.purgeAllData(admin);
    db.createUser({ email: 'eddie.tl@noventiq.com', fullName: 'Eddie Leader', role: 'TeamLeader', assignedTeam: 'Eddie', isActive: 1 }, admin);
    db.createUser({ email: 'yvonne.am@noventiq.com', fullName: 'Lee Yvonne', role: 'AccountManager', assignedTeam: 'Lily', isActive: 1 }, admin);
    db.createUser({ email: 'hong.ss@noventiq.com', fullName: 'Hong Zhancheng', role: 'SolutionSales', assignedTeam: '', isActive: 1 }, admin);

    const up = db.updateTargets({
      revTarget: 80000000,
      gpTarget: 8000000,
      actualRevenueMonthly: { '2026-04': 5000000, '2026-05': 4000000 },
      actualRevenueQuarterly: { Q1: 9000000, Q2: 0, Q3: 0, Q4: 0 },
      actualRevenueMonthlyByTeam: { Eddie: { '2026-04': 2000000 }, Lily: { '2026-04': 3000000 } },
      actualRevenueMonthlyByAM: { 'Lee Yvonne': { '2026-04': 1200000 }, 'Wai Lun Choong': { '2026-04': 800000 } }
    }, { email: 'sarwen.kumar@noventiq.com', role: 'SuperAdmin', fullName: 'Sarwen Kumar Naidu' });
    assert.ok(!up.error);

    const amScoped = db.getScopedTargets({ email: 'yvonne.am@noventiq.com', fullName: 'Lee Yvonne', role: 'AccountManager', assignedTeam: 'Lily' });
    assert.equal(amScoped.actualRevenueMonthly['2026-04'], undefined, 'AM must not see Country actual revenue');
    assert.equal(Object.keys(amScoped.actualRevenueMonthlyByTeam).length, 0, 'AM must not see Team actual revenue');
    assert.equal(amScoped.actualRevenueMonthlyByAM['Lee Yvonne']?.['2026-04'], 1200000, 'AM sees own actual revenue');
    assert.equal(amScoped.actualRevenueMonthlyByAM['Wai Lun Choong'], undefined, 'AM must not see other AM actual revenue');

    const tlScoped = db.getScopedTargets({ email: 'eddie.tl@noventiq.com', fullName: 'Eddie Leader', role: 'TeamLeader', assignedTeam: 'Eddie' });
    assert.equal(tlScoped.actualRevenueMonthlyByTeam['Eddie']?.['2026-04'], 2000000, 'TeamLeader sees own team actual revenue');
    assert.equal(tlScoped.actualRevenueMonthlyByTeam['Lily'], undefined, 'TeamLeader must not see other team actual revenue');

    const ssScoped = db.getScopedTargets({ email: 'hong.ss@noventiq.com', fullName: 'Hong Zhancheng', role: 'SolutionSales', assignedTeam: '' });
    assert.equal(Object.keys(ssScoped.actualRevenueMonthlyByAM).length, 0, 'SolutionSales sees zero actual revenue');
  });

  await t.test('4. Deal Room synthesizes commitDowngradeLog into Chat History & sorts rooms by latest chat', async () => {
    db.purgeAllData({ email: 'sarwen.kumar@noventiq.com', role: 'SuperAdmin' });
    db.ingestPipelineRecords([
      {
        'Opportunity ID': 'APAC-11451',
        'Customer (Account)': 'Cagamas Berhad',
        'Opportunity Name': 'Azure Managed Services Platinum',
        'Sales Team': 'Eddie',
        'AM': 'Wai Lun Choong',
        'Stage': 'Committed',
        'Status': 'In Progress',
        'Invoice amount, $': 100000,
        'Profit, $': 30000,
        'Est. Inv. Date': '2026-12-15'
      },
      {
        'Opportunity ID': 'APAC-99002',
        'Customer (Account)': 'Big Profit Corp',
        'Opportunity Name': 'Mega Deal Without Chat',
        'Sales Team': 'Lily',
        'AM': 'Lee Yvonne',
        'Stage': 'Committed',
        'Status': 'In Progress',
        'Invoice amount, $': 500000,
        'Profit, $': 250000,
        'Est. Inv. Date': '2026-12-20'
      }
    ], { email: 'sarwen.kumar@noventiq.com', role: 'SuperAdmin', fullName: 'Sarwen Kumar Naidu' });

    // Trigger a commit downgrade on the lower-profit deal APAC-11451 (which also logs to DealRoomComments)
    const allDeals = db.getAllPipelineDeals();
    const d1 = allDeals.find(d => d.oppId === 'APAC-11451');
    assert.ok(d1);
    db.updatePipelineDeal(d1.id, { stage: 'Upside', commitmentLevel: 'Upside' }, { email: 'sarwen.kumar@noventiq.com', role: 'SuperAdmin', fullName: 'Adlin Kamaruzaman' });

    // Also attach a direct historical commitDowngradeLog entry on APAC-99002? No, keep APAC-99002 without comments so APAC-11451 (with chat/downgrade) sorts first!
    // Wait: let's add a manual comment on APAC-11451 and verify both downgrade history & latest-chat sorting
    const { server, baseUrl } = await startServer();
    try {
      const postRes = await reqJson(baseUrl, '/api/dealroom/APAC-11451/comments', 'POST', 'sarwen.kumar@noventiq.com', {
        commentText: 'Tracking stage downgrade trend here',
        accountName: 'Cagamas Berhad'
      });
      assert.equal(postRes.status, 200);

      const commentsRes = await reqJson(baseUrl, '/api/dealroom/APAC-11451/comments', 'GET', 'sarwen.kumar@noventiq.com');
      assert.equal(commentsRes.status, 200);
      assert.ok(
        commentsRes.data.comments.some(c => String(c.commentText || '').includes('Commit Downgrade Alert') && String(c.commentText || '').includes('Committed') && String(c.commentText || '').includes('Upside')),
        'Chat History must include Commit Downgrade Alert trend entry'
      );

      const roomsRes = await reqJson(baseUrl, '/api/dealroom/rooms', 'GET', 'sarwen.kumar@noventiq.com');
      assert.equal(roomsRes.status, 200);
      assert.equal(roomsRes.data.rooms[0].oppId, 'APAC-11451', 'Room with latest chat must sort before higher-profit room without chat');
      assert.ok(roomsRes.data.rooms[0].lastCommentAt, 'Room must include lastCommentAt timestamp');
      assert.ok(roomsRes.data.rooms[0].lastHumanChatAt, 'Room must include lastHumanChatAt timestamp');
      assert.ok(widgetJs.includes('r.lastHumanChatAt'), 'dealroom-widget.js must display/use lastHumanChatAt for active human chats');

      const controllerJs = fs.readFileSync(path.join(__dirname, '../../src/server/dealroom-kit/controllers/dealRoomController.js'), 'utf8');
      assert.ok(controllerJs.includes('Customer / Company') && controllerJs.includes('Commitment Level'), 'Email body must include Customer / Company and Commitment Level');
      const getCommentsBlock = controllerJs.slice(
        controllerJs.indexOf('async function getDealRoomComments'),
        controllerJs.indexOf('async function addDealRoomComment')
      );
      assert.ok(!/await\s+syncInboundMailboxReplies\s*\(/.test(getCommentsBlock), 'getDealRoomComments must NOT block on await syncInboundMailboxReplies()');

      const adapterJs = fs.readFileSync(path.join(__dirname, '../../src/server/dealroom-kit/adapters/pipelineAdapter.js'), 'utf8');
      assert.ok(adapterJs.includes("CHARINDEX(N'[Pipeline Update]', commentText)"), 'getDealRoomCommentStats must use CHARINDEX instead of T-SQL LIKE character-class brackets');
      assert.ok(!adapterJs.includes("LIKE N'%[Pipeline Update]%'"), 'getDealRoomCommentStats must not use unescaped [Pipeline Update] inside T-SQL LIKE');

      const rMeta = db.getRefreshMeta();
      assert.ok(rMeta && rMeta.refreshedAt, 'getRefreshMeta must always provide a timestamp when deals exist');

      // Verify PUT /api/pipeline/deals/:id status change triggers needsCreatioSync + commitDowngradeFlag
      const d2 = db.getAllPipelineDeals().find(d => d.oppId === 'APAC-99002');
      const statusRes = await reqJson(baseUrl, `/api/pipeline/deals/${encodeURIComponent(d2.id)}`, 'PUT', 'sarwen.kumar@noventiq.com', { status: 'Lost' });
      assert.equal(statusRes.status, 200);
      assert.equal(statusRes.data.deal.needsCreatioSync, true, 'Status change must trigger Pending Creatio flag');
      assert.equal(statusRes.data.deal.commitDowngradeFlag, true, 'Committed -> Lost status change must trigger Commit Downgrade flag');

      // Verify pushing estInvDate to a future quarter sets deferredFlag for Waterfall Deferred (-)
      const deferRes = db.updatePipelineDeal(d1.id, { estInvDate: '2027-02-15' }, { email: 'sarwen.kumar@noventiq.com', role: 'SuperAdmin', fullName: 'Sarwen Kumar Naidu' });
      assert.equal(deferRes.deal.deferredFlag, true, 'Pushing Est. Inv. Date from Q3 to Q4 must set deferredFlag');
      assert.equal(deferRes.deal.deferredFromQuarter, 'Q3');
      assert.equal(deferRes.deal.deferredToQuarter, 'Q4');
    } finally {
      server.close();
    }
  });
});
