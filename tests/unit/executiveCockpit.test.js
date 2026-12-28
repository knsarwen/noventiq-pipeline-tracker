const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const INDEX_HTML_PATH = path.join(__dirname, '../../src/client/index.html');
const COCKPIT_JS_PATH = path.join(__dirname, '../../src/client/js/executive-cockpit.js');

test('Executive Sales Cockpit sub-pages and script are wired in index.html', () => {
  const html = fs.readFileSync(INDEX_HTML_PATH, 'utf8');
  assert.ok(html.includes('id="dash-subnav-bar"'), 'Dashboard sub-navigation bar must exist');
  assert.ok(html.includes('id="dash-page-overview"'), 'Executive Overview sub-page container must exist');
  assert.ok(html.includes('id="dash-page-overall"'), 'Overall Number sub-page container must exist');
  assert.ok(html.includes('id="dash-page-specific"'), 'Specific KPI sub-page container must exist');
  assert.ok(html.includes('switchDashboardSubPage(\'overall\')'), 'Overall Number tab handler must exist');
  assert.ok(html.includes('switchDashboardSubPage(\'specific\')'), 'Specific KPI tab handler must exist');
  assert.ok(html.includes('<script src="/js/executive-cockpit.js"></script>'), 'executive-cockpit.js must be loaded');
  assert.ok(html.includes('refreshExecutiveCockpitIfActive'), 'Hook in switchToMainSection / applyGlobalFilters must exist');
  assert.ok(html.includes('id="quota-monthly-scope-type"'), 'Tab 2 Monthly/Quarterly Team & AM quota editor must exist');
  assert.ok(html.includes('data-lucide="bar-chart-2"'), 'Sub-nav must use professional Lucide icons');
  assert.ok(html.includes('<span>Chat Room</span>'), 'Nav tab must be renamed to Chat Room');
  assert.ok(!html.includes('totGP * 0.72'), 'Waterfall chart must not use synthetic 0.72 multiplier');
  assert.ok(!html.includes('amTargetGP * 9.078'), 'AM revenue target must not use synthetic 9.078 multiplier');
  assert.ok(!html.includes('Dec Quota: $151,069'), 'Must not contain hardcoded Amirul quota hint');
});

test('executive-cockpit.js parses cleanly and enforces confirmed business rules', () => {
  const code = fs.readFileSync(COCKPIT_JS_PATH, 'utf8');
  assert.doesNotThrow(() => new vm.Script(code, { filename: 'executive-cockpit.js' }), 'executive-cockpit.js must be valid JS');

  // Confirmed weightings: Committed 100%, At-Risk 80%, Upside 40%, Uncommitted 10%
  assert.ok(code.includes('committed: 1.0'), 'Committed must be 100%');
  assert.ok(code.includes('atRisk: 0.8'), 'Committed @ Risk must be 80%');
  assert.ok(code.includes('upside: 0.4'), 'Upside must be 40%');
  assert.ok(code.includes('uncommitted: 0.1'), 'Uncommitted must be 10%');

  // Confirmed Things To Check rules and Specific KPI sections
  assert.ok(code.includes('New Customer Pipeline'), 'New Customer section must exist');
  assert.ok(code.includes('AWS Pipeline'), 'AWS section must exist');
  assert.ok(code.includes('Managed Services Pipeline'), 'Managed Services section must exist');
  assert.ok(code.includes('Non-Services Deals with GP% > 80%'), 'GP% > 80% hygiene check must exist');
  assert.ok(code.includes('Past-Months Non-Committed Deals'), 'Past-months non-committed hygiene check must exist');

  // Open Code Review & Impeccable accessibility/security guards
  assert.ok(!/onclick="[^"]*'\$\{esc\(/.test(code), 'Must not interpolate escaped strings inside JS single-quoted onclick attributes');
  assert.ok(code.includes('data-customer='), 'Customer rows must use data-customer attribute');
  assert.ok(code.includes('data-deal-id='), 'Deal action buttons must use data-deal-id attribute');
  assert.ok(code.includes('cockpit-sticky-col'), 'Sticky customer column class must be present');
  assert.ok(code.includes('aria-modal'), 'Drilldown modal must expose aria-modal');
  assert.ok(code.includes("typeof pipelineData !== 'undefined'"), 'Must read lexical global pipelineData');
  assert.ok(code.includes("typeof systemTargets !== 'undefined'"), 'Must read lexical global systemTargets');
  assert.ok(code.includes("typeof currentUser !== 'undefined'"), 'Must read lexical global currentUser');
  assert.ok(code.includes('renderCommitBadge('), 'Color-coded commitment badges must be used');
  assert.ok(code.includes('cockpit-sec-gp') && code.includes('cockpit-sec-rev'), 'Distinct GP and Revenue section wrappers must exist');
  assert.ok(code.includes('custMatrices.uncommitted.gp') && code.includes('custMatrices.uncommitted.rev') && code.includes('4 Matrices'), 'Commitment breakdown must include Uncommitted (4 matrices) and switch with GP/Revenue toggle');
  assert.ok(code.includes('amProf.monthly') && code.includes('teamProf.monthly'), 'Must read .monthly quota maps');
  assert.ok(!code.includes('Quarter-Month (Created)'), 'Quarter-Month (Created) column and filter must be removed from Specific KPI tables');
  assert.ok(code.includes('onCockpitMetricChange') && code.includes('getGlobalLatestActualIdx'), 'Overall Rev/GP toggle and dynamic global actuals cutoff must exist');
  assert.ok(code.includes('Solution Family'), 'Solution Family column must exist on Things To Check tables');
  assert.ok(code.includes('onSpecificTableFilter') && code.includes('onSpecificTableSort'), 'Filter and sort handlers must exist on Specific KPI tables');
  assert.ok(code.includes("typeof filteredPipeline !== 'undefined'"), 'Cockpit must read top-bar filteredPipeline');
  assert.ok(code.includes('getOverallPipelineDeals') && code.includes('Includes Open + Won'), 'Overall Cockpit must decouple from table Commit/Quarter filters and include Open + Won (excluding Lost/Cancelled)');
  assert.ok(!code.includes('cockpit-scope-team-'), 'Duplicate Sales Scope Team dropdown must be removed');
});

