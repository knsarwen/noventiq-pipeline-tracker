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
    initializedScope: false
  };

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
    const arr = (typeof pipelineData !== 'undefined' && Array.isArray(pipelineData)) ? pipelineData : global.pipelineData;
    return Array.isArray(arr) ? arr : [];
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

  function normalizeCommitBucket(deal) {
    const raw = String(deal.commitmentLevel || deal.stage || '').toLowerCase().trim();
    if (raw.includes('risk')) return 'atRisk';
    if (raw === 'committed' || raw.includes('commit')) return 'committed';
    if (raw.includes('upside')) return 'upside';
    return 'uncommitted';
  }

  function isExcludedStatus(deal) {
    const st = String(deal.status || '').toLowerCase().trim();
    return st === 'lost' || st === 'cancelled' || st === 'canceled' || st === 'won';
  }

  function isClosedDeadStatus(deal) {
    const st = String(deal.status || '').toLowerCase().trim();
    return st === 'lost' || st === 'cancelled' || st === 'canceled';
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

  function resolveTargetsAndActuals() {
    const t = getSystemTargetsObj();
    const team = cockpitState.team;
    const am = cockpitState.am;

    let monthlyTargets = new Array(12).fill(0);
    let monthlyActuals = new Array(12).fill(0);

    if (am && am !== 'ALL') {
      const amProf = findCaseInsensitiveEntry(t.amQuotaProfiles, am);
      const amTargetMap = amProf && (amProf.monthlyGp || amProf.monthlyGpTargets || amProf.monthlyTargets);
      const amAnnual = (amProf && (amProf.gpTarget || amProf.gp)) || findCaseInsensitiveEntry(t.amTargets, am) || 0;
      monthlyTargets = buildMonthlyArrayFromMap(amTargetMap, amAnnual);

      const amActMap = findCaseInsensitiveEntry(t.actualMarginMonthlyByAM, am);
      monthlyActuals = buildMonthlyArrayFromMap(amActMap, 0);
    } else if (team && team !== 'ALL') {
      const teamProf = findCaseInsensitiveEntry(t.teamQuotaProfiles, team);
      const teamTargetMap = teamProf && (teamProf.monthlyGp || teamProf.monthlyGpTargets || teamProf.monthlyTargets);
      const teamAnnual = (teamProf && (teamProf.gpTarget || teamProf.gp)) || findCaseInsensitiveEntry(t.teamTargets, team) || 0;
      monthlyTargets = buildMonthlyArrayFromMap(teamTargetMap, teamAnnual);

      const teamActMap = findCaseInsensitiveEntry(t.actualMarginMonthlyByTeam, team);
      monthlyActuals = buildMonthlyArrayFromMap(teamActMap, 0);
    } else {
      monthlyTargets = buildMonthlyArrayFromMap(t.monthlyGpTargets, t.gpTarget || 0);
      monthlyActuals = buildMonthlyArrayFromMap(t.actualMarginMonthly, 0);
    }

    let latestActualIdx = -1;
    for (let i = 11; i >= 0; i--) {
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

  function dealMatchesScope(deal) {
    if (cockpitState.team !== 'ALL') {
      if (String(deal.team || '').trim().toLowerCase() !== cockpitState.team.toLowerCase()) return false;
    }
    if (cockpitState.am !== 'ALL') {
      if (String(deal.am || '').trim().toLowerCase() !== cockpitState.am.toLowerCase()) return false;
    }
    return true;
  }

  function renderScopeBarHtml(pageKey) {
    const policy = ensureCockpitScopeInitialized();
    const { teams, ams } = getScopeOptions();
    const isOverall = pageKey === 'overall';

    const teamSelectHtml = policy.canSelectTeam
      ? `<select id="cockpit-scope-team-${pageKey}" onchange="window.onCockpitScopeChange('team', this.value)"
           style="padding:6px 10px; border:1px solid #cbd5e1; border-radius:6px; font-size:12px; font-weight:600; color:#0f2744; background:#fff;">
           <option value="ALL"${cockpitState.team === 'ALL' ? ' selected' : ''}>Country Total (All Teams)</option>
           ${teams.map(tm => `<option value="${esc(tm)}"${cockpitState.team === tm ? ' selected' : ''}>${esc(tm)}</option>`).join('')}
         </select>`
      : `<span style="padding:6px 10px; background:#f1f5f9; border:1px solid #cbd5e1; border-radius:6px; font-size:12px; font-weight:700; color:#0f2744;">Team: ${esc(cockpitState.team)}</span>`;

    const amSelectHtml = policy.canSelectAM
      ? `<select id="cockpit-scope-am-${pageKey}" onchange="window.onCockpitScopeChange('am', this.value)"
           style="padding:6px 10px; border:1px solid #cbd5e1; border-radius:6px; font-size:12px; font-weight:600; color:#0f2744; background:#fff;">
           <option value="ALL"${cockpitState.am === 'ALL' ? ' selected' : ''}>All Account Managers</option>
           ${ams.map(a => `<option value="${esc(a)}"${cockpitState.am === a ? ' selected' : ''}>${esc(a)}</option>`).join('')}
         </select>`
      : `<span style="padding:6px 10px; background:#f1f5f9; border:1px solid #cbd5e1; border-radius:6px; font-size:12px; font-weight:700; color:#0f2744;">AM: ${esc(cockpitState.am)}</span>`;

    const limitVal = isOverall ? cockpitState.topN : cockpitState.specificLimit;
    const limitOptions = isOverall ? [10, 15, 20] : [10, 15, 20, 9999];

    return `
      <div class="cockpit-card" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; padding:10px 16px;">
        <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
          <span style="font-size:12px; font-weight:700; color:#334155; text-transform:uppercase; letter-spacing:0.4px;">Sales Scope:</span>
          ${teamSelectHtml}
          ${amSelectHtml}
        </div>
        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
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

    const { monthlyTargets, monthlyActuals, latestActualIdx } = resolveTargetsAndActuals();
    const deals = getPipelineDeals();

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
      upside: { gp: new Map(), rev: new Map() }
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
      if (!dealMatchesScope(d) || isExcludedStatus(d)) continue;
      const ym = extractYM(d.estInvDate || d.shipDate);
      const mIdx = FY_MONTH_INDEX[ym];
      if (mIdx === undefined || mIdx <= latestActualIdx) continue;

      const b = normalizeCommitBucket(d);
      const gp = Number(d.profit) || 0;
      const rev = Number(d.revenue) || 0;
      buckets[b][mIdx] += gp;

      if (b === 'committed' || b === 'atRisk' || b === 'upside') {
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
                    <td style="padding:7px 8px; font-weight:700; color:#334155;">GP Target (k)</td>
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
      { label: 'Actual', arr: actualArr, cumTotal: actTotal, color: '#047857', bg: '#ecfdf5' },
      { label: '+ Committed (100%)', arr: commWeighted, cumTotal: cumComm, color: '#1d4ed8', bg: '#eff6ff' },
      { label: '+ Committed @ Risk (80%)', arr: riskWeighted, cumTotal: cumRisk, color: '#b45309', bg: '#fffbeb' },
      { label: '+ Upside (40%)', arr: upsWeighted, cumTotal: cumUps, color: '#7c3aed', bg: '#f5f3ff' },
      { label: '+ Uncommitted (10%)', arr: uncWeighted, cumTotal: cumUnc, color: '#475569', bg: '#f8fafc' }
    ];

    const table2Html = `
      <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:14px 16px; margin-bottom:16px; box-shadow:0 1px 2px rgba(0,0,0,0.03);">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; flex-wrap:wrap; gap:6px;">
          <span style="font-size:14.5px; font-weight:800; color:#0f2744;">Year : ${FY_LABEL} Cumulative Attainment Waterfall ($k)</span>
          <span style="font-size:11.5px; color:#64748b;">Actuals (Apr–${ytdCount > 0 ? ytdMonths[ytdMonths.length - 1].label : 'None'}) + Weighted Future Pipeline</span>
        </div>
        <div style="overflow-x:auto;">
          <table style="width:100%; border-collapse:collapse; font-size:12px;">
            <thead>
              <tr style="background:#f8fafc; border-bottom:2px solid #cbd5e1; color:#334155;">
                <th style="text-align:left; padding:7px 8px; min-width:190px;">Waterfall Stage</th>
                ${FY_MONTHS.map((m, idx) => `<th style="text-align:right; padding:7px 6px; min-width:56px; ${idx <= latestActualIdx ? 'background:#f0fdf4;' : ''}">${m.label}</th>`).join('')}
                <th style="text-align:right; padding:7px 8px; min-width:80px; background:#eff6ff; color:#0f2744;">Cumulative ($k)</th>
                <th style="text-align:right; padding:7px 8px; min-width:64px; background:#eff6ff; color:#0f2744;">% Target</th>
              </tr>
            </thead>
            <tbody>
              <tr style="border-bottom:2px solid #e2e8f0; background:#f8fafc;">
                <td style="padding:7px 8px; font-weight:800; color:#0f2744;">GP Target (k)</td>
                ${monthlyTargets.map(v => `<td style="text-align:right; padding:7px 6px; font-weight:600; font-variant-numeric:tabular-nums;">${fmtK(v, false)}</td>`).join('')}
                <td style="text-align:right; padding:7px 8px; font-weight:800; color:#0f2744; font-variant-numeric:tabular-nums;">${fmtK(fyTargetSum, false)}</td>
                <td style="text-align:right; padding:7px 8px; font-weight:700;">100%</td>
              </tr>
              ${waterfallRows.map(r => `
                <tr style="border-bottom:1px solid #f1f5f9;">
                  <td style="padding:7px 8px; font-weight:700; color:${r.color};">${esc(r.label)}</td>
                  ${r.arr.map(v => `<td style="text-align:right; padding:7px 6px; font-variant-numeric:tabular-nums;">${fmtK(v, true)}</td>`).join('')}
                  <td style="text-align:right; padding:7px 8px; font-weight:800; color:${r.color}; background:${r.bg}; font-variant-numeric:tabular-nums;">${fmtK(r.cumTotal, false)}</td>
                  <td style="text-align:right; padding:7px 8px; font-weight:800; color:#0f2744; background:${r.bg};">${fmtPct(r.cumTotal, fyTargetSum)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    const topN = cockpitState.topN;
    const matricesHtml = `
      <div style="margin-bottom:8px; font-size:13px; font-weight:800; color:#0f2744; text-transform:uppercase; letter-spacing:0.4px;">
        Committed Top ${topN} Customers (Future Months)
      </div>
      ${renderMatrixTable(`Committed — Top ${topN} Revenue Customers ($k)`, 'Sorted by Total Revenue', Array.from(custMatrices.committed.rev.values()), 'committedDesc', topN, 'committed')}
      ${renderMatrixTable(`Committed — Top ${topN} Gross Profit Customers ($k)`, 'Sorted by Total GP', Array.from(custMatrices.committed.gp.values()), 'committedDesc', topN, 'committed')}

      <div style="margin:18px 0 8px; font-size:13px; font-weight:800; color:#0f2744; text-transform:uppercase; letter-spacing:0.4px;">
        Gross Profit ($k) Breakdown by Commitment Level (Top ${topN})
      </div>
      ${renderMatrixTable(`Committed — Gross Profit ($k)`, '', Array.from(custMatrices.committed.gp.values()), 'gp', topN, 'committed')}
      ${renderMatrixTable(`Committed @ Risk — Gross Profit ($k)`, 'Deal-level GP (unweighted)', Array.from(custMatrices.atRisk.gp.values()), 'gp', topN, 'atRisk')}
      ${renderMatrixTable(`Upside — Gross Profit ($k)`, 'Deal-level GP (unweighted)', Array.from(custMatrices.upside.gp.values()), 'gp', topN, 'upside')}

      <div style="margin:18px 0 8px; font-size:13px; font-weight:800; color:#0f2744; text-transform:uppercase; letter-spacing:0.4px;">
        Revenue ($k) Breakdown by Commitment Level (Top ${topN})
      </div>
      ${renderMatrixTable(`Committed — Revenue ($k)`, '', Array.from(custMatrices.committed.rev.values()), 'rev', topN, 'committed')}
      ${renderMatrixTable(`Committed @ Risk — Revenue ($k)`, '', Array.from(custMatrices.atRisk.rev.values()), 'rev', topN, 'atRisk')}
      ${renderMatrixTable(`Upside — Revenue ($k)`, '', Array.from(custMatrices.upside.rev.values()), 'rev', topN, 'upside')}
    `;

    container.innerHTML = renderScopeBarHtml('overall') + table1Html + table2Html + matricesHtml;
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

  function renderProgramTable(title, badgeColor, deals, limit) {
    const sorted = deals.slice().sort((a, b) => (Number(b.profit) || 0) - (Number(a.profit) || 0));
    const shown = sorted.slice(0, limit);
    const totRev = sorted.reduce((s, d) => s + (Number(d.revenue) || 0), 0);
    const totGp = sorted.reduce((s, d) => s + (Number(d.profit) || 0), 0);

    return `
      <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:14px 16px; margin-bottom:14px; box-shadow:0 1px 2px rgba(0,0,0,0.03);">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; flex-wrap:wrap; gap:8px;">
          <div style="display:flex; align-items:center; gap:8px;">
            <span style="font-size:14px; font-weight:800; color:#0f2744;">${esc(title)}</span>
            <span style="font-size:11px; font-weight:700; padding:2px 8px; border-radius:999px; background:${badgeColor}; color:#0f2744;">${sorted.length} deals</span>
          </div>
          <div style="font-size:12px; color:#475569; font-weight:700;">
            Total Revenue: <span style="color:#0f2744;">$${fmtK(totRev, false)}k</span> &nbsp;|&nbsp;
            Total GP: <span style="color:#047857;">$${fmtK(totGp, false)}k</span>
          </div>
        </div>
        <div style="overflow-x:auto;">
          <table style="width:100%; border-collapse:collapse; font-size:12px;">
            <thead>
              <tr style="background:#f8fafc; border-bottom:2px solid #cbd5e1; color:#334155;">
                <th style="text-align:left; padding:7px 8px; width:34px;">#</th>
                <th style="text-align:left; padding:7px 8px; min-width:160px;">Customer</th>
                <th style="text-align:left; padding:7px 8px; min-width:100px;">Added (Created Date)</th>
                <th style="text-align:left; padding:7px 8px; min-width:220px;">Project Description</th>
                <th style="text-align:left; padding:7px 8px; min-width:120px;">Commitment Level</th>
                <th style="text-align:right; padding:7px 8px; min-width:90px;">Revenue ($k)</th>
                <th style="text-align:right; padding:7px 8px; min-width:85px;">GP ($k)</th>
                <th style="text-align:center; padding:7px 8px; width:90px;">Action</th>
              </tr>
            </thead>
            <tbody>
              ${shown.length === 0
                ? '<tr><td colspan="8" style="padding:14px; text-align:center; color:#94a3b8;">No matching deals in selected scope.</td></tr>'
                : shown.map((d, idx) => {
                  const added = extractYM(d.createdOn || (d.details && d.details.createdOn)) || String(d.createdOn || '-').slice(0, 10);
                  return `
                    <tr style="border-bottom:1px solid #f1f5f9;">
                      <td style="padding:7px 8px; color:#64748b; font-weight:600;">${idx + 1}</td>
                      <td style="padding:7px 8px; font-weight:700; color:#0f2744;">${esc(d.customer || '-')}</td>
                      <td style="padding:7px 8px; color:#475569; font-variant-numeric:tabular-nums;">${esc(added || '-')}</td>
                      <td style="padding:7px 8px; color:#334155;">${esc(d.oppName || '-')}</td>
                      <td style="padding:7px 8px;"><span style="padding:2px 7px; border-radius:4px; background:#f1f5f9; font-size:11px; font-weight:700; color:#334155;">${esc(d.commitmentLevel || d.stage || 'Uncommitted')}</span></td>
                      <td style="text-align:right; padding:7px 8px; font-variant-numeric:tabular-nums;">${fmtK(d.revenue, false)}</td>
                      <td style="text-align:right; padding:7px 8px; font-weight:700; color:#047857; font-variant-numeric:tabular-nums;">${fmtK(d.profit, false)}</td>
                      <td style="text-align:center; padding:7px 8px;">
                        <button type="button" class="cockpit-btn" data-action="dealroom" data-deal-id="${esc(d.id)}"
                          onclick="window.handleCockpitDealAction(this)">Deal Room</button>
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

  function renderThingsToCheckTable(title, subtitle, deals, badgeBg, extraColFn) {
    return `
      <div style="background:#ffffff; border:1px solid #fecaca; border-radius:10px; padding:14px 16px; margin-bottom:14px; box-shadow:0 1px 2px rgba(0,0,0,0.03);">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; flex-wrap:wrap; gap:6px;">
          <div>
            <span style="font-size:14px; font-weight:800; color:#991b1b;">${esc(title)}</span>
            <span style="font-size:11.5px; color:#64748b; margin-left:8px;">${esc(subtitle)}</span>
          </div>
          <span style="font-size:11px; font-weight:800; padding:2px 9px; border-radius:999px; background:${badgeBg}; color:#991b1b;">${deals.length} flagged</span>
        </div>
        <div style="overflow-x:auto;">
          <table style="width:100%; border-collapse:collapse; font-size:12px;">
            <thead>
              <tr style="background:#fef2f2; border-bottom:2px solid #fecaca; color:#7f1d1d;">
                <th style="text-align:left; padding:7px 8px; min-width:150px;">Customer</th>
                <th style="text-align:left; padding:7px 8px; min-width:200px;">Opportunity</th>
                <th style="text-align:left; padding:7px 8px; min-width:100px;">AM</th>
                <th style="text-align:left; padding:7px 8px; min-width:95px;">Est. Inv. Date</th>
                <th style="text-align:right; padding:7px 8px; min-width:85px;">Revenue ($k)</th>
                <th style="text-align:right; padding:7px 8px; min-width:75px;">GP ($k)</th>
                <th style="text-align:right; padding:7px 8px; min-width:85px;">Flag</th>
                <th style="text-align:center; padding:7px 8px; width:145px;">Actions</th>
              </tr>
            </thead>
            <tbody>
              ${deals.length === 0
                ? '<tr><td colspan="8" style="padding:14px; text-align:center; color:#16a34a; font-weight:600;">All clear — no deals flagged in this scope.</td></tr>'
                : deals.slice(0, 50).map(d => `
                  <tr style="border-bottom:1px solid #fee2e2;">
                    <td style="padding:7px 8px; font-weight:700; color:#0f2744;">${esc(d.customer || '-')}</td>
                    <td style="padding:7px 8px; color:#334155;">${esc(d.oppName || '-')}</td>
                    <td style="padding:7px 8px; color:#475569;">${esc(d.am || '-')}</td>
                    <td style="padding:7px 8px; color:#475569; font-variant-numeric:tabular-nums;">${esc(extractYM(d.estInvDate || d.shipDate) || '-')}</td>
                    <td style="text-align:right; padding:7px 8px; font-variant-numeric:tabular-nums;">${fmtK(d.revenue, false)}</td>
                    <td style="text-align:right; padding:7px 8px; font-variant-numeric:tabular-nums;">${fmtK(d.profit, false)}</td>
                    <td style="text-align:right; padding:7px 8px; font-weight:800; color:#b91c1c;">${esc(extraColFn(d))}</td>
                    <td style="text-align:center; padding:7px 8px; white-space:nowrap;">
                      <button type="button" class="cockpit-btn" data-action="dealroom" data-deal-id="${esc(d.id)}"
                        onclick="window.handleCockpitDealAction(this)" style="margin-right:4px;">Deal Room</button>
                      <button type="button" class="cockpit-btn" data-action="remark" data-deal-id="${esc(d.id)}"
                        onclick="window.handleCockpitDealAction(this)" style="color:#334155;">Remark</button>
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

      if (!isExcludedStatus(d)) {
        const b = normalizeCommitBucket(d);
        const ym = extractYM(d.estInvDate || d.shipDate);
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
      ${renderProgramTable('New Customer Pipeline', '#dbeafe', newCustDeals, lim)}
      ${renderProgramTable('AWS Pipeline', '#fef3c7', awsDeals, lim)}
      ${renderProgramTable('Managed Services Pipeline', '#dcfce7', mspDeals, lim)}
      <div style="margin:18px 0 8px; font-size:13px; font-weight:800; color:#991b1b; text-transform:uppercase; letter-spacing:0.4px;">
        Things To Check (Pipeline Hygiene)
      </div>
      ${renderThingsToCheckTable(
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
      const ym = extractYM(d.estInvDate || d.shipDate);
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
                      onclick="window.handleCockpitDealAction(this)" style="margin-right:4px;">Deal Room</button>
                    <button type="button" class="cockpit-btn" data-action="remark" data-deal-id="${esc(d.id)}" data-close-modal="1"
                      onclick="window.handleCockpitDealAction(this)" style="color:#334155;">Remark</button>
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

  global.switchDashboardSubPage = switchDashboardSubPage;
  global.refreshExecutiveCockpitIfActive = refreshExecutiveCockpitIfActive;
  global.openCockpitCustomerDrilldown = openCockpitCustomerDrilldown;
})(window);
