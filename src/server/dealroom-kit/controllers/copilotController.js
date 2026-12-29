/**
 * Pipeline AI Assistant Controller (RBAC-Scoped Deterministic Analytics + RAG)
 * Canonical Currency: USD ($)
 */
const adapter = require('../adapters/pipelineAdapter');
const { processCopilotQuery } = require('../services/aiTriageService');

function namesMatchTokens(a, b) {
  const na = String(a || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const nb = String(b || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (na.length < 4 || nb.length < 4) return false;
  if (na === nb) return true;
  const ta = String(a || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(t => t.length >= 2);
  const tb = String(b || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(t => t.length >= 2);
  if (ta.length === 0 || tb.length === 0) return false;
  const [shorter, longer] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  const used = new Set();
  return shorter.every(t => {
    const idx = longer.findIndex((lt, i) => !used.has(i) && lt === t);
    if (idx === -1) return false;
    used.add(idx);
    return true;
  });
}

function classifyCommitBucket(d) {
  const st = String(d.status || '').toLowerCase().trim();
  const cm = String(d.stage || d.commitmentLevel || '').toLowerCase().trim();
  if (st.includes('lost') || st.includes('cancel') || st === 'closed' || cm.includes('lost') || cm.includes('cancel')) return 'Lost/Cancelled';
  if (cm.includes('risk')) return 'Committed At Risk';
  if (cm.includes('uncommitted')) return 'Uncommitted';
  if (cm.includes('upside')) return 'Upside';
  if (cm.includes('committed')) return 'Committed';
  if (st.includes('won') || st.includes('billed') || cm.includes('won') || cm.includes('billed')) return 'Committed';
  return 'Uncommitted';
}

function sumMonthlyMap(obj) {
  if (!obj || typeof obj !== 'object') return 0;
  return Object.values(obj).reduce((s, v) => s + (Number(v) || 0), 0);
}

function isSystemMessageText(txt) {
  const s = String(txt || '').trim();
  return (
    s.includes('[Pipeline Update]') ||
    s.includes('[Stage Downgrade') ||
    s.includes('[Commit Downgrade Alert]') ||
    s.includes('[Executive AI Summary') ||
    s.startsWith('📋 [Pipeline Update:') ||
    s.startsWith('🤖')
  );
}

function computeResponseStats(comments, visibleOppSet, allUsers) {
  const byRoom = new Map();
  for (const c of (comments || [])) {
    if (!c || isSystemMessageText(c.commentText)) continue;
    const rawId = String(c.entityId || '').toLowerCase().trim();
    const oppKey = rawId.includes('__') ? rawId.split('__')[0] : rawId;
    if (!oppKey || (visibleOppSet && !visibleOppSet.has(oppKey))) continue;
    if (!byRoom.has(oppKey)) byRoom.set(oppKey, []);
    byRoom.get(oppKey).push(c);
  }

  const userEmailMap = new Map();
  (allUsers || []).forEach(u => {
    if (u && u.email) userEmailMap.set(String(u.email).toLowerCase().trim(), u);
  });

  const statsByEmail = {};
  for (const [, msgs] of byRoom.entries()) {
    msgs.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    for (let i = 1; i < msgs.length; i++) {
      const prev = msgs[i - 1];
      const curr = msgs[i];
      const prevEmail = String(prev.userEmail || '').toLowerCase().trim();
      const currEmail = String(curr.userEmail || '').toLowerCase().trim();
      if (!currEmail || currEmail === prevEmail) continue;
      const t0 = new Date(prev.createdAt).getTime();
      const t1 = new Date(curr.createdAt).getTime();
      if (!Number.isFinite(t0) || !Number.isFinite(t1) || t1 < t0) continue;
      const deltaHours = (t1 - t0) / 3600000;
      if (!statsByEmail[currEmail]) {
        const u = userEmailMap.get(currEmail);
        statsByEmail[currEmail] = {
          name: (u && u.fullName) || curr.userName || currEmail,
          email: currEmail,
          role: (u && u.role) || '',
          replies: 0,
          totalHours: 0
        };
      }
      statsByEmail[currEmail].replies += 1;
      statsByEmail[currEmail].totalHours += deltaHours;
    }
  }

  const out = {};
  Object.values(statsByEmail).forEach(s => {
    const avgHours = s.replies > 0 ? s.totalHours / s.replies : 0;
    const avgDays = avgHours / 24;
    out[s.name] = {
      email: s.email,
      role: s.role,
      replies: s.replies,
      avgResponseHours: Number(avgHours.toFixed(2)),
      avgResponseDays: Number(avgDays.toFixed(2))
    };
  });
  return out;
}

function scopeDealsForUser(allDeals, user, allUsers) {
  const role = adapter.normalizeRole(user.role);
  const userEmail = String(user.email || '').toLowerCase().trim();
  const userTeamNorm = adapter.normalizeTeamKey(user.assignedTeam);
  const dbUser = (allUsers || []).find(u => String(u.email || '').toLowerCase().trim() === userEmail);
  const ownerName = (dbUser && dbUser.fullName) || user.fullName || '';

  if (adapter.isGlobalLeadRole(role) || role === 'Viewer') {
    return {
      visibleDeals: allDeals,
      scopeDescription: role === 'Viewer'
        ? 'Company-Wide Read-Only (All Teams & AMs)'
        : 'Company-Wide (All Teams & AMs)',
      isGlobalScope: true
    };
  }

  if (role === 'AccountManager') {
    return {
      visibleDeals: allDeals.filter(d =>
        (d.amEmail && d.amEmail.toLowerCase().trim() === userEmail) ||
        namesMatchTokens(d.amName, ownerName)
      ),
      scopeDescription: `Account Manager (${ownerName || userEmail} only)`,
      isGlobalScope: false
    };
  }

  if (role === 'SalesManager') {
    return {
      visibleDeals: allDeals.filter(d => userTeamNorm && adapter.normalizeTeamKey(d.team) === userTeamNorm),
      scopeDescription: `Team Leader (${user.assignedTeam || 'Your Team'} only)`,
      isGlobalScope: false
    };
  }

  if (role === 'SolutionSalesLead') {
    const ssTeam = String(user.assignedTeam || (dbUser && dbUser.assignedTeam) || '').trim().toLowerCase();
    const teamUsers = ssTeam
      ? (allUsers || []).filter(u => {
          const r = adapter.normalizeRole(u.role);
          return (r === 'SolutionSales' || r === 'SolutionSalesLead') && String(u.assignedTeam || '').trim().toLowerCase() === ssTeam;
        })
      : [];
    const teamEmails = new Set(teamUsers.map(u => String(u.email || '').toLowerCase().trim()));
    return {
      visibleDeals: allDeals.filter(d =>
        (d.ssEmail && (d.ssEmail.toLowerCase().trim() === userEmail || teamEmails.has(d.ssEmail.toLowerCase().trim()))) ||
        namesMatchTokens(d.ssName, ownerName) ||
        teamUsers.some(u => namesMatchTokens(d.ssName, u.fullName))
      ),
      scopeDescription: `SS Lead (${user.assignedTeam || ownerName || userEmail} SS Team only)`,
      isGlobalScope: false
    };
  }

  if (role === 'SolutionSales') {
    return {
      visibleDeals: allDeals.filter(d =>
        (d.ssEmail && d.ssEmail.toLowerCase().trim() === userEmail) ||
        namesMatchTokens(d.ssName, ownerName)
      ),
      scopeDescription: `Solution Sales (${ownerName || userEmail} attached deals only)`,
      isGlobalScope: false
    };
  }

  if (role === 'ProjectManager') {
    return {
      visibleDeals: allDeals.filter(d =>
        (d.pmEmail && d.pmEmail.toLowerCase().trim() === userEmail) ||
        namesMatchTokens(d.pmName, ownerName)
      ),
      scopeDescription: `Project Manager (${ownerName || userEmail} attached deals only)`,
      isGlobalScope: false
    };
  }

  if (role === 'ApacSalesViewer') {
    return {
      visibleDeals: allDeals.filter(d => d.source !== 'Opportunity' && adapter.isApacSalesViewerDeal(d)),
      scopeDescription: 'APAC Sales Viewer (Software / Software & Cloud + Microsoft only; no Quotas/Actuals)',
      isGlobalScope: false
    };
  }

  if (role === 'BDM') {
    return {
      visibleDeals: allDeals.filter(d => adapter.isBdmDeal(d)),
      scopeDescription: 'BDM (Services + Non-AWS + Recurring only; no Quotas/Actuals)',
      isGlobalScope: false
    };
  }

  return {
    visibleDeals: [],
    scopeDescription: 'Restricted (No visible deals)',
    isGlobalScope: false
  };
}

async function buildCopilotContext(user, userQuery = '') {
  const [allDeals, allUsers] = await Promise.all([
    adapter.getAllDeals(),
    adapter.getAllUsers()
  ]);
  const targets = adapter.getScopedQuotaTargets(user);
  const { visibleDeals, scopeDescription, isGlobalScope } = scopeDealsForUser(allDeals, user, allUsers);

  const visibleOppSet = new Set();
  visibleDeals.forEach(d => {
    const k = String(d.oppId || d.id || '').toLowerCase().trim();
    if (k) visibleOppSet.add(k.includes('__') ? k.split('__')[0] : k);
  });

  const since = new Date(Date.now() - 180 * 86400000).toISOString();
  const recentComments = await adapter.getDealRoomComments([], since);
  const responseStats = computeResponseStats(recentComments, visibleOppSet, allUsers);

  let totalRevenue = 0;
  let committedRev = 0;
  let committedGP = 0;
  let wonRevenue = 0;
  let totalProfit = 0;
  let pipelineCount = 0;
  let opportunityCount = 0;

  const byTeam = {};
  const byAm = {};
  const openMovableByAm = {};
  const openDealsByTeam = {};

  const teamTargets = targets.teamTargets || {};
  const amTargets = targets.amTargets || {};
  const actualRevByTeam = targets.actualRevenueMonthlyByTeam || {};
  const actualGpByTeam = targets.actualMarginMonthlyByTeam || {};
  const actualRevByAm = targets.actualRevenueMonthlyByAM || {};
  const actualGpByAm = targets.actualMarginMonthlyByAM || {};

  const findScopedTarget = (map, key) => {
    if (!map || !key) return null;
    if (map[key]) return map[key];
    const matchKey = Object.keys(map).find(k => namesMatchTokens(k, key) || adapter.normalizeTeamKey(k) === adapter.normalizeTeamKey(key));
    return matchKey ? map[matchKey] : null;
  };

  for (const d of visibleDeals) {
    if (d.source === 'Pipeline') pipelineCount++;
    else opportunityCount++;

    const rev = Number(d.revenue || 0);
    const prof = Number(d.profit || 0);
    const bucket = classifyCommitBucket(d);
    const isLost = bucket === 'Lost/Cancelled';
    const isWon = bucket === 'Won';
    const isCommitted = bucket === 'Committed';

    if (!isLost) {
      totalRevenue += rev;
      totalProfit += prof;
    }
    if (isCommitted) {
      committedRev += rev;
      committedGP += prof;
    }
    if (isWon) wonRevenue += rev;

    const tKey = d.team || 'Others';
    if (!byTeam[tKey]) {
      const tQuota = findScopedTarget(teamTargets, tKey) || {};
      const tActRev = sumMonthlyMap(findScopedTarget(actualRevByTeam, tKey));
      const tActGp = sumMonthlyMap(findScopedTarget(actualGpByTeam, tKey));
      byTeam[tKey] = {
        deals: 0,
        committedRev: 0,
        committedGP: 0,
        atRiskRev: 0,
        upsideRev: 0,
        uncommittedRev: 0,
        wonRev: 0,
        totalOpenRev: 0,
        totalOpenGP: 0,
        quotaRev: Number(tQuota.rev || 0),
        quotaGP: Number(tQuota.gp || 0),
        actualRev: tActRev,
        actualGP: tActGp
      };
    }
    byTeam[tKey].deals++;
    if (!isLost) {
      byTeam[tKey].totalOpenRev += rev;
      byTeam[tKey].totalOpenGP += prof;
    }
    if (isCommitted) {
      byTeam[tKey].committedRev += rev;
      byTeam[tKey].committedGP += prof;
    } else if (bucket === 'Committed At Risk') {
      byTeam[tKey].atRiskRev += rev;
    } else if (bucket === 'Upside') {
      byTeam[tKey].upsideRev += rev;
    } else if (bucket === 'Uncommitted') {
      byTeam[tKey].uncommittedRev += rev;
    } else if (isWon) {
      byTeam[tKey].wonRev += rev;
    }

    const aKey = d.amName || d.amEmail || 'Unassigned';
    if (!byAm[aKey]) {
      const aQuota = findScopedTarget(amTargets, aKey) || {};
      const aActRev = sumMonthlyMap(findScopedTarget(actualRevByAm, aKey));
      const aActGp = sumMonthlyMap(findScopedTarget(actualGpByAm, aKey));
      byAm[aKey] = {
        team: tKey,
        deals: 0,
        committedRev: 0,
        committedGP: 0,
        atRiskRev: 0,
        upsideRev: 0,
        uncommittedRev: 0,
        wonRev: 0,
        totalOpenRev: 0,
        totalOpenGP: 0,
        quotaRev: Number(aQuota.rev || 0),
        quotaGP: Number(aQuota.gp || 0),
        actualRev: aActRev,
        actualGP: aActGp
      };
    }
    byAm[aKey].deals++;
    if (!isLost) {
      byAm[aKey].totalOpenRev += rev;
      byAm[aKey].totalOpenGP += prof;
    }
    if (isCommitted) {
      byAm[aKey].committedRev += rev;
      byAm[aKey].committedGP += prof;
    } else if (bucket === 'Committed At Risk') {
      byAm[aKey].atRiskRev += rev;
    } else if (bucket === 'Upside') {
      byAm[aKey].upsideRev += rev;
    } else if (bucket === 'Uncommitted') {
      byAm[aKey].uncommittedRev += rev;
    } else if (isWon) {
      byAm[aKey].wonRev += rev;
    }

    const compactDeal = {
      oppId: d.oppId || d.id,
      customer: d.accountName,
      oppName: d.oppName,
      am: d.amName,
      team: tKey,
      bucket,
      quarter: d.quarter || '',
      solutionFamily: d.solutionFamily || '',
      manufacturer: d.manufacturer || '',
      paymentNature: d.paymentNature || '',
      revenue: Math.round(rev),
      profit: Math.round(prof),
      marginPct: rev > 0 ? Number(((prof / rev) * 100).toFixed(1)) : 0
    };

    if (bucket === 'Committed At Risk' || bucket === 'Upside' || bucket === 'Uncommitted') {
      if (!openMovableByAm[aKey]) openMovableByAm[aKey] = [];
      openMovableByAm[aKey].push(compactDeal);
    }
    if (!isLost) {
      if (!openDealsByTeam[tKey]) openDealsByTeam[tKey] = [];
      openDealsByTeam[tKey].push(compactDeal);
    }
  }

  // Enrich byTeam and byAm with exact 100% & 120% attainment gaps
  const addAttainment = (m) => {
    Object.values(m).forEach(row => {
      const baseRev = row.actualRev + row.committedRev;
      const baseGP = row.actualGP + row.committedGP;
      row.attainmentRevPct = row.quotaRev > 0 ? Number(((baseRev / row.quotaRev) * 100).toFixed(1)) : null;
      row.attainmentGPPct = row.quotaGP > 0 ? Number(((baseGP / row.quotaGP) * 100).toFixed(1)) : null;
      row.gapTo100Rev = row.quotaRev > 0 ? Math.max(0, Math.round(row.quotaRev - baseRev)) : null;
      row.gapTo120Rev = row.quotaRev > 0 ? Math.max(0, Math.round((row.quotaRev * 1.2) - baseRev)) : null;
      row.gapTo100GP = row.quotaGP > 0 ? Math.max(0, Math.round(row.quotaGP - baseGP)) : null;
      row.gapTo120GP = row.quotaGP > 0 ? Math.max(0, Math.round((row.quotaGP * 1.2) - baseGP)) : null;
    });
  };
  addAttainment(byTeam);
  addAttainment(byAm);

  // Top 20 movable deals (non-Committed) per AM sorted by revenue descending
  const topMovableDealsByAm = {};
  Object.keys(openMovableByAm).forEach(am => {
    topMovableDealsByAm[am] = openMovableByAm[am]
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 20);
  });

  // Top 5 deals per Team (for cross-team / top-deal pattern questions)
  const top5DealsByTeam = {};
  Object.keys(openDealsByTeam).forEach(tm => {
    top5DealsByTeam[tm] = openDealsByTeam[tm]
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);
  });

  const weightedMarginPct = totalRevenue > 0 ? (totalProfit / totalRevenue) * 100 : 0;

  // SS Team & SS Member breakdown (zero hardcoding — resolved from active Users + targets)
  const bySSTeam = {};
  const bySS = {};
  const ssUserTeamMap = {};
  (allUsers || []).forEach(u => {
    const ur = adapter.normalizeRole(u.role);
    if ((ur === 'SolutionSales' || ur === 'SolutionSalesLead' || ur === 'SolutionSalesManager') && u.fullName && u.assignedTeam) {
      ssUserTeamMap[u.fullName.toLowerCase().trim()] = String(u.assignedTeam).trim();
    }
  });
  const resolveSSTeamForDeal = (ssName) => {
    const low = String(ssName || '').toLowerCase().trim();
    if (!low) return 'Unassigned';
    if (ssUserTeamMap[low]) return ssUserTeamMap[low];
    const hit = Object.keys(ssUserTeamMap).find(k => namesMatchTokens(k, ssName));
    return hit ? ssUserTeamMap[hit] : 'Unassigned';
  };
  visibleDeals.forEach(d => {
    if (d.source === 'Opportunity') return;
    const ssName = String(d.ssName || '').trim() || 'Unassigned';
    const ssTeam = resolveSSTeamForDeal(ssName);
    const rev = Number(d.revenue || 0);
    const prof = Number(d.profit || 0);
    const st = String(d.status || '').toLowerCase().trim();
    const isWon = st === 'won';
    const isDead = st === 'lost' || st === 'cancelled' || st === 'canceled' || st === 'closed';
    const isCommitted = !isDead && String(d.commitmentLevel || d.stage || '').toLowerCase().trim() === 'committed';
    if (!bySSTeam[ssTeam]) {
      const tt = findScopedTarget(targets.ssTeamTargets || {}, ssTeam) || {};
      bySSTeam[ssTeam] = { deals: 0, committedRev: 0, committedGP: 0, wonRev: 0, totalGP: 0, quotaGP: Number(tt.gpTarget || 0) };
    }
    bySSTeam[ssTeam].deals++;
    if (isCommitted) { bySSTeam[ssTeam].committedRev += rev; bySSTeam[ssTeam].committedGP += prof; }
    if (isWon) bySSTeam[ssTeam].wonRev += rev;
    if (!isDead) bySSTeam[ssTeam].totalGP += prof;

    if (!bySS[ssName]) {
      const mt = findScopedTarget(targets.ssMemberTargets || {}, ssName) || {};
      bySS[ssName] = { team: ssTeam, deals: 0, committedRev: 0, committedGP: 0, wonRev: 0, totalGP: 0, quotaGP: Number(mt.gpTarget || 0) };
    }
    bySS[ssName].deals++;
    if (isCommitted) { bySS[ssName].committedRev += rev; bySS[ssName].committedGP += prof; }
    if (isWon) bySS[ssName].wonRev += rev;
    if (!isDead) bySS[ssName].totalGP += prof;
  });

  const topIds = [...new Set(visibleDeals.slice(0, 30).flatMap(d => [d.oppId, d.id]).filter(Boolean))];
  const recentLogs = await adapter.getAuditLogsForEntities(topIds);

  // Query-matched customers & deals (strictly within RBAC-scoped visibleDeals)
  const stopWords = new Set(['how', 'much', 'what', 'which', 'who', 'when', 'where', 'total', 'gross', 'profit', 'revenue', 'margin', 'pipeline', 'deals', 'deal', 'fy27', 'fy26', 'fy28', 'for', 'the', 'and', 'with', 'from', 'into', 'show', 'give', 'list', 'all', 'top', 'committed', 'upside', 'risk', 'open', 'won', 'team', 'customer']);
  const qTokens = String(userQuery || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter(t => t.length >= 3 && !stopWords.has(t));

  const customerAgg = {};
  const matchedDeals = [];
  visibleDeals.forEach(d => {
    if (d.source === 'Opportunity') return;
    const st = String(d.status || '').toLowerCase().trim();
    const isDead = st === 'lost' || st === 'cancelled' || st === 'canceled' || st === 'closed';
    if (isDead) return;
    const cust = String(d.accountName || d.customer || 'Unknown').trim();
    const rev = Number(d.revenue || 0);
    const prof = Number(d.profit || 0);
    const isWon = st === 'won';
    const isCommitted = String(d.commitmentLevel || d.stage || '').toLowerCase().trim() === 'committed';
    if (!customerAgg[cust]) {
      customerAgg[cust] = { customer: cust, deals: 0, totalRev: 0, totalGP: 0, committedRev: 0, committedGP: 0, wonRev: 0, wonGP: 0 };
    }
    customerAgg[cust].deals++;
    customerAgg[cust].totalRev += rev;
    customerAgg[cust].totalGP += prof;
    if (isCommitted) { customerAgg[cust].committedRev += rev; customerAgg[cust].committedGP += prof; }
    if (isWon) { customerAgg[cust].wonRev += rev; customerAgg[cust].wonGP += prof; }

    if (qTokens.length > 0) {
      const hay = `${cust} ${d.oppId || ''} ${d.oppName || ''} ${d.amName || ''} ${d.ssName || ''}`.toLowerCase();
      if (qTokens.some(t => hay.includes(t))) {
        matchedDeals.push({
          oppId: d.oppId || d.id,
          customer: cust,
          oppName: d.oppName || '',
          am: d.amName || '',
          ss: d.ssName || '',
          status: d.status || 'Open',
          stage: d.commitmentLevel || d.stage || 'Uncommitted',
          revenue: rev,
          profit: prof,
          quarter: d.quarter || ''
        });
      }
    }
  });

  const matchedCustomers = qTokens.length > 0
    ? Object.values(customerAgg).filter(c => qTokens.some(t => c.customer.toLowerCase().includes(t))).sort((a, b) => b.totalGP - a.totalGP).slice(0, 15)
    : [];
  const topCustomers = Object.values(customerAgg).sort((a, b) => b.totalGP - a.totalGP).slice(0, 15);

  return {
    user,
    isGlobalScope,
    summary: {
      scopeDescription,
      totalDeals: visibleDeals.length,
      pipelineCount,
      opportunityCount,
      totalRevenue,
      committedRev,
      committedGP,
      wonRevenue,
      totalProfit,
      weightedMarginPct,
      byTeam,
      byAm,
      bySSTeam,
      bySS,
      topCustomers,
      matchedCustomers
    },
    matchedDeals: matchedDeals.sort((a, b) => b.profit - a.profit).slice(0, 25),
    responseStats,
    topMovableDealsByAm,
    top5DealsByTeam,
    targets,
    recentLogs
  };
}

async function handleCopilotChat(req, res) {
  try {
    if (req.isRejected) {
      return res.status(403).json({ error: 'Access Denied' });
    }
    const user = req.currentUser || req.user;
    if (!user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    const { message, history } = req.body || {};
    if (!message || !String(message).trim()) {
      return res.status(400).json({ error: 'Message is required.' });
    }

    const contextData = await buildCopilotContext(user, String(message));
    const reply = await processCopilotQuery(String(message), contextData, history);

    res.json({ success: true, reply });
  } catch (err) {
    console.error('[Copilot] handleCopilotChat error:', err);
    res.status(500).json({ error: err.message || 'Pipeline AI Assistant error.' });
  }
}

module.exports = { handleCopilotChat, buildCopilotContext };
