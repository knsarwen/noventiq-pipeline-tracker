const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('Excel Filter Dropdowns - index.html contains all 9 filter menu containers', () => {
  const htmlPath = path.join(__dirname, '../../src/client/index.html');
  const html = fs.readFileSync(htmlPath, 'utf8');

  const requiredMenus = [
    'menu-am',
    'menu-ss',
    'menu-quarter',
    'menu-team',
    'menu-commit',
    'menu-family',
    'menu-campaign',
    'menu-segment',
    'menu-opp-status'
  ];

  for (const menuId of requiredMenus) {
    assert.ok(html.includes(`id="${menuId}"`), `Missing dropdown container for ${menuId}`);
  }
});

test('Excel Filter Dropdowns - contains Select All and Deselect All controls in JS logic', () => {
  const htmlPath = path.join(__dirname, '../../src/client/index.html');
  const html = fs.readFileSync(htmlPath, 'utf8');

  assert.ok(html.includes('filter-select-all'), 'Missing .filter-select-all class in HTML/JS');
  assert.ok(html.includes('toggleDropdownSelectAll'), 'Missing toggleDropdownSelectAll function');
  assert.ok(html.includes('setDropdownAll'), 'Missing setDropdownAll function');
  assert.ok(html.includes('updateDropdownSelectAllState'), 'Missing updateDropdownSelectAllState tri-state function');
  assert.ok(html.includes('renderFilterDropdownMenu'), 'Missing renderFilterDropdownMenu builder');
  assert.ok(html.includes('setPopAll'), 'Missing setPopAll in column popover');
  assert.ok(html.includes('updatePopSelectAllMaster'), 'Missing updatePopSelectAllMaster in column popover');
});

test('Excel Filter Dropdowns - CSS styles provide sticky header and action buttons', () => {
  const htmlPath = path.join(__dirname, '../../src/client/index.html');
  const html = fs.readFileSync(htmlPath, 'utf8');

  assert.ok(html.includes('.filter-menu-header'), 'Missing .filter-menu-header CSS');
  assert.ok(html.includes('.filter-action-btn'), 'Missing .filter-action-btn CSS');
  assert.ok(html.includes('position: sticky'), 'Header should be sticky for scrolling');
});