test('normalizeCommitBucket classifies Committed vs Uncommitted vs At Risk vs Upside accurately', () => {
  const code = fs.readFileSync(COCKPIT_JS_PATH, 'utf8');
  const sandbox = { window: {} };
  sandbox.window = sandbox;
  vm.runInNewContext(code, sandbox);
  const classify = sandbox.__cockpitNormalizeCommitBucket;
  assert.equal(typeof classify, 'function');

  assert.equal(classify({ commitmentLevel: 'Committed' }), 'committed');
  assert.equal(classify({ commitmentLevel: 'Uncommitted' }), 'uncommitted');
  assert.equal(classify({ stage: 'Uncommitted' }), 'uncommitted');
  assert.equal(classify({ commitmentLevel: 'Open' }), 'uncommitted');
  assert.equal(classify({ commitmentLevel: '' }), 'uncommitted');
  assert.equal(classify({ commitmentLevel: 'Committed @ Risk' }), 'atRisk');
  assert.equal(classify({ commitmentLevel: 'At Risk' }), 'atRisk');
  assert.equal(classify({ commitmentLevel: 'Upside' }), 'upside');
});

test('FY27 All-in-One Excel Template parser ingests Country, Team, AM, and Actuals sheets cleanly', () => {
  const XLSX = require('xlsx');
  const code = fs.readFileSync(path.join(__dirname, '../../src/client/js/targets-excel.js'), 'utf8');
  const sandbox = { window: {}, XLSX };
  sandbox.window = sandbox;
  vm.runInNewContext(code, sandbox);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ['Field', 'Value'],
    ['Fiscal Year', 'FY27'],
    ['Full Year Revenue Target ($)', 70000000],
    ['Full Year GP Target ($)', 0],
    ['2026-04 (Apr 2026) GP Target ($)', 200000],
    ['2026-05 (May 2026) GP Target ($)', 300000]
  ]), 'Country_Targets');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ['Team', 'Annual Revenue Target ($)', 'Annual GP Target ($)', 'Q1 GP ($)', 'Q2 GP ($)', 'Q3 GP ($)', 'Q4 GP ($)', '2026-04 (Apr 2026)'],
    ['Lily', 25000000, 0, 0, 0, 0, 0, 115000]
  ]), 'Team_Quotas');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ['Account Manager', 'Team', 'Annual Revenue Target ($)', 'Annual GP Target ($)', 'Q1 GP ($)', 'Q2 GP ($)', 'Q3 GP ($)', 'Q4 GP ($)', '2026-04 (Apr 2026)'],
    ['Syafiq', 'Lily', 5000000, 500000, 125000, 125000, 125000, 125000, 40000]
  ]), 'AM_Quotas');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ['Scope Type', 'Scope Name', 'Q1 GP ($)', 'Q2 GP ($)', 'Q3 GP ($)', 'Q4 GP ($)', '2026-04 (Apr 2026)'],
    ['Country', 'Country Total', 0, 0, 0, 0, 180000],
    ['Team', 'Lily', 0, 0, 0, 0, 95000]
  ]), 'Monthly_Actuals');

  const { payload, stats } = sandbox.__parseFullTargetsWorkbook(wb);
  assert.equal(stats.teamCount, 1);
  assert.equal(stats.amCount, 1);
  assert.equal(stats.actualCount, 2);
  assert.equal(payload.revTarget, 70000000);
  assert.equal(payload.gpTarget, 500000);
  assert.equal(payload.teamTargets.Lily.gpTarget, 115000);
  assert.equal(payload.amTargets.Syafiq, 500000);
  assert.equal(payload.actualMarginMonthly['2026-04'], 180000);
  assert.equal(payload.actualMarginMonthlyByTeam.Lily['2026-04'], 95000);
});

