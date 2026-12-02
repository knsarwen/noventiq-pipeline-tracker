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
  });
});
