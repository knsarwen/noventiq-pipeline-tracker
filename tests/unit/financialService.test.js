const test = require('node:test');
const assert = require('node:assert/strict');
const {
  calculateGrossProfit,
  calculateMarginPercentage,
  calculateAttainment,
  calculateGap
} = require('../../src/server/services/financialService');

test('FinancialService - calculateGrossProfit standard calculation', () => {
  const gp = calculateGrossProfit(100000, 25.5);
  assert.equal(gp, 25500);
});

test('FinancialService - calculateGrossProfit zero revenue protection', () => {
  const gp = calculateGrossProfit(0, 25.5);
  assert.equal(gp, 0);
});

test('FinancialService - calculateMarginPercentage standard calculation', () => {
  const mp = calculateMarginPercentage(100000, 25500);
  assert.equal(mp, 25.5);
});

test('FinancialService - calculateMarginPercentage zero division protection', () => {
  const mp = calculateMarginPercentage(0, 5000);
  assert.equal(mp, 0);
});

test('FinancialService - calculateAttainment percentage', () => {
  const attainment = calculateAttainment(750000, 1000000);
  assert.equal(attainment, 75.0);
});

test('FinancialService - calculateGap deficit and surplus', () => {
  assert.equal(calculateGap(800000, 1000000), -200000); // Deficit
  assert.equal(calculateGap(1200000, 1000000), 200000); // Surplus
});
