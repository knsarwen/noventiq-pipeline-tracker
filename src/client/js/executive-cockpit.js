/**
 * Executive Sales Cockpit (3 Sub-Pages under Analytical Dashboard)
 * 1. Executive Overview (existing charts & KPIs — untouched)
 * 2. Overall Number (Sales Cockpit): YTD Target vs Actual, FY27 Waterfall, Top N Customer Matrices
 * 3. Specific KPI & Things To Check: New Customer, AWS, Managed Services + Margin/Past-Due Hygiene
 *
 * All monetary figures are displayed in $k (USD thousands), dynamically computed from
 * window.pipelineData and window.systemTargets with zero hardcoded numbers.
 */
(function (global) {
  'use strict';

  const FY_LABEL = 'FY27';
  const FY_MONTHS = [
    { ym: '2026-04', label: 'Apr' },
    { ym: '2026-05', label: 'May' },
    { ym: '2026-06', label: 'Jun' },
    { ym: '2026-07', label: 'Jul' },
    { ym: '2026-08', label: 'Aug' },
    { ym: '2026-09', label: 'Sep' },
    { ym: '2026-10', label: 'Oct' },
    { ym: '2026-11', label: 'Nov' },
    { ym: '2026-12', label: 'Dec' },
    { ym: '2027-01', label: 'Jan' },
    { ym: '2027-02', label: 'Feb' },
    { ym: '2027-03', label: 'Mar' }
  ];
  const FY_MONTH_INDEX = Object.fromEntries(FY_MONTHS.map((m, i) => [m.ym, i]));

  const COMMIT_WEIGHTS = {
    committed: 1.0,
    atRisk: 0.8,      // Confirmed 80% (ignoring 60% Excel typo)
    upside: 0.4,
    uncommitted: 0.1
  };

  let activeDashSubPage = 'overview';
  const cockpitState = {
    team: 'ALL',
    am: 'ALL',
    topN: 10,
    specificLimit: 10,
    overallMetric: 'gp',
    initializedScope: false
  };

  const specificTableState = {};
  const CHAT_BUBBLE_SVG = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-2px;"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>';

  function getTableState(tblKey) {
    if (!specificTableState[tblKey]) {
      specificTableState[tblKey] = { search: '', commit: 'ALL', qm: 'ALL', sortCol: 'gp', sortDir: 'desc' };
    }
    return specificTableState[tblKey];
  }

  function formatCreatedQuarterMonth(deal) {
    const raw = deal && (deal.createdOn || (deal.details && deal.details.createdOn));
    const ym = extractYM(raw);
    if (!ym) return '-';
    const [yStr, mStr] = ym.split('-');
    const y = parseInt(yStr, 10);
    const m = parseInt(mStr, 10);
    if (!y || !m) return '-';
    const fy = m >= 4 ? (y + 1) : y;
    const q = m >= 4 && m <= 6 ? 'Q1' : (m >= 7 && m <= 9 ? 'Q2' : (m >= 10 && m <= 12 ? 'Q3' : 'Q4'));
    return `FY${String(fy).slice(-2)}-${q} (${ym})`;
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function ensureCockpitStyles() {
    if (document.getElementById('executive-cockpit-styles')) return;
    const style = document.createElement('style');
    style.id = 'executive-cockpit-styles';
    style.textContent = `
      .cockpit-card { background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:14px 16px; margin-bottom:14px; }
      .cockpit-table { width:100%; border-collapse:collapse; font-size:12px; }
      .cockpit-table th { background:#f8fafc; border-bottom:2px solid #cbd5e1; color:#1e293b; font-weight:700; padding:8px; white-space:nowrap; }
      .cockpit-table td { padding:7px 8px; border-bottom:1px solid #f1f5f9; font-variant-numeric:tabular-nums; }
      .cockpit-sticky-col { position:sticky; left:0; background:#ffffff; z-index:1; border-right:1px solid #f1f5f9; }
      thead .cockpit-sticky-col { background:#f8fafc; z-index:2; }
      tfoot .cockpit-sticky-col { background:#f1f5f9; z-index:2; }
      .cockpit-row-clickable { cursor:pointer; transition:background 0.12s ease; }
      .cockpit-row-clickable:hover, .cockpit-row-clickable:hover .cockpit-sticky-col { background:#f8fafc; }
      .cockpit-row-clickable:focus-visible, .cockpit-btn:focus-visible, .cockpit-select:focus-visible { outline:2px solid #1d4ed8; outline-offset:2px; }
      .cockpit-btn { padding:4px 9px; border:1px solid #cbd5e1; border-radius:6px; background:#ffffff; color:#0f2744; font-size:11px; font-weight:700; cursor:pointer; transition:background 0.12s ease, border-color 0.12s ease; }
      .cockpit-btn:hover { background:#f1f5f9; border-color:#94a3b8; }
      .cockpit-select { padding:6px 10px; border:1px solid #cbd5e1; border-radius:6px; font-size:12px; font-weight:600; color:#0f2744; background:#ffffff; min-height:32px; }
      .cockpit-sec-group { border-radius:12px; padding:14px; margin-bottom:18px; border:1px solid #e2e8f0; }
      .cockpit-sec-banner { display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; padding:10px 14px; border-radius:8px; margin-bottom:12px; color:#ffffff; }
      .cockpit-jump-pill { padding:5px 11px; border-radius:999px; border:1px solid #cbd5e1; background:#ffffff; color:#0f2744; font-size:11.5px; font-weight:700; cursor:pointer; text-decoration:none; transition:background 0.12s ease; }
      .cockpit-jump-pill:hover { background:#eff6ff; border-color:#93c5fd; }
      .cockpit-kpi-strip { display:grid; grid-template-columns:repeat(4, minmax(160px, 1fr)); gap:12px; margin-bottom:14px; }
      .cockpit-kpi-tile { background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:12px 14px; }
      @media (max-width:900px) { .cockpit-kpi-strip { grid-template-columns:repeat(2, 1fr); } }
    `;
    document.head.appendChild(style);
  }

  function fmtK(usdValue, showZeroDash) {
    const k = (Number(usdValue) || 0) / 1000;
    if (showZeroDash && Math.abs(k) < 0.05) return '<span style="color:#64748b;" aria-label="0">-</span>';
    return k.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  }

  function fmtPct(num, denom) {
    if (!denom || denom <= 0) return '0%';
    return Math.round((num / denom) * 100) + '%';
  }

  function getCurrentUserObj() {
    return (typeof currentUser !== 'undefined' && currentUser) ? currentUser : (global.currentUser || {});
  }

  function getPipelineDeals() {
    const arr = (typeof filteredPipeline !== 'undefined' && Array.isArray(filteredPipeline))
      ? filteredPipeline
      : ((typeof pipelineData !== 'undefined' && Array.isArray(pipelineData)) ? pipelineData : global.pipelineData);
    return Array.isArray(arr) ? arr : [];
  }

  // Overall Number (Sales Cockpit) reads full pipelineData (scoped by RBAC + Team/AM) so table Commit/Quarter/Column filters never zero out future months or risk/upside tiers
  function getOverallPipelineDeals() {
    const raw = (typeof pipelineData !== 'undefined' && Array.isArray(pipelineData) && pipelineData.length > 0)
      ? pipelineData
      : (Array.isArray(global.pipelineData) && global.pipelineData.length > 0 ? global.pipelineData : null);
    if (raw) return raw;
    return getPipelineDeals();
  }

  function getSystemTargetsObj() {
    return (typeof systemTargets !== 'undefined' && systemTargets) ? systemTargets : (global.systemTargets || {});
  }

  function getUserScopePolicy() {
    const u = getCurrentUserObj();
    const role = String(u.role || 'AccountManager').trim();
    const fullName = String(u.fullName || '').trim();
    const assignedTeam = String(u.assignedTeam || '').trim();

    if (role === 'AccountManager') {
      return { role, canSelectTeam: false, canSelectAM: false, fixedTeam: assignedTeam || 'ALL', fixedAM: fullName || u.email || 'ALL' };
    }
    if (role === 'TeamLeader') {
      return { role, canSelectTeam: false, canSelectAM: true, fixedTeam: assignedTeam || 'ALL', fixedAM: null };
    }
    if (role === 'SolutionSales') {
      return { role, canSelectTeam: false, canSelectAM: false, fixedTeam: assignedTeam || 'ALL', fixedAM: null, fixedSS: fullName || u.email || 'ALL' };
    }
    if (role === 'SolutionSalesLead') {
      return { role, canSelectTeam: false, canSelectAM: true, fixedTeam: assignedTeam || 'ALL', fixedAM: null, fixedSSTeam: assignedTeam || 'ALL' };
    }
    return { role, canSelectTeam: true, canSelectAM: true, fixedTeam: null, fixedAM: null };
  }

  function ensureCockpitScopeInitialized() {
    const policy = getUserScopePolicy();
    if (!cockpitState.initializedScope || cockpitState.lastRole !== policy.role) {
      cockpitState.team = policy.fixedTeam || 'ALL';
      cockpitState.am = policy.fixedAM || 'ALL';
      cockpitState.initializedScope = true;
      cockpitState.lastRole = policy.role;
    } else {
      if (policy.fixedTeam) cockpitState.team = policy.fixedTeam;
      if (policy.fixedAM) cockpitState.am = policy.fixedAM;
    }
    return policy;
  }

  function getActiveTopFilterScope() {
    const policy = getUserScopePolicy();
    if (policy.role === 'AccountManager') {
      return { team: policy.fixedTeam || 'ALL', am: policy.fixedAM || 'ALL', label: `AM: ${policy.fixedAM || 'My Deals'}` };
    }

    let selectedTeams = [];
    let selectedAMs = [];
    let selectedSSTeams = [];
    let totalTeams = 0;
    let totalAMs = 0;
    let totalSSTeams = 0;

    if (typeof document !== 'undefined') {
      const teamInputs = document.querySelectorAll('#menu-team input[type="checkbox"]:not(.filter-select-all)');
      totalTeams = teamInputs.length;
      teamInputs.forEach(cb => { if (cb.checked) selectedTeams.push(String(cb.value || '').trim()); });

      const amInputs = document.querySelectorAll('#menu-am input[type="checkbox"]:not(.filter-select-all)');
      totalAMs = amInputs.length;
      amInputs.forEach(cb => { if (cb.checked) selectedAMs.push(String(cb.value || '').trim()); });

      const ssTeamInputs = document.querySelectorAll('#menu-ss-team input[type="checkbox"]:not(.filter-select-all)');
      totalSSTeams = ssTeamInputs.length;
      ssTeamInputs.forEach(cb => { if (cb.checked) selectedSSTeams.push(String(cb.value || '').trim()); });
    }

    const isAllTeams = totalTeams === 0 || selectedTeams.length === totalTeams;
    const isAllAMs = totalAMs === 0 || selectedAMs.length === totalAMs;
    const isNoneAMs = totalAMs > 0 && selectedAMs.length === 0;
    const isAllSSTeams = totalSSTeams === 0 || selectedSSTeams.length === totalSSTeams;
    const ssTeams = !isAllSSTeams ? selectedSSTeams : [];

    let team = 'ALL';
    let teams = [];
    if (policy.role === 'TeamLeader' && policy.fixedTeam && policy.fixedTeam !== 'ALL') {
      team = selectedTeams.length === 1 ? selectedTeams[0] : policy.fixedTeam;
      teams = [policy.fixedTeam];
    } else if (!isAllTeams && selectedTeams.length === 1) {
      team = selectedTeams[0];
      teams = [selectedTeams[0]];
    } else if (!isAllTeams && selectedTeams.length > 1) {
      teams = selectedTeams;
    }

    const am = (!isAllAMs && selectedAMs.length === 1) ? selectedAMs[0] : 'ALL';
    const ams = (!isAllAMs && selectedAMs.length >= 1) ? selectedAMs : [];

    const parts = [];
    if (isNoneAMs) parts.push('No AM Selected');
    else if (am !== 'ALL') parts.push(`AM: ${am}`);
    else if (ams.length > 1) parts.push(`${ams.length} AMs`);
    if (team !== 'ALL') parts.push(`Team: ${team}`);
    else if (teams.length > 1) parts.push(teams.join(' + '));
    const label = parts.length > 0 ? parts.join(' · ') : 'Country Total (All Teams)';

    return { team, teams, am, ams, ssTeams, isNoneAMs, label };
  }

  function normalizeCommitBucket(deal) {
    const raw = String((deal && (deal.commitmentLevel || deal.stage)) || '').toLowerCase().trim();
    if (raw.includes('risk')) return 'atRisk';
    if (raw.includes('uncommitted') || raw === 'open' || raw === '') return 'uncommitted';
    if (raw === 'committed' || /\bcommitted\b/.test(raw)) return 'committed';
    if (raw.includes('upside')) return 'upside';
    return 'uncommitted';
  }

  function isExcludedStatus(deal) {
    const st = String(deal.status || '').toLowerCase().trim();
    return st === 'lost' || st === 'cancelled' || st === 'canceled' || st === 'won';
  }

  function isClosedDeadStatus(deal) {
    const st = String(deal.status || '').toLowerCase().trim();
    return st === 'lost' || st === 'cancelled' || st === 'canceled' || st === 'closed';
  }

  function extractYM(dateStr) {
    const m = String(dateStr || '').trim().match(/^(\d{4})-(\d{2})/);
    return m ? `${m[1]}-${m[2]}` : '';
  }

  function findCaseInsensitiveEntry(obj, key) {
    if (!obj || typeof obj !== 'object' || !key) return null;
    if (obj[key] !== undefined) return obj[key];
    const low = String(key).toLowerCase().trim();
    for (const k of Object.keys(obj)) {
      if (k.toLowerCase().trim() === low) return obj[k];
    }
    return null;
  }

  function buildMonthlyArrayFromMap(mapObj, fallbackAnnualTotal) {
    const arr = new Array(12).fill(0);
    if (mapObj && typeof mapObj === 'object') {
      let any = false;
      for (let i = 0; i < FY_MONTHS.length; i++) {
        const val = Number(mapObj[FY_MONTHS[i].ym] || 0);
        if (val) any = true;
        arr[i] = val;
      }
      if (any) return arr;
    }
    const annual = Number(fallbackAnnualTotal || 0);
    if (annual > 0) {
      const perMonth = annual / 12;
      for (let i = 0; i < 12; i++) arr[i] = perMonth;
    }
    return arr;
  }

  function renderCommitBadge(rawLabel) {
    const label = String(rawLabel || 'Uncommitted').trim() || 'Uncommitted';
    const low = label.toLowerCase();
    let bg = '#f1f5f9', fg = '#334155', bd = '#cbd5e1';
    if (low.includes('risk')) {
      bg = '#fef3c7'; fg = '#92400e'; bd = '#fde68a';
    } else if (low === 'committed' || low.includes('commit')) {
      bg = '#dcfce7'; fg = '#166534'; bd = '#bbf7d0';
    } else if (low.includes('upside')) {
      bg = '#ede9fe'; fg = '#5b21b6'; bd = '#ddd6fe';
    }
    return `<span style="display:inline-block; padding:3px 9px; border-radius:999px; background:${bg}; color:${fg}; border:1px solid ${bd}; font-size:11px; font-weight:700; white-space:nowrap;">${esc(label)}</span>`;
  }

  function buildMonthlyFromQuarterly(qObj) {
    if (!qObj || typeof qObj !== 'object') return null;
    const q1 = Number(qObj.Q1 || 0), q2 = Number(qObj.Q2 || 0), q3 = Number(qObj.Q3 || 0), q4 = Number(qObj.Q4 || 0);
    if ((q1 + q2 + q3 + q4) <= 0) return null;
    return [
      q1 / 3, q1 / 3, q1 / 3,
      q2 / 3, q2 / 3, q2 / 3,
      q3 / 3, q3 / 3, q3 / 3,
      q4 / 3, q4 / 3, q4 / 3
    ];
  }

  function getGlobalLatestActualIdx(t) {
    let maxIdx = -1;
    const scanMap = (m) => {
      if (!m || typeof m !== 'object') return;
      for (let i = 11; i > maxIdx; i--) {
        if ((Number(m[FY_MONTHS[i].ym]) || 0) > 0) {
          maxIdx = i;
          break;
        }
      }
    };
    scanMap(t.actualMarginMonthly);
    Object.values(t.actualMarginMonthlyByTeam || {}).forEach(scanMap);
    Object.values(t.actualMarginMonthlyByAM || {}).forEach(scanMap);
    scanMap(t.actualRevenueMonthly);
    Object.values(t.actualRevenueMonthlyByTeam || {}).forEach(scanMap);
    Object.values(t.actualRevenueMonthlyByAM || {}).forEach(scanMap);
    return maxIdx;
  }

  function resolveSingleAMTargetsAndActuals(t, amName, metricMode = 'gp') {
    const amProf = findCaseInsensitiveEntry(t.amQuotaProfiles, amName)
      || (typeof global.getAMQuotaProfile === 'function' ? global.getAMQuotaProfile(amName) : null);
    if (metricMode === 'rev') {
      const amRevMap = amProf && (amProf.monthlyRev || amProf.monthlyRevenueTargets);
      const rawRev = findCaseInsensitiveEntry(t.amRevTargets, amName);
      const amRevAnnual = (amProf && (amProf.annualRevTarget || amProf.totalRev || amProf.revTarget))
        || (typeof rawRev === 'object' && rawRev ? (rawRev.revTarget || rawRev.annualRevTarget) : rawRev)
        || 0;
      const targets = buildMonthlyArrayFromMap(amRevMap, amRevAnnual);
      const actuals = buildMonthlyArrayFromMap(findCaseInsensitiveEntry(t.actualRevenueMonthlyByAM, amName), 0);
      return { targets, actuals };
    }
    const amTargetMap = amProf && (amProf.monthly || amProf.monthlyGp || amProf.monthlyGpTargets || amProf.monthlyTargets);
    const rawAmTarget = findCaseInsensitiveEntry(t.amTargets, amName);
    const amAnnual = (amProf && (amProf.totalGP || amProf.gpTarget || amProf.gp))
      || (typeof rawAmTarget === 'object' && rawAmTarget ? (rawAmTarget.gpTarget || rawAmTarget.totalGP) : rawAmTarget)
      || 0;
    const amQArr = !amTargetMap && amProf && amProf.quarterly ? buildMonthlyFromQuarterly(amProf.quarterly) : null;
    const targets = amQArr || buildMonthlyArrayFromMap(amTargetMap, amAnnual);
    const actuals = buildMonthlyArrayFromMap(findCaseInsensitiveEntry(t.actualMarginMonthlyByAM, amName), 0);
    return { targets, actuals };
  }

  function resolveSingleTeamTargetsAndActuals(t, teamName, metricMode = 'gp') {
    const teamProf = findCaseInsensitiveEntry(t.teamQuotaProfiles, teamName)
      || (typeof global.getTeamQuotaProfile === 'function' ? global.getTeamQuotaProfile(teamName) : null);
    const rawTeamTarget = findCaseInsensitiveEntry(t.teamTargets, teamName);
    if (metricMode === 'rev') {
      const teamRevMap = teamProf && (teamProf.monthlyRev || teamProf.monthlyRevenueTargets);
      const teamRevAnnual = (teamProf && (teamProf.annualRevTarget || teamProf.totalRev || teamProf.revTarget))
        || (typeof rawTeamTarget === 'object' && rawTeamTarget ? (rawTeamTarget.revTarget || rawTeamTarget.annualRevTarget) : 0)
        || 0;
      const targets = buildMonthlyArrayFromMap(teamRevMap, teamRevAnnual);
      const actuals = buildMonthlyArrayFromMap(findCaseInsensitiveEntry(t.actualRevenueMonthlyByTeam, teamName), 0);
      return { targets, actuals };
    }
    const teamTargetMap = teamProf && (teamProf.monthly || teamProf.monthlyGp || teamProf.monthlyGpTargets || teamProf.monthlyTargets);
    const teamAnnual = (teamProf && (teamProf.totalGP || teamProf.gpTarget || teamProf.gp))
      || (typeof rawTeamTarget === 'object' && rawTeamTarget ? (rawTeamTarget.gpTarget || rawTeamTarget.totalGP) : rawTeamTarget)
      || 0;
    const teamQArr = !teamTargetMap
      ? buildMonthlyFromQuarterly((teamProf && teamProf.quarterly) || (rawTeamTarget && rawTeamTarget.qTargets))
      : null;
    const targets = teamQArr || buildMonthlyArrayFromMap(teamTargetMap, teamAnnual);
    const actuals = buildMonthlyArrayFromMap(findCaseInsensitiveEntry(t.actualMarginMonthlyByTeam, teamName), 0);
    return { targets, actuals };
  }

  function resolveTargetsAndActuals(metricMode = 'gp') {
    const t = getSystemTargetsObj();
    const { team, teams, am, ams, ssTeams, isNoneAMs } = getActiveTopFilterScope();
    const u = (typeof currentUser !== 'undefined' && currentUser) ? currentUser : global.currentUser;
    const uRole = u && u.role ? String(u.role) : '';

    let monthlyTargets = new Array(12).fill(0);
    let monthlyActuals = new Array(12).fill(0);

    if (uRole === 'ProjectManager' || uRole === 'BDM' || uRole === 'ApacSalesViewer' || isNoneAMs) {
      // Project Managers, BDM, APAC Sales Viewer, and empty AM selection do not carry Country/Team/AM targets
    } else if (uRole === 'SolutionSalesManager') {
      if (ssTeams && ssTeams.length > 0) {
        ssTeams.forEach(ssTeam => {
          const st = findCaseInsensitiveEntry(t.ssTeamTargets, ssTeam) || {};
          const qArr = metricMode !== 'rev' && !st.monthly && st.qTargets ? buildMonthlyFromQuarterly(st.qTargets) : null;
          const tArr = metricMode === 'rev'
            ? buildMonthlyArrayFromMap(st.monthlyRev, st.revTarget || 0)
            : (qArr || buildMonthlyArrayFromMap(st.monthly, st.gpTarget || 0));
          const aArr = metricMode === 'rev'
            ? buildMonthlyArrayFromMap(findCaseInsensitiveEntry(t.ssActualRevenueMonthlyByTeam, ssTeam), 0)
            : buildMonthlyArrayFromMap(findCaseInsensitiveEntry(t.ssActualMarginMonthlyByTeam, ssTeam), 0);
          for (let i = 0; i < 12; i++) {
            monthlyTargets[i] += tArr[i];
            monthlyActuals[i] += aArr[i];
          }
        });
      } else {
        const mgr = t.ssManagerTargets || {};
        if (metricMode === 'rev') {
          monthlyTargets = buildMonthlyArrayFromMap(mgr.monthlyRev, mgr.revTarget || 0);
          monthlyActuals = buildMonthlyArrayFromMap(t.actualRevenueMonthly, 0);
        } else {
          const qArr = !mgr.monthly && mgr.qTargets ? buildMonthlyFromQuarterly(mgr.qTargets) : null;
          monthlyTargets = qArr || buildMonthlyArrayFromMap(mgr.monthly, mgr.gpTarget || 0);
          monthlyActuals = buildMonthlyArrayFromMap(t.actualMarginMonthly, 0);
        }
      }
    } else if (uRole === 'SolutionSalesLead') {
      const ssTeam = String(u.assignedTeam || '').trim();
      const st = findCaseInsensitiveEntry(t.ssTeamTargets, ssTeam) || {};
      if (metricMode === 'rev') {
        monthlyTargets = buildMonthlyArrayFromMap(st.monthlyRev, st.revTarget || 0);
        monthlyActuals = buildMonthlyArrayFromMap(findCaseInsensitiveEntry(t.ssActualRevenueMonthlyByTeam, ssTeam), 0);
      } else {
        const qArr = !st.monthly && st.qTargets ? buildMonthlyFromQuarterly(st.qTargets) : null;
        monthlyTargets = qArr || buildMonthlyArrayFromMap(st.monthly, st.gpTarget || 0);
        monthlyActuals = buildMonthlyArrayFromMap(findCaseInsensitiveEntry(t.ssActualMarginMonthlyByTeam, ssTeam), 0);
      }
    } else if (uRole === 'SolutionSales') {
      const ssName = String(u.fullName || '').trim();
      const sm = findCaseInsensitiveEntry(t.ssMemberTargets, ssName) || {};
      if (metricMode === 'rev') {
        monthlyTargets = buildMonthlyArrayFromMap(sm.monthlyRev, sm.revTarget || 0);
        monthlyActuals = buildMonthlyArrayFromMap(findCaseInsensitiveEntry(t.ssActualRevenueMonthlyByMember, ssName), 0);
      } else {
        const qArr = !sm.monthly && sm.qTargets ? buildMonthlyFromQuarterly(sm.qTargets) : null;
        monthlyTargets = qArr || buildMonthlyArrayFromMap(sm.monthly, sm.gpTarget || 0);
        monthlyActuals = buildMonthlyArrayFromMap(findCaseInsensitiveEntry(t.ssActualMarginMonthlyByMember, ssName), 0);
      }
    } else if (uRole === 'AccountManager') {
      const res = resolveSingleAMTargetsAndActuals(t, u.fullName || '', metricMode);
      monthlyTargets = res.targets;
      monthlyActuals = res.actuals;
    } else if (uRole === 'TeamLeader') {
      if (ams && ams.length > 0) {
        ams.forEach(name => {
          const res = resolveSingleAMTargetsAndActuals(t, name, metricMode);
          for (let i = 0; i < 12; i++) {
            monthlyTargets[i] += res.targets[i];
            monthlyActuals[i] += res.actuals[i];
          }
        });
      } else if (am && am !== 'ALL') {
        const res = resolveSingleAMTargetsAndActuals(t, am, metricMode);
        monthlyTargets = res.targets;
        monthlyActuals = res.actuals;
      } else {
        const res = resolveSingleTeamTargetsAndActuals(t, u.assignedTeam || '', metricMode);
        monthlyTargets = res.targets;
        monthlyActuals = res.actuals;
      }
    } else if (ams && ams.length > 0) {
      ams.forEach(name => {
        const res = resolveSingleAMTargetsAndActuals(t, name, metricMode);
        for (let i = 0; i < 12; i++) {
          monthlyTargets[i] += res.targets[i];
          monthlyActuals[i] += res.actuals[i];
        }
      });
    } else if (am && am !== 'ALL') {
      const res = resolveSingleAMTargetsAndActuals(t, am, metricMode);
      monthlyTargets = res.targets;
      monthlyActuals = res.actuals;
    } else if (teams && teams.length > 0) {
      teams.forEach(tm => {
        const res = resolveSingleTeamTargetsAndActuals(t, tm, metricMode);
        for (let i = 0; i < 12; i++) {
          monthlyTargets[i] += res.targets[i];
          monthlyActuals[i] += res.actuals[i];
        }
      });
    } else if (team && team !== 'ALL') {
      const res = resolveSingleTeamTargetsAndActuals(t, team, metricMode);
      monthlyTargets = res.targets;
      monthlyActuals = res.actuals;
    } else if (metricMode === 'rev') {
      monthlyTargets = buildMonthlyArrayFromMap(t.monthlyRevTargets, t.revTarget || 0);
      monthlyActuals = buildMonthlyArrayFromMap(t.actualRevenueMonthly, 0);
    } else {
      monthlyTargets = buildMonthlyArrayFromMap(t.monthlyGpTargets, t.gpTarget || 0);
      monthlyActuals = buildMonthlyArrayFromMap(t.actualMarginMonthly, 0);
    }

    let latestActualIdx = getGlobalLatestActualIdx(t);
    for (let i = 11; i > latestActualIdx; i--) {
      if (monthlyActuals[i] > 0) {
        latestActualIdx = i;
        break;
      }
    }

    return { monthlyTargets, monthlyActuals, latestActualIdx };
  }

  function getScopeOptions() {
    const deals = getPipelineDeals();
    const users = Array.isArray(global.activeDirectoryUsers) ? global.activeDirectoryUsers : [];
    const teamSet = new Set();
    const amTeamMap = new Map();

    deals.forEach(d => {
      if (d.team) teamSet.add(String(d.team).trim());
      if (d.am) amTeamMap.set(String(d.am).trim(), String(d.team || '').trim());
    });
    users.forEach(u => {
      if (u.assignedTeam) teamSet.add(String(u.assignedTeam).trim());
      if (u.fullName && (u.role === 'AccountManager' || u.role === 'TeamLeader')) {
        if (!amTeamMap.has(u.fullName.trim())) {
          amTeamMap.set(u.fullName.trim(), String(u.assignedTeam || '').trim());
        }
      }
    });

    const teams = Array.from(teamSet).filter(Boolean).sort();
    const ams = Array.from(amTeamMap.entries())
      .filter(([, tm]) => cockpitState.team === 'ALL' || tm === cockpitState.team)
      .map(([name]) => name)
      .filter(Boolean)
      .sort();

    return { teams, ams };
  }

  function dealMatchesScope(d) {
    if (!d) return false;
    const u = getCurrentUserObj();
    const role = String(u.role || '').trim();
    const matchName = (a, b) => typeof global.namesMatchTokenOrderClient === 'function'
      ? global.namesMatchTokenOrderClient(a, b)
      : String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

    // 1. Authoritative RBAC enforcement (protects persona-switching and global pipelineData)
    if (role === 'TeamLeader') {
      const normT = typeof global.normalizeTeamScopeClient === 'function' ? global.normalizeTeamScopeClient : (s => String(s || '').trim().toLowerCase());
      if (normT(d.team) !== normT(u.assignedTeam)) return false;
    } else if (role === 'AccountManager') {
      if (!matchName(d.am, u.fullName)) return false;
    } else if (role === 'SolutionSalesLead') {
      if (typeof global.isSSTeamDealClient === 'function' && !global.isSSTeamDealClient(d, u)) return false;
    } else if (role === 'SolutionSales') {
      if (!matchName(d.ss || d.solutionSales, u.fullName)) return false;
    } else if (role === 'ProjectManager') {
      if (!matchName(d.projectManager || d.pm || (d.details && d.details.projectManager), u.fullName)) return false;
    } else if (role === 'BDM') {
      if (typeof global.isBdmDealClient === 'function' && !global.isBdmDealClient(d)) return false;
    }

    // 2. Top Filter Bar Scope (Team, AM, SS Team)
    const { teams, ams, ssTeams, isNoneAMs } = getActiveTopFilterScope();
    if (isNoneAMs) return false;
    if (teams && teams.length > 0) {
      const dt = String(d.team || '').trim().toLowerCase();
      if (!teams.some(t => String(t || '').trim().toLowerCase() === dt)) return false;
    }
    if (ams && ams.length > 0) {
      if (!ams.some(a => matchName(d.am, a))) return false;
    }
    if (ssTeams && ssTeams.length > 0) {
      const ssOwner = String(d.ss || d.solutionSales || '').trim();
      const dealSSTeam = typeof global.getSSTeamForSSOwnerClient === 'function'
        ? global.getSSTeamForSSOwnerClient(ssOwner)
        : 'Unassigned';
      const normDealSSTeam = dealSSTeam === 'Unassigned' ? '(Unassigned SS)' : dealSSTeam;
      if (!ssTeams.some(t => String(t || '').trim().toLowerCase() === normDealSSTeam.toLowerCase())) return false;
    }
    return true;
  }

  function renderScopeBarHtml(pageKey) {
    const { label } = getActiveTopFilterScope();
    const isOverall = pageKey === 'overall';
    const limitVal = isOverall ? cockpitState.topN : cockpitState.specificLimit;
    const limitOptions = isOverall ? [10, 20, 30, 40, 50] : [10, 20, 30, 40, 50, 9999];

    return `
      <div class="cockpit-card" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; padding:10px 16px;">
        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
          <span style="font-size:11.5px; font-weight:700; color:#475569; text-transform:uppercase; letter-spacing:0.4px;">Active Filter Scope:</span>
          <span style="padding:4px 10px; background:#eff6ff; border:1px solid #bfdbfe; border-radius:999px; font-size:12px; font-weight:700; color:#0f2744;">${esc(label)}</span>
          <span style="font-size:11px; color:#64748b;">Controlled by the top filter bar</span>
        </div>
        <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
          ${isOverall ? `
            <div style="display:inline-flex; background:#f1f5f9; border:1px solid #cbd5e1; border-radius:7px; padding:2px;" role="group" aria-label="Overall Metric Mode">
              <button type="button" onclick="window.onCockpitMetricChange('gp')" style="border:none; border-radius:5px; padding:4px 11px; font-size:11.5px; font-weight:700; cursor:pointer; background:${cockpitState.overallMetric !== 'rev' ? '#0f2744' : 'transparent'}; color:${cockpitState.overallMetric !== 'rev' ? '#ffffff' : '#475569'};">GP ($)</button>
              <button type="button" onclick="window.onCockpitMetricChange('rev')" style="border:none; border-radius:5px; padding:4px 11px; font-size:11.5px; font-weight:700; cursor:pointer; background:${cockpitState.overallMetric === 'rev' ? '#0f2744' : 'transparent'}; color:${cockpitState.overallMetric === 'rev' ? '#ffffff' : '#475569'};">Revenue ($)</button>
            </div>
          ` : ''}
          <label for="cockpit-limit-${pageKey}" style="font-size:12px; font-weight:600; color:#475569;">Show Rows:</label>
          <select id="cockpit-limit-${pageKey}" class="cockpit-select" onchange="window.onCockpitLimitChange('${pageKey}', this.value)">
            ${limitOptions.map(n => `<option value="${n}"${limitVal === n ? ' selected' : ''}>${n === 9999 ? 'All' : 'Top ' + n}</option>`).join('')}
          </select>
        </div>
      </div>
    `;
  }

  function renderMatrixTable(title, subtitle, rows, valueKey, topN, bucketKey) {
    const sorted = rows
      .filter(r => r.total > 0)
      .sort((a, b) => b.total - a.total)
      .slice(0, topN);

    const monthTotals = new Array(12).fill(0);
    let grandTotal = 0;
    sorted.forEach(r => {
      for (let i = 0; i < 12; i++) monthTotals[i] += r.months[i];
      grandTotal += r.total;
    });

    return `
      <div class="cockpit-card">
        <div style="display:flex; justify-content:space-between; align-items:baseline; margin-bottom:10px; flex-wrap:wrap; gap:6px;">
          <div>
            <span style="font-size:14px; font-weight:800; color:#0f2744;">${esc(title)}</span>
            ${subtitle ? `<span style="font-size:11.5px; color:#475569; margin-left:8px;">${esc(subtitle)}</span>` : ''}
          </div>
          <span style="font-size:11px; color:#475569;">Click or press Enter on any customer row to inspect deals</span>
        </div>
        <div style="overflow-x:auto;">
          <table class="cockpit-table">
            <thead>
              <tr>
                <th class="cockpit-sticky-col" style="text-align:left; min-width:170px;">Customer</th>
                ${valueKey === 'committedDesc' ? '<th style="text-align:left; min-width:180px;">Description</th>' : ''}
                ${FY_MONTHS.map(m => `<th style="text-align:right; min-width:56px;">${m.label}</th>`).join('')}
                <th style="text-align:right; min-width:74px; background:#eff6ff; color:#0f2744;">Total ($k)</th>
              </tr>
            </thead>
            <tbody>
              ${sorted.length === 0
                ? `<tr><td colspan="${valueKey === 'committedDesc' ? 15 : 14}" style="padding:14px; text-align:center; color:#475569;">No qualifying pipeline deals in remaining FY27 months.</td></tr>`
                : sorted.map(r => `
                  <tr class="cockpit-row-clickable" tabindex="0" role="button"
                    data-customer="${esc(r.customer)}" data-bucket="${esc(bucketKey)}"
                    onclick="window.handleCockpitRowClick(this)"
                    onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();window.handleCockpitRowClick(this);}">
                    <td class="cockpit-sticky-col" style="font-weight:700; color:#0f2744;">${esc(r.customer)}</td>
                    ${valueKey === 'committedDesc' ? `<td style="color:#334155; max-width:240px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${esc(r.desc)}">${esc(r.desc || '-')}</td>` : ''}
                    ${r.months.map(v => `<td style="text-align:right;">${fmtK(v, true)}</td>`).join('')}
                    <td style="text-align:right; font-weight:800; color:#0f2744; background:#f8fafc;">${fmtK(r.total, false)}</td>
                  </tr>
                `).join('')}
            </tbody>
            ${sorted.length > 0 ? `
              <tfoot>
                <tr style="background:#f1f5f9; border-top:2px solid #cbd5e1; font-weight:800; color:#0f2744;">
                  <td class="cockpit-sticky-col" colspan="${valueKey === 'committedDesc' ? 2 : 1}">Top ${sorted.length} Total ($k)</td>
                  ${monthTotals.map(v => `<td style="text-align:right;">${fmtK(v, true)}</td>`).join('')}
                  <td style="text-align:right; background:#dbeafe;">${fmtK(grandTotal, false)}</td>
                </tr>
              </tfoot>
            ` : ''}
          </table>
        </div>
      </div>
    `;
  }

  function renderOverallCockpit() {
    const container = document.getElementById('dash-page-overall');
    if (!container) return;

    const metricMode = cockpitState.overallMetric === 'rev' ? 'rev' : 'gp';
    const isRevMode = metricMode === 'rev';
    const metricShort = isRevMode ? 'Rev' : 'GP';
    const { monthlyTargets, monthlyActuals, latestActualIdx } = resolveTargetsAndActuals(metricMode);
    const deals = getOverallPipelineDeals();

    // Single-pass O(N) aggregation for Table 2 Waterfall & all 6 Customer x Month matrices
    const buckets = {
      committed: new Array(12).fill(0),
      atRisk: new Array(12).fill(0),
      upside: new Array(12).fill(0),
      uncommitted: new Array(12).fill(0)
    };

    const custMatrices = {
      committed: { gp: new Map(), rev: new Map() },
      atRisk: { gp: new Map(), rev: new Map() },
      upside: { gp: new Map(), rev: new Map() },
      uncommitted: { gp: new Map(), rev: new Map() }
    };

    function addCustomerEntry(bucket, metric, customer, desc, mIdx, val) {
      if (!val || val <= 0) return;
      const map = custMatrices[bucket][metric];
      let entry = map.get(customer);
      if (!entry) {
        entry = { customer, desc: desc || '', months: new Array(12).fill(0), total: 0, maxDealVal: 0 };
        map.set(customer, entry);
      }
      entry.months[mIdx] += val;
      entry.total += val;
      if (val > entry.maxDealVal && desc) {
        entry.maxDealVal = val;
        entry.desc = desc;
      }
    }

    for (let i = 0; i < deals.length; i++) {
      const d = deals[i];
      if (!dealMatchesScope(d) || isClosedDeadStatus(d)) continue;
      const ym = extractYM(d.estInvDate || d.shipDate || d.createdOn);
      const mIdx = FY_MONTH_INDEX[ym];
      if (mIdx === undefined || mIdx <= latestActualIdx) continue;

      const b = normalizeCommitBucket(d);
      const gp = Number(d.profit) || 0;
      const rev = Number(d.revenue) || 0;
      buckets[b][mIdx] += (isRevMode ? rev : gp);

      if (b === 'committed' || b === 'atRisk' || b === 'upside' || b === 'uncommitted') {
        const cust = String(d.customer || 'Unknown Customer').trim() || 'Unknown Customer';
        const desc = String(d.oppName || '').trim();
        addCustomerEntry(b, 'gp', cust, desc, mIdx, gp);
        addCustomerEntry(b, 'rev', cust, desc, mIdx, rev);
      }
    }

    // Table 1: YTD (Apr -> latestActualIdx)
    const ytdCount = latestActualIdx >= 0 ? latestActualIdx + 1 : 0;
    const ytdMonths = FY_MONTHS.slice(0, ytdCount);
    const ytdTargetSum = monthlyTargets.slice(0, ytdCount).reduce((s, v) => s + v, 0);
    const ytdActualSum = monthlyActuals.slice(0, ytdCount).reduce((s, v) => s + v, 0);

    const table1Html = `
      <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:14px 16px; margin-bottom:14px; box-shadow:0 1px 2px rgba(0,0,0,0.03);">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; flex-wrap:wrap; gap:6px;">
          <span style="font-size:14.5px; font-weight:800; color:#0f2744;">YTD Performance (${ytdCount > 0 ? 'Apr – ' + ytdMonths[ytdMonths.length - 1].label : 'No Actuals Yet'})</span>
          <span style="font-size:11.5px; color:#64748b;">Latest Actual Cutoff: <strong>${ytdCount > 0 ? ytdMonths[ytdMonths.length - 1].ym : 'None (showing full FY27 pipeline)'}</strong></span>
        </div>
        ${ytdCount === 0
          ? `<div style="padding:12px; background:#f8fafc; border-radius:6px; color:#64748b; font-size:12.5px;">No monthly actuals have been posted for this scope in ${FY_LABEL}. Upload or enter actuals in Targets Admin to enable YTD comparison.</div>`
          : `<div style="overflow-x:auto;">
              <table style="width:100%; border-collapse:collapse; font-size:12px;">
                <thead>
                  <tr style="background:#f8fafc; border-bottom:2px solid #cbd5e1; color:#334155;">
                    <th style="text-align:left; padding:7px 8px; min-width:150px;">YTD Metric ($k)</th>
                    ${ytdMonths.map(m => `<th style="text-align:right; padding:7px 8px; min-width:64px;">${m.label}</th>`).join('')}
                    <th style="text-align:right; padding:7px 8px; min-width:80px; background:#eff6ff; color:#0f2744;">Total ($k)</th>
                    <th style="text-align:right; padding:7px 8px; min-width:66px; background:#eff6ff; color:#0f2744;">YTD %</th>
                  </tr>
                </thead>
                <tbody>
                  <tr style="border-bottom:1px solid #f1f5f9;">
                    <td style="padding:7px 8px; font-weight:700; color:#334155;">${metricShort} Target (k)</td>
                    ${monthlyTargets.slice(0, ytdCount).map(v => `<td style="text-align:right; padding:7px 8px; font-variant-numeric:tabular-nums;">${fmtK(v, false)}</td>`).join('')}
                    <td style="text-align:right; padding:7px 8px; font-weight:800; background:#f8fafc; font-variant-numeric:tabular-nums;">${fmtK(ytdTargetSum, false)}</td>
                    <td style="text-align:right; padding:7px 8px; background:#f8fafc;">-</td>
                  </tr>
                  <tr>
                    <td style="padding:7px 8px; font-weight:800; color:#0f2744;">Actual (k)</td>
                    ${monthlyActuals.slice(0, ytdCount).map(v => `<td style="text-align:right; padding:7px 8px; font-weight:700; color:#047857; font-variant-numeric:tabular-nums;">${fmtK(v, false)}</td>`).join('')}
                    <td style="text-align:right; padding:7px 8px; font-weight:800; color:#047857; background:#ecfdf5; font-variant-numeric:tabular-nums;">${fmtK(ytdActualSum, false)}</td>
                    <td style="text-align:right; padding:7px 8px; font-weight:800; color:#0f2744; background:#dbeafe;">${fmtPct(ytdActualSum, ytdTargetSum)}</td>
                  </tr>
                </tbody>
              </table>
            </div>`
        }
      </div>
    `;

    // Table 2: Year : FY27 Cumulative Attainment Waterfall
    const fyTargetSum = monthlyTargets.reduce((s, v) => s + v, 0);
    const actualArr = monthlyActuals.map((v, idx) => (idx <= latestActualIdx ? v : 0));
    const actTotal = actualArr.reduce((s, v) => s + v, 0);

    const commWeighted = buckets.committed.map(v => v * COMMIT_WEIGHTS.committed);
    const riskWeighted = buckets.atRisk.map(v => v * COMMIT_WEIGHTS.atRisk);
    const upsWeighted = buckets.upside.map(v => v * COMMIT_WEIGHTS.upside);
    const uncWeighted = buckets.uncommitted.map(v => v * COMMIT_WEIGHTS.uncommitted);

    const cumComm = actTotal + commWeighted.reduce((s, v) => s + v, 0);
    const cumRisk = cumComm + riskWeighted.reduce((s, v) => s + v, 0);
    const cumUps = cumRisk + upsWeighted.reduce((s, v) => s + v, 0);
    const cumUnc = cumUps + uncWeighted.reduce((s, v) => s + v, 0);

    const waterfallRows = [
      { label: 'Actual', arr: actualArr, cumTotal: actTotal, color: '#047857', bg: '#ecfdf5', bar: '#10b981' },
      { label: '+ Committed (100%)', arr: commWeighted, cumTotal: cumComm, color: '#1d4ed8', bg: '#eff6ff', bar: '#3b82f6' },
      { label: '+ Committed @ Risk (80%)', arr: riskWeighted, cumTotal: cumRisk, color: '#b45309', bg: '#fffbeb', bar: '#f59e0b' },
      { label: '+ Upside (40%)', arr: upsWeighted, cumTotal: cumUps, color: '#6d28d9', bg: '#f5f3ff', bar: '#8b5cf6' },
      { label: '+ Uncommitted (10%)', arr: uncWeighted, cumTotal: cumUnc, color: '#334155', bg: '#f8fafc', bar: '#64748b' }
    ];

    const kpiStripHtml = `
      <div class="cockpit-kpi-strip">
        <div class="cockpit-kpi-tile" style="border-top:3px solid #047857;">
          <div style="font-size:11px; font-weight:700; color:#475569; text-transform:uppercase;">YTD Attainment</div>
          <div style="font-size:20px; font-weight:800; color:#047857; margin-top:3px;">${ytdCount > 0 ? fmtPct(ytdActualSum, ytdTargetSum) : '-'}</div>
          <div style="font-size:11px; color:#64748b; margin-top:2px;">Actual $${fmtK(ytdActualSum, false)}k / Target $${fmtK(ytdTargetSum, false)}k</div>
        </div>
        <div class="cockpit-kpi-tile" style="border-top:3px solid #0f2744;">
          <div style="font-size:11px; font-weight:700; color:#475569; text-transform:uppercase;">Full-Year ${metricShort} Target</div>
          <div style="font-size:20px; font-weight:800; color:#0f2744; margin-top:3px;">$${fmtK(fyTargetSum, false)}k</div>
          <div style="font-size:11px; color:#64748b; margin-top:2px;">${FY_LABEL} Selected Scope</div>
        </div>
        <div class="cockpit-kpi-tile" style="border-top:3px solid #1d4ed8;">
          <div style="font-size:11px; font-weight:700; color:#475569; text-transform:uppercase;">Actual + Committed</div>
          <div style="font-size:20px; font-weight:800; color:#1d4ed8; margin-top:3px;">$${fmtK(cumComm, false)}k</div>
          <div style="font-size:11px; color:#64748b; margin-top:2px;">${fmtPct(cumComm, fyTargetSum)} of FY Target</div>
        </div>
        <div class="cockpit-kpi-tile" style="border-top:3px solid #6d28d9;">
          <div style="font-size:11px; font-weight:700; color:#475569; text-transform:uppercase;">Full Weighted Attainment</div>
          <div style="font-size:20px; font-weight:800; color:#6d28d9; margin-top:3px;">$${fmtK(cumUnc, false)}k</div>
          <div style="font-size:11px; color:#64748b; margin-top:2px;">${fmtPct(cumUnc, fyTargetSum)} incl. Risk/Upside/Open</div>
        </div>
      </div>
      <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:14px;">
        <span style="font-size:11px; font-weight:700; color:#475569; text-transform:uppercase;">Jump to:</span>
        <button type="button" class="cockpit-jump-pill" onclick="document.getElementById('cockpit-sec-ytd')?.scrollIntoView({behavior:'smooth'})">YTD &amp; Waterfall</button>
        <button type="button" class="cockpit-jump-pill" onclick="document.getElementById('cockpit-sec-committed')?.scrollIntoView({behavior:'smooth'})">Committed Top ${cockpitState.topN}</button>
        ${isRevMode
          ? `<button type="button" class="cockpit-jump-pill" onclick="document.getElementById('cockpit-sec-rev')?.scrollIntoView({behavior:'smooth'})" style="color:#1d4ed8; border-color:#bfdbfe;">Revenue Breakdown (4 Matrices)</button>`
          : `<button type="button" class="cockpit-jump-pill" onclick="document.getElementById('cockpit-sec-gp')?.scrollIntoView({behavior:'smooth'})" style="color:#047857; border-color:#a7f3d0;">Gross Profit Breakdown (4 Matrices)</button>`}
      </div>
    `;

    const table2Html = `
      <div id="cockpit-sec-ytd" class="cockpit-card" style="margin-bottom:16px;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; flex-wrap:wrap; gap:6px;">
          <span style="font-size:14.5px; font-weight:800; color:#0f2744;">Year : ${FY_LABEL} Cumulative ${isRevMode ? 'Revenue' : 'GP'} Attainment Waterfall ($k)</span>
          <span style="font-size:11.5px; color:#475569;">Actuals (Apr–${ytdCount > 0 ? ytdMonths[ytdMonths.length - 1].label : 'None'}) + Weighted Future Pipeline · <strong style="color:#0f2744;">Includes Open + Won · Excludes Lost &amp; Cancelled</strong></span>
        </div>
        <div style="overflow-x:auto;">
          <table class="cockpit-table">
            <thead>
              <tr>
                <th class="cockpit-sticky-col" style="text-align:left; min-width:190px;">Waterfall Stage</th>
                ${FY_MONTHS.map((m, idx) => `<th style="text-align:right; min-width:56px; ${idx <= latestActualIdx ? 'background:#ecfdf5; color:#065f46;' : ''}">${m.label}</th>`).join('')}
                <th style="text-align:right; min-width:90px; background:#eff6ff; color:#0f2744;">Cumulative ($k)</th>
                <th style="text-align:right; min-width:92px; background:#eff6ff; color:#0f2744;">% Target</th>
              </tr>
            </thead>
            <tbody>
              <tr style="border-bottom:2px solid #e2e8f0; background:#f8fafc;">
                <td class="cockpit-sticky-col" style="font-weight:800; color:#0f2744; background:#f8fafc;">${metricShort} Target (k)</td>
                ${monthlyTargets.map(v => `<td style="text-align:right; font-weight:600;">${fmtK(v, false)}</td>`).join('')}
                <td style="text-align:right; font-weight:800; color:#0f2744;">${fmtK(fyTargetSum, false)}</td>
                <td style="text-align:right; font-weight:700;">100%</td>
              </tr>
              ${waterfallRows.map(r => {
                const pctVal = fyTargetSum > 0 ? Math.min(100, Math.round((r.cumTotal / fyTargetSum) * 100)) : 0;
                return `
                  <tr>
                    <td class="cockpit-sticky-col" style="font-weight:700; color:${r.color};">${esc(r.label)}</td>
                    ${r.arr.map(v => `<td style="text-align:right;">${fmtK(v, true)}</td>`).join('')}
                    <td style="text-align:right; font-weight:800; color:${r.color}; background:${r.bg};">${fmtK(r.cumTotal, false)}</td>
                    <td style="text-align:right; font-weight:800; color:#0f2744; background:${r.bg};">
                      <div>${fmtPct(r.cumTotal, fyTargetSum)}</div>
                      <div style="height:4px; background:#e2e8f0; border-radius:999px; overflow:hidden; margin-top:3px;">
                        <div style="height:100%; width:${pctVal}%; background:${r.bar};"></div>
                      </div>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    const topN = cockpitState.topN;
    const matricesHtml = `
      <div id="cockpit-sec-committed" class="cockpit-sec-group" style="background:#f8fafc; border-color:#cbd5e1;">
        <div class="cockpit-sec-banner" style="background:#0f2744;">
          <div>
            <div style="font-size:14px; font-weight:800; letter-spacing:0.2px;">Committed Top ${topN} Customers (Future Months)</div>
            <div style="font-size:11.5px; opacity:0.88;">Top Revenue &amp; Top Gross Profit customers with opportunity descriptions</div>
          </div>
          <span style="font-size:11px; font-weight:700; background:rgba(255,255,255,0.16); padding:3px 10px; border-radius:999px;">2 Matrices · Committed 100%</span>
        </div>
        ${renderMatrixTable(`Committed — Top ${topN} Revenue Customers ($k)`, 'Sorted by Total Revenue', Array.from(custMatrices.committed.rev.values()), 'committedDesc', topN, 'committed')}
        ${renderMatrixTable(`Committed — Top ${topN} Gross Profit Customers ($k)`, 'Sorted by Total GP', Array.from(custMatrices.committed.gp.values()), 'committedDesc', topN, 'committed')}
      </div>

      ${isRevMode ? `
      <div id="cockpit-sec-rev" class="cockpit-sec-group" style="background:#eff6ff; border-color:#bfdbfe;">
        <div class="cockpit-sec-banner" style="background:#1d4ed8;">
          <div>
            <div style="font-size:14px; font-weight:800; letter-spacing:0.2px;">Revenue ($k) Breakdown by Commitment Level (Top ${topN})</div>
            <div style="font-size:11.5px; opacity:0.9;">Monthly Revenue matrix across Committed, Committed @ Risk, Upside, and Uncommitted</div>
          </div>
          <span style="font-size:11px; font-weight:700; background:rgba(255,255,255,0.18); padding:3px 10px; border-radius:999px;">4 Matrices · Revenue ($k)</span>
        </div>
        ${renderMatrixTable(`Committed — Revenue ($k)`, 'Revenue Matrix', Array.from(custMatrices.committed.rev.values()), 'rev', topN, 'committed')}
        ${renderMatrixTable(`Committed @ Risk — Revenue ($k)`, 'Revenue Matrix', Array.from(custMatrices.atRisk.rev.values()), 'rev', topN, 'atRisk')}
        ${renderMatrixTable(`Upside — Revenue ($k)`, 'Revenue Matrix', Array.from(custMatrices.upside.rev.values()), 'rev', topN, 'upside')}
        ${renderMatrixTable(`Uncommitted — Revenue ($k)`, 'Revenue Matrix', Array.from(custMatrices.uncommitted.rev.values()), 'rev', topN, 'uncommitted')}
      </div>
      ` : `
      <div id="cockpit-sec-gp" class="cockpit-sec-group" style="background:#f0fdf4; border-color:#bbf7d0;">
        <div class="cockpit-sec-banner" style="background:#047857;">
          <div>
            <div style="font-size:14px; font-weight:800; letter-spacing:0.2px;">Gross Profit ($k) Breakdown by Commitment Level (Top ${topN})</div>
            <div style="font-size:11.5px; opacity:0.9;">Monthly GP matrix across Committed, Committed @ Risk, Upside, and Uncommitted</div>
          </div>
          <span style="font-size:11px; font-weight:700; background:rgba(255,255,255,0.18); padding:3px 10px; border-radius:999px;">4 Matrices · GP ($k)</span>
        </div>
        ${renderMatrixTable(`Committed — Gross Profit ($k)`, 'GP Matrix', Array.from(custMatrices.committed.gp.values()), 'gp', topN, 'committed')}
        ${renderMatrixTable(`Committed @ Risk — Gross Profit ($k)`, 'Deal-level GP (unweighted)', Array.from(custMatrices.atRisk.gp.values()), 'gp', topN, 'atRisk')}
        ${renderMatrixTable(`Upside — Gross Profit ($k)`, 'Deal-level GP (unweighted)', Array.from(custMatrices.upside.gp.values()), 'gp', topN, 'upside')}
        ${renderMatrixTable(`Uncommitted — Gross Profit ($k)`, 'Deal-level GP (unweighted)', Array.from(custMatrices.uncommitted.gp.values()), 'gp', topN, 'uncommitted')}
      </div>
      `}
    `;

    container.innerHTML = renderScopeBarHtml('overall') + kpiStripHtml + table1Html + table2Html + matricesHtml;
  }

  function isNewCustomerDeal(d) {
    return d.isNewCustomer === 'New Logo' || d.customerType === 'New Logo' || d.customerType === 'New' || d.isNewCustomer === true;
  }

  function isAwsDeal(d) {
    const hay = [d.manufacturer, d.solutionFamily, d.lob, d.oppName, d.mainLineItem].filter(Boolean).join(' ');
    return /\baws\b|amazon web services/i.test(hay);
  }

  function isManagedServicesDeal(d) {
    const hay = [d.solutionFamily, d.lob, d.oppName, d.mainLineItem, d.manufacturer].filter(Boolean).join(' ');
    return /managed\s*services|\bmsp\b/i.test(hay);
  }

  function isServicesDeal(d) {
    const hay = [d.solutionFamily, d.lob, d.oppName, d.mainLineItem].filter(Boolean).join(' ');
    return /(services|consulting|managed)/i.test(hay);
  }

  function canEditSpecificStatus() {
    const u = (typeof currentUser !== 'undefined' && currentUser) ? currentUser : global.currentUser;
    const r = String((u && u.role) || '').toLowerCase().replace(/[^a-z]/g, '');
    return r === 'superadmin' || r === 'admin' || r === 'coadmin';
  }

  function renderStatusBadge(deal) {
    const raw = String((deal && (deal.status || deal.macroStatus)) || '').trim();
    const low = raw.toLowerCase();
    const isWon = low === 'won' || low === 'closed won' || low === 'closed-won' || low.includes('won');

    if (canEditSpecificStatus() && deal && deal.id) {
      const baseOpts = ['Open', 'Won', 'In Progress', 'Quoted', 'Lost', 'Closed'];
      const hasCustom = raw && !baseOpts.includes(raw);
      const selStyle = isWon
        ? 'background:#dcfce7;color:#166534;border:1px solid #86efac;'
        : 'background:#f8fafc;color:#334155;border:1px solid #cbd5e1;';
      return `<select aria-label="Opportunity Status" data-deal-id="${esc(deal.id)}" onchange="window.handleSpecificStatusChange(this)" style="font-size:11px;font-weight:700;padding:3px 6px;border-radius:6px;cursor:pointer;${selStyle}">
        <option value=""${!raw ? ' selected' : ''}>-</option>
        ${baseOpts.map(opt => `<option value="${esc(opt)}"${raw === opt ? ' selected' : ''}>${opt === 'Won' ? '✓ Won' : esc(opt)}</option>`).join('')}
        ${hasCustom ? `<option value="${esc(raw)}" selected>${esc(raw)}</option>` : ''}
      </select>`;
    }

    if (isWon) {
      return `<span style="display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:999px;font-size:10.5px;font-weight:800;background:#dcfce7;color:#166534;border:1px solid #86efac;white-space:nowrap;">✓ ${esc(raw)}</span>`;
    }
    return `<span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:10.5px;font-weight:600;background:#f1f5f9;color:#475569;border:1px solid #e2e8f0;white-space:nowrap;">${esc(raw || '-')}</span>`;
  }

  global.handleSpecificStatusChange = function (selectEl) {
    if (!selectEl || !canEditSpecificStatus()) return;
    const dealId = selectEl.getAttribute('data-deal-id');
    const newStatus = selectEl.value;
    if (!dealId) return;
    if (typeof global.updateCell === 'function') {
      global.updateCell('pipeline', dealId, 'status', newStatus);
    }
  };

  function applySpecificFilterAndSort(deals, tblKey) {
    const st = getTableState(tblKey);
    const q = String(st.search || '').trim().toLowerCase();
    let list = deals.filter(d => {
      if (q) {
        const hay = [d.customer, d.oppName, d.am, d.oppId, d.solutionFamily, d.status].filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (st.commit && st.commit !== 'ALL') {
        const cLabel = String(d.commitmentLevel || d.stage || 'Uncommitted').trim();
        if (cLabel.toLowerCase() !== st.commit.toLowerCase()) return false;
      }
      if (st.qm && st.qm !== 'ALL') {
        if (formatCreatedQuarterMonth(d) !== st.qm) return false;
      }
      return true;
    });

    const dir = st.sortDir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      let va, vb;
      switch (st.sortCol) {
        case 'status': va = String(a.status || a.macroStatus || '').toLowerCase(); vb = String(b.status || b.macroStatus || '').toLowerCase(); break;
        case 'customer': va = String(a.customer || '').toLowerCase(); vb = String(b.customer || '').toLowerCase(); break;
        case 'added': va = extractYM(a.createdOn || (a.details && a.details.createdOn)) || ''; vb = extractYM(b.createdOn || (b.details && b.details.createdOn)) || ''; break;
        case 'qm': va = formatCreatedQuarterMonth(a); vb = formatCreatedQuarterMonth(b); break;
        case 'desc': va = String(a.oppName || '').toLowerCase(); vb = String(b.oppName || '').toLowerCase(); break;
        case 'commit': va = String(a.commitmentLevel || a.stage || 'Uncommitted').toLowerCase(); vb = String(b.commitmentLevel || b.stage || 'Uncommitted').toLowerCase(); break;
        case 'am': va = String(a.am || '').toLowerCase(); vb = String(b.am || '').toLowerCase(); break;
        case 'solutionFamily': va = String(a.solutionFamily || '').toLowerCase(); vb = String(b.solutionFamily || '').toLowerCase(); break;
        case 'estInv': va = extractYM(a.estInvDate || a.shipDate) || ''; vb = extractYM(b.estInvDate || b.shipDate) || ''; break;
        case 'rev': return ((Number(a.revenue) || 0) - (Number(b.revenue) || 0)) * dir;
        case 'flag': {
          const ra = Number(a.revenue) || 0, rb = Number(b.revenue) || 0;
          const fa = ra > 0 ? (Number(a.profit) || 0) / ra : 0;
          const fb = rb > 0 ? (Number(b.profit) || 0) / rb : 0;
          return (fa - fb) * dir;
        }
        case 'gp':
        default:
          return ((Number(a.profit) || 0) - (Number(b.profit) || 0)) * dir;
      }
      if (va < vb) return -1 * dir;
      if (va > vb) return 1 * dir;
      return 0;
    });
    return list;
  }

  function renderSpecificFilterStrip(tblKey, allDeals) {
    const st = getTableState(tblKey);
    const commits = Array.from(new Set(allDeals.map(d => String(d.commitmentLevel || d.stage || 'Uncommitted').trim()))).sort();
    const hasFilter = Boolean(st.search || st.commit !== 'ALL');

    return `
      <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:10px; padding:8px 10px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px;">
        <input type="text" placeholder="Filter customer, description, AM..." value="${esc(st.search)}"
          data-tbl="${esc(tblKey)}" data-field="search"
          oninput="window.handleSpecificFilterInput(this)"
          style="flex:1 1 200px; min-width:170px; padding:5px 9px; border:1px solid #cbd5e1; border-radius:6px; font-size:12px; color:#0f2744; background:#fff;" />
        <select class="cockpit-select" style="min-height:28px; padding:4px 8px; font-size:11.5px;"
          data-tbl="${esc(tblKey)}" data-field="commit"
          onchange="window.handleSpecificFilterInput(this)">
          <option value="ALL"${st.commit === 'ALL' ? ' selected' : ''}>All Commitments</option>
          ${commits.map(c => `<option value="${esc(c)}"${st.commit === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}
        </select>
        ${hasFilter ? `<button type="button" class="cockpit-btn" data-tbl="${esc(tblKey)}" onclick="window.handleSpecificResetClick(this)" style="color:#b91c1c; border-color:#fecaca;">Clear</button>` : ''}
      </div>
    `;
  }

  function sortHeaderHtml(tblKey, colKey, label, align) {
    const st = getTableState(tblKey);
    const active = st.sortCol === colKey;
    const arrow = active ? (st.sortDir === 'asc' ? ' ▲' : ' ▼') : ' ↕';
    return `<th style="text-align:${align || 'left'}; cursor:pointer; user-select:none;" data-tbl="${esc(tblKey)}" data-col="${esc(colKey)}" onclick="window.handleSpecificSortClick(this)" title="Click to sort by ${esc(label)}">${esc(label)}<span style="font-size:10px; opacity:${active ? '1' : '0.45'};">${arrow}</span></th>`;
  }

  function renderProgramTable(tblKey, title, badgeColor, deals, limit) {
    const filtered = applySpecificFilterAndSort(deals, tblKey);
    const shown = filtered.slice(0, limit);
    const totRev = filtered.reduce((s, d) => s + (Number(d.revenue) || 0), 0);
    const totGp = filtered.reduce((s, d) => s + (Number(d.profit) || 0), 0);

    return `
      <div class="cockpit-card">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; flex-wrap:wrap; gap:8px;">
          <div style="display:flex; align-items:center; gap:8px;">
            <span style="font-size:14px; font-weight:800; color:#0f2744;">${esc(title)}</span>
            <span style="font-size:11px; font-weight:700; padding:2px 8px; border-radius:999px; background:${badgeColor}; color:#0f2744;">${filtered.length}${filtered.length !== deals.length ? ' / ' + deals.length : ''} deals</span>
          </div>
          <div style="font-size:12px; color:#475569; font-weight:700;">
            Total Revenue: <span style="color:#0f2744;">$${fmtK(totRev, false)}k</span> &nbsp;|&nbsp;
            Total GP: <span style="color:#047857;">$${fmtK(totGp, false)}k</span>
          </div>
        </div>
        ${renderSpecificFilterStrip(tblKey, deals)}
        <div style="overflow-x:auto;">
          <table class="cockpit-table">
            <thead>
              <tr>
                <th style="text-align:left; width:34px;">#</th>
                ${sortHeaderHtml(tblKey, 'status', 'Status', 'left')}
                ${sortHeaderHtml(tblKey, 'am', 'AM', 'left')}
                ${sortHeaderHtml(tblKey, 'customer', 'Customer', 'left')}
                ${sortHeaderHtml(tblKey, 'added', 'Added (Created Date)', 'left')}
                ${sortHeaderHtml(tblKey, 'estInv', 'Est. Inv. Date', 'left')}
                ${sortHeaderHtml(tblKey, 'desc', 'Project Description', 'left')}
                ${sortHeaderHtml(tblKey, 'commit', 'Commitment Level', 'left')}
                ${sortHeaderHtml(tblKey, 'rev', 'Revenue ($k)', 'right')}
                ${sortHeaderHtml(tblKey, 'gp', 'GP ($k)', 'right')}
                <th style="text-align:center; width:86px;">Action</th>
              </tr>
            </thead>
            <tbody>
              ${shown.length === 0
                ? '<tr><td colspan="11" style="padding:14px; text-align:center; color:#475569;">No matching deals in selected scope/filter.</td></tr>'
                : shown.map((d, idx) => {
                  const added = extractYM(d.createdOn || (d.details && d.details.createdOn)) || String(d.createdOn || '-').slice(0, 10);
                  const estInv = extractYM(d.estInvDate || d.shipDate) || String(d.estInvDate || d.shipDate || '-').slice(0, 10);
                  return `
                    <tr>
                      <td style="color:#475569; font-weight:600;">${idx + 1}</td>
                      <td>${renderStatusBadge(d)}</td>
                      <td style="color:#334155; font-weight:600; white-space:nowrap;">${esc(d.am || '-')}</td>
                      <td style="font-weight:700; color:#0f2744;">${esc(d.customer || '-')}</td>
                      <td style="color:#475569; white-space:nowrap;">${esc(added || '-')}</td>
                      <td style="color:#475569; white-space:nowrap;">${esc(estInv || '-')}</td>
                      <td style="color:#334155;">${esc(d.oppName || '-')}</td>
                      <td>${renderCommitBadge(d.commitmentLevel || d.stage || 'Uncommitted')}</td>
                      <td style="text-align:right;">${fmtK(d.revenue, false)}</td>
                      <td style="text-align:right; font-weight:700; color:#047857;">${fmtK(d.profit, false)}</td>
                      <td style="text-align:center;">
                        <button type="button" class="cockpit-btn" data-action="dealroom" data-deal-id="${esc(d.id)}"
                          onclick="window.handleCockpitDealAction(this)" style="display:inline-flex; align-items:center; gap:5px;" title="Open Chat Room &amp; Activity Timeline">${CHAT_BUBBLE_SVG}<span>Chat</span></button>
                      </td>
                    </tr>
                  `;
                }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderThingsToCheckTable(tblKey, title, subtitle, deals, badgeBg, extraColFn) {
    const filtered = applySpecificFilterAndSort(deals, tblKey);
    return `
      <div class="cockpit-card" style="border-color:#fecaca;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; flex-wrap:wrap; gap:6px;">
          <div>
            <span style="font-size:14px; font-weight:800; color:#991b1b;">${esc(title)}</span>
            <span style="font-size:11.5px; color:#475569; margin-left:8px;">${esc(subtitle)}</span>
          </div>
          <span style="font-size:11px; font-weight:800; padding:2px 9px; border-radius:999px; background:${badgeBg}; color:#991b1b;">${filtered.length} flagged</span>
        </div>
        ${renderSpecificFilterStrip(tblKey, deals)}
        <div style="overflow-x:auto;">
          <table class="cockpit-table">
            <thead>
              <tr style="background:#fef2f2; color:#7f1d1d;">
                <th style="text-align:left; width:34px;">#</th>
                ${sortHeaderHtml(tblKey, 'status', 'Status', 'left')}
                ${sortHeaderHtml(tblKey, 'am', 'AM', 'left')}
                ${sortHeaderHtml(tblKey, 'customer', 'Customer', 'left')}
                ${sortHeaderHtml(tblKey, 'added', 'Added (Created Date)', 'left')}
                ${sortHeaderHtml(tblKey, 'estInv', 'Est. Inv. Date', 'left')}
                ${sortHeaderHtml(tblKey, 'desc', 'Opportunity', 'left')}
                ${sortHeaderHtml(tblKey, 'solutionFamily', 'Solution Family', 'left')}
                ${sortHeaderHtml(tblKey, 'rev', 'Revenue ($k)', 'right')}
                ${sortHeaderHtml(tblKey, 'gp', 'GP ($k)', 'right')}
                ${sortHeaderHtml(tblKey, 'flag', 'Flag', 'right')}
                <th style="text-align:center; width:86px;">Action</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.length === 0
                ? '<tr><td colspan="12" style="padding:14px; text-align:center; color:#16a34a; font-weight:600;">All clear — no deals flagged in this scope.</td></tr>'
                : filtered.slice(0, 50).map((d, idx) => `
                  <tr style="border-bottom:1px solid #fee2e2;">
                    <td style="color:#475569; font-weight:600;">${idx + 1}</td>
                    <td>${renderStatusBadge(d)}</td>
                    <td style="color:#475569; font-weight:600;">${esc(d.am || '-')}</td>
                    <td style="font-weight:700; color:#0f2744;">${esc(d.customer || '-')}</td>
                    <td style="color:#475569;">${esc(extractYM(d.createdOn || (d.details && d.details.createdOn)) || '-')}</td>
                    <td style="color:#475569;">${esc(extractYM(d.estInvDate || d.shipDate) || '-')}</td>
                    <td style="color:#334155;">${esc(d.oppName || '-')}</td>
                    <td style="color:#334155;">${esc(d.solutionFamily || '-')}</td>
                    <td style="text-align:right;">${fmtK(d.revenue, false)}</td>
                    <td style="text-align:right;">${fmtK(d.profit, false)}</td>
                    <td style="text-align:right; font-weight:800; color:#b91c1c;">${esc(extraColFn(d))}</td>
                    <td style="text-align:center;">
                      <button type="button" class="cockpit-btn" data-action="dealroom" data-deal-id="${esc(d.id)}"
                        onclick="window.handleCockpitDealAction(this)" style="display:inline-flex; align-items:center; gap:5px;" title="Open Chat Room &amp; Activity Timeline">${CHAT_BUBBLE_SVG}<span>Chat</span></button>
                    </td>
                  </tr>
                `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderSpecificKpiCockpit() {
    const container = document.getElementById('dash-page-specific');
    if (!container) return;

    const deals = getPipelineDeals();
    const now = new Date();
    const currentYM = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    const newCustDeals = [];
    const awsDeals = [];
    const mspDeals = [];
    const highMarginNonServices = [];
    const pastNonCommitted = [];

    for (let i = 0; i < deals.length; i++) {
      const d = deals[i];
      if (!dealMatchesScope(d) || isClosedDeadStatus(d)) continue;

      if (isNewCustomerDeal(d)) newCustDeals.push(d);
      if (isAwsDeal(d)) awsDeals.push(d);
      if (isManagedServicesDeal(d)) mspDeals.push(d);

      const rev = Number(d.revenue) || 0;
      const gp = Number(d.profit) || 0;
      const gpPct = rev > 0 ? (gp / rev) * 100 : 0;
      if (rev > 0 && gpPct > 80 && !isServicesDeal(d)) {
        highMarginNonServices.push(d);
      }

      if (!isClosedDeadStatus(d)) {
        const b = normalizeCommitBucket(d);
        const ym = extractYM(d.estInvDate || d.shipDate || d.createdOn);
        if ((b === 'upside' || b === 'uncommitted') && ym && ym < currentYM) {
          pastNonCommitted.push(d);
        }
      }
    }

    highMarginNonServices.sort((a, b) => (Number(b.profit) || 0) - (Number(a.profit) || 0));
    pastNonCommitted.sort((a, b) => (Number(b.profit) || 0) - (Number(a.profit) || 0));

    const lim = cockpitState.specificLimit;
    container.innerHTML = `
      ${renderScopeBarHtml('specific')}
      ${renderProgramTable('newcust', 'New Customer Pipeline', '#dbeafe', newCustDeals, lim)}
      ${renderProgramTable('aws', 'AWS Pipeline', '#fef3c7', awsDeals, lim)}
      ${renderProgramTable('msp', 'Managed Services Pipeline', '#dcfce7', mspDeals, lim)}
      <div style="margin:18px 0 8px; font-size:13px; font-weight:800; color:#991b1b; text-transform:uppercase; letter-spacing:0.4px;">
        Things To Check (Pipeline Hygiene)
      </div>
      ${renderThingsToCheckTable(
        'highmargin',
        'Non-Services Deals with GP% > 80%',
        'Verify cost/margin accuracy on hardware/software/resale deals above 80% GP',
        highMarginNonServices,
        '#fee2e2',
        d => {
          const r = Number(d.revenue) || 0;
          const g = Number(d.profit) || 0;
          return r > 0 ? ((g / r) * 100).toFixed(1) + '%' : '-';
        }
      )}
      ${renderThingsToCheckTable(
        'pastnoncommit',
        'Past-Months Non-Committed Deals (Upside / Uncommitted)',
        `Est. Inv. Date before ${currentYM} — update Est. Inv. Date or close out`,
        pastNonCommitted,
        '#fee2e2',
        d => d.commitmentLevel || d.stage || 'Uncommitted'
      )}
    `;
  }

  function openCockpitCustomerDrilldown(customer, bucketKey) {
    const { latestActualIdx } = resolveTargetsAndActuals();
    const deals = getPipelineDeals().filter(d => {
      if (!dealMatchesScope(d) || isExcludedStatus(d)) return false;
      if (String(d.customer || 'Unknown Customer').trim() !== customer) return false;
      if (bucketKey && normalizeCommitBucket(d) !== bucketKey) return false;
      const ym = extractYM(d.estInvDate || d.shipDate || d.createdOn);
      const mIdx = FY_MONTH_INDEX[ym];
      return mIdx !== undefined && mIdx > latestActualIdx;
    }).sort((a, b) => (Number(b.profit) || 0) - (Number(a.profit) || 0));

    let modal = document.getElementById('cockpit-drilldown-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'cockpit-drilldown-modal';
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-label', 'Customer Deal Drilldown');
      modal.style.cssText = 'position:fixed; inset:0; background:rgba(15,39,68,0.55); z-index:9999; display:flex; align-items:center; justify-content:center; padding:16px;';
      modal.addEventListener('click', function (ev) {
        if (ev.target === modal) modal.style.display = 'none';
      });
      document.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape' && modal.style.display === 'flex') modal.style.display = 'none';
      });
      document.body.appendChild(modal);
    }
    modal.style.display = 'flex';
    modal.innerHTML = `
      <div style="background:#fff; border-radius:12px; max-width:860px; width:100%; max-height:82vh; display:flex; flex-direction:column; box-shadow:0 20px 50px rgba(0,0,0,0.25);">
        <div style="padding:14px 18px; border-bottom:1px solid #e2e8f0; display:flex; justify-content:space-between; align-items:center;">
          <div>
            <div style="font-size:15px; font-weight:800; color:#0f2744;">${esc(customer)}</div>
            <div style="font-size:11.5px; color:#475569;">${deals.length} future FY27 deal(s) · sorted by Gross Profit ($k)</div>
          </div>
          <button type="button" class="cockpit-btn" onclick="document.getElementById('cockpit-drilldown-modal').style.display='none'"
            style="background:#f1f5f9; padding:6px 12px; color:#1e293b;">Close</button>
        </div>
        <div style="padding:14px 18px; overflow-y:auto;">
          <table class="cockpit-table">
            <thead>
              <tr>
                <th style="text-align:left;">Opportunity</th>
                <th style="text-align:left;">AM</th>
                <th style="text-align:left;">Est. Inv.</th>
                <th style="text-align:right;">Rev ($k)</th>
                <th style="text-align:right;">GP ($k)</th>
                <th style="text-align:center;">Actions</th>
              </tr>
            </thead>
            <tbody>
              ${deals.map(d => `
                <tr>
                  <td style="font-weight:600; color:#0f2744;">${esc(d.oppName || d.oppId || '-')}</td>
                  <td style="color:#475569;">${esc(d.am || '-')}</td>
                  <td>${esc(extractYM(d.estInvDate || d.shipDate) || '-')}</td>
                  <td style="text-align:right;">${fmtK(d.revenue, false)}</td>
                  <td style="text-align:right; font-weight:700; color:#047857;">${fmtK(d.profit, false)}</td>
                  <td style="text-align:center; white-space:nowrap;">
                    <button type="button" class="cockpit-btn" data-action="dealroom" data-deal-id="${esc(d.id)}" data-close-modal="1"
                      onclick="window.handleCockpitDealAction(this)" style="display:inline-flex; align-items:center; gap:5px;" title="Open Chat Room &amp; Activity Timeline">${CHAT_BUBBLE_SVG}<span>Chat</span></button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function switchDashboardSubPage(subKey) {
    const valid = (subKey === 'overall' || subKey === 'specific') ? subKey : 'overview';
    activeDashSubPage = valid;

    const pages = {
      overview: document.getElementById('dash-page-overview'),
      overall: document.getElementById('dash-page-overall'),
      specific: document.getElementById('dash-page-specific')
    };
    const tabs = {
      overview: document.getElementById('dash-tab-overview'),
      overall: document.getElementById('dash-tab-overall'),
      specific: document.getElementById('dash-tab-specific')
    };

    Object.keys(pages).forEach(k => {
      if (pages[k]) pages[k].style.display = (k === valid) ? 'block' : 'none';
      if (tabs[k]) {
        tabs[k].setAttribute('aria-selected', k === valid ? 'true' : 'false');
        tabs[k].style.background = (k === valid) ? '#0f2744' : '#f1f5f9';
        tabs[k].style.color = (k === valid) ? '#ffffff' : '#334155';
      }
    });

    if (valid === 'overall') {
      ensureCockpitStyles();
      renderOverallCockpit();
    } else if (valid === 'specific') {
      ensureCockpitStyles();
      renderSpecificKpiCockpit();
    }
    if (global.lucide && typeof global.lucide.createIcons === 'function') global.lucide.createIcons();
  }

  function refreshExecutiveCockpitIfActive() {
    const dashEl = document.getElementById('pipeline-sub-dashboard');
    if (!dashEl || !dashEl.classList.contains('active')) return;
    if (activeDashSubPage === 'overall') renderOverallCockpit();
    else if (activeDashSubPage === 'specific') renderSpecificKpiCockpit();
  }

  global.onCockpitScopeChange = function (kind, val) {
    if (kind === 'team') {
      cockpitState.team = val || 'ALL';
      cockpitState.am = 'ALL';
    } else if (kind === 'am') {
      cockpitState.am = val || 'ALL';
    }
    refreshExecutiveCockpitIfActive();
  };

  global.onCockpitLimitChange = function (pageKey, val) {
    const n = parseInt(val, 10) || 10;
    if (pageKey === 'overall') cockpitState.topN = n;
    else cockpitState.specificLimit = n;
    refreshExecutiveCockpitIfActive();
  };

  global.handleCockpitRowClick = function (rowEl) {
    if (!rowEl) return;
    const customer = rowEl.getAttribute('data-customer') || '';
    const bucket = rowEl.getAttribute('data-bucket') || '';
    if (customer) openCockpitCustomerDrilldown(customer, bucket);
  };

  global.handleCockpitDealAction = function (btnEl) {
    if (!btnEl) return;
    const action = btnEl.getAttribute('data-action');
    const dealId = btnEl.getAttribute('data-deal-id');
    if (!dealId) return;
    if (btnEl.getAttribute('data-close-modal') === '1') {
      const modal = document.getElementById('cockpit-drilldown-modal');
      if (modal) modal.style.display = 'none';
    }
    if (action === 'dealroom' && typeof global.openDealRoomForRow === 'function') {
      global.openDealRoomForRow(dealId);
    } else if (action === 'remark' && typeof global.openRemarksHistoryModal === 'function') {
      global.openRemarksHistoryModal('pipeline', dealId);
    }
  };

  global.handleSpecificFilterInput = function (el) {
    if (!el) return;
    global.onSpecificTableFilter(el.getAttribute('data-tbl'), el.getAttribute('data-field'), el.value);
  };

  global.handleSpecificResetClick = function (el) {
    if (!el) return;
    global.resetSpecificTableFilter(el.getAttribute('data-tbl'));
  };

  global.handleSpecificSortClick = function (el) {
    if (!el) return;
    global.onSpecificTableSort(el.getAttribute('data-tbl'), el.getAttribute('data-col'));
  };

  global.onSpecificTableFilter = function (tblKey, field, val) {
    const st = getTableState(tblKey);
    st[field] = val;
    renderSpecificKpiCockpit();
  };

  global.resetSpecificTableFilter = function (tblKey) {
    const st = getTableState(tblKey);
    st.search = '';
    st.commit = 'ALL';
    st.qm = 'ALL';
    renderSpecificKpiCockpit();
  };

  global.onSpecificTableSort = function (tblKey, colKey) {
    const st = getTableState(tblKey);
    if (st.sortCol === colKey) {
      st.sortDir = st.sortDir === 'asc' ? 'desc' : 'asc';
    } else {
      st.sortCol = colKey;
      st.sortDir = (colKey === 'rev' || colKey === 'gp' || colKey === 'flag') ? 'desc' : 'asc';
    }
    renderSpecificKpiCockpit();
  };

  global.onCockpitMetricChange = function (metric) {
    cockpitState.overallMetric = metric === 'rev' ? 'rev' : 'gp';
    renderOverallCockpit();
  };

  global.switchDashboardSubPage = switchDashboardSubPage;
  global.refreshExecutiveCockpitIfActive = refreshExecutiveCockpitIfActive;
  global.openCockpitCustomerDrilldown = openCockpitCustomerDrilldown;
  global.__cockpitNormalizeCommitBucket = normalizeCommitBucket;
})(window);