test('SS_KPI KPIs_SS parser sums Tier 1+2+3 Services GP, captures Product Revenue/ACR, and excludes Cost Allocation & Copilot Seats', () => {
  const XLSX = require('xlsx');
  const targetsJs = fs.readFileSync(path.join(__dirname, '../../src/client/js/targets-excel.js'), 'utf8');
  const ctx = {
    window: { XLSX },
    XLSX,
    systemTargets: {},
    activeDirectoryUsers: [
      { fullName: 'Jeremy Lim', role: 'SolutionSalesManager', assignedTeam: '', isActive: 1 },
      { fullName: 'Dany Mochtar', role: 'SolutionSalesLead', assignedTeam: 'Azure', isActive: 1 }
    ],
    pipelineData: []
  };
  ctx.global = ctx;
  ctx.window.activeDirectoryUsers = ctx.activeDirectoryUsers;
  vm.runInNewContext(targetsJs, ctx);

  const wb = XLSX.utils.book_new();
  const kpiRows = [
    ['', 'KPI', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December', 'January', 'February', 'March', 'Q1', 'Total'],
    ['', 'Jeremy Lim', '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
    ['', 'Tier 1 Services Gross Profit', 10000, 10000, 10000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 30000, 30000],
    ['', 'Tier 2 Services Gross Profit', 5000, 5000, 5000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 15000, 15000],
    ['', 'Tier 3 Services Gross Profit', 2000, 2000, 2000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 6000, 6000],
    ['', 'Product Revenue', 100000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 100000, 100000],
    ['', 'Services Cost Allocation', -4000, -4000, -4000, 0, 0, 0, 0, 0, 0, 0, 0, 0, -12000, -12000],
    ['', 'Copilot Seats', 500, 500, 500, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1500, 1500],
    ['', 'Contract Renewal Rate > 95%', 0.96, 0.96, 0.96, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.96, 0.96],
    ['', 'Azure', '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
    ['', 'Tier 1 Services Gross Profit', 8000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 8000, 8000],
    ['', 'Tier 2 Services Gross Profit', 4000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 4000, 4000],
    ['', 'ACR', 50000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 50000, 50000]
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(kpiRows), 'KPIs_SS');

  const { payload } = ctx.window.__parseFullTargetsWorkbook(wb);
  assert.equal(payload.ssManagerTargets.gpTarget, 51000, '30k + 15k + 6k = 51k (excludes Cost Allocation, Copilot Seats, Renewal Rate)');
  assert.equal(payload.ssManagerTargets.revTarget, 100000);
  assert.equal(payload.ssTeamTargets.Azure.gpTarget, 12000, '8k + 4k = 12k');
  assert.equal(payload.ssTeamTargets.Azure.revTarget, 50000);
});
