const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

process.env.NODE_ENV = 'test';
const app = require('../../src/server/index');
const db = require('../../src/server/config/db');
const adapter = require('../../src/server/dealroom-kit/adapters/pipelineAdapter');

let server;
let baseUrl;

test('Opportunity Deal Rooms & AI Copilot Integration Suite', async (t) => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  t.after(() => {
    if (server) server.close();
  });

  adapter._resetTestComments();
  const admin = { email: 'sarwen.kumar@noventiq.com', fullName: 'Sarwen Kumar Naidu', role: 'SuperAdmin' };

  // Seed multi-milestone APAC-88001 (Eddie / Amirul Yaman) + single APAC-88002 (Lily / Lee Yvonne)
  db.ingestPipelineRecords([
    { 'Id': 'g-88001-1', 'Line ID': 'S.APAC-88001-1', 'Opportunity ID': 'APAC-88001', 'Customer (Account)': 'Test Corp A', 'Opportunity name': 'Multi Milestone Test', 'Sales Team': 'Eddie', 'Opportunity owner': 'Amirul Yaman', 'Est. Inv. Date': '2026-09-30', 'Invoice amount, $': 10000, 'Profit, $': 5000 },
    { 'Id': 'g-88001-2', 'Line ID': 'S.APAC-88001-2', 'Opportunity ID': 'APAC-88001', 'Customer (Account)': 'Test Corp A', 'Opportunity name': 'Multi Milestone Test', 'Sales Team': 'Eddie', 'Opportunity owner': 'Amirul Yaman', 'Est. Inv. Date': '2026-12-29', 'Invoice amount, $': 20000, 'Profit, $': 10000 },
    { 'Id': 'g-88002-1', 'Line ID': 'S.APAC-88002-1', 'Opportunity ID': 'APAC-88002', 'Customer (Account)': 'Test Corp A', 'Opportunity name': 'Separate Opp Same Account', 'Sales Team': 'Lily', 'Opportunity owner': 'Lee Yvonne', 'Est. Inv. Date': '2026-10-15', 'Invoice amount, $': 50000, 'Profit, $': 25000 }
  ], admin);

  await t.test('1. Rooms are strictly Opportunity-ID-only (no company/team/AM rooms) and group multi-milestones', async () => {
    const res = await fetch(`${baseUrl}/api/dealroom/rooms`, {
      headers: { 'x-user-email': 'sarwen.kumar@noventiq.com' }
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.ok(Array.isArray(data.rooms) && data.rooms.length > 0);
    assert.ok(data.rooms.every(r => r.tier === 'opportunity'), 'All rooms must have tier === opportunity');
    assert.ok(!data.rooms.some(r => r.id.startsWith('acct-') || r.id.startsWith('team-room-') || r.id.startsWith('am-room-')), 'No company, team, or AM rooms');

    const opp88001 = data.rooms.find(r => r.oppId === 'APAC-88001');
    const opp88002 = data.rooms.find(r => r.oppId === 'APAC-88002');
    assert.ok(opp88001, 'APAC-88001 room exists');
    assert.ok(opp88002, 'APAC-88002 room exists even though it shares Test Corp A customer');
    assert.equal(opp88001.deals.length, 2, 'APAC-88001 groups both milestones into one Opportunity Deal Room');
    assert.equal(opp88001.totalRevenue, 30000);
    assert.equal(opp88001.totalProfit, 15000);
  });

  await t.test('2. Posting & reading comments works across milestone IDs under the same Opportunity ID', async () => {
    const postRes = await fetch(`${baseUrl}/api/dealroom/APAC-88001__APAC-88001-2/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-user-email': 'sarwen.kumar@noventiq.com' },
      body: JSON.stringify({ commentText: 'Checking milestone 2 delivery', accountName: 'Test Corp A' })
    });
    assert.equal(postRes.status, 200);
    const postData = await postRes.json();
    assert.equal(postData.comment.entityId, 'APAC-88001', 'Milestone ID normalizes to parent oppId APAC-88001');

    const getRes = await fetch(`${baseUrl}/api/dealroom/APAC-88001/comments`, {
      headers: { 'x-user-email': 'sarwen.kumar@noventiq.com' }
    });
    assert.equal(getRes.status, 200);
    const getData = await getRes.json();
    assert.ok(getData.comments.some(c => c.commentText.includes('Checking milestone 2 delivery')));
  });

  await t.test('3. RBAC: TeamLeader, AccountManager, and Read-Only Viewer enforcement', async () => {
    // Provision test users in db
    db.createUser({ email: 'eddie.tl.test@noventiq.com', fullName: 'Eddie Test TL', role: 'TeamLeader', assignedTeam: 'Eddie' }, admin);
    db.createUser({ email: 'amirul.am.test@noventiq.com', fullName: 'Amirul Yaman', role: 'AccountManager', assignedTeam: 'Eddie' }, admin);
    db.createUser({ email: 'viewer.test@noventiq.com', fullName: 'Viewer Test', role: 'Viewer', assignedTeam: null }, admin);

    // TeamLeader Eddie sees APAC-88001 (Eddie) but NOT APAC-88002 (Lily)
    const tlRes = await fetch(`${baseUrl}/api/dealroom/rooms`, {
      headers: { 'x-user-email': 'eddie.tl.test@noventiq.com' }
    });
    const tlData = await tlRes.json();
    assert.ok(tlData.rooms.some(r => r.oppId === 'APAC-88001'), 'TeamLeader sees own team room');
    assert.ok(!tlData.rooms.some(r => r.oppId === 'APAC-88002'), 'TeamLeader cannot see Lily team room');

    // AccountManager Amirul cannot access Lee Yvonne's APAC-88002
    const amDeny = await fetch(`${baseUrl}/api/dealroom/APAC-88002/comments`, {
      headers: { 'x-user-email': 'amirul.am.test@noventiq.com' }
    });
    assert.equal(amDeny.status, 403);

    // Viewer can read but CANNOT post or trigger AI Recap
    const vRead = await fetch(`${baseUrl}/api/dealroom/APAC-88001/comments`, {
      headers: { 'x-user-email': 'viewer.test@noventiq.com' }
    });
    assert.equal(vRead.status, 200);
    const vReadData = await vRead.json();
    assert.equal(vReadData.readOnly, true);

    const vPost = await fetch(`${baseUrl}/api/dealroom/APAC-88001/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-user-email': 'viewer.test@noventiq.com' },
      body: JSON.stringify({ commentText: 'Should be blocked' })
    });
    assert.equal(vPost.status, 403);
  });

  await t.test('4. Copilot endpoint validates input & enforces zero-trust auth', async () => {
    const unauth = await fetch(`${baseUrl}/api/copilot/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-user-email': 'stranger@noventiq.com' },
      body: JSON.stringify({ message: 'Hello' })
    });
    assert.equal(unauth.status, 403);

    const empty = await fetch(`${baseUrl}/api/copilot/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-user-email': 'sarwen.kumar@noventiq.com' },
      body: JSON.stringify({ message: '   ' })
    });
    assert.equal(empty.status, 400);
  });

  await t.test('5. Frontend index.html & widgets include Deal Room table button, side-panel drawer & Copilot', () => {
    const html = fs.readFileSync(path.join(__dirname, '../../src/client/index.html'), 'utf8');
    assert.ok(html.includes('/css/dealroom-copilot.css'), 'Includes dealroom-copilot.css');
    assert.ok(html.includes('/js/dealroom-widget.js'), 'Includes dealroom-widget.js');
    assert.ok(html.includes('/js/copilot-widget.js'), 'Includes copilot-widget.js');
    assert.ok(html.includes('id="main-nav-dealroom"'), 'Deal Rooms nav tab exists');
    assert.ok(html.includes("openDealRoomForRow('"), 'Data table rows include Deal Room side-panel button');
    assert.ok(html.includes('NoventiqCopilot.mountFloatingButton'), 'Copilot floating button is mounted');

    const widgetJs = fs.readFileSync(path.join(__dirname, '../../src/client/js/dealroom-widget.js'), 'utf8');
    assert.ok(!widgetJs.includes('MYR '), 'No MYR currency hardcoding in dealroom-widget.js');
    assert.ok(widgetJs.includes('ndr-drawer-mention-menu'), 'Side-panel drawer includes @Mention autocomplete');
    assert.ok(widgetJs.includes('ndr-drawer-recap'), 'Side-panel drawer includes AI Recap button');

    const copilotJs = fs.readFileSync(path.join(__dirname, '../../src/client/js/copilot-widget.js'), 'utf8');
    assert.ok(copilotJs.includes('ncp-thinking-msg') && copilotJs.includes('isThinking'), 'copilot-widget.js must show Thinking indicator while waiting');
  });

  await t.test('6. Copilot enforces gpt-4.1-mini, 10-role RBAC isolation, responseStats & 120% gap math', async () => {
    const dealRoomConfig = require('../../src/server/dealroom-kit/config/dealRoomConfig');
    assert.equal(dealRoomConfig.azureOpenAi.deploymentName, 'gpt-4.1-mini', 'Azure OpenAI deployment must be locked to gpt-4.1-mini');

    const { buildCopilotContext } = require('../../src/server/dealroom-kit/controllers/copilotController');
    const adapter = require('../../src/server/dealroom-kit/adapters/pipelineAdapter');
    db.purgeAllData(admin);
    adapter._resetTestComments();

    const effa = { email: 'effa.syedyusof@noventiq.com', fullName: 'Effa Syedyusof', role: 'AccountManager', assignedTeam: 'Eddie' };
    const yvonne = { email: 'yvonne.lee@noventiq.com', fullName: 'Yvonne Lee', role: 'AccountManager', assignedTeam: 'Lily' };
    const ss = { email: 'dany.mochtar@noventiq.com', fullName: 'Dany Mochtar', role: 'SolutionSales', assignedTeam: null };
    [effa, yvonne, ss].forEach(u => {
      if (!db.getUserByEmail(u.email)) db.createUser(u, admin);
    });

    db.updateTargets({
      revTarget: 1000000,
      gpTarget: 200000,
      teamTargets: { Eddie: { rev: 500000, gp: 100000 }, Lily: { rev: 500000, gp: 100000 } },
      amTargets: { 'Effa Syedyusof': { rev: 100000, gp: 20000 }, 'Yvonne Lee': { rev: 200000, gp: 40000 } }
    }, admin);

    db.ingestPipelineRecords([
      { 'Opportunity ID': 'APAC-C1', 'Customer (Account)': 'Cust E', 'Opportunity Name': 'Effa Deal', 'AM': 'Effa Syedyusof', 'Sales Team': 'Eddie', 'Solution Sales': 'Dany Mochtar', 'Commitment Level': 'Committed', 'Solution Family': 'Services', 'Payment nature': 'Recurring', 'Invoice amount, $': 80000, 'Profit, $': 20000, 'Est. Inv. Date': '2026-12-15' },
      { 'Opportunity ID': 'APAC-C2', 'Customer (Account)': 'Cust Y1', 'Opportunity Name': 'Yvonne Committed', 'AM': 'Yvonne Lee', 'Sales Team': 'Lily', 'Commitment Level': 'Committed', 'Solution Family': 'Software', 'Manufacturer': 'Microsoft', 'Invoice amount, $': 150000, 'Profit, $': 30000, 'Est. Inv. Date': '2026-12-15' },
      { 'Opportunity ID': 'APAC-C3', 'Customer (Account)': 'Cust Y2', 'Opportunity Name': 'Yvonne Upside', 'AM': 'Yvonne Lee', 'Sales Team': 'Lily', 'Commitment Level': 'Upside', 'Solution Family': 'Software', 'Manufacturer': 'Microsoft', 'Invoice amount, $': 100000, 'Profit, $': 20000, 'Est. Inv. Date': '2027-01-15' }
    ], admin);

    // Seed Deal Room comments with known 2-day (48h) gap for Effa's reply
    const t0 = new Date('2026-12-10T00:00:00.000Z').toISOString();
    const tSys = new Date('2026-12-11T00:00:00.000Z').toISOString();
    const t1 = new Date('2026-12-12T00:00:00.000Z').toISOString();
    adapter._resetTestComments();
    // Push directly via createDealRoomComment then adjust createdAt on test array
    await adapter.createDealRoomComment({ entityId: 'APAC-C1', accountName: 'Cust E', userEmail: 'sarwen.kumar@noventiq.com', userName: 'Sarwen', commentText: '@Effa Syedyusof update?' });
    await adapter.createDealRoomComment({ entityId: 'APAC-C1', accountName: 'Cust E', userEmail: 'sarwen.kumar@noventiq.com', userName: 'System', commentText: '📝 [Pipeline Update]\nStage: Committed' });
    await adapter.createDealRoomComment({ entityId: 'APAC-C1', accountName: 'Cust E', userEmail: effa.email, userName: effa.fullName, commentText: 'Customer confirmed PO' });
    const memComments = await adapter.getDealRoomComments(['APAC-C1']);
    memComments[0].createdAt = t0;
    memComments[1].createdAt = tSys;
    memComments[2].createdAt = t1;

    // 1. SuperAdmin sees responseStats (2.00 days for Effa), topMovableDealsByAm for Yvonne, and top5DealsByTeam
    const adminCtx = await buildCopilotContext({ email: 'sarwen.kumar@noventiq.com', fullName: 'Sarwen Kumar Naidu', role: 'SuperAdmin' });
    assert.equal(adminCtx.responseStats['Effa Syedyusof'].avgResponseDays, 2, 'Effa average response days must be 2.00');
    assert.equal(adminCtx.summary.byAm['Yvonne Lee'].gapTo120Rev, 90000, 'Yvonne 120% of 200k = 240k; minus 150k committed = 90k gap');
    assert.equal(adminCtx.topMovableDealsByAm['Yvonne Lee'][0].oppId, 'APAC-C3', 'Top movable deal for Yvonne must be APAC-C3');
    assert.ok(adminCtx.top5DealsByTeam['Eddie'] && adminCtx.top5DealsByTeam['Lily'], 'Global scope sees top 5 deals for both Eddie and Lily');

    // 2. AccountManager (Yvonne) CANNOT see Effa's deals, quotas, or responseStats
    const yvonneCtx = await buildCopilotContext(yvonne);
    assert.ok(!yvonneCtx.summary.byAm['Effa Syedyusof'], 'Yvonne must NOT see Effa in byAm');
    assert.ok(!yvonneCtx.responseStats['Effa Syedyusof'], 'Yvonne must NOT see Effa responseStats');
    assert.ok(!yvonneCtx.targets.amTargets['Effa Syedyusof'], 'Yvonne must NOT see Effa quota');
    assert.ok(!yvonneCtx.top5DealsByTeam['Eddie'], 'Yvonne must NOT see Eddie team deals');

    // 3. SolutionSales (Dany) sees only attached deal APAC-C1 and zeroed quotas
    const ssCtx = await buildCopilotContext(ss);
    assert.equal(ssCtx.summary.totalDeals, 1);
    assert.equal(ssCtx.targets.revTarget, 0);

    // 4. SolutionSalesManager & SolutionSalesLead RBAC + bySSTeam/bySS in Copilot & Deal Room
    db.createUser({ email: 'jeremy.copilot@noventiq.com', fullName: 'Jeremy Lim', role: 'SolutionSalesManager', assignedTeam: null }, admin);
    db.createUser({ email: 'raymond.copilot@noventiq.com', fullName: 'Raymond Chow', role: 'SolutionSalesLead', assignedTeam: 'Azure' }, admin);
    db.createUser({ email: 'belinda.copilot@noventiq.com', fullName: 'Belinda Johan', role: 'SolutionSales', assignedTeam: 'Azure' }, admin);
    const ssMgr = db.getUserByEmail('jeremy.copilot@noventiq.com');
    const ssLead = db.getUserByEmail('raymond.copilot@noventiq.com');
    db.ingestPipelineRecords([
      { 'Opportunity ID': 'APAC-C4', 'Customer (Account)': 'Neraso Sdn Bhd', 'Opportunity Name': 'Azure Fabric', 'AM': 'Yvonne Lee', 'Sales Team': 'Lily', 'Solution Sales': 'Belinda Johan', 'Commitment Level': 'Committed', 'Solution Family': 'Services', 'Invoice amount, $': 60000, 'Profit, $': 15000, 'Est. Inv. Date': '2026-12-15' }
    ], admin);

    const mgrCtx = await buildCopilotContext(ssMgr, 'how much is the total gross profit for Neraso in FY27');
    assert.equal(mgrCtx.isGlobalScope, true);
    assert.ok(mgrCtx.summary.bySSTeam && mgrCtx.summary.bySSTeam.Azure, 'SS Manager sees bySSTeam breakdown');
    assert.ok(mgrCtx.summary.matchedCustomers.some(c => c.customer === 'Neraso Sdn Bhd' && c.totalGP === 15000), 'Query-matched customer Neraso Sdn Bhd GP included for global user');

    const deniedCustCtx = await buildCopilotContext(effa, 'how much is the total gross profit for Neraso in FY27');
    assert.equal(deniedCustCtx.summary.matchedCustomers.length, 0, 'Restricted AM Effa must NOT see out-of-scope customer Neraso in matchedCustomers');

    const leadCtx = await buildCopilotContext(ssLead);
    assert.equal(leadCtx.isGlobalScope, false);
    assert.equal(leadCtx.summary.totalDeals, 1, 'SS Lead sees only Azure SS Team deal APAC-C4');
    assert.ok(leadCtx.summary.bySS['Belinda Johan'], 'SS Lead sees Azure member Belinda Johan');
    assert.ok(!leadCtx.summary.bySS['Dany Mochtar'], 'SS Lead must NOT see non-Azure SS member');

    const server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    const port = server.address().port;
    try {
      const okRes = await fetch(`http://127.0.0.1:${port}/api/dealroom/APAC-C4/comments`, {
        headers: { 'x-user-email': 'raymond.copilot@noventiq.com' }
      });
      const deniedRes = await fetch(`http://127.0.0.1:${port}/api/dealroom/APAC-C1/comments`, {
        headers: { 'x-user-email': 'raymond.copilot@noventiq.com' }
      });
      assert.equal(okRes.status, 200, 'SS Lead authorized for Azure SS Team Deal Room');
      assert.equal(deniedRes.status, 403, 'SS Lead denied for non-Azure Deal Room');
    } finally {
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    }
  });
});
