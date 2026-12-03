const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { calculateNoventiqQuarter } = require('../../src/server/services/financialService');
const db = require('../../src/server/config/db');

test('Noventiq Fiscal Quarter Engine — Complete 24-Month Reference Verification', async (t) => {
  // Test reference mapping from user specification (Noventiq fiscal calendar starts April)
  const referenceMappings = [
    // FY27 (Current Fiscal Year: April 2026 - March 2027)
    { date: '2026-04', expected: 'Q1' },
    { date: '2026-05', expected: 'Q1' },
    { date: '2026-06', expected: 'Q1' },
    { date: '2026-07', expected: 'Q2' },
    { date: '2026-08', expected: 'Q2' },
    { date: '2026-09', expected: 'Q2' },
    { date: '2026-10', expected: 'Q3' },
    { date: '2026-11', expected: 'Q3' },
    { date: '2026-12', expected: 'Q3' },
    { date: '2027-01', expected: 'Q4' },
    { date: '2027-02', expected: 'Q4' },
    { date: '2027-03', expected: 'Q4' },

    // FY28 (Subsequent Fiscal Year: April 2027 - March 2028)
    { date: '2027-04', expected: "Q1'28" },
    { date: '2027-05', expected: "Q1'28" },
    { date: '2027-06', expected: "Q1'28" },
    { date: '2027-07', expected: "Q2'28" },
    { date: '2027-08', expected: "Q2'28" },
    { date: '2027-09', expected: "Q2'28" },
    { date: '2027-10', expected: "Q3'28" },
    { date: '2027-11', expected: "Q3'28" },
    { date: '2027-12', expected: "Q3'28" },
    { date: '2028-01', expected: "Q4'28" },
    { date: '2028-02', expected: "Q4'28" },
    { date: '2028-03', expected: "Q4'28" }
  ];

  await t.test('1. All 24 reference months map 100% accurately to Noventiq fiscal quarters', () => {
    referenceMappings.forEach(({ date, expected }) => {
      const calculated = calculateNoventiqQuarter(date);
      assert.strictEqual(calculated, expected, `Month ${date} must map to ${expected}, received: ${calculated}`);
    });
  });

  await t.test('2. Full ISO dates (YYYY-MM-DD) resolve to correct fiscal quarters', () => {
    assert.strictEqual(calculateNoventiqQuarter('2026-04-15'), 'Q1');
    assert.strictEqual(calculateNoventiqQuarter('2026-06-30'), 'Q1');
    assert.strictEqual(calculateNoventiqQuarter('2026-08-27'), 'Q2');
    assert.strictEqual(calculateNoventiqQuarter('2026-12-18'), 'Q3');
    assert.strictEqual(calculateNoventiqQuarter('2027-01-15'), 'Q4');
    assert.strictEqual(calculateNoventiqQuarter('2027-03-31'), 'Q4');
    assert.strictEqual(calculateNoventiqQuarter('2027-04-01'), "Q1'28");
    assert.strictEqual(calculateNoventiqQuarter('2027-09-15'), "Q2'28");
    assert.strictEqual(calculateNoventiqQuarter('2028-02-28'), "Q4'28");
  });

  await t.test('3. Empty, null, and invalid dates return empty string', () => {
    assert.strictEqual(calculateNoventiqQuarter(''), '');
    assert.strictEqual(calculateNoventiqQuarter(null), '');
    assert.strictEqual(calculateNoventiqQuarter(undefined), '');
    assert.strictEqual(calculateNoventiqQuarter('-'), '');
    assert.strictEqual(calculateNoventiqQuarter('invalid-date'), '');
  });

  await t.test('4. Ingestion automatically computes deal.quarter from Est. Inv. Date', () => {
    const actor = { role: 'SuperAdmin', email: 'sarwen.kumar@noventiq.com', fullName: 'Sarwen Kumar Naidu' };
    const records = [
      {
        'Opportunity ID': 'APAC-TEST-Q1',
        'Customer (Account)': 'Quarter Test Client 1',
        'Est. Inv. Date': '2026-05-15',
        'Invoice amount, $': 50000,
        'Profit, $': 10000
      },
      {
        'Opportunity ID': 'APAC-TEST-Q4',
        'Customer (Account)': 'Quarter Test Client 2',
        'Est. Inv. Date': '2027-02-20',
        'Invoice amount, $': 80000,
        'Profit, $': 20000
      },
      {
        'Opportunity ID': 'APAC-TEST-FY28',
        'Customer (Account)': 'Quarter Test Client 3',
        'Est. Inv. Date': '2027-05-10',
        'Invoice amount, $': 120000,
        'Profit, $': 30000
      }
    ];

    db.ingestPipelineRecords(records, actor);
    const deals = db.getPipelineDeals();

    const d1 = deals.find(d => d.id === 'APAC-TEST-Q1');
    assert.ok(d1, 'Deal 1 ingested');
    assert.strictEqual(d1.quarter, 'Q1', '2026-05-15 must compute to Q1');

    const d2 = deals.find(d => d.id === 'APAC-TEST-Q4');
    assert.ok(d2, 'Deal 2 ingested');
    assert.strictEqual(d2.quarter, 'Q4', '2027-02-20 must compute to Q4');

    const d3 = deals.find(d => d.id === 'APAC-TEST-FY28');
    assert.ok(d3, 'Deal 3 ingested');
    assert.strictEqual(d3.quarter, "Q1'28", "2027-05-10 must compute to Q1'28");
  });

  await t.test('5. Updating estInvDate recalculates deal.quarter dynamically', () => {
    const actor = { role: 'SuperAdmin', email: 'sarwen.kumar@noventiq.com', fullName: 'Sarwen Kumar Naidu' };
    const updated = db.updatePipelineDeal('APAC-TEST-Q1', { estInvDate: '2026-11-30' }, actor);
    assert.ok(!updated.error, 'Update succeeds');
    assert.strictEqual(updated.deal.quarter, 'Q3', 'Updated date 2026-11-30 must recalculate to Q3');

    const futureUpdate = db.updatePipelineDeal('APAC-TEST-Q1', { estInvDate: '2027-08-15' }, actor);
    assert.strictEqual(futureUpdate.deal.quarter, "Q2'28", "Updated date 2027-08-15 must recalculate to Q2'28");
  });

  await t.test('6. Frontend HTML contains Quarter column header and rendering logic', () => {
    const htmlPath = path.join(__dirname, '../../src/client/index.html');
    const html = fs.readFileSync(htmlPath, 'utf8');

    // Quarter <th> with Excel filter hook
    assert.ok(html.includes("openExcelFilter(event, 'pipeline', 'quarter')"), 'HTML must include Quarter column excel filter button');
    assert.ok(html.includes('<span>Quarter</span>'), 'HTML must include Quarter column header');

    // calculateNoventiqQuarter helper in client JS
    assert.ok(html.includes('function calculateNoventiqQuarter('), 'HTML client script must define calculateNoventiqQuarter');

    // Quarter badge in row rendering
    assert.ok(html.includes('title="Noventiq Fiscal Quarter (from Created Date)"'), 'HTML must render Noventiq Fiscal Quarter badge anchored on Created Date');
  });
});
