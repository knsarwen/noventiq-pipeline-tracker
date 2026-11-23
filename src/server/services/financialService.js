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

/**
 * Calculates the Noventiq Fiscal Quarter based on date (Est. Inv. Date).
 * Noventiq Fiscal Year starts on April 1st:
 * - Current Fiscal Year (FY27 / 2026-04 to 2027-03):
 *   - Apr, May, Jun (04-06) -> 'Q1'
 *   - Jul, Aug, Sep (07-09) -> 'Q2'
 *   - Oct, Nov, Dec (10-12) -> 'Q3'
 *   - Jan, Feb, Mar (01-03) -> 'Q4'
 * - Subsequent Fiscal Years (e.g. FY28 / 2027-04 to 2028-03):
 *   - Apr, May, Jun -> "Q1'28"
 *   - Jul, Aug, Sep -> "Q2'28"
 *   - Oct, Nov, Dec -> "Q3'28"
 *   - Jan, Feb, Mar -> "Q4'28"
 * - Returns '' if date is empty or invalid.
 */
function calculateNoventiqQuarter(dateStr) {
  if (!dateStr) return '';
  const s = String(dateStr).trim();
  if (!s || s === '-' || s.toLowerCase() === 'null' || s.toLowerCase() === 'undefined') return '';

  const isoMatch = s.match(/^(\d{4})[-/.](\d{1,2})/);
  let year, month;
  if (isoMatch) {
    year = parseInt(isoMatch[1], 10);
    month = parseInt(isoMatch[2], 10);
  } else {
    const d = new Date(s);
    if (isNaN(d.getTime())) return '';
    year = d.getFullYear();
    month = d.getMonth() + 1;
  }

  if (!year || isNaN(year) || !month || isNaN(month) || month < 1 || month > 12) return '';

  let qNum = 1;
  let fyEndYear = year;
  if (month >= 4 && month <= 6) {
    qNum = 1;
    fyEndYear = year + 1;
  } else if (month >= 7 && month <= 9) {
    qNum = 2;
    fyEndYear = year + 1;
  } else if (month >= 10 && month <= 12) {
    qNum = 3;
    fyEndYear = year + 1;
  } else {
    qNum = 4;
    fyEndYear = year;
  }

  if (fyEndYear === 2027) {
    return `Q${qNum}`;
  }
  const shortYear = String(fyEndYear).slice(-2);
  return `Q${qNum}'${shortYear}`;
}

module.exports = {
  calculateGrossProfit,
  calculateMarginPercentage,
  calculateAttainment,
  calculateGap,
  calculateNoventiqQuarter
};
