const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

test('Client Script Syntax & Initialization Guard', () => {
  const htmlPath = path.join(__dirname, '../../src/client/index.html');
  const htmlContent = fs.readFileSync(htmlPath, 'utf8');

  const scriptMatches = htmlContent.match(/<script[\s\S]*?<\/script>/gi);
  assert.ok(scriptMatches && scriptMatches.length > 0, 'index.html contains scripts');

  for (let i = 0; i < scriptMatches.length; i++) {
    const rawCode = scriptMatches[i]
      .replace(/<script[^>]*>/i, '')
      .replace(/<\/script>/i, '');
    if (!rawCode.trim()) continue;

    // Verify syntax parses completely without throwing SyntaxError
    assert.doesNotThrow(() => {
      new Function(rawCode);
    }, `Script tag index ${i} has a SyntaxError`);
  }
});

