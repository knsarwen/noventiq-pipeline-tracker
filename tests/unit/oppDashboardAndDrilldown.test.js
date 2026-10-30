const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

test('Opportunity Dashboard & Drilldown System Verification', async (t) => {
  const htmlPath = path.join(__dirname, '../../src/client/index.html');
  const htmlContent = fs.readFileSync(htmlPath, 'utf8');

  await t.test('HTML contains Screenshot 5 Dashboard components', () => {
    // 1. Gauges for Converted and Remaining
    assert.ok(htmlContent.includes('id="chart-opp-gauge-conv"'), 'Converted gauge container exists');
    assert.ok(htmlContent.includes('id="chart-opp-gauge-rem"'), 'Remaining gauge container exists');

    // 2. Quarter comparison bar chart
    assert.ok(htmlContent.includes('id="chart-opp-quarters"'), 'Quarter comparison bar chart container exists');

    // 3. 3 Colored highlight status cards (Blue=Open, Orange=In Progress, Green=Won)
    assert.ok(htmlContent.includes('id="sc5-card-open-rev"'), 'Open status card exists');
    assert.ok(htmlContent.includes('id="sc5-card-prog-rev"'), 'In Progress status card exists');
    assert.ok(htmlContent.includes('id="sc5-card-won-rev"'), 'Won status card exists');

    // 4. Priority Accounts table
    assert.ok(htmlContent.includes('id="sc5-priority-table"'), 'Priority campaign accounts table exists');

    // 5. Opportunities by Status chart
    assert.ok(htmlContent.includes('id="chart-opp-statuses"'), 'Opportunities by Status chart container exists');

    // 6. Opportunity Pipeline by Team Leader table
    assert.ok(htmlContent.includes('id="opp-team-summary-table"'), 'Opportunity Team Summary table exists');
  });

  await t.test('HTML contains Drilldown Modal and interactive hooks', () => {
    assert.ok(htmlContent.includes('id="drilldown-modal"'), 'Drilldown modal container exists');
    assert.ok(htmlContent.includes('id="drilldown-search-input"'), 'Drilldown search input exists');
    assert.ok(htmlContent.includes('id="drilldown-count-badge"'), 'Drilldown count badge exists');
    assert.ok(htmlContent.includes('openOppDrilldown('), 'openOppDrilldown function is defined');
    assert.ok(htmlContent.includes('renderDrilldownTable('), 'renderDrilldownTable function is defined');
    assert.ok(htmlContent.includes('exportDrilldownCsv('), 'exportDrilldownCsv function is defined');
    assert.ok(htmlContent.includes('viewDrilldownInMainTable('), 'viewDrilldownInMainTable function is defined');
  });

  await t.test('Backend contains robust /api/opportunities/confirm route and safeRemarksArray helper', () => {
    const serverPath = path.join(__dirname, '../../src/server/index.js');
    const serverContent = fs.readFileSync(serverPath, 'utf8');
    assert.ok(serverContent.includes('/api/opportunities/confirm'), 'POST /api/opportunities/confirm route registered in server');

    const dbPath = path.join(__dirname, '../../src/server/config/db.js');
    const dbContent = fs.readFileSync(dbPath, 'utf8');
    assert.ok(dbContent.includes('safeRemarksArray'), 'safeRemarksArray helper implemented in db.js');
  });
});
