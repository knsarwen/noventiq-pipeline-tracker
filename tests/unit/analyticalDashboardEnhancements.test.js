const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const db = require('../../src/server/config/db');

test('Analytical Dashboard 5-Tier System & Architecture Verification', async (t) => {
  const htmlPath = path.join(__dirname, '../../src/client/index.html');
  const html = fs.readFileSync(htmlPath, 'utf8');

  await t.test('Tier 1: Universal Excel-Style Filter Bar contains all 9 required criteria including Quarter', () => {
    // Check Universal Filter Bar container
    assert.ok(html.includes('class="filter-bar"'), 'Filter bar must exist in client markup');

    // All dropdown menus
    assert.ok(html.includes('id="filter-dd-team"'), 'Team Leader filter container exists');
    assert.ok(html.includes('id="menu-team"'), 'menu-team container exists');

    assert.ok(html.includes('id="filter-dd-am"'), 'Account Manager filter container exists');
    assert.ok(html.includes('id="menu-am"'), 'menu-am container exists');

    assert.ok(html.includes('id="filter-dd-campaign"'), 'Campaign filter container exists');
    assert.ok(html.includes('id="menu-campaign"'), 'menu-campaign container exists');

    assert.ok(html.includes('id="filter-dd-status"'), 'Status filter container exists');
    assert.ok(html.includes('id="menu-status"'), 'menu-status container exists');

    assert.ok(html.includes('id="filter-dd-commit"'), 'Commitment Level filter container exists');
    assert.ok(html.includes('id="menu-commit"'), 'menu-commit container exists');

    assert.ok(html.includes('id="filter-dd-family"'), 'Solution Family filter container exists');
    assert.ok(html.includes('id="menu-family"'), 'menu-family container exists');

    assert.ok(html.includes('id="filter-dd-ss"'), 'Solution Sales filter container exists');
    assert.ok(html.includes('id="menu-ss"'), 'menu-ss container exists');

    assert.ok(html.includes('id="filter-dd-quarter"'), 'Visible Quarter dropdown filter container exists');
    assert.ok(html.includes('id="menu-quarter"'), 'menu-quarter container exists');
    assert.ok(html.includes('id="lbl-quarter"'), 'Quarter label element exists');

    // Reset and Search
    assert.ok(html.includes('id="filter-search"'), 'Search input exists');
    assert.ok(html.includes('resetFilters()'), 'Reset filters function call exists');
  });

  await t.test('Tier 2: Dual Executive KPI Cards (Revenue Performance & Margin Performance)', () => {
    // Revenue Performance Row
    assert.ok(html.includes('Revenue Performance'), 'Revenue Performance header exists');
    assert.ok(html.includes('id="kpi-quota-rev"'), 'Quota Revenue element exists');
    assert.ok(html.includes('id="kpi-rev"'), 'Forecast Revenue element exists');
    assert.ok(html.includes('id="kpi-attain-rev-pct"'), 'Revenue Attainment % element exists');
    assert.ok(html.includes('id="attain-rev-bar"'), 'Revenue Attainment progress bar element exists');
    assert.ok(html.includes('id="gap-rev-val"'), 'Revenue Gap-to-Go element exists');

    // Margin Performance Row
    assert.ok(html.includes('Margin Performance'), 'Margin Performance header exists');
    assert.ok(html.includes('id="kpi-quota-gp"'), 'Quota Margin element exists');
    assert.ok(html.includes('id="kpi-gp"'), 'Forecast Margin element exists');
    assert.ok(html.includes('id="kpi-gp-pct"'), 'Blended Margin % element exists');
    assert.ok(html.includes('id="kpi-attain-gp-pct"'), 'Margin Attainment % element exists');
    assert.ok(html.includes('id="attain-gp-bar"'), 'Margin Attainment progress bar element exists');
    assert.ok(html.includes('id="gap-gp-val"'), 'Margin Gap-to-Go element exists');
    assert.ok(html.includes('id="btn-edit-target-quota"'), 'Edit Quota Target button exists');
    assert.ok(html.includes('id="kpi-quota-team-scope"'), 'Team Quota Scope label exists');
  });

  await t.test('Tier 2: Backend Targets Engine supports Country & Team Quotas', () => {
    const targets = db.getTargets();
    assert.ok(targets.revTarget >= 70000000, 'Country revenue quota must be ~$72.63M');
    assert.ok(targets.gpTarget >= 5500000, 'Country GP quota must be set');
    assert.ok(targets.teamTargets, 'teamTargets object must exist');
    assert.equal(targets.teamTargets.Lily.gpTarget, 2800000, "Lily's quota must be $2.80M GP");
    assert.equal(targets.teamTargets.Eddie.gpTarget, 3100000, "Eddie's quota must be $3.10M GP");
    assert.equal(targets.teamTargets.Edwin.gpTarget, 2400000, "Edwin's quota must be $2.40M GP");
    assert.ok(targets.monthlyGpTargets, 'monthlyGpTargets curve must exist for 12 months');
    assert.equal(Object.keys(targets.monthlyGpTargets).length, 12, 'Must have 12 monthly targets');

    // Verification of interactive target configuration form elements
    assert.ok(html.includes('id="target-input-fiscal-year"'), 'Fiscal Year target input exists');
    assert.ok(html.includes('id="target-input-lily-gp"'), "Lily's Team GP target input exists");
    assert.ok(html.includes('id="target-input-eddie-gp"'), "Eddie's Team GP target input exists");
    assert.ok(html.includes('id="target-input-edwin-gp"'), "Edwin's Team GP target input exists");
  });

  await t.test('Tier 3: Micro-Level Activity & Velocity Storyteller components exist', () => {
    // Header controls
    assert.ok(html.includes('id="btn-vel-daily"'), 'Daily button exists');
    assert.ok(html.includes('id="btn-vel-weekly"'), 'Weekly button exists');
    assert.ok(html.includes('id="btn-vel-monthly"'), 'Monthly button exists');
    assert.ok(html.includes('id="btn-vel-custom"'), 'Custom range button exists');
    assert.ok(html.includes('id="vel-custom-date-container"'), 'Custom date pickers container exists');
    assert.ok(html.includes('id="btn-vel-metric-count"'), 'Deal Count metric toggle exists');
    assert.ok(html.includes('id="btn-vel-metric-gp"'), 'Margin metric toggle exists');

    // Storyteller Narrative Box & Chart
    assert.ok(html.includes('id="velocity-storyteller-box"'), 'Storyteller box exists');
    assert.ok(html.includes('id="velocity-storyteller-text"'), 'Storyteller text element exists');
    assert.ok(html.includes('id="chart-activity-velocity"'), 'Stacked bar velocity canvas exists');

    // JS helper functions
    assert.ok(html.includes('function setStorytellerMode'), 'setStorytellerMode function defined');
    assert.ok(html.includes('function setStorytellerMetric'), 'setStorytellerMetric function defined');
    assert.ok(html.includes('function renderVelocityStoryteller'), 'renderVelocityStoryteller function defined');
  });

  await t.test('Tier 4: Category Distribution 3x Donuts & Top Accounts Table exist', () => {
    assert.ok(html.includes('id="chart-product-type"'), 'Product Type donut canvas exists');
    assert.ok(html.includes('id="chart-product-brand"'), 'Product Brand donut canvas exists');
    assert.ok(html.includes('id="chart-services-coe"'), 'Services COEs donut canvas exists');
    assert.ok(html.includes('id="top-accounts-table"'), 'Top Accounts table exists');
    assert.ok(html.includes('id="top-accounts-tbody"'), 'Top Accounts tbody exists');
  });

  await t.test('Tier 5: Forecast vs Quota Combo Chart with Monthly & Quarterly Toggle exists', () => {
    const normalizedHtml = html.replace(/\s+/g, ' ');
    assert.ok(normalizedHtml.includes('id="chart-monthly-quota-combo"'), 'Monthly combo chart canvas exists');
    assert.ok(normalizedHtml.includes('Forecast vs Quota Margin Performance'), 'Chart title exists');
    assert.ok(html.includes('id="btn-combo-monthly"'), 'Monthly button toggle exists');
    assert.ok(html.includes('id="btn-combo-quarterly"'), 'Quarterly button toggle exists');
    assert.ok(html.includes('function setComboGranularity'), 'setComboGranularity function defined');
    assert.ok(html.includes('function drilldownAccount'), 'drilldownAccount function defined');
  });

  await t.test('Tier 6: Cascading AM Dropdown, Searchable Filter Menus, AM Micro-Breakdown & Weighted Pipeline Table', () => {
    // 1. Cascading AM Dropdown & Filter Menu Search
    assert.ok(html.includes('function updateAMFilterDropdownForTeams'), 'updateAMFilterDropdownForTeams exists');
    assert.ok(html.includes('function filterDropdownSearch'), 'filterDropdownSearch exists');
    assert.ok(html.includes('filter-search-input'), 'filter-search-input class exists');

    // 2. Team & AM Breakdown with segmented tabs
    assert.ok(html.includes('id="tab-view-teams"'), 'tab-view-teams exists');
    assert.ok(html.includes('id="tab-view-eddie"'), 'tab-view-eddie exists');
    assert.ok(html.includes('id="tab-view-lily"'), 'tab-view-lily exists');
    assert.ok(html.includes('id="tab-view-edwin"'), 'tab-view-edwin exists');
    assert.ok(html.includes('function setTeamAMView'), 'setTeamAMView exists');
    assert.ok(html.includes('id="th-team-summary-name"'), 'Dynamic summary table header exists');

    // 3. Weighted Realization Table (Screenshot 4) & AM Micro-Level Scoping
    assert.ok(html.includes('id="weighted-commitment-table"'), 'weighted-commitment-table exists');
    assert.ok(html.includes('id="weighted-commitment-tbody"'), 'weighted-commitment-tbody exists');
    assert.ok(html.includes('id="select-weighted-am-scope"'), 'select-weighted-am-scope selector exists');
    assert.ok(html.includes('function setSelectedScopedAM'), 'setSelectedScopedAM function defined');
    assert.ok(html.includes('window.currentWeightedDeals'), 'window.currentWeightedDeals defined');
    assert.ok(html.includes('Weighted Amount, $'), 'Weighted Amount header exists');
    assert.ok(html.includes('Weighted Profit, $'), 'Weighted Profit header exists');
    assert.ok(html.includes('weight: 1.0'), 'Committed 100% weight exists');
    assert.ok(html.includes('weight: 0.8'), 'At Risk 80% weight exists');
    assert.ok(html.includes('weight: 0.4'), 'Upside 40% weight exists');
    assert.ok(html.includes('weight: 0.1'), 'Uncommitted 10% weight exists');
  });

  await t.test('Tier 7: Reliable Chart Drilldown, Zeroed Default Actuals & Editable Drilldown Modal Table', () => {
    // 1. Zeroed default actuals
    assert.ok(html.includes("const defaultQActs = { Q1: 0, Q2: 0, Q3: 0, Q4: 0 };"), 'defaultQActs must be zeroed');
    assert.ok(html.includes("'2026-04': 0, '2026-05': 0, '2026-06': 0"), 'defaultMActs must be zeroed across all months');

    // 2. Chart.js interaction index mode for 100% reliable click drilldown
    assert.ok(html.includes("interaction: { mode: 'index', intersect: false }"), 'Charts must have interaction index mode enabled');

    // 3. Lead Velocity today-anchored rolling buckets
    assert.ok(html.includes("getWeekMonday(today)"), 'Lead velocity must calculate week Monday from current today date');
    assert.ok(!html.includes("W1 (Apr 01-07)"), 'Hardcoded legacy April weekly buckets must be removed');

    // 4. Drilldown modal editable components
    assert.ok(html.includes("updateDrilldownCell('"), 'renderDrilldownTable must include updateDrilldownCell triggers');
    assert.ok(html.includes("window.updateDrilldownCell = updateDrilldownCell"), 'updateDrilldownCell must be exported to window');
    assert.ok(html.includes("openRemarksHistoryModal('pipeline'"), 'renderDrilldownTable must include remarks history notes button');

    // 4. viewDrilldownInMainTable navigates to table section
    assert.ok(html.includes("switchToMainSection('table')"), 'viewDrilldownInMainTable must switch main section to table');
  });

  await t.test('Tier 8: User Feedback Enhancements (GP%, Commas, YYYY-MM Filter, Q3 Nov Connection, Campaigns, Fiscal Year)', () => {
    // 1. Fiscal Year Selector
    assert.ok(html.includes('id="filter-dd-fy"'), 'Fiscal Year filter container exists');
    assert.ok(html.includes('id="menu-fy"'), 'menu-fy container exists');
    assert.ok(html.includes('id="lbl-fy"'), 'Fiscal Year label exists');
    assert.ok(html.includes('function calculateNoventiqFiscalYear'), 'calculateNoventiqFiscalYear helper exists');

    // Test calculateNoventiqFiscalYear logic directly
    const startIdx = html.indexOf('function calculateNoventiqFiscalYear');
    const endIdx = html.indexOf('window.calculateNoventiqFiscalYear = calculateNoventiqFiscalYear;');
    assert.ok(startIdx !== -1 && endIdx !== -1, 'calculateNoventiqFiscalYear function boundaries found');
    const fnCode = html.substring(startIdx, endIdx);
    const calcFY = new Function(fnCode + '\nreturn calculateNoventiqFiscalYear(arguments[0]);');
    assert.equal(calcFY('2026-04-15'), 'FY27', 'April 2026 is FY27');
    assert.equal(calcFY('2026-11-20'), 'FY27', 'November 2026 is FY27');
    assert.equal(calcFY('2027-03-31'), 'FY27', 'March 2027 is FY27');
    assert.equal(calcFY('2027-04-01'), 'FY28', 'April 2027 is FY28');
    assert.equal(calcFY('2025-10-10'), 'FY26', 'October 2025 is FY26 (treated as Previous FY in filter)');

    // 2. Line-by-Line GP% in Pipeline Records Table
    assert.ok(html.includes('<span>GP %</span>'), 'GP % column header exists in pipeline table');
    assert.ok(html.includes('id="margin-pipe-'), 'Dynamic margin-pipe-{id} row container exists');
    assert.ok(html.includes('invoiceAmount'), 'invoiceAmount support in updateCell exists');

    // 3. Number formatting with commas in tables and inputs
    assert.ok(html.includes('toLocaleString(undefined, {minimumFractionDigits:2, maximumFractionDigits:2})'), 'Number formatting with commas exists');
    assert.ok(html.includes("replace(/,/g,'')"), 'Comma cleanup on change/blur exists');

    // 4. Filter by Excel Date Tree (Year -> Month -> Day)
    assert.ok(html.includes("['createdOn', 'estInvDate', 'shipDate'].includes(colKey)"), 'createdOn/estInvDate/shipDate Excel Date Tree condition exists');
    assert.ok(html.includes('syncDateTreeParents'), 'Excel Date Tree tri-state checkbox helper exists');
    assert.ok(html.includes('dt-year-grp') && html.includes('dt-month-grp'), 'Excel Date Tree Year->Month->Day hierarchy exists');

    // 5. Q3 November Connection Fix (via Fiscal Quarter -> Month engine anchored on Created Date)
    assert.ok(
      html.includes('fmChecked.includes(`${itemFQ}-${itemMM}`)') || html.includes('fqChecked.includes(itemFQ)'),
      'Combined Fiscal Quarter/Month filter matches computed Noventiq quarter'
    );

    // 6. Campaign Blank Handling
    assert.ok(html.includes('hasEmptyCamp'), 'hasEmptyCamp detection exists');
    assert.ok(html.includes('(No Campaign) / (Blank)'), '(No Campaign) / (Blank) dropdown option exists');

    // 7. Pending Creatio Filter & Top-Row Sorting
    assert.ok(
      html.includes('if (filterOnlyCreatioPending && !Boolean(item.needsCreatioSync || item.pendingCreatioSync)) return false;'),
      'filterDataset must strictly filter by filterOnlyCreatioPending when toggled'
    );
    assert.ok(
      html.includes('value="pendingCreatio-desc"'),
      'Pipeline sort selector must include Pending Creatio First option'
    );
    const sortStart = html.indexOf('function sortDataset(arr, sortKey)');
    const sortEnd = html.indexOf('function formatMoney(val)', sortStart);
    assert.ok(sortStart !== -1 && sortEnd !== -1, 'sortDataset function boundaries found');
    const sortFn = new Function(html.substring(sortStart, sortEnd) + '\nsortDataset(arguments[0], arguments[1]); return arguments[0];');
    const mockDeals = [
      { id: 'D1', profit: 500000, needsCreatioSync: false },
      { id: 'D2', profit: 125000, needsCreatioSync: true },
      { id: 'D3', profit: 300000, needsCreatioSync: false },
      { id: 'D4', profit: 250000, needsCreatioSync: true }
    ];
    const sorted = sortFn([...mockDeals], 'pendingCreatio-desc');
    assert.equal(sorted[0].id, 'D4', 'Highest-profit Pending Creatio row must be pinned at row 1');
    assert.equal(sorted[1].id, 'D2', 'Second Pending Creatio row must be pinned at row 2');
    assert.equal(sorted[2].id, 'D1', 'Non-pending rows follow sorted by profit');
  });

  await t.test('Tier 9: Multi-Milestone Ingestion (APAC-10652), Payment Nature, Wider Opp Name & Refresh Time Indicator', () => {
    // 1. Frontend UI checks
    assert.ok(html.includes('id="dashboard-refresh-status-widget"'), 'Dashboard status & refresh widget exists');
    assert.ok(html.includes('Actual + Forecast'), 'This Dashboard is Actual + Forecast label exists');
    assert.ok(html.includes('id="dashboard-refresh-time"'), 'Refresh Time timestamp element exists');
    assert.ok(html.includes('function updateDashboardRefreshBanner'), 'updateDashboardRefreshBanner helper exists');
    assert.ok(html.includes('<span>Payment nature</span>'), 'Payment nature column header exists');
    assert.ok(html.includes("openExcelFilter(event, 'pipeline', 'paymentNature')"), 'Payment nature column filter exists');
    assert.ok(html.includes('min-width:250px;'), 'Opportunity Name column header is widened for readability');
    assert.ok(html.includes('min-width:230px; width:260px;'), 'Opportunity Name input width is widened for readability');

    // 2. Backend Multi-Milestone Ingestion & Refresh Meta checks
    const admin = { email: 'sarwen.kumar@noventiq.com', fullName: 'Sarwen Kumar Naidu', role: 'SuperAdmin' };
    const milestones = [
      { 'Id': 'guid-99652-1', 'Line ID': 'S.APAC-99652-1', 'Opportunity ID': 'APAC-99652', 'Customer (Account)': 'Test Multi', 'Est. Inv. Date': '2026-09-30', 'Invoice amount, $': 6000, 'Profit, $': 5520, 'Payment nature': 'Non-Recurring' },
      { 'Id': 'guid-99652-2', 'Line ID': 'S.APAC-99652-02', 'Opportunity ID': 'APAC-99652', 'Customer (Account)': 'Test Multi', 'Est. Inv. Date': '2026-09-30', 'Invoice amount, $': 18750, 'Profit, $': 17250, 'Payment nature': 'Non-Recurring' },
      { 'Id': 'guid-99652-3', 'Line ID': 'S.APAC-99652-04', 'Opportunity ID': 'APAC-99652', 'Customer (Account)': 'Test Multi', 'Est. Inv. Date': '2026-09-30', 'Invoice amount, $': 2400, 'Profit, $': 2400, 'Payment nature': 'Non-Recurring' },
      { 'Id': 'guid-99652-4', 'Line ID': 'S.APAC-99652-04', 'Opportunity ID': 'APAC-99652', 'Customer (Account)': 'Test Multi', 'Est. Inv. Date': '2026-12-29', 'Invoice amount, $': 80000, 'Profit, $': 73600, 'Payment nature': 'Non-Recurring' },
      { 'Id': 'guid-99652-5', 'Line ID': 'S.APAC-99652-05', 'Opportunity ID': 'APAC-99652', 'Customer (Account)': 'Test Multi', 'Est. Inv. Date': '2027-03-29', 'Invoice amount, $': 74000, 'Profit, $': 74000, 'Payment nature': 'Recurring' }
    ];

    const ingestRes = db.ingestPipelineRecords(milestones, admin);
    assert.equal(ingestRes.success, true, 'Multi-milestone ingestion succeeds');
    assert.ok(ingestRes.refreshMeta && ingestRes.refreshMeta.refreshedAt, 'Ingestion returns authoritative refreshMeta timestamp');
    assert.equal(ingestRes.refreshMeta.refreshedBy, 'Sarwen Kumar Naidu', 'Refresh meta tracks uploader name');

    const meta = db.getRefreshMeta();
    assert.equal(meta.refreshedAt, ingestRes.refreshMeta.refreshedAt, 'getRefreshMeta returns persisted ingestion timestamp');

    const allDeals = db.getPipelineDeals(admin, { all: true });
    const multiLines = allDeals.filter(d => (d.oppId || d.id) === 'APAC-99652');
    assert.equal(multiLines.length, 5, 'All 5 milestones of APAC-99652 (including duplicate Line ID S.APAC-99652-04) must be preserved as separate rows');
    const quarters = multiLines.map(d => d.quarter).sort();
    assert.deepEqual(quarters, ['Q2', 'Q2', 'Q2', 'Q3', 'Q4'], 'Milestones preserve Q2, Q3, and Q4 quarters');
    assert.ok(multiLines.every(d => String(d.id).startsWith('APAC-99652')), 'All milestone IDs keep APAC prefix for SQL sync');
    assert.ok(multiLines.some(d => d.paymentNature === 'Recurring'), 'Payment nature Recurring is extracted');

    // Re-uploading the same 5 rows updates instead of duplicating
    const reIngestRes = db.ingestPipelineRecords(milestones, admin);
    assert.equal(reIngestRes.importedCount, 0, 'Re-upload does not duplicate existing milestones');
    assert.equal(reIngestRes.updatedCount, 5, 'Re-upload updates all 5 milestones cleanly');
  });

  await t.test('Tier 10: Dec 3 Feedback Fixes (17 Items) & 4-Part Table UI/UX Upgrade', () => {
    // 1. Cross-filtering, Combined Fiscal Quarter Tree, Payment Nature Filter & Customer Type Fix
    assert.ok(html.includes('function cascadeUniversalFilterOptions('), 'Universal filter cross-filtering exists');
    assert.ok(html.includes('id="filter-dd-payment-nature"') && html.includes('id="menu-payment-nature"'), 'Payment nature universal filter exists');
    assert.ok(html.includes('fq-year-chk') && html.includes('fq-q-chk'), 'Combined Fiscal Year + Quarter expandable tree exists');

    // 2. Dashboard Actual Margin KPI, Layman Hover Tooltips, Summary Table Toggle & Created Date Velocity
    assert.ok(html.includes('id="kpi-actual-gp"') && html.includes('Actual + Forecast:'), 'Actual Margin KPI card and Actual+Forecast attainment exist');
    assert.ok(!html.includes('id="dashboard-scope-banner"'), 'Red executive banner removed per user request');
    assert.ok(html.includes('function openCreatioChangeLogModal(') && html.includes('function formatCreatioDiffLog('), 'Pending Creatio full field change log modal & Excel formatter exist');
    assert.ok(html.includes('function setSummaryTableMetric('), 'Team & Weighted summary Revenue/GP toggle exists');
    assert.ok(html.includes('anchored on Created Date'), 'Lead Velocity anchored on Created Date');

    // 3. Drilldown Created Date + Sorting, Remarks Input Order, Sales Leader & Others Team
    assert.ok(html.includes("sortDrilldown('createdOn')"), 'Drilldown modal includes sortable Created Date column');
    const remarksAddIdx = html.indexOf('id="remarks-add-box"');
    const remarksListIdx = html.indexOf('id="remarks-timeline-list"');
    assert.ok(remarksAddIdx !== -1 && remarksListIdx !== -1 && remarksAddIdx < remarksListIdx, 'Add Remark box appears above Activity Timeline');
    assert.ok(html.includes('Sales Leader') && html.includes('<option value="Others">Others</option>'), 'User Management supports Sales Leader label and Others team');

    // 4. 50-Row Pagination, FAB Clearance, Sticky Columns, Column Picker & Edit-on-Hover
    assert.ok(html.includes('pipeline: { page: 1, size: 50,'), 'Pipeline table defaults to 50 entries per page');
    assert.ok(html.includes('id="pipeline-page-size"'), 'Pipeline page size selector exists');
    assert.ok(html.includes('col-sticky-id') && html.includes('col-sticky-customer') && html.includes('col-sticky-actions'), 'Sticky left & right columns CSS/HTML exist');
    assert.ok(html.includes('id="btn-pipeline-cols"') && html.includes('setColumnPreset(\'core\')'), 'Columns visibility picker with Core/All presets exists');

    // 5. Backend: Created Date quarter derivation & Pending Creatio preservation across .xlsx re-upload
    const admin = { email: 'sarwen.kumar@noventiq.com', fullName: 'Sarwen Kumar Naidu', role: 'SuperAdmin' };
    const createdDeal = [{
      'Id': 'guid-tier10-1',
      'Opportunity ID': 'APAC-T10-001',
      'Customer (Account)': 'Tier 10 Corp',
      'Created on': '2026-10-15',
      'Est. Inv. Date': '2027-02-10',
      'Invoice amount, $': 50000,
      'Profit, $': 10000
    }];
    db.ingestPipelineRecords(createdDeal, admin);
    let deal = db.getPipelineDeals(admin, { all: true }).find(d => d.oppId === 'APAC-T10-001');
    assert.ok(deal, 'Tier 10 deal ingested');
    assert.equal(deal.createdOn, '2026-10-15', 'createdOn extracted from Created on column');
    assert.equal(deal.quarter, 'Q4', 'Quarter derived from Est. Inv. Date (Feb -> Q4), not Created Date (Oct -> Q3)');

    // Mark Pending Creatio via in-app edit, then re-upload .xlsx -> Pending Creatio must be preserved!
    db.updatePipelineDeal(deal.id, { status: 'Won' }, admin);
    deal = db.getPipelineDeals(admin, { all: true }).find(d => d.oppId === 'APAC-T10-001');
    assert.equal(deal.needsCreatioSync, true, 'Deal flagged Pending Creatio after edit');

    db.ingestPipelineRecords(createdDeal, admin);
    deal = db.getPipelineDeals(admin, { all: true }).find(d => d.oppId === 'APAC-T10-001');
    assert.equal(deal.needsCreatioSync, true, 'Pending Creatio flag preserved across new .xlsx upload');
  });
});
