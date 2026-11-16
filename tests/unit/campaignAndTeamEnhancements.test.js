const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const db = require('../../src/server/config/db');

test('Campaign & Team Enhancements Suite', async (t) => {
  const adminActor = {
    fullName: 'Sarwen Kumar Naidu',
    email: 'sarwen.kumar@noventiq.com',
    role: 'SuperAdmin'
  };

  const viewerActor = {
    fullName: 'Regional Executive Viewer',
    email: 'viewer@noventiq.com',
    role: 'Viewer'
  };

  await t.test('1. Ingestion: flexible header parsing for Team, Billing Type, Deal $ Tranche, Seats, Copilot Eligible', () => {
    const rawRecords = [
      {
        'id': 'OPP-PETRONAS-TEST-1',
        'Customer Name': 'Petronas Digital',
        'Rev Sum Division': 'Azure Infrastructure',
        'Fiscal Quarter': 'FY26-Q1',
        'TEAM': 'Eddie',
        'Billing': '1YR Annual Term w/ Annual Billing',
        'Deal Amount Tranche': '50k+',
        'License Seats': '150',
        'Copilot Enabled': 'Yes',
        'Revenue': '125000',
        'AM': 'Muhammad Syafiq Mahadzir'
      },
      {
        'customer': 'Telekom Malaysia',
        'mainLineItem': 'M365 E5 Security',
        'fiscalQuarter': 'FY26-Q2',
        'Assigned Team': 'Lily',
        'Terms': 'Annual Term',
        'Deal $': '20<50k',
        'Seat Count': '320',
        'Copilot?': 'Eligible',
        'Amount': '48000',
        'AM': 'Lily Team Leader'
      }
    ];

    const result = db.ingestOpportunityRecords(rawRecords, adminActor, { campaign: 'H2 CSP New Logo' });
    assert.equal(result.success, true);
    assert.equal(result.importedCount >= 2, true);

    const allOpps = db.getAllOpportunities();
    const petronas = allOpps.find(o => o.customer === 'Petronas Digital');
    assert.ok(petronas, 'Petronas Digital record must be ingested');
    assert.equal(petronas.team, 'Eddie', 'Team should be mapped from TEAM header');
    assert.equal(petronas.billingType, '1YR Annual Term w/ Annual Billing', 'Billing Type should be mapped from Billing header');
    assert.equal(petronas.dealTranche, '50k+', 'Deal Tranche should be mapped from Deal Amount Tranche');
    assert.equal(petronas.seats, '150', 'Seats should be mapped from License Seats');
    assert.equal(petronas.copilotEligible, 'Yes', 'Copilot Eligible should be mapped from Copilot Enabled');
    assert.equal(petronas.campaign, 'H2 CSP New Logo', 'Campaign should be set to H2 CSP New Logo');

    const tm = allOpps.find(o => o.customer === 'Telekom Malaysia');
    assert.ok(tm, 'Telekom Malaysia record must be ingested');
    assert.equal(tm.team, 'Lily', 'Team should be mapped from Assigned Team header');
    assert.equal(tm.dealTranche, '20<50k', 'Deal Tranche should be mapped from Deal $');
    assert.equal(tm.seats, '320', 'Seats should be mapped from Seat Count');
    assert.equal(tm.copilotEligible, 'Eligible', 'Copilot Eligible should be mapped from Copilot?');
  });

  await t.test('2. Smart UPSERT: updates Team and attributes without losing remarks or custom status', () => {
    const opps = db.getAllOpportunities();
    const petronas = opps.find(o => o.customer === 'Petronas Digital');
    assert.ok(petronas);

    // Add remark and custom status to petronas
    db.addDealRemark('opportunity', petronas.id, 'User customized this remark', adminActor);
    db.updateOpportunity(petronas.id, { status: 'Follow Up' }, adminActor);

    const updatedOpps = db.getAllOpportunities();
    const petronasBeforeReupload = updatedOpps.find(o => o.id === petronas.id);
    assert.equal(petronasBeforeReupload.status, 'Follow Up');
    assert.equal(petronasBeforeReupload.remarks, 'User customized this remark');

    // Re-upload CSV with updated Team and seats, matching by id
    const reuploadRecord = [
      {
        id: 'OPP-PETRONAS-TEST-1',
        'Customer Name': 'Petronas Digital',
        'Rev Sum Division': 'Azure Infrastructure',
        'Fiscal Quarter': 'FY26-Q1',
        'Team': 'Edwin', // Team changed
        'Seats': '250',  // Seats changed
        'Revenue': '130000'
      }
    ];

    const upsertRes = db.ingestOpportunityRecords(reuploadRecord, adminActor, { campaign: 'H2 CSP New Logo' });
    assert.equal(upsertRes.success, true);
    assert.equal(upsertRes.updatedCount, 1, 'Smart UPSERT should match and update existing deal');

    const petronasAfter = db.getAllOpportunities().find(o => o.id === 'OPP-PETRONAS-TEST-1');
    assert.equal(petronasAfter.team, 'Edwin', 'Team should be updated to Edwin');
    assert.equal(petronasAfter.seats, '250', 'Seats should be updated to 250');
    assert.equal(petronasAfter.revenue, 130000, 'Revenue should be updated to 130000');
    assert.equal(petronasAfter.status, 'Follow Up', 'Status Follow Up must be preserved!');
    assert.equal(petronasAfter.remarks, 'User customized this remark', 'User remarks must be preserved!');
    assert.equal(petronasAfter.remarksHistory.length >= 1, true, 'Remarks history must be preserved!');
  });

  await t.test('3. Targeted Campaign Purge: removes only target campaign, preserves others, pipeline and users', async () => {
    // Ingest dummy William List deal and General Renewals deal
    db.ingestOpportunityRecords([
      {
        'customer': 'William Account A',
        'fiscalQuarter': 'FY26-Q1',
        'Rev Sum Division': 'Legacy O365',
        'Revenue': '5000'
      }
    ], adminActor, { campaign: 'William List' });

    db.ingestOpportunityRecords([
      {
        'customer': 'General Renewal Account B',
        'fiscalQuarter': 'FY26-Q1',
        'Rev Sum Division': 'Microsoft 365 E3',
        'Revenue': '8000'
      }
    ], adminActor, { campaign: 'General Renewals' });

    const beforePurge = db.getAllOpportunities();
    assert.ok(beforePurge.some(o => (o.campaign || '').toLowerCase() === 'william list'));
    assert.ok(beforePurge.some(o => (o.campaign || '').toLowerCase() === 'general renewals'));

    // Execute targeted purge of 'William List'
    const purgeRes = await db.purgeOpportunityCampaign('William List', adminActor);
    assert.equal(purgeRes.success, true);
    assert.ok(purgeRes.deletedCount >= 1, 'Should have purged William List deals');

    const afterPurge = db.getAllOpportunities();
    assert.equal(afterPurge.some(o => (o.campaign || '').toLowerCase() === 'william list'), false, 'All William List deals must be purged');
    assert.ok(afterPurge.some(o => (o.campaign || '').toLowerCase() === 'general renewals'), 'General Renewals deals must be 100% intact');
    assert.ok(afterPurge.some(o => (o.campaign || '').toLowerCase() === 'h2 csp new logo'), 'H2 CSP New Logo deals must be 100% intact');
  });

  await t.test('4. RBAC: non-admin roles cannot purge campaign opportunities', async () => {
    const res = await db.purgeOpportunityCampaign('General Renewals', viewerActor);
    assert.equal(res.code, 403, 'Viewer must be rejected with 403');
  });

  await t.test('5. Frontend HTML verification: cards, gauges, Team column, and export', () => {
    const html = fs.readFileSync(path.join(__dirname, '../../src/client/index.html'), 'utf8');

    // Screenshot 1: Promoted card & Assigned/Unassigned hierarchy
    assert.ok(html.includes('id="opp-campaign-promoted-count"'), 'Must have opp-campaign-promoted-count');
    assert.ok(html.includes('id="opp-campaign-assigned-rev"'), 'Assigned card primary must be revenue');
    assert.ok(html.includes('id="opp-campaign-assigned-count"'), 'Assigned card detail must be count');
    assert.ok(html.includes('id="opp-kpi-copilot"'), 'Must have opp-kpi-copilot element');

    // Screenshot 2: Gauge and card labels
    assert.ok(html.includes('Quoted - Opptys in CRM'), 'Gauge 1 must be Quoted - Opptys in CRM');
    assert.ok(html.includes('Contacted - In Progress to Convert'), 'Gauge 2 must be Contacted - In Progress to Convert');
    assert.ok(html.includes('Total Leads Revenue'), 'Card must be renamed to Total Leads Revenue');

    // Screenshot 3: Pipeline Tracker KPI (All campaigns, not only attack list)
    assert.ok(html.includes('New Customers</div>'), 'Pipeline KPI card must be New Customers');
    assert.ok(html.includes('Unique New Corporate Logos'), 'Pipeline KPI subtitle must be Unique New Corporate Logos');

    // Pipeline Data Table: Customer Type Column
    assert.ok(html.includes('openExcelFilter(event, \'pipeline\', \'customerType\')'), 'Table header must have Customer Type filter');
    assert.ok(html.includes('updateCell(\'pipeline\', \'${item.id}\', \'customerType\', this.value)'), 'Table rows must render Customer Type select');

    // Opportunity Data Table: Action Column Filter & Team Column
    assert.ok(html.includes('openExcelFilter(event, \'opportunity\', \'actionStatus\')'), 'Opportunity header must have Action filter');
    assert.ok(html.includes('openExcelFilter(event, \'opportunity\', \'team\')'), 'Table header must have Team filter');
    assert.ok(html.includes('updateCell(\'opportunity\', \'${item.id}\', \'team\', this.value)'), 'Table rows must render Team dropdown with updateCell');

    // Team Performance Summary Table: Uncommitted Column
    assert.ok(html.includes('<th>Uncommitted ($)</th>'), 'Team Performance Summary must include Uncommitted ($) column');

    // CSV Export: Headers include ID, Team, Action Status, Customer Type
    assert.ok(html.includes('\'ID\','), 'Export headers must include ID');
    assert.ok(html.includes('\'Team\','), 'Export headers must include Team');
    assert.ok(html.includes('\'Action Status\','), 'Opportunity export headers must include Action Status');
    assert.ok(html.includes('\'Customer Type\','), 'Pipeline export headers must include Customer Type');
    assert.ok(html.includes('(i.team || \'\')'), 'Export row mapping must output i.team');
  });

  await t.test('6. Promotion & Customer Type: New customer flag persistence in DB and pipeline deal', () => {
    db.ingestOpportunityRecords([
      {
        'customer': 'New Logo Enterprise Bhd',
        'fiscalQuarter': 'FY26-Q3',
        'Rev Sum Division': 'Azure Infrastructure',
        'Revenue': '60000',
        'AM': 'Muhammad Syafiq Mahadzir',
        'Team': 'Eddie'
      }
    ], adminActor, { campaign: 'General Renewals' });

    const allOpps = db.getAllOpportunities();
    const targetOpp = allOpps.find(o => o.customer === 'New Logo Enterprise Bhd');
    assert.ok(targetOpp, 'Target opportunity must exist');

    // Promote to pipeline with isNewCustomer = true
    const promoResult = db.promoteOpportunityToPipeline(targetOpp.id, {
      creatioId: 'APAC-99001',
      confirmedRevenue: 60000,
      remarks: 'Confirmed as new corporate logo',
      isNewCustomer: true,
      customerType: 'New'
    }, adminActor);

    assert.equal(promoResult.success, true);
    assert.equal(promoResult.deal.isNewCustomer, true, 'Pipeline deal must have isNewCustomer = true');
    assert.equal(promoResult.deal.customerType, 'New', 'Pipeline deal must have customerType = New');
    assert.equal(promoResult.deal.stage, 'Uncommitted', 'Pipeline deal stage must default to Uncommitted');

    const updatedOpp = db.getAllOpportunities().find(o => o.id === targetOpp.id);
    assert.equal(updatedOpp.isNewCustomer, true, 'Opportunity must have isNewCustomer = true');
    assert.equal(updatedOpp.customerType, 'New', 'Opportunity must have customerType = New');
    assert.equal(updatedOpp.status, 'Won', 'Opportunity status must be Won');
  });

  await t.test('7. Confirmation Action preservation and AM-to-Team resolution', () => {
    // 1. AM to Team resolution
    assert.equal(db.getTeamForAM('Effa Syedyusof'), 'Eddie', 'Effa must map to Team Eddie');
    assert.equal(db.getTeamForAM('Ameer Firdaus'), 'Eddie', 'Ameer must map to Team Eddie');
    assert.equal(db.getTeamForAM('Muhammad Syafiq Mahadzir'), 'Lily', 'Syafiq must map to Team Lily');
    assert.equal(db.getTeamForAM('Isabel Wong'), 'Edwin', 'Isabel must map to Team Edwin');

    // 2. Status update preserves isPromoted and creatioId
    const allOpps = db.getAllOpportunities();
    const confirmedOpp = allOpps.find(o => o.isPromoted && o.creatioId);
    assert.ok(confirmedOpp, 'Must have confirmed opp');

    // Update status to Quoted
    const res = db.updateOpportunity(confirmedOpp.id, { status: 'Quoted' }, adminActor);
    const updated = res.opp;
    assert.equal(updated.status, 'Quoted', 'Status should be Quoted');
    assert.equal(updated.isPromoted, true, 'isPromoted must remain true');
    assert.ok(updated.creatioId, 'creatioId must remain preserved');
  });
});
