const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

test('Opportunity Tracker 13 Authoritative Statuses Verification', async (t) => {
  const htmlPath = path.join(__dirname, '../../src/client/index.html');
  const htmlContent = fs.readFileSync(htmlPath, 'utf8');

  const EXPECTED_STATUSES = [
    'Active-existing',
    'Appointment',
    'Call attempt',
    'Email sent',
    'Follow Up',
    'In Progress',
    'Lost',
    'No remarks yet',
    'Open',
    'Quoted',
    'Rejected',
    'Unreachable',
    'Won'
  ];

  await t.test('All 13 statuses are defined in OPPORTUNITY_STATUS_LIST', () => {
    EXPECTED_STATUSES.forEach(st => {
      assert.ok(htmlContent.includes(`'${st}'`), `Status '${st}' must be defined in index.html`);
    });
  });

  await t.test('Opportunity Data Table contains dynamic 13-status options template', () => {
    assert.ok(htmlContent.includes('OPPORTUNITY_STATUS_LIST.map'), 'Table renders status dropdown using OPPORTUNITY_STATUS_LIST');
    assert.ok(htmlContent.includes("updateCell('opportunity'"), 'Table status select triggers updateCell with opportunity tracker');
  });

  await t.test('Global Filter Dropdown renders all 13 statuses with Select All controls', () => {
    assert.ok(htmlContent.includes('OPPORTUNITY_STATUS_LIST.map(st => ({ value: st, label: st }))'), 'Filter menu maps all 13 statuses');
    assert.ok(htmlContent.includes('menu-opp-status'), 'menu-opp-status filter container exists');
  });

  await t.test('Macro Status Mapping categorizes all 13 statuses appropriately', () => {
    assert.ok(htmlContent.includes('function getOppMacroCategory'), 'getOppMacroCategory helper exists');
    assert.ok(htmlContent.includes('function getOppStatusBadge'), 'getOppStatusBadge helper exists');

    // Extract getOppMacroCategory implementation and test against the authoritative 4-box macro hierarchy
    const funcMatch = htmlContent.match(/function getOppMacroCategory\(status, isPromoted\)\s*\{[\s\S]*?\n    \}/);
    assert.ok(funcMatch, 'getOppMacroCategory definition extracted');
    const getOppMacroCategory = new Function('status', 'isPromoted', funcMatch[0].replace(/function getOppMacroCategory\(status, isPromoted\)\s*\{/, '').slice(0, -1));

    // 1. Confirmed bucket: Won, Confirmed, Quoted, or isPromoted=true
    assert.strictEqual(getOppMacroCategory('Won'), 'Confirmed', 'Won maps to Confirmed');
    assert.strictEqual(getOppMacroCategory('Confirmed'), 'Confirmed', 'Confirmed maps to Confirmed');
    assert.strictEqual(getOppMacroCategory('Quoted'), 'Confirmed', 'Quoted maps to Confirmed');
    assert.strictEqual(getOppMacroCategory('Open', true), 'Confirmed', 'isPromoted=true maps to Confirmed');

    // 2. Active Engagement bucket (In Progress)
    assert.strictEqual(getOppMacroCategory('In Progress'), 'In Progress');
    assert.strictEqual(getOppMacroCategory('Appointment'), 'In Progress');
    assert.strictEqual(getOppMacroCategory('Call attempt'), 'In Progress');
    assert.strictEqual(getOppMacroCategory('Email sent'), 'In Progress');
    assert.strictEqual(getOppMacroCategory('Follow Up'), 'In Progress');
    assert.strictEqual(getOppMacroCategory('Active-existing'), 'In Progress');

    // 3. Open Funnel bucket
    assert.strictEqual(getOppMacroCategory('Open'), 'Open');
    assert.strictEqual(getOppMacroCategory('No remarks yet'), 'Open');
    assert.strictEqual(getOppMacroCategory(''), 'Open');

    // 4. Closed / Out bucket
    assert.strictEqual(getOppMacroCategory('Lost'), 'Lost');
    assert.strictEqual(getOppMacroCategory('Rejected'), 'Lost');
    assert.strictEqual(getOppMacroCategory('Unreachable'), 'Lost');

    // Verify UI reflects Confirmed header and card
    assert.ok(htmlContent.includes('<th>Confirmed ($)</th>'), 'Team performance table has Confirmed ($) header');
    assert.ok(htmlContent.includes('>Confirmed</div>'), 'Highlight card displays Confirmed');
  });

  await t.test('Analytical Dashboard Bar Chart maps all 13 statuses dynamically', () => {
    assert.ok(htmlContent.includes('cats = [...OPPORTUNITY_STATUS_LIST]'), 'Bar chart categories match all 13 statuses');
    assert.ok(htmlContent.includes('chart-opp-statuses'), 'chart-opp-statuses element exists');
  });
});

