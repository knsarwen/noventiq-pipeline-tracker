/**
 * Unified FY27 Excel Template Generator & Importer for Targets, Quotas & Actuals Hub
 * Covers all 3 tabs: Country Targets (Tab 1), Team & AM Quotas (Tab 2), and Monthly Actuals + FY26 Q4 Baseline (Tab 3).
 * Zero hardcoded mock figures — dynamically reads active Users, Teams, and current systemTargets.
 */
(function (global) {
  'use strict';

  const FY_MONTHS = [
    { ym: '2026-04', label: 'Apr 2026' },
    { ym: '2026-05', label: 'May 2026' },
    { ym: '2026-06', label: 'Jun 2026' },
    { ym: '2026-07', label: 'Jul 2026' },
    { ym: '2026-08', label: 'Aug 2026' },
    { ym: '2026-09', label: 'Sep 2026' },
    { ym: '2026-10', label: 'Oct 2026' },
    { ym: '2026-11', label: 'Nov 2026' },
    { ym: '2026-12', label: 'Dec 2026' },
    { ym: '2027-01', label: 'Jan 2027' },
    { ym: '2027-02', label: 'Feb 2027' },
    { ym: '2027-03', label: 'Mar 2027' }
  ];

  function num(v) {
    if (v === null || v === undefined || v === '') return 0;
    const cleaned = typeof v === 'string' ? v.replace(/[$,\s]/g, '') : v;
    const n = Number(cleaned);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  }

  function getTargetsObj() {
    return (typeof systemTargets !== 'undefined' && systemTargets) ? systemTargets : (global.systemTargets || {});
  }

  function getUsersArr() {
    return Array.isArray(global.activeDirectoryUsers) ? global.activeDirectoryUsers : [];
  }

  function getDealsArr() {
    const arr = (typeof pipelineData !== 'undefined' && Array.isArray(pipelineData)) ? pipelineData : global.pipelineData;
    return Array.isArray(arr) ? arr : [];
  }

  function collectTeamsAndAMs(t) {
    const teamSet = new Set();
    const amMap = new Map(); // amName -> team

    ['teamTargets', 'teamQuotaProfiles', 'actualMarginMonthlyByTeam', 'actualRevenueMonthlyByTeam'].forEach(k => {
      if (t[k] && typeof t[k] === 'object') {
        Object.keys(t[k]).forEach(tm => { if (tm) teamSet.add(tm.trim()); });
      }
    });

    getUsersArr().forEach(u => {
      if (!u || u.isActive === 0 || u.isActive === false) return;
      if (u.assignedTeam) teamSet.add(String(u.assignedTeam).trim());
      if (u.fullName && (u.role === 'AccountManager' || u.role === 'TeamLeader')) {
        amMap.set(String(u.fullName).trim(), String(u.assignedTeam || '').trim());
      }
    });

    getDealsArr().forEach(d => {
      if (d.team && d.team !== '0') teamSet.add(String(d.team).trim());
      if (d.am) {
        const a = String(d.am).trim();
        if (!amMap.has(a)) amMap.set(a, String(d.team || '').trim());
      }
    });

    ['amTargets', 'amQuotaProfiles', 'actualMarginMonthlyByAM', 'actualRevenueMonthlyByAM'].forEach(k => {
      if (t[k] && typeof t[k] === 'object') {
        Object.keys(t[k]).forEach(a => {
          if (a && !amMap.has(a.trim())) amMap.set(a.trim(), String(t[k][a]?.team || '').trim());
        });
      }
    });

    const teams = Array.from(teamSet).filter(Boolean).sort();
    const ams = Array.from(amMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    return { teams, ams };
  }

  function collectSSStructure(t) {
    const ssTeamSet = new Set(Object.keys(t.ssTeamTargets || {}).filter(Boolean));
    const ssMemberMap = new Map();

    getUsersArr().forEach(u => {
      if (!u || u.isActive === 0 || u.isActive === false) return;
      if (u.role === 'SolutionSalesLead' || u.role === 'SolutionSales') {
        const tm = String(u.assignedTeam || '').trim();
        if (tm) ssTeamSet.add(tm);
        if (u.fullName) ssMemberMap.set(String(u.fullName).trim(), tm);
      }
    });

    Object.entries(t.ssMemberTargets || {}).forEach(([name, val]) => {
      if (name && !ssMemberMap.has(name.trim())) {
        ssMemberMap.set(name.trim(), String(val?.team || '').trim());
      }
    });

    return {
      ssTeams: Array.from(ssTeamSet).sort(),
      ssMembers: Array.from(ssMemberMap.entries()).sort((a, b) => a[0].localeCompare(b[0]))
    };
  }

  function quartersFromMonthly(mMap) {
    const q1 = ['2026-04', '2026-05', '2026-06'].reduce((s, k) => s + num(mMap[k]), 0);
    const q2 = ['2026-07', '2026-08', '2026-09'].reduce((s, k) => s + num(mMap[k]), 0);
    const q3 = ['2026-10', '2026-11', '2026-12'].reduce((s, k) => s + num(mMap[k]), 0);
    const q4 = ['2027-01', '2027-02', '2027-03'].reduce((s, k) => s + num(mMap[k]), 0);
    return { Q1: q1, Q2: q2, Q3: q3, Q4: q4, total: q1 + q2 + q3 + q4 };
  }

  function downloadFullTargetsExcelTemplate() {
    if (typeof global.XLSX === 'undefined') {
      alert('Excel library is still loading. Please try again in a moment.');
      return;
    }

    const t = getTargetsObj();
    const { teams, ams } = collectTeamsAndAMs(t);
    const wb = global.XLSX.utils.book_new();
    const monthCols = FY_MONTHS.map(m => `${m.ym} (${m.label})`);

    // Sheet 1: Country_Targets (Tab 1)
    const countryRows = [
      ['Field', 'Value'],
      ['Fiscal Year', t.fiscalYear || 'FY27'],
      ['Full Year Revenue Target ($)', num(t.revTarget)],
      ['Full Year GP Target ($)', num(t.gpTarget)],
      ['Q1 GP Target ($)', num(t.qTargets?.Q1)],
      ['Q2 GP Target ($)', num(t.qTargets?.Q2)],
      ['Q3 GP Target ($)', num(t.qTargets?.Q3)],
      ['Q4 GP Target ($)', num(t.qTargets?.Q4)],
      ...FY_MONTHS.map(m => [`${m.ym} (${m.label}) GP Target ($)`, num(t.monthlyGpTargets?.[m.ym])])
    ];
    const wsCountry = global.XLSX.utils.aoa_to_sheet(countryRows);
    wsCountry['!cols'] = [{ wch: 32 }, { wch: 18 }];
    global.XLSX.utils.book_append_sheet(wb, wsCountry, 'Country_Targets');

    // Sheet 2: Team_Quotas (Tab 2 - Teams)
    const teamHeader = ['Team', 'Annual Revenue Target ($)', 'Annual GP Target ($)', 'Q1 GP ($)', 'Q2 GP ($)', 'Q3 GP ($)', 'Q4 GP ($)', ...monthCols];
    const teamRows = [teamHeader];
    teams.forEach(tm => {
      const tt = t.teamTargets?.[tm] || {};
      const tp = t.teamQuotaProfiles?.[tm] || {};
      const mMap = tp.monthly || {};
      teamRows.push([
        tm,
        num(tt.revTarget),
        num(tp.totalGP ?? tt.gpTarget ?? (typeof tt === 'number' ? tt : 0)),
        num(tp.quarterly?.Q1 ?? tt.qTargets?.Q1),
        num(tp.quarterly?.Q2 ?? tt.qTargets?.Q2),
        num(tp.quarterly?.Q3 ?? tt.qTargets?.Q3),
        num(tp.quarterly?.Q4 ?? tt.qTargets?.Q4),
        ...FY_MONTHS.map(m => num(mMap[m.ym]))
      ]);
    });
    const wsTeams = global.XLSX.utils.aoa_to_sheet(teamRows);
    wsTeams['!cols'] = [{ wch: 16 }, { wch: 22 }, { wch: 20 }, { wch: 13 }, { wch: 13 }, { wch: 13 }, { wch: 13 }, ...FY_MONTHS.map(() => ({ wch: 16 }))];
    global.XLSX.utils.book_append_sheet(wb, wsTeams, 'Team_Quotas');

    // Sheet 3: AM_Quotas (Tab 2 - AMs)
    const amHeader = ['Account Manager', 'Team', 'Annual Revenue Target ($)', 'Annual GP Target ($)', 'Q1 GP ($)', 'Q2 GP ($)', 'Q3 GP ($)', 'Q4 GP ($)', ...monthCols];
    const amRows = [amHeader];
    ams.forEach(([amName, tm]) => {
      const ap = t.amQuotaProfiles?.[amName] || {};
      const mMap = ap.monthly || {};
      amRows.push([
        amName,
        tm || ap.team || '',
        num(t.amRevTargets?.[amName] ?? ap.revTarget),
        num(ap.totalGP ?? t.amTargets?.[amName]),
        num(ap.quarterly?.Q1),
        num(ap.quarterly?.Q2),
        num(ap.quarterly?.Q3),
        num(ap.quarterly?.Q4),
        ...FY_MONTHS.map(m => num(mMap[m.ym]))
      ]);
    });
    const wsAMs = global.XLSX.utils.aoa_to_sheet(amRows);
    wsAMs['!cols'] = [{ wch: 26 }, { wch: 14 }, { wch: 22 }, { wch: 20 }, { wch: 13 }, { wch: 13 }, { wch: 13 }, { wch: 13 }, ...FY_MONTHS.map(() => ({ wch: 16 }))];
    global.XLSX.utils.book_append_sheet(wb, wsAMs, 'AM_Quotas');

    // Sheet 4: Monthly_Actuals (Tab 3 - Actuals)
    const actHeader = ['Scope Type', 'Scope Name', 'Q1 GP ($)', 'Q2 GP ($)', 'Q3 GP ($)', 'Q4 GP ($)', ...monthCols];
    const actRows = [
      actHeader,
      [
        'Country',
        'Country Total',
        num(t.actualMarginQuarterly?.Q1),
        num(t.actualMarginQuarterly?.Q2),
        num(t.actualMarginQuarterly?.Q3),
        num(t.actualMarginQuarterly?.Q4),
        ...FY_MONTHS.map(m => num(t.actualMarginMonthly?.[m.ym]))
      ]
    ];
    teams.forEach(tm => {
      actRows.push([
        'Team',
        tm,
        num(t.actualMarginQuarterlyByTeam?.[tm]?.Q1),
        num(t.actualMarginQuarterlyByTeam?.[tm]?.Q2),
        num(t.actualMarginQuarterlyByTeam?.[tm]?.Q3),
        num(t.actualMarginQuarterlyByTeam?.[tm]?.Q4),
        ...FY_MONTHS.map(m => num(t.actualMarginMonthlyByTeam?.[tm]?.[m.ym]))
      ]);
    });
    ams.forEach(([amName]) => {
      actRows.push([
        'AM',
        amName,
        num(t.actualMarginQuarterlyByAM?.[amName]?.Q1),
        num(t.actualMarginQuarterlyByAM?.[amName]?.Q2),
        num(t.actualMarginQuarterlyByAM?.[amName]?.Q3),
        num(t.actualMarginQuarterlyByAM?.[amName]?.Q4),
        ...FY_MONTHS.map(m => num(t.actualMarginMonthlyByAM?.[amName]?.[m.ym]))
      ]);
    });
    const wsActuals = global.XLSX.utils.aoa_to_sheet(actRows);
    wsActuals['!cols'] = [{ wch: 14 }, { wch: 26 }, { wch: 13 }, { wch: 13 }, { wch: 13 }, { wch: 13 }, ...FY_MONTHS.map(() => ({ wch: 16 }))];
    global.XLSX.utils.book_append_sheet(wb, wsActuals, 'Monthly_Actuals');

    // Sheet 4b: Monthly_Actual_Revenue (Optional Actual Revenue by Country / Team / AM)
    const revActHeader = ['Scope Type', 'Scope Name', 'Q1 Rev ($)', 'Q2 Rev ($)', 'Q3 Rev ($)', 'Q4 Rev ($)', ...monthCols];
    const revActRows = [
      revActHeader,
      [
        'Country',
        'Country Total',
        num(t.actualRevenueQuarterly?.Q1),
        num(t.actualRevenueQuarterly?.Q2),
        num(t.actualRevenueQuarterly?.Q3),
        num(t.actualRevenueQuarterly?.Q4),
        ...FY_MONTHS.map(m => num(t.actualRevenueMonthly?.[m.ym]))
      ]
    ];
    teams.forEach(tm => {
      revActRows.push([
        'Team',
        tm,
        num(t.actualRevenueQuarterlyByTeam?.[tm]?.Q1),
        num(t.actualRevenueQuarterlyByTeam?.[tm]?.Q2),
        num(t.actualRevenueQuarterlyByTeam?.[tm]?.Q3),
        num(t.actualRevenueQuarterlyByTeam?.[tm]?.Q4),
        ...FY_MONTHS.map(m => num(t.actualRevenueMonthlyByTeam?.[tm]?.[m.ym]))
      ]);
    });
    ams.forEach(([amName]) => {
      revActRows.push([
        'AM',
        amName,
        num(t.actualRevenueQuarterlyByAM?.[amName]?.Q1),
        num(t.actualRevenueQuarterlyByAM?.[amName]?.Q2),
        num(t.actualRevenueQuarterlyByAM?.[amName]?.Q3),
        num(t.actualRevenueQuarterlyByAM?.[amName]?.Q4),
        ...FY_MONTHS.map(m => num(t.actualRevenueMonthlyByAM?.[amName]?.[m.ym]))
      ]);
    });
    const wsRevActuals = global.XLSX.utils.aoa_to_sheet(revActRows);
    wsRevActuals['!cols'] = [{ wch: 14 }, { wch: 26 }, { wch: 13 }, { wch: 13 }, { wch: 13 }, { wch: 13 }, ...FY_MONTHS.map(() => ({ wch: 16 }))];
    global.XLSX.utils.book_append_sheet(wb, wsRevActuals, 'Monthly_Actual_Revenue');

    // Sheet 5: FY26_Q4_Actuals (Tab 3 Baseline)
    const fy26Rows = [['Team', 'FY26 Q4 Revenue ($)', 'FY26 Q4 GP ($)']];
    teams.forEach(tm => {
      fy26Rows.push([tm, num(t.fy26Q4Actuals?.[tm]?.revenue), num(t.fy26Q4Actuals?.[tm]?.profit)]);
    });
    const wsFy26 = global.XLSX.utils.aoa_to_sheet(fy26Rows);
    wsFy26['!cols'] = [{ wch: 16 }, { wch: 20 }, { wch: 18 }];
    global.XLSX.utils.book_append_sheet(wb, wsFy26, 'FY26_Q4_Actuals');

    // Sheet 6: SS_Manager_Quotas & SS_Team_Quotas & SS_Member_Quotas (Tab 4 - SS Quotas)
    const { ssTeams, ssMembers } = collectSSStructure(t);
    const mgrT = t.ssManagerTargets || {};
    const ssMgrRows = [
      ['Role', 'Services GP Quota ($)', 'Product Revenue / ACR ($)', 'Q1 GP ($)', 'Q2 GP ($)', 'Q3 GP ($)', 'Q4 GP ($)', ...monthCols],
      [
        'SolutionSalesManager',
        num(mgrT.gpTarget),
        num(mgrT.revTarget),
        num(mgrT.qTargets?.Q1),
        num(mgrT.qTargets?.Q2),
        num(mgrT.qTargets?.Q3),
        num(mgrT.qTargets?.Q4),
        ...FY_MONTHS.map(m => num(mgrT.monthly?.[m.ym]))
      ]
    ];
    const wsSsMgr = global.XLSX.utils.aoa_to_sheet(ssMgrRows);
    wsSsMgr['!cols'] = [{ wch: 24 }, { wch: 22 }, { wch: 24 }, { wch: 13 }, { wch: 13 }, { wch: 13 }, { wch: 13 }, ...FY_MONTHS.map(() => ({ wch: 16 }))];
    global.XLSX.utils.book_append_sheet(wb, wsSsMgr, 'SS_Manager_Quotas');

    const ssTeamHeader = ['SS Team', 'Services GP Quota ($)', 'Product Revenue / ACR ($)', 'Q1 GP ($)', 'Q2 GP ($)', 'Q3 GP ($)', 'Q4 GP ($)', ...monthCols];
    const ssTeamRows = [ssTeamHeader];
    ssTeams.forEach(tm => {
      const st = t.ssTeamTargets?.[tm] || {};
      ssTeamRows.push([
        tm,
        num(st.gpTarget),
        num(st.revTarget),
        num(st.qTargets?.Q1),
        num(st.qTargets?.Q2),
        num(st.qTargets?.Q3),
        num(st.qTargets?.Q4),
        ...FY_MONTHS.map(m => num(st.monthly?.[m.ym]))
      ]);
    });
    const wsSsTeams = global.XLSX.utils.aoa_to_sheet(ssTeamRows);
    wsSsTeams['!cols'] = [{ wch: 22 }, { wch: 22 }, { wch: 24 }, { wch: 13 }, { wch: 13 }, { wch: 13 }, { wch: 13 }, ...FY_MONTHS.map(() => ({ wch: 16 }))];
    global.XLSX.utils.book_append_sheet(wb, wsSsTeams, 'SS_Team_Quotas');

    const ssMemHeader = ['SS Member', 'SS Team', 'Services GP Quota ($)', 'Product Revenue / ACR ($)', 'Q1 GP ($)', 'Q2 GP ($)', 'Q3 GP ($)', 'Q4 GP ($)', ...monthCols];
    const ssMemRows = [ssMemHeader];
    ssMembers.forEach(([memberName, tm]) => {
      const sm = t.ssMemberTargets?.[memberName] || {};
      ssMemRows.push([
        memberName,
        tm || sm.team || '',
        num(sm.gpTarget),
        num(sm.revTarget),
        num(sm.qTargets?.Q1),
        num(sm.qTargets?.Q2),
        num(sm.qTargets?.Q3),
        num(sm.qTargets?.Q4),
        ...FY_MONTHS.map(m => num(sm.monthly?.[m.ym]))
      ]);
    });
    const wsSsMem = global.XLSX.utils.aoa_to_sheet(ssMemRows);
    wsSsMem['!cols'] = [{ wch: 26 }, { wch: 20 }, { wch: 22 }, { wch: 24 }, { wch: 13 }, { wch: 13 }, { wch: 13 }, { wch: 13 }, ...FY_MONTHS.map(() => ({ wch: 16 }))];
    global.XLSX.utils.book_append_sheet(wb, wsSsMem, 'SS_Member_Quotas');

    global.XLSX.writeFile(wb, `Noventiq_${t.fiscalYear || 'FY27'}_Targets_Quotas_Actuals_Template.xlsx`);
    if (typeof global.showToast === 'function') {
      global.showToast('✅ Downloaded FY27 Targets, Quotas & Actuals Excel template.');
    }
  }

  function extractMonthlyFromRowObj(rowObj) {
    const monthly = {};
    FY_MONTHS.forEach(m => { monthly[m.ym] = 0; });
    Object.keys(rowObj || {}).forEach(col => {
      const match = String(col).match(/(202[67]-\d{2})/);
      if (match && monthly[match[1]] !== undefined) {
        monthly[match[1]] = num(rowObj[col]);
      }
    });
    return monthly;
  }

  function parseFullTargetsWorkbook(wb) {
    const XLSX = global.XLSX;
    const base = JSON.parse(JSON.stringify(getTargetsObj() || {}));

    // 1. Country_Targets
    if (wb.Sheets['Country_Targets']) {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets['Country_Targets'], { defval: '' });
      const monthly = { ...(base.monthlyGpTargets || {}) };
      const qTargets = { Q1: num(base.qTargets?.Q1), Q2: num(base.qTargets?.Q2), Q3: num(base.qTargets?.Q3), Q4: num(base.qTargets?.Q4) };
      let fiscalYear = base.fiscalYear || 'FY27';
      let revTarget = num(base.revTarget);
      let gpTarget = num(base.gpTarget);

      rows.forEach(r => {
        const field = String(r.Field || '').trim();
        const val = r.Value;
        const low = field.toLowerCase();
        if (low.includes('fiscal year') && val) fiscalYear = String(val).trim().toUpperCase();
        else if (low.includes('full year revenue')) revTarget = num(val);
        else if (low.includes('full year gp')) gpTarget = num(val);
        else if (low.startsWith('q1 gp')) qTargets.Q1 = num(val);
        else if (low.startsWith('q2 gp')) qTargets.Q2 = num(val);
        else if (low.startsWith('q3 gp')) qTargets.Q3 = num(val);
        else if (low.startsWith('q4 gp')) qTargets.Q4 = num(val);
        else {
          const m = field.match(/(202[67]-\d{2})/);
          if (m) monthly[m[1]] = num(val);
        }
      });

      const qSum = quartersFromMonthly(monthly);
      if (qSum.total > 0 && (qTargets.Q1 + qTargets.Q2 + qTargets.Q3 + qTargets.Q4) === 0) {
        qTargets.Q1 = qSum.Q1; qTargets.Q2 = qSum.Q2; qTargets.Q3 = qSum.Q3; qTargets.Q4 = qSum.Q4;
      }
      if (gpTarget === 0) gpTarget = qTargets.Q1 + qTargets.Q2 + qTargets.Q3 + qTargets.Q4;

      base.fiscalYear = fiscalYear;
      base.revTarget = revTarget;
      base.gpTarget = gpTarget;
      base.qTargets = qTargets;
      base.monthlyGpTargets = monthly;
    }

    // 2. Team_Quotas
    let teamCount = 0;
    if (wb.Sheets['Team_Quotas']) {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets['Team_Quotas'], { defval: '' });
      base.teamTargets = base.teamTargets || {};
      base.teamQuotaProfiles = base.teamQuotaProfiles || {};
      rows.forEach(r => {
        const tm = String(r['Team'] || '').trim();
        if (!tm) return;
        const monthly = extractMonthlyFromRowObj(r);
        const qCalc = quartersFromMonthly(monthly);
        const q1 = num(r['Q1 GP ($)']) || qCalc.Q1;
        const q2 = num(r['Q2 GP ($)']) || qCalc.Q2;
        const q3 = num(r['Q3 GP ($)']) || qCalc.Q3;
        const q4 = num(r['Q4 GP ($)']) || qCalc.Q4;
        const annGp = num(r['Annual GP Target ($)']) || (q1 + q2 + q3 + q4) || qCalc.total;
        const annRev = num(r['Annual Revenue Target ($)']);
        base.teamTargets[tm] = { revTarget: annRev, gpTarget: annGp, qTargets: { Q1: q1, Q2: q2, Q3: q3, Q4: q4 } };
        base.teamQuotaProfiles[tm] = { totalGP: annGp, revTarget: annRev, monthly, quarterly: { Q1: q1, Q2: q2, Q3: q3, Q4: q4 } };
        teamCount++;
      });
    }

    // 3. AM_Quotas
    let amCount = 0;
    if (wb.Sheets['AM_Quotas']) {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets['AM_Quotas'], { defval: '' });
      base.amTargets = base.amTargets || {};
      base.amRevTargets = base.amRevTargets || {};
      base.amQuotaProfiles = base.amQuotaProfiles || {};
      rows.forEach(r => {
        const am = String(r['Account Manager'] || '').trim();
        if (!am) return;
        const tm = String(r['Team'] || '').trim();
        const monthly = extractMonthlyFromRowObj(r);
        const qCalc = quartersFromMonthly(monthly);
        const q1 = num(r['Q1 GP ($)']) || qCalc.Q1;
        const q2 = num(r['Q2 GP ($)']) || qCalc.Q2;
        const q3 = num(r['Q3 GP ($)']) || qCalc.Q3;
        const q4 = num(r['Q4 GP ($)']) || qCalc.Q4;
        const annGp = num(r['Annual GP Target ($)']) || (q1 + q2 + q3 + q4) || qCalc.total;
        const annRev = num(r['Annual Revenue Target ($)']);
        base.amTargets[am] = annGp;
        base.amRevTargets[am] = annRev;
        base.amQuotaProfiles[am] = { team: tm, totalGP: annGp, revTarget: annRev, monthly, quarterly: { Q1: q1, Q2: q2, Q3: q3, Q4: q4 } };
        amCount++;
      });
    }

    // 4. Monthly_Actuals
    let actualCount = 0;
    if (wb.Sheets['Monthly_Actuals']) {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets['Monthly_Actuals'], { defval: '' });
      base.actualMarginMonthly = base.actualMarginMonthly || {};
      base.actualMarginQuarterly = base.actualMarginQuarterly || {};
      base.actualMarginMonthlyByTeam = base.actualMarginMonthlyByTeam || {};
      base.actualMarginQuarterlyByTeam = base.actualMarginQuarterlyByTeam || {};
      base.actualMarginMonthlyByAM = base.actualMarginMonthlyByAM || {};
      base.actualMarginQuarterlyByAM = base.actualMarginQuarterlyByAM || {};

      rows.forEach(r => {
        const st = String(r['Scope Type'] || '').trim().toLowerCase();
        const name = String(r['Scope Name'] || '').trim();
        if (!st || !name) return;
        const monthly = extractMonthlyFromRowObj(r);
        const qCalc = quartersFromMonthly(monthly);
        const qObj = {
          Q1: num(r['Q1 GP ($)']) || qCalc.Q1,
          Q2: num(r['Q2 GP ($)']) || qCalc.Q2,
          Q3: num(r['Q3 GP ($)']) || qCalc.Q3,
          Q4: num(r['Q4 GP ($)']) || qCalc.Q4
        };
        if (st === 'country') {
          base.actualMarginMonthly = monthly;
          base.actualMarginQuarterly = qObj;
        } else if (st === 'team') {
          base.actualMarginMonthlyByTeam[name] = monthly;
          base.actualMarginQuarterlyByTeam[name] = qObj;
        } else if (st === 'am') {
          base.actualMarginMonthlyByAM[name] = monthly;
          base.actualMarginQuarterlyByAM[name] = qObj;
        }
        actualCount++;
      });
    }

    // 4b. Monthly_Actual_Revenue (optional)
    if (wb.Sheets['Monthly_Actual_Revenue']) {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets['Monthly_Actual_Revenue'], { defval: '' });
      base.actualRevenueMonthly = base.actualRevenueMonthly || {};
      base.actualRevenueQuarterly = base.actualRevenueQuarterly || {};
      base.actualRevenueMonthlyByTeam = base.actualRevenueMonthlyByTeam || {};
      base.actualRevenueQuarterlyByTeam = base.actualRevenueQuarterlyByTeam || {};
      base.actualRevenueMonthlyByAM = base.actualRevenueMonthlyByAM || {};
      base.actualRevenueQuarterlyByAM = base.actualRevenueQuarterlyByAM || {};

      rows.forEach(r => {
        const st = String(r['Scope Type'] || '').trim().toLowerCase();
        const name = String(r['Scope Name'] || '').trim();
        if (!st || !name) return;
        const monthly = extractMonthlyFromRowObj(r);
        const qCalc = quartersFromMonthly(monthly);
        const qObj = {
          Q1: num(r['Q1 Rev ($)']) || qCalc.Q1,
          Q2: num(r['Q2 Rev ($)']) || qCalc.Q2,
          Q3: num(r['Q3 Rev ($)']) || qCalc.Q3,
          Q4: num(r['Q4 Rev ($)']) || qCalc.Q4
        };
        if (st === 'country') {
          base.actualRevenueMonthly = monthly;
          base.actualRevenueQuarterly = qObj;
        } else if (st === 'team') {
          base.actualRevenueMonthlyByTeam[name] = monthly;
          base.actualRevenueQuarterlyByTeam[name] = qObj;
        } else if (st === 'am') {
          base.actualRevenueMonthlyByAM[name] = monthly;
          base.actualRevenueQuarterlyByAM[name] = qObj;
        }
        actualCount++;
      });
    }

    // 5. FY26_Q4_Actuals
    if (wb.Sheets['FY26_Q4_Actuals']) {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets['FY26_Q4_Actuals'], { defval: '' });
      base.fy26Q4Actuals = base.fy26Q4Actuals || {};
      rows.forEach(r => {
        const tm = String(r['Team'] || '').trim();
        if (!tm) return;
        base.fy26Q4Actuals[tm] = {
          revenue: num(r['FY26 Q4 Revenue ($)']),
          profit: num(r['FY26 Q4 GP ($)'])
        };
      });
    }

    // 6. SS Quotas (Template sheets + KPIs_SS raw workbook support)
    let ssTeamCount = 0;
    let ssMemberCount = 0;
    if (wb.Sheets['SS_Manager_Quotas']) {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets['SS_Manager_Quotas'], { defval: '' });
      if (rows[0]) {
        const r = rows[0];
        const monthly = extractMonthlyFromRowObj(r);
        const qCalc = quartersFromMonthly(monthly);
        const q1 = num(r['Q1 GP ($)']) || qCalc.Q1;
        const q2 = num(r['Q2 GP ($)']) || qCalc.Q2;
        const q3 = num(r['Q3 GP ($)']) || qCalc.Q3;
        const q4 = num(r['Q4 GP ($)']) || qCalc.Q4;
        const gpTarget = num(r['Services GP Quota ($)']) || (q1 + q2 + q3 + q4) || qCalc.total;
        base.ssManagerTargets = {
          gpTarget,
          revTarget: num(r['Product Revenue / ACR ($)']),
          qTargets: { Q1: q1, Q2: q2, Q3: q3, Q4: q4 },
          monthly
        };
      }
    }
    if (wb.Sheets['SS_Team_Quotas']) {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets['SS_Team_Quotas'], { defval: '' });
      base.ssTeamTargets = base.ssTeamTargets || {};
      rows.forEach(r => {
        const tm = String(r['SS Team'] || '').trim();
        if (!tm) return;
        const monthly = extractMonthlyFromRowObj(r);
        const qCalc = quartersFromMonthly(monthly);
        const q1 = num(r['Q1 GP ($)']) || qCalc.Q1;
        const q2 = num(r['Q2 GP ($)']) || qCalc.Q2;
        const q3 = num(r['Q3 GP ($)']) || qCalc.Q3;
        const q4 = num(r['Q4 GP ($)']) || qCalc.Q4;
        const gpTarget = num(r['Services GP Quota ($)']) || (q1 + q2 + q3 + q4) || qCalc.total;
        base.ssTeamTargets[tm] = {
          gpTarget,
          revTarget: num(r['Product Revenue / ACR ($)']),
          qTargets: { Q1: q1, Q2: q2, Q3: q3, Q4: q4 },
          monthly
        };
        ssTeamCount++;
      });
    }
    if (wb.Sheets['SS_Member_Quotas']) {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets['SS_Member_Quotas'], { defval: '' });
      base.ssMemberTargets = base.ssMemberTargets || {};
      rows.forEach(r => {
        const member = String(r['SS Member'] || '').trim();
        if (!member) return;
        const monthly = extractMonthlyFromRowObj(r);
        const qCalc = quartersFromMonthly(monthly);
        const q1 = num(r['Q1 GP ($)']) || qCalc.Q1;
        const q2 = num(r['Q2 GP ($)']) || qCalc.Q2;
        const q3 = num(r['Q3 GP ($)']) || qCalc.Q3;
        const q4 = num(r['Q4 GP ($)']) || qCalc.Q4;
        const gpTarget = num(r['Services GP Quota ($)']) || (q1 + q2 + q3 + q4) || qCalc.total;
        base.ssMemberTargets[member] = {
          team: String(r['SS Team'] || '').trim(),
          gpTarget,
          revTarget: num(r['Product Revenue / ACR ($)']),
          qTargets: { Q1: q1, Q2: q2, Q3: q3, Q4: q4 },
          monthly
        };
        ssMemberCount++;
      });
    }
    if (wb.Sheets['KPIs_SS']) {
      const parsedSS = parseSSKpiSheet(XLSX, wb.Sheets['KPIs_SS']);
      if (parsedSS.ssManagerTargets) base.ssManagerTargets = parsedSS.ssManagerTargets;
      if (Object.keys(parsedSS.ssTeamTargets).length > 0) {
        base.ssTeamTargets = { ...(base.ssTeamTargets || {}), ...parsedSS.ssTeamTargets };
        ssTeamCount += Object.keys(parsedSS.ssTeamTargets).length;
      }
      if (Object.keys(parsedSS.ssMemberTargets).length > 0) {
        base.ssMemberTargets = { ...(base.ssMemberTargets || {}), ...parsedSS.ssMemberTargets };
        ssMemberCount += Object.keys(parsedSS.ssMemberTargets).length;
      }
    }

    return { payload: base, stats: { teamCount, amCount, actualCount, ssTeamCount, ssMemberCount } };
  }

  function parseSSKpiSheet(XLSX, sheet) {
    const aoa = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
    const monthNames = ['april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december', 'january', 'february', 'march'];
    const ssManagerTargets = null;
    const result = { ssManagerTargets, ssTeamTargets: {}, ssMemberTargets: {} };

    let headerRowIdx = -1;
    let monthColsIdx = [];
    let qColsIdx = { Q1: -1, Q2: -1, Q3: -1, Q4: -1 };
    let totalColIdx = -1;

    for (let r = 0; r < Math.min(aoa.length, 30); r++) {
      const row = aoa[r] || [];
      const foundMonths = [];
      monthNames.forEach((mn, mi) => {
        const idx = row.findIndex(c => String(c || '').trim().toLowerCase() === mn);
        if (idx !== -1) foundMonths.push({ mi, idx });
      });
      if (foundMonths.length >= 6) {
        headerRowIdx = r;
        monthColsIdx = monthNames.map(mn => row.findIndex(c => String(c || '').trim().toLowerCase() === mn));
        qColsIdx.Q1 = row.findIndex(c => String(c || '').trim().toLowerCase() === 'q1');
        qColsIdx.Q2 = row.findIndex(c => String(c || '').trim().toLowerCase() === 'q2');
        qColsIdx.Q3 = row.findIndex(c => String(c || '').trim().toLowerCase() === 'q3');
        qColsIdx.Q4 = row.findIndex(c => String(c || '').trim().toLowerCase() === 'q4');
        totalColIdx = row.findIndex(c => String(c || '').trim().toLowerCase() === 'total');
        break;
      }
    }
    if (headerRowIdx === -1) return result;

    const users = getUsersArr();
    let currentOwner = null;
    let currentBlock = null;

    const flushBlock = () => {
      if (!currentOwner || !currentBlock) return;
      const useTierSum = currentBlock.hasTierRows;
      const monthly = {};
      FY_MONTHS.forEach((m, i) => {
        monthly[m.ym] = useTierSum ? currentBlock.tierMonthly[i] : currentBlock.fallbackGpMonthly[i];
      });
      const qCalc = quartersFromMonthly(monthly);
      const qTargets = {
        Q1: (useTierSum ? currentBlock.tierQ.Q1 : currentBlock.fallbackGpQ.Q1) || qCalc.Q1,
        Q2: (useTierSum ? currentBlock.tierQ.Q2 : currentBlock.fallbackGpQ.Q2) || qCalc.Q2,
        Q3: (useTierSum ? currentBlock.tierQ.Q3 : currentBlock.fallbackGpQ.Q3) || qCalc.Q3,
        Q4: (useTierSum ? currentBlock.tierQ.Q4 : currentBlock.fallbackGpQ.Q4) || qCalc.Q4
      };
      const gpTarget = (useTierSum ? currentBlock.tierTotal : currentBlock.fallbackGpTotal) || (qTargets.Q1 + qTargets.Q2 + qTargets.Q3 + qTargets.Q4);
      const revTarget = currentBlock.revTotal || 0;
      const entry = { gpTarget, revTarget, qTargets, monthly };

      const matchedUser = users.find(u => u && u.fullName && String(u.fullName).trim().toLowerCase() === currentOwner.toLowerCase());
      if (matchedUser && matchedUser.role === 'SolutionSalesManager') {
        result.ssManagerTargets = entry;
      } else if (matchedUser && (matchedUser.role === 'SolutionSales' || matchedUser.role === 'SolutionSalesLead')) {
        result.ssMemberTargets[matchedUser.fullName] = { ...entry, team: matchedUser.assignedTeam || '' };
      } else if (currentOwner.toLowerCase().includes('services manager')) {
        result.ssManagerTargets = entry;
      } else {
        result.ssTeamTargets[currentOwner] = entry;
      }
    };

    const newBlock = () => ({
      hasTierRows: false,
      tierMonthly: Array(12).fill(0),
      tierQ: { Q1: 0, Q2: 0, Q3: 0, Q4: 0 },
      tierTotal: 0,
      fallbackGpMonthly: Array(12).fill(0),
      fallbackGpQ: { Q1: 0, Q2: 0, Q3: 0, Q4: 0 },
      fallbackGpTotal: 0,
      revTotal: 0
    });

    for (let r = headerRowIdx + 1; r < aoa.length; r++) {
      const row = aoa[r] || [];
      const firstTextCol = row.slice(0, Math.max(4, monthColsIdx[0] || 4)).map(c => String(c || '').trim()).filter(Boolean).join(' ');
      if (!firstTextCol) continue;
      const low = firstTextCol.toLowerCase();

      const hasNumericMonth = monthColsIdx.some(ci => ci >= 0 && row[ci] !== '' && row[ci] !== null && row[ci] !== undefined && !isNaN(Number(String(row[ci]).replace(/[$,\s]/g, ''))));
      if (!hasNumericMonth && !low.includes('tier') && !low.includes('services') && !low.includes('product') && !low.includes('acr') && !low.includes('copilot') && !low.includes('renewal')) {
        flushBlock();
        currentOwner = firstTextCol.replace(/\s*\(.*?\)\s*/g, '').trim();
        currentBlock = newBlock();
        continue;
      }
      if (!currentBlock) {
        currentOwner = 'SS Manager';
        currentBlock = newBlock();
      }

      // Strictly exclude Cost Allocation, Copilot Seats, Contract Renewal Rate
      if (low.includes('cost allocation') || low.includes('copilot seat') || low.includes('renewal rate')) {
        continue;
      }

      const rowVals = monthColsIdx.map(ci => ci >= 0 ? num(row[ci]) : 0);
      const qVals = {
        Q1: qColsIdx.Q1 >= 0 ? num(row[qColsIdx.Q1]) : 0,
        Q2: qColsIdx.Q2 >= 0 ? num(row[qColsIdx.Q2]) : 0,
        Q3: qColsIdx.Q3 >= 0 ? num(row[qColsIdx.Q3]) : 0,
        Q4: qColsIdx.Q4 >= 0 ? num(row[qColsIdx.Q4]) : 0
      };
      const rowTot = totalColIdx >= 0 ? num(row[totalColIdx]) : rowVals.reduce((s, v) => s + v, 0);

      if (/tier\s*[123]\s*services\s*gross\s*profit/i.test(firstTextCol)) {
        currentBlock.hasTierRows = true;
        rowVals.forEach((v, i) => { currentBlock.tierMonthly[i] += v; });
        currentBlock.tierQ.Q1 += qVals.Q1;
        currentBlock.tierQ.Q2 += qVals.Q2;
        currentBlock.tierQ.Q3 += qVals.Q3;
        currentBlock.tierQ.Q4 += qVals.Q4;
        currentBlock.tierTotal += rowTot;
      } else if (/services\s*gross\s*profit/i.test(firstTextCol)) {
        rowVals.forEach((v, i) => { currentBlock.fallbackGpMonthly[i] += v; });
        currentBlock.fallbackGpQ.Q1 += qVals.Q1;
        currentBlock.fallbackGpQ.Q2 += qVals.Q2;
        currentBlock.fallbackGpQ.Q3 += qVals.Q3;
        currentBlock.fallbackGpQ.Q4 += qVals.Q4;
        currentBlock.fallbackGpTotal += rowTot;
      } else if (low.includes('product revenue') || low === 'acr' || low.includes('acr ')) {
        currentBlock.revTotal += rowTot;
      }
    }
    flushBlock();
    return result;
  }

  async function handleFullTargetsExcelUpload(event) {
    const input = event && event.target;
    const file = input && input.files && input.files[0];
    if (!file) return;
    if (typeof global.XLSX === 'undefined') {
      alert('Excel library is still loading. Please try again in a moment.');
      input.value = '';
      return;
    }

    try {
      const buf = await file.arrayBuffer();
      const wb = global.XLSX.read(new Uint8Array(buf), { type: 'array' });
      const { payload, stats } = parseFullTargetsWorkbook(wb);

      const curUser = (typeof currentUser !== 'undefined' && currentUser) ? currentUser : (global.currentUser || {});
      const headers = { 'Content-Type': 'application/json' };
      if (curUser && curUser.email) headers['x-user-email'] = curUser.email;

      const res = await fetch('/api/system/targets', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || data.error) {
        alert('Failed to import FY27 Excel targets: ' + ((data && data.error) || `HTTP ${res.status}`));
        return;
      }

      if (typeof systemTargets !== 'undefined') systemTargets = data.targets || payload;
      global.systemTargets = data.targets || payload;

      if (typeof global.openTargetsModal === 'function') global.openTargetsModal('quotas');
      if (typeof global.updatePipelineKPIs === 'function') global.updatePipelineKPIs();
      if (typeof global.renderPipelineCharts === 'function') global.renderPipelineCharts();
      if (typeof global.renderQuarterlyForecastMatrix === 'function') global.renderQuarterlyForecastMatrix();
      if (typeof global.refreshExecutiveCockpitIfActive === 'function') global.refreshExecutiveCockpitIfActive();

      if (typeof global.showToast === 'function') {
        global.showToast(`✅ Imported FY27 Excel: ${stats.teamCount} Teams, ${stats.amCount} AMs, ${stats.actualCount} Actuals scopes saved.`);
      }
    } catch (err) {
      alert('Error reading FY27 Excel file: ' + err.message);
    } finally {
      if (input) input.value = '';
    }
  }

  global.downloadFullTargetsExcelTemplate = downloadFullTargetsExcelTemplate;
  global.handleFullTargetsExcelUpload = handleFullTargetsExcelUpload;
  global.__parseFullTargetsWorkbook = parseFullTargetsWorkbook;
})(window);
