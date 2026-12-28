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
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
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
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    }
  });

  await t.test('6. ApacSalesViewer & BDM scoping, edit RBAC, zeroed Quotas/Actuals, Deal Room & @mention', async () => {
    const fs = require('fs');
    const path = require('path');
    const admin = { email: 'sarwen.kumar@noventiq.com', fullName: 'Sarwen Kumar Naidu', role: 'SuperAdmin' };
    db.purgeAllData(admin);

    const apacUser = { email: 'apac.viewer@noventiq.com', fullName: 'APAC Viewer', role: 'ApacSalesViewer', assignedTeam: '' };
    const bdmUser = { email: 'nikita.bdm@noventiq.com', fullName: 'Nikita BDM', role: 'BDM', assignedTeam: '' };
    const yvonne = db.getUserByEmail('yvonne.lee@noventiq.com') || { email: 'yvonne.lee@noventiq.com', fullName: 'Yvonne Lee', role: 'AccountManager', assignedTeam: 'Lily' };
    if (!db.getUserByEmail(apacUser.email)) db.createUser(apacUser, admin);
    if (!db.getUserByEmail(bdmUser.email)) db.createUser(bdmUser, admin);
    if (!db.getUserByEmail(yvonne.email)) db.createUser(yvonne, admin);

    db.ingestPipelineRecords([
      { 'Opportunity ID': 'APAC-MS-SW', 'Customer (Account)': 'Cust 1', 'Opportunity Name': 'MS Software', 'AM': 'Lee Yvonne', 'Sales Team': 'Lily', 'Solution Family': 'Software & Cloud', 'Manufacturer': 'Microsoft', 'Payment nature': 'Recurring', 'Invoice amount, $': 100000, 'Profit, $': 20000, 'Est. Inv. Date': '2026-11-15' },
      { 'Opportunity ID': 'APAC-MS-ECIF', 'Customer (Account)': 'Cust 2', 'Opportunity Name': 'MS ECIF', 'AM': 'Lee Yvonne', 'Sales Team': 'Lily', 'Solution Family': 'Software', 'Manufacturer': 'MicrosoftECIF', 'Payment nature': 'Non-Recurring', 'Invoice amount, $': 50000, 'Profit, $': 10000, 'Est. Inv. Date': '2026-11-15' },
      { 'Opportunity ID': 'APAC-SVC-REC', 'Customer (Account)': 'Cust 3', 'Opportunity Name': 'Managed Services', 'AM': 'Lee Yvonne', 'Sales Team': 'Lily', 'Solution Family': 'Services', 'Manufacturer': 'Noventiq Services', 'Payment nature': 'Recurring', 'Invoice amount, $': 80000, 'Profit, $': 24000, 'Est. Inv. Date': '2026-12-15' },
      { 'Opportunity ID': 'APAC-SVC-AWS', 'Customer (Account)': 'Cust 4', 'Opportunity Name': 'AWS Services', 'AM': 'Lee Yvonne', 'Sales Team': 'Lily', 'Solution Family': 'Services', 'Manufacturer': 'AMAZON WEB SERVICES', 'Payment nature': 'Recurring', 'Invoice amount, $': 90000, 'Profit, $': 18000, 'Est. Inv. Date': '2026-12-15' },
      { 'Opportunity ID': 'APAC-SVC-NONREC', 'Customer (Account)': 'Cust 5', 'Opportunity Name': 'One-off Services', 'AM': 'Lee Yvonne', 'Sales Team': 'Lily', 'Solution Family': 'Services', 'Manufacturer': 'Noventiq Services', 'Payment nature': 'Non-Recurring', 'Invoice amount, $': 40000, 'Profit, $': 12000, 'Est. Inv. Date': '2026-12-15' }
    ], admin);

    const apacDeals = db.getPipelineDeals(apacUser);
    assert.deepEqual(apacDeals.map(d => d.id).sort(), ['APAC-MS-ECIF', 'APAC-MS-SW']);
    assert.deepEqual(db.getOpportunities(apacUser), []);
    assert.equal(db.canUserEditDeal(apacUser, apacDeals[0]), false, 'ApacSalesViewer must be strictly read-only on deals');

    const bdmDeals = db.getPipelineDeals(bdmUser);
    assert.deepEqual(bdmDeals.map(d => d.id), ['APAC-SVC-REC']);
    assert.equal(db.canUserEditDeal(bdmUser, bdmDeals[0]), true, 'BDM can edit scoped Services + Non-AWS + Recurring deal');
    assert.equal(db.canUserEditDeal(bdmUser, apacDeals[0]), false, 'BDM cannot edit out-of-scope Software deal');

    const bdmTargets = db.getScopedTargets(bdmUser);
    assert.equal(bdmTargets.gpTarget, 0);
    assert.equal(bdmTargets.revTarget, 0);
    assert.equal(Object.keys(bdmTargets.teamTargets).length, 0);
    assert.equal(Object.keys(bdmTargets.actualMarginMonthly).length, 0);

    const server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    try {
      const apacRooms = await fetch(`${baseUrl}/api/dealroom/rooms`, { headers: { 'x-user-email': apacUser.email } }).then(r => r.json());
      assert.deepEqual(apacRooms.rooms.map(r => r.oppId).sort(), ['APAC-MS-ECIF', 'APAC-MS-SW']);

      const bdmRooms = await fetch(`${baseUrl}/api/dealroom/rooms`, { headers: { 'x-user-email': bdmUser.email } }).then(r => r.json());
      assert.deepEqual(bdmRooms.rooms.map(r => r.oppId), ['APAC-SVC-REC']);

      const apacDeny = await fetch(`${baseUrl}/api/dealroom/APAC-SVC-REC/comments`, { headers: { 'x-user-email': apacUser.email } });
      assert.equal(apacDeny.status, 403);

      const bdmDeny = await fetch(`${baseUrl}/api/dealroom/APAC-SVC-AWS/comments`, { headers: { 'x-user-email': bdmUser.email } });
      assert.equal(bdmDeny.status, 403);

      const apacPost = await fetch(`${baseUrl}/api/dealroom/APAC-MS-SW/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-user-email': apacUser.email },
        body: JSON.stringify({ commentText: 'Checking with @Yvonne Lee on Microsoft renewal', accountName: 'Cust 1' })
      }).then(r => r.json());
      assert.equal(apacPost.success, true);

      const tagBdm = await fetch(`${baseUrl}/api/dealroom/APAC-SVC-REC/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-user-email': yvonne.email },
        body: JSON.stringify({ commentText: 'Looping @Nikita BDM for recurring services', accountName: 'Cust 3' })
      }).then(r => r.json());
      assert.equal(tagBdm.success, true);
      assert.ok(tagBdm.emailResults.some(e => e.email === 'nikita.bdm@noventiq.com'), 'BDM must be resolved for Outlook @mention on scoped deal');
    } finally {
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    }

    const html = fs.readFileSync(path.join(__dirname, '../../src/client/index.html'), 'utf8');
    assert.ok(html.includes('value="ApacSalesViewer"'), 'User Management dropdown must include ApacSalesViewer');
    assert.ok(html.includes('value="BDM"'), 'User Management dropdown must include BDM');
    assert.ok(html.includes('isApacSalesViewerDealClient'), 'Frontend must define isApacSalesViewerDealClient');
    assert.ok(html.includes('isBdmDealClient'), 'Frontend must define isBdmDealClient');
    assert.ok(html.includes('data-quota-actual-card="1"'), 'Frontend must mark Quota/Actual cards for BDM hiding');
  });

  await t.test('7. Strict 1-to-1 token matching prevents Zhancheng Hong from seeing Jia Jiun Ng deals', async () => {
    const admin = { email: 'sarwen.kumar@noventiq.com', fullName: 'Sarwen Kumar Naidu', role: 'SuperAdmin' };
    db.purgeAllData(admin);

    const hong = { email: 'zhancheng.hong@noventiq.com', fullName: 'Zhancheng Hong', role: 'SolutionSales', assignedTeam: '' };
    const nigel = { email: 'jiajiun.ng@noventiq.com', fullName: 'Jia Jiun Ng', role: 'SolutionSales', assignedTeam: '' };
    if (!db.getUserByEmail(hong.email)) db.createUser(hong, admin);
    if (!db.getUserByEmail(nigel.email)) db.createUser(nigel, admin);

    db.ingestPipelineRecords([
      { 'Opportunity ID': 'APAC-HONG-1', 'Customer (Account)': 'Cust H', 'Opportunity Name': 'Hong Deal', 'AM': 'Lee Yvonne', 'Sales Team': 'Lily', 'Solution Sales': 'Zhancheng Hong', 'Invoice amount, $': 50000, 'Profit, $': 10000, 'Est. Inv. Date': '2026-12-15' },
      { 'Opportunity ID': 'APAC-NIGEL-1', 'Customer (Account)': 'Cust N', 'Opportunity Name': 'Nigel Deal', 'AM': 'Lee Yvonne', 'Sales Team': 'Lily', 'Solution Sales': 'Jia Jiun Ng', 'Invoice amount, $': 60000, 'Profit, $': 12000, 'Est. Inv. Date': '2026-12-15' }
    ], admin);

    const hongDeals = db.getPipelineDeals(hong);
    assert.deepEqual(hongDeals.map(d => d.id), ['APAC-HONG-1'], 'Zhancheng Hong must NEVER see Jia Jiun Ng deals');
    const nigelDeals = db.getPipelineDeals(nigel);
    assert.deepEqual(nigelDeals.map(d => d.id), ['APAC-NIGEL-1'], 'Jia Jiun Ng must NEVER see Zhancheng Hong deals');
    assert.equal(db.canUserEditDeal(hong, nigelDeals[0]), false);
  });

  await t.test('8. All attached SolutionSales (Dany Mochtar, Rasudin Rafiqin, Nur Ayuni Said, Zhancheng Hong) can be @mentioned and prioritized', async () => {
    const admin = { email: 'sarwen.kumar@noventiq.com', fullName: 'Sarwen Kumar Naidu', role: 'SuperAdmin' };
    db.purgeAllData(admin);

    const ssUsers = [
      { email: 'dany.mochtar@noventiq.com', fullName: 'Dany Mochtar', role: 'SolutionSales', assignedTeam: '' },
      { email: 'rasudin.rafiqin@noventiq.com', fullName: 'Rasudin Rafiqin', role: 'SolutionSales', assignedTeam: '' },
      { email: 'nurayuni.said@noventiq.com', fullName: 'Nur Ayuni Said', role: 'SolutionSales', assignedTeam: '' },
      { email: 'zhancheng.hong@noventiq.com', fullName: 'Zhancheng Hong', role: 'SolutionSales', assignedTeam: '' }
    ];
    const amKukuh = { email: 'kukuh.pratama@noventiq.com', fullName: 'Kukuh Wahyudin Pratama', role: 'AccountManager', assignedTeam: 'Lily' };
    [...ssUsers, amKukuh].forEach(u => {
      if (!db.getUserByEmail(u.email)) db.createUser(u, admin);
    });

    db.ingestPipelineRecords([
      { 'Opportunity ID': 'APAC-38589', 'Customer (Account)': 'Metrod (Malaysia) Berhad', 'Opportunity Name': 'SAP Post-Sales Migration', 'AM': 'Kukuh Wahyudin Pratama', 'Sales Team': 'Lily', 'Solution Sales': 'Dany Mochtar', 'Invoice amount, $': 9579, 'Profit, $': 9579, 'Est. Inv. Date': '2027-03-15' },
      { 'Opportunity ID': 'APAC-SS-2', 'Customer (Account)': 'Cust R', 'Opportunity Name': 'Rasudin Deal', 'AM': 'Kukuh Wahyudin Pratama', 'Sales Team': 'Lily', 'Solution Sales': 'Rasudin Rafiqin', 'Invoice amount, $': 15000, 'Profit, $': 3000, 'Est. Inv. Date': '2026-12-15' },
      { 'Opportunity ID': 'APAC-SS-3', 'Customer (Account)': 'Cust A', 'Opportunity Name': 'Ayuni Deal', 'AM': 'Kukuh Wahyudin Pratama', 'Sales Team': 'Lily', 'Solution Sales': 'Nur Ayuni Said', 'Invoice amount, $': 20000, 'Profit, $': 4000, 'Est. Inv. Date': '2026-12-15' },
      { 'Opportunity ID': 'APAC-SS-4', 'Customer (Account)': 'Cust H', 'Opportunity Name': 'Hong Deal', 'AM': 'Kukuh Wahyudin Pratama', 'Sales Team': 'Lily', 'Solution Sales': 'Zhancheng Hong', 'Invoice amount, $': 25000, 'Profit, $': 5000, 'Est. Inv. Date': '2026-12-15' }
    ], admin);

    const server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    const port = server.address().port;

    try {
      const roomsRes = await fetch(`http://127.0.0.1:${port}/api/dealroom/rooms`, {
        headers: { 'x-user-email': 'sarwen.kumar@noventiq.com' }
      }).then(r => r.json());
      assert.equal(roomsRes.success, true);

      const cases = [
        { oppId: 'APAC-38589', ssEmail: 'dany.mochtar@noventiq.com', ssName: 'Dany Mochtar' },
        { oppId: 'APAC-SS-2', ssEmail: 'rasudin.rafiqin@noventiq.com', ssName: 'Rasudin Rafiqin' },
        { oppId: 'APAC-SS-3', ssEmail: 'nurayuni.said@noventiq.com', ssName: 'Nur Ayuni Said' },
        { oppId: 'APAC-SS-4', ssEmail: 'zhancheng.hong@noventiq.com', ssName: 'Zhancheng Hong' }
      ];

      for (const tc of cases) {
        const room = roomsRes.rooms.find(r => r.oppId === tc.oppId);
        assert.ok(room, `Room ${tc.oppId} must exist`);
        assert.ok(room.assignedSSEmails.includes(tc.ssEmail), `${tc.oppId} must resolve ssEmail ${tc.ssEmail}`);

        const postRes = await fetch(`http://127.0.0.1:${port}/api/dealroom/${encodeURIComponent(tc.oppId)}/comments`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-user-email': 'sarwen.kumar@noventiq.com' },
          body: JSON.stringify({ accountName: room.accountName, commentText: `@${tc.ssName} please review` })
        }).then(r => r.json());
        assert.equal(postRes.success, true);
        assert.ok(
          Array.isArray(postRes.emailResults) && postRes.emailResults.some(e => e.email === tc.ssEmail),
          `Tagging @${tc.ssName} in ${tc.oppId} must resolve ${tc.ssEmail}`
        );
      }

      // Verify dealroom-widget.js prioritizes attached AM/SS/PM at the top of the @mention dropdown
      const widgetJs = require('fs').readFileSync(require('path').join(__dirname, '../../src/client/js/dealroom-widget.js'), 'utf8');
      assert.ok(widgetJs.includes('priorityScore'), 'dealroom-widget.js must prioritize attached AM/SS/PM at top of @mention menu');
    } finally {
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    }
  });

  await t.test('9. SolutionSalesManager, SolutionSalesLead, and SolutionSales 3-tier hierarchy RBAC, full-field editing, and scoped targets', () => {
    const admin = db.getUsers().find(u => u.role === 'SuperAdmin') || { email: 'sarwen.kumar@noventiq.com', role: 'SuperAdmin' };
    db.createUser({ email: 'jeremy.test@noventiq.com', fullName: 'Jeremy Lim', role: 'SolutionSalesManager', assignedTeam: null }, admin);
    db.createUser({ email: 'dany.lead@noventiq.com', fullName: 'Dany Mochtar', role: 'SolutionSalesLead', assignedTeam: 'Azure' }, admin);
    db.createUser({ email: 'sanjay.azure@noventiq.com', fullName: 'Sanjay Singh', role: 'SolutionSales', assignedTeam: 'Azure' }, admin);
    db.createUser({ email: 'akmal.cyber@noventiq.com', fullName: 'Akmal Haziq', role: 'SolutionSales', assignedTeam: 'Cybersecurity' }, admin);
    const ssMgr = db.getUserByEmail('jeremy.test@noventiq.com');
    const ssLeadAzure = db.getUserByEmail('dany.lead@noventiq.com');
    const ssMemberAzure = db.getUserByEmail('sanjay.azure@noventiq.com');

    db.updateTargets({
      revTarget: 1000000,
      gpTarget: 200000,
      ssManagerTargets: { gpTarget: 500000, revTarget: 1200000 },
      ssTeamTargets: {
        Azure: { gpTarget: 250000, revTarget: 600000 },
        Cybersecurity: { gpTarget: 150000, revTarget: 300000 }
      },
      ssMemberTargets: {
        'Sanjay Singh': { team: 'Azure', gpTarget: 100000, revTarget: 200000 },
        'Akmal Haziq': { team: 'Cybersecurity', gpTarget: 80000, revTarget: 150000 }
      }
    }, admin);

    db.ingestPipelineRecords([
      { 'Opportunity ID': 'APAC-SS-AZ1', 'Customer (Account)': 'AzCust', 'Opportunity Name': 'Azure Migration', 'AM': 'Effa Syedyusof', 'Sales Team': 'Eddie', 'Solution Sales': 'Sanjay Singh', 'Commitment Level': 'Committed', 'Invoice amount, $': 50000, 'Profit, $': 10000, 'Est. Inv. Date': '2026-12-15' },
      { 'Opportunity ID': 'APAC-SS-CY1', 'Customer (Account)': 'CyCust', 'Opportunity Name': 'SOC Deal', 'AM': 'Yvonne Lee', 'Sales Team': 'Lily', 'Solution Sales': 'Akmal Haziq', 'Commitment Level': 'Committed', 'Invoice amount, $': 40000, 'Profit, $': 8000, 'Est. Inv. Date': '2026-12-15' }
    ], admin);

    const azDeal = db.getPipelineDeals(ssMgr).find(d => d.oppId === 'APAC-SS-AZ1');
    const cyDeal = db.getPipelineDeals(ssMgr).find(d => d.oppId === 'APAC-SS-CY1');
    assert.ok(azDeal && cyDeal, 'Both SS deals must be ingested');

    // Visibility scoping
    const mgrDeals = db.getPipelineDeals(ssMgr);
    assert.ok(mgrDeals.some(d => d.oppId === 'APAC-SS-AZ1') && mgrDeals.some(d => d.oppId === 'APAC-SS-CY1'), 'SS Manager sees all SS teams');
    const leadDeals = db.getPipelineDeals(ssLeadAzure);
    assert.ok(leadDeals.some(d => d.oppId === 'APAC-SS-AZ1'), 'SS Lead sees Azure team member deal');
    assert.ok(!leadDeals.some(d => d.oppId === 'APAC-SS-CY1'), 'SS Lead must NOT see Cybersecurity deal');
    const memberDeals = db.getPipelineDeals(ssMemberAzure);
    assert.ok(memberDeals.some(d => d.oppId === 'APAC-SS-AZ1'), 'SS member sees own deal');
    assert.ok(!memberDeals.some(d => d.oppId === 'APAC-SS-CY1'), 'SS member must NOT see other SS deal');

    // Full-field editing + Pending Creatio + Commit Downgraded
    const blocked = db.updatePipelineDeal(cyDeal.id, { commitmentLevel: 'Upside' }, ssLeadAzure);
    assert.equal(blocked.code, 403, 'SS Lead cannot edit another SS Team deal');

    const leadEdit = db.updatePipelineDeal(azDeal.id, { commitmentLevel: 'Upside', stage: 'Upside' }, ssLeadAzure);
    assert.ok(!leadEdit.error, 'SS Lead can edit Azure team deal fields');
    assert.equal(leadEdit.deal.needsCreatioSync, true, 'SS Lead edit triggers Pending Creatio');
    assert.equal(leadEdit.deal.commitDowngradeFlag, true, 'Committed -> Upside triggers Commit Downgraded');

    // Scoped Targets
    const mgrTargets = db.getScopedTargets(ssMgr);
    assert.equal(mgrTargets.ssManagerTargets.gpTarget, 500000);
    assert.ok(mgrTargets.ssTeamTargets.Azure && mgrTargets.ssTeamTargets.Cybersecurity);

    const leadTargets = db.getScopedTargets(ssLeadAzure);
    assert.equal(leadTargets.ssTeamTargets.Azure.gpTarget, 250000);
    assert.ok(!leadTargets.ssTeamTargets.Cybersecurity, 'SS Lead must NOT see other SS Team targets');
    assert.ok(leadTargets.ssMemberTargets['Sanjay Singh'] && !leadTargets.ssMemberTargets['Akmal Haziq']);

    const memTargets = db.getScopedTargets(ssMemberAzure);
    assert.equal(memTargets.ssMemberTargets['Sanjay Singh'].gpTarget, 100000);
    assert.ok(!memTargets.ssMemberTargets['Akmal Haziq'], 'SS member must NOT see other SS member targets');
  });
});
