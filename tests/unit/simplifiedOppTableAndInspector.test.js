const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const xlsx = require('xlsx');
const db = require('../../src/server/config/db');

test('Simplified Opportunity Table & Details Inspector Verification Suite', async (t) => {
  const htmlPath = path.join(__dirname, '../../src/client/index.html');
  const htmlContent = fs.readFileSync(htmlPath, 'utf8');

  await t.test('1. Sticky Table Header CSS & Responsive Viewport Container', () => {
    assert.ok(htmlContent.includes('position: sticky;'), 'Table header has position sticky');
    assert.ok(htmlContent.includes('top: 0;'), 'Sticky top is 0');
    assert.ok(htmlContent.includes('z-index: 25;'), 'Z-index ensures header remains above rows');
    assert.ok(htmlContent.includes('box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);'), 'Drop shadow applied for frozen separation');
  });

  await t.test('2. Simplified 7-Column Opportunity Table Header', () => {
    const oppTheadMatch = htmlContent.match(/<table[^>]*id="opportunity-data-table"[^>]*>[\s\S]*?<\/thead>/i);
    assert.ok(oppTheadMatch, 'opportunity-data-table thead found');
    const thead = oppTheadMatch[0];

    // Verify 7 specific columns in the thead
    assert.ok(thead.includes('>Team</span>'), 'Header 1: Team exists');
    assert.ok(thead.includes('>AM</span>'), 'Header 2: AM exists');
    assert.ok(thead.includes('>Customer Name</span>'), 'Header 3: Customer Name exists');
    assert.ok(thead.includes('>Status</span>'), 'Header 4: Status exists');
    assert.ok(thead.includes('>Opportunity Name</span>'), 'Header 5: Opportunity Name exists');
    assert.ok(thead.includes('>Action</span>'), 'Header 6: Action exists');
    assert.ok(thead.includes('>Remarks & Details</span>'), 'Header 7: Remarks & Details exists');

    // Verify table doesn't have former bloated standalone columns
    assert.ok(!thead.includes('>Billing Type</span>'), 'Billing Type removed from default visible table');
    assert.ok(!thead.includes('>Deal $ Tranche</span>'), 'Deal Tranche removed from default visible table');
    assert.ok(!thead.includes('>Copilot Eligible</span>'), 'Copilot Eligible moved to Inspector');
  });

  await t.test('3. Top Filter Bar Alignment (Team Leader / Team is shared & visible)', () => {
    assert.ok(htmlContent.includes('id="filter-dd-team"'), 'Team dropdown filter exists in top filter bar');
    assert.ok(htmlContent.includes('id="lbl-team-title"'), 'Team title label exists for dynamic switching');
    assert.ok(htmlContent.includes("if (title) title.innerText = 'Team';"), 'Opportunity tracker mode renames title to Team');
  });

  await t.test('4. Download Official Upload Template Button & Route', () => {
    assert.ok(htmlContent.includes('/api/templates/opportunity-upload'), 'Template download link exists in portal');
    assert.ok(htmlContent.includes('Download Upload Template'), 'Download Upload Template button text is present');

    const templatePath = fs.existsSync(path.join(__dirname, '../../src/client/templates/Opportunity_Upload_Template.xlsx'))
      ? path.join(__dirname, '../../src/client/templates/Opportunity_Upload_Template.xlsx')
      : path.join(__dirname, '../../Opportunity_Upload_Template.xlsx');
    assert.ok(fs.existsSync(templatePath), 'Opportunity_Upload_Template.xlsx exists in workspace');

    const wb = xlsx.readFile(templatePath);
    assert.ok(wb.SheetNames.includes('Opportunity_Upload_Template'), 'Template contains Opportunity_Upload_Template sheet');
    assert.ok(wb.SheetNames.includes('Field_Guide_&_Instructions'), 'Template contains Field_Guide_&_Instructions sheet');

    const sheet1 = xlsx.utils.sheet_to_json(wb.Sheets['Opportunity_Upload_Template'], { header: 1 });
    const headers = sheet1[0];
    const expectedHeaders = [
      'Campaign', 'Team', 'AM', 'Customer Name', 'Status', 'Opportunity Name',
      'Revenue', 'FiscalQuarter', 'EndDate', 'Remarks', 'MainLineItem(Details)',
      'Seats(Details)', 'Segment(Details)', 'Copilot Seats Eligible'
    ];
    expectedHeaders.forEach(h => {
      assert.ok(headers.includes(h), `Header '${h}' must exist in template`);
    });
  });

  await t.test('5. Status Change Audit Logging & Timestamping in Backend', () => {
    if (db.getAllOpportunities().length === 0) {
      db.getAllOpportunities().push({
        id: 'OPP-TEST-AUDIT-01',
        customer: 'Test Audit Client',
        status: 'Open',
        remarksHistory: []
      });
    }
    const opps = db.getAllOpportunities();
    assert.ok(opps.length > 0, 'Opportunities available in database');
    const targetOpp = opps[0];
    const initialStatus = targetOpp.status;
    const testAdmin = { fullName: 'Test Super Admin', email: 'admin@noventiq.com', role: 'SuperAdmin' };

    const updateRes = db.updateOpportunity(targetOpp.id, { status: 'Quoted' }, testAdmin);
    assert.ok(!updateRes.error, 'Update should succeed');
    const updated = updateRes.opp;

    assert.strictEqual(updated.status, 'Quoted', 'Status updated to Quoted');
    assert.ok(updated.statusUpdatedAt, 'statusUpdatedAt timestamp recorded');
    assert.strictEqual(updated.statusUpdatedBy, 'Test Super Admin', 'statusUpdatedBy recorded correctly');

    const statusHistoryEntry = updated.remarksHistory.find(r => r.action === 'Status Change' && r.to === 'Quoted');
    assert.ok(statusHistoryEntry, 'Status Change event recorded in remarksHistory');
    assert.strictEqual(statusHistoryEntry.author, 'Test Super Admin');
    assert.ok(statusHistoryEntry.timestamp, 'Timestamp exists on audit history entry');

    // Revert status cleanly
    db.updateOpportunity(targetOpp.id, { status: initialStatus }, testAdmin);
  });

  await t.test('6. Remarks & Details Inspector Modal Structure & Confirmed Deal Resilience', () => {
    assert.ok(htmlContent.includes('id="inspector-details-card"'), 'inspector-details-card element exists');
    assert.ok(htmlContent.includes('id="insp-revenue"'), 'Revenue card exists in Inspector');
    assert.ok(htmlContent.includes('id="insp-fq"'), 'Fiscal quarter exists in Inspector');
    assert.ok(htmlContent.includes('id="insp-end-date"'), 'End date exists in Inspector');
    assert.ok(htmlContent.includes('id="insp-seats"'), 'Seats exists in Inspector');
    assert.ok(htmlContent.includes('id="insp-copilot"'), 'Copilot status exists in Inspector');
    assert.ok(htmlContent.includes('openOpportunityInspector'), 'openOpportunityInspector helper function exists');

    // Verify global safeVal is defined and handles quotes safely
    assert.ok(htmlContent.includes('function safeVal(v)'), 'safeVal helper is defined in script');
    const safeValMatch = htmlContent.match(/function safeVal\(v\)\s*\{[\s\S]*?\}/);
    assert.ok(safeValMatch, 'safeVal definition found');
    const safeVal = new Function('v', safeValMatch[0].replace(/function safeVal\(v\)\s*\{/, '').slice(0, -1));
    assert.strictEqual(safeVal('Test "Value"'), 'Test &quot;Value&quot;', 'safeVal escapes double quotes');
    assert.strictEqual(safeVal(null), '', 'safeVal safely handles null');
    assert.strictEqual(safeVal(undefined), '', 'safeVal safely handles undefined');
  });

  await t.test('7. Activity & Progress Velocity Report Components', () => {
    assert.ok(htmlContent.includes('id="velocity-report-table"'), 'velocity-report-table exists');
    assert.ok(htmlContent.includes('id="velocity-report-tbody"'), 'velocity-report-tbody exists');
    assert.ok(htmlContent.includes('setVelocityTimeframe'), 'setVelocityTimeframe function exists');
    assert.ok(htmlContent.includes('renderOpportunityVelocityReport'), 'renderOpportunityVelocityReport function exists');
  });
});

