const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';

const app = require('../../src/server/index');
const db = require('../../src/server/config/db');

test('AM, TeamLeader, and SS/Presales (SolutionSales) RBAC & Deal Room Scoping', async (t) => {
  const admin = { email: 'sarwen.kumar@noventiq.com', fullName: 'Sarwen Kumar Naidu', role: 'SuperAdmin' };
  db.purgeAllData(admin);

  // Provision users: AM (reversed name), TeamLeader, SS/Presales attached, SS/Presales unattached
  db.createUser({ email: 'yvonne.lee@noventiq.com', fullName: 'Yvonne Lee', role: 'AccountManager', assignedTeam: 'Lily' }, admin);
  db.createUser({ email: 'raja.aqilah@noventiq.com', fullName: 'Raja Aqilah', role: 'AccountManager', assignedTeam: 'Lily' }, admin);
  db.createUser({ email: 'lily.chin@noventiq.com', fullName: 'Lily Chin', role: 'TeamLeader', assignedTeam: 'Lily' }, admin);
  db.createUser({ email: 'zhancheng.hong@noventiq.com', fullName: 'Hong Zhancheng', role: 'SolutionSales', assignedTeam: '' }, admin);
  db.createUser({ email: 'other.ss@noventiq.com', fullName: 'Other Presales', role: 'SolutionSales', assignedTeam: '' }, admin);

  db.updateTargets({
    fiscalYear: 'FY27',
    revTarget: 80000000,
    gpTarget: 8000000,
    qTargets: { Q1: 2000000, Q2: 2000000, Q3: 2000000, Q4: 2000000 },
    teamTargets: {
      Lily: { revTarget: 10000000, gpTarget: 3102000, qTargets: { Q1: 700000, Q2: 800000, Q3: 800000, Q4: 802000 } },
      Eddie: { revTarget: 8783000, gpTarget: 3500000, qTargets: { Q1: 900000, Q2: 900000, Q3: 900000, Q4: 800000 } }
    },
    amTargets: { 'Lee Yvonne': 370000, 'Raja Aqilah': 336000, 'Shukri Ali': 600000 }
  }, admin);

  db.ingestPipelineRecords([
    { 'Opportunity ID': 'APAC-90001', 'Customer (Account)': 'MAG Corp', 'Opportunity Name': 'MAG M365', 'AM': 'Lee Yvonne', 'Sales Team': 'Lily', 'Solution Sales': 'Zhancheng Hong', 'Invoice amount, $': 100000, 'Profit, $': 20000, 'Est. Inv. Date': '2026-11-15' },
    { 'Opportunity ID': 'APAC-90002', 'Customer (Account)': 'Sunway Corp', 'Opportunity Name': 'Sunway Cloud', 'AM': 'Raja Aqilah', 'Sales Team': 'Lily', 'Solution Sales': '', 'Invoice amount, $': 50000, 'Profit, $': 10000, 'Est. Inv. Date': '2026-11-20' },
    { 'Opportunity ID': 'APAC-90003', 'Customer (Account)': 'Agrobank', 'Opportunity Name': 'Agrobank Azure', 'AM': 'Shukri Ali', 'Sales Team': 'Eddie', 'Solution Sales': 'Zhancheng Hong', 'Invoice amount, $': 80000, 'Profit, $': 15000, 'Est. Inv. Date': '2026-12-01' }
  ], admin, { pruneMissing: true });

  const yvonne = db.getUserByEmail('yvonne.lee@noventiq.com');
  const lily = db.getUserByEmail('lily.chin@noventiq.com');
  const ssUser = db.getUserByEmail('zhancheng.hong@noventiq.com');
  const otherSS = db.getUserByEmail('other.ss@noventiq.com');

  await t.test('1. AccountManager sees only own deals (with token-order match) and scoped targets', () => {
    const deals = db.getPipelineDeals(yvonne, { all: true });
    assert.deepEqual(deals.map(d => d.id), ['APAC-90001']);
    const targets = db.getScopedTargets(yvonne);
    assert.equal(targets.gpTarget, 0, 'Country gpTarget must not leak to AM');
    assert.equal(targets.revTarget, 0, 'Country revTarget must not leak to AM');
    assert.deepEqual(Object.keys(targets.teamTargets), [], 'Team targets must not leak to AM');
    assert.equal(targets.amTargets['Lee Yvonne'], 370000, 'AM receives own quota');
    assert.equal(targets.amTargets['Raja Aqilah'], undefined, 'Other AM quota must not leak');
  });

  await t.test('2. TeamLeader sees only own team deals and scoped team targets', () => {
    const deals = db.getPipelineDeals(lily, { all: true });
    assert.deepEqual(deals.map(d => d.id).sort(), ['APAC-90001', 'APAC-90002']);
    const targets = db.getScopedTargets(lily);
    assert.equal(targets.gpTarget, 0, 'Country gpTarget must not leak to TeamLeader');
    assert.ok(targets.teamTargets.Lily, 'TeamLeader receives own team target');
    assert.equal(targets.teamTargets.Eddie, undefined, 'Other team target must not leak');
    assert.equal(targets.amTargets['Shukri Ali'], undefined, 'Other team AM quota must not leak');
  });

  await t.test('3. SolutionSales (SS / Presales) sees only attached Solution Sales deals across teams and zero Country targets', () => {
    const deals = db.getPipelineDeals(ssUser, { all: true });
    assert.deepEqual(deals.map(d => d.id).sort(), ['APAC-90001', 'APAC-90003']);
    assert.deepEqual(db.getPipelineDeals(otherSS, { all: true }), []);

    const targets = db.getScopedTargets(ssUser);
    assert.equal(targets.gpTarget, 0);
    assert.equal(targets.revTarget, 0);
    assert.deepEqual(Object.keys(targets.teamTargets), []);
    assert.deepEqual(Object.keys(targets.amTargets), []);

    const magDeal = db.getAllPipelineDeals().find(d => d.id === 'APAC-90001');
    const sunwayDeal = db.getAllPipelineDeals().find(d => d.id === 'APAC-90002');
    assert.equal(db.canUserEditDeal(ssUser, magDeal, 'remarks'), true);
    assert.equal(db.canUserEditDeal(ssUser, sunwayDeal, 'remarks'), false);
  });

  await t.test('4. Deal Room access & @mention tagging include attached SS/Presales and exclude unattached users', async () => {
    const server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    try {
      // SS user sees APAC-90001 and APAC-90003 rooms only
      const ssRooms = await fetch(`${baseUrl}/api/dealroom/rooms`, { headers: { 'x-user-email': ssUser.email } }).then(r => r.json());
      assert.deepEqual(ssRooms.rooms.map(r => r.oppId).sort(), ['APAC-90001', 'APAC-90003']);

      // Unattached SS user is denied APAC-90001
      const denyRes = await fetch(`${baseUrl}/api/dealroom/APAC-90001/comments`, { headers: { 'x-user-email': otherSS.email } });
      assert.equal(denyRes.status, 403);

      // Attached SS user can post & be @mentioned on APAC-90001
      const tagRes = await fetch(`${baseUrl}/api/dealroom/APAC-90001/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-user-email': yvonne.email },
        body: JSON.stringify({ commentText: 'Hi @Hong Zhancheng please check scope', accountName: 'MAG Corp' })
      }).then(r => r.json());
      assert.equal(tagRes.success, true);
      assert.ok(tagRes.emailResults.some(e => e.email === 'zhancheng.hong@noventiq.com'), 'Attached SS/Presales must be resolved for Outlook @mention');
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
  });

  await t.test('5. ProjectManager (PM) scoping, Excel re-upload preservation, and Deal Room @mention tagging', async () => {
    const pmUser = { email: 'pm.one@noventiq.com', fullName: 'Aiman Project', role: 'ProjectManager', assignedTeam: '' };
    const otherPM = { email: 'pm.two@noventiq.com', fullName: 'Other PM', role: 'ProjectManager', assignedTeam: '' };
    db.createUser(pmUser, admin);
    db.createUser(otherPM, admin);

    // Assign PM once via dashboard update
    const upRes = db.updatePipelineDeal('APAC-90001', { projectManager: 'Aiman Project' }, admin);
    assert.ok(!upRes.error);
    assert.equal(upRes.deal.projectManager, 'Aiman Project');

    // Simulate daily Excel Management Report re-upload (no Project Manager column in Excel)
    db.ingestPipelineRecords([
      { 'Opportunity ID': 'APAC-90001', 'Customer (Account)': 'MAG Corp', 'Opportunity Name': 'MAG M365', 'AM': 'Lee Yvonne', 'Sales Team': 'Lily', 'Solution Sales': 'Zhancheng Hong', 'Invoice amount, $': 110000, 'Profit, $': 22000, 'Est. Inv. Date': '2026-11-15' }
    ], admin);

    const pmDeals = db.getPipelineDeals(pmUser);
    assert.deepEqual(pmDeals.map(d => d.id), ['APAC-90001'], 'ProjectManager sees only attached PM deals and value survives Excel re-upload');

    const pmTargets = db.getScopedTargets(pmUser);
    assert.equal(pmTargets.gpTarget, 0);
    assert.equal(Object.keys(pmTargets.teamTargets).length, 0);

    const server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    try {
      const pmRooms = await fetch(`${baseUrl}/api/dealroom/rooms`, { headers: { 'x-user-email': pmUser.email } }).then(r => r.json());
      assert.deepEqual(pmRooms.rooms.map(r => r.oppId), ['APAC-90001']);

      const denyRes = await fetch(`${baseUrl}/api/dealroom/APAC-90001/comments`, { headers: { 'x-user-email': otherPM.email } });
      assert.equal(denyRes.status, 403);

      const tagRes = await fetch(`${baseUrl}/api/dealroom/APAC-90001/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-user-email': yvonne.email },
        body: JSON.stringify({ commentText: 'Hi @Aiman Project please share timeline', accountName: 'MAG Corp' })
      }).then(r => r.json());
      assert.equal(tagRes.success, true);
      assert.ok(tagRes.emailResults.some(e => e.email === 'pm.one@noventiq.com'), 'Attached ProjectManager must be resolved for Outlook @mention');
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
  });
});
