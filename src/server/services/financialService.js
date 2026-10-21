/**
 * Financial Calculation Service — Noventiq Commercial Operations
 * Enforces strict financial calculations and zero-division protection.
 */

function calculateGrossProfit(revenue, marginPct) {
  const rev = parseFloat(revenue) || 0;
  const mp = parseFloat(marginPct) || 0;
  if (rev === 0) return 0;
  return Math.round((rev * (mp / 100)) * 100) / 100;
}

function calculateMarginPercentage(revenue, grossProfit) {
  const rev = parseFloat(revenue) || 0;
  const gp = parseFloat(grossProfit) || 0;
  if (rev <= 0) return 0;
  return Math.round(((gp / rev) * 100) * 10) / 10;
}

function calculateAttainment(actualGP, targetQuota) {
  const actual = parseFloat(actualGP) || 0;
  const target = parseFloat(targetQuota) || 0;
  if (target <= 0) return 0;
  return Math.round(((actual / target) * 100) * 10) / 10;
}

function calculateGap(actualGP, targetQuota) {
  const actual = parseFloat(actualGP) || 0;
  const target = parseFloat(targetQuota) || 0;
  return Math.round((actual - target) * 100) / 100;
}

module.exports = {
  calculateGrossProfit,
  calculateMarginPercentage,
  calculateAttainment,
  calculateGap
};
