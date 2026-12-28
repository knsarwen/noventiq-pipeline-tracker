/**
 * Sales Pipeline Deal Room Controller
 * - Strictly Opportunity-ID-Tied Deal Rooms ONLY (groups multi-milestone rows under oppId)
 * - Strict RBAC using req.currentUser (SuperAdmin/CoAdmin/GM global, Viewer read-only, TeamLeader own team, AM own deals)
 * - @Mention Outlook Email Notifications & [DEALROOM-REF:<oppId>] Inbound Reply Sync
 * - Unified Activity Timeline (DealRoomComments + AuditLogs)
 * - Activity-Gated 10:00 PM AI Standup & On-Demand Executive Recap
 * - Canonical Currency: USD ($)
 */
const config = require('../config/dealRoomConfig');
const adapter = require('../adapters/pipelineAdapter');
const graphMailService = require('../services/graphMailService');
const { synthesizeDailyStandupRecap, formatDailyStandupRecapText } = require('../services/aiTriageService');

function isAiSummaryMessage(msg) {
  if (!msg) return false;
  const role = String(msg.role || '').toUpperCase();
  if (role === 'AI') return true;
  const author = String(msg.author || msg.userName || msg.userEmail || '').toLowerCase();
  if (author.includes('copilot') || author.includes('assistant') || author.includes('bot') || author.includes('ai summary')) return true;
  const text = String(msg.text || msg.commentText || '');
  return text.includes('[Executive AI Summary') || text.includes('[End-of-Day Executive') || text.includes('🤖 [Executive AI Summary');
}

function countNewInputAfterLastAiSummary(messages) {
  if (!messages || messages.length === 0) return 0;
  let lastAiIdx = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (isAiSummaryMessage(messages[i])) { lastAiIdx = i; break; }
  }
  if (lastAiIdx === -1) return messages.filter(m => !isAiSummaryMessage(m)).length;
  let count = 0;
  for (let i = lastAiIdx + 1; i < messages.length; i++) {
    if (!isAiSummaryMessage(messages[i])) count++;
  }
  return count;
}

function removeConsecutiveAiSummaries(messages) {
  if (!messages || messages.length <= 1) return messages || [];
  const out = [];
  for (let i = 0; i < messages.length; i++) {
    if (isAiSummaryMessage(messages[i]) && i + 1 < messages.length && isAiSummaryMessage(messages[i + 1])) {
      continue;
    }
    out.push(messages[i]);
  }
  return out;
}

function cleanEmailReplyBody(rawBody) {
  if (!rawBody) return '';
  let clean = String(rawBody);
  const separators = [
    '________________________________',
    '<div id="divRplyFwdMsg"',
    '<div class="gmail_quote"',
    '<hr tabindex="-1"',
    '<hr',
    '-----------------------',
    'CAUTION: This email originated from outside',
    'CONFIDENTIALITY NOTICE:'
  ];
  for (const sep of separators) {
    const idx = clean.indexOf(sep);
    if (idx !== -1) clean = clean.substring(0, idx);
  }
  const regexSeparators = [
    /(?:^|\r?\n)\s*From:\s+[^\r\n]+(?:\r?\n\s*(?:Sent|Date|To|Subject):)/i,
    /(?:^|\r?\n)\s*De:\s+[^\r\n]+(?:\r?\n\s*(?:Envoy|Date|Objet):)/i,
    /(?:^|\r?\n)\s*On\s+(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun|\d{1,2}\s+[A-Za-z]+|[A-Za-z]+,\s+[A-Za-z]+\s+\d{1,2})[\s\S]{0,160}?wrote:\s*/i
  ];
  for (const rx of regexSeparators) {
    const m = clean.match(rx);
    if (m && typeof m.index === 'number') clean = clean.substring(0, m.index);
  }
  clean = clean
    .replace(/<br\s*[\/]?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<\/div>/gi, '\n')
    .replace(/<\/tr>/gi, '\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");

  clean = clean.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  clean = clean.replace(/[^\S\n]+/g, ' ');
  clean = clean.split('\n').map(l => l.trim()).join('\n').replace(/\n{3,}/g, '\n\n');
  return clean.trim();
}

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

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

function getOpportunityKey(deal) {
  const raw = String(deal?.oppId || deal?.id || '').trim();
  return raw.includes('__') ? raw.split('__')[0] : raw;
}

function findMatchingDeals(allDeals, targetIds) {
  const idSet = new Set((Array.isArray(targetIds) ? targetIds : [targetIds]).filter(Boolean).map(x => String(x).toLowerCase().trim()));
  return allDeals.filter(d => {
    const dId = String(d.id || '').toLowerCase().trim();
    const dOppId = getOpportunityKey(d).toLowerCase().trim();
    return idSet.has(dId) || (dOppId && idSet.has(dOppId));
  });
}

async function verifyDealRoomAccess(user, targetIds) {
  if (!user) return { authorized: false, reason: 'Authentication required.' };
  const role = adapter.normalizeRole(user.role);
  const userEmail = String(user.email || '').toLowerCase().trim();

  if (adapter.isGlobalLeadRole(role)) {
    return { authorized: true, readOnly: adapter.isReadOnlyRole(role) };
  }

  const users = await adapter.getAllUsers();
  const dbUser = users.find(u => u.email === userEmail);
  const effectiveTeam = user.assignedTeam || dbUser?.assignedTeam || '';
  const userNormTeam = adapter.normalizeTeamKey(effectiveTeam);
  const fullNameNorm = String(dbUser?.fullName || user.fullName || '').toLowerCase().replace(/[^a-z0-9]/g, '');

  const ids = (Array.isArray(targetIds) ? targetIds : [targetIds]).filter(Boolean);
  if (ids.length === 0) return { authorized: false, reason: 'Opportunity ID is required.' };

  const allDeals = await adapter.getAllDeals();
  const matchingDeals = findMatchingDeals(allDeals, ids);
  if (matchingDeals.length === 0) return { authorized: false, reason: 'Access Denied: Opportunity Deal Room not found.' };

  if (role === 'AccountManager') {
    const ownerName = dbUser?.fullName || user.fullName || '';
    const isAssigned = matchingDeals.some(d =>
      d.amEmail === userEmail || namesMatchTokens(d.amName, ownerName)
    );
    return isAssigned
      ? { authorized: true, readOnly: false }
      : { authorized: false, reason: 'Access Denied: You can only access Deal Rooms for your assigned opportunities.' };
  }

  if (role === 'SolutionSalesLead') {
    const ownerName = dbUser?.fullName || user.fullName || '';
    const ssTeam = String(user.assignedTeam || dbUser?.assignedTeam || '').trim().toLowerCase();
    const ssTeamUsers = ssTeam
      ? users.filter(u => {
          const r = adapter.normalizeRole(u.role);
          return (r === 'SolutionSales' || r === 'SolutionSalesLead') && String(u.assignedTeam || '').trim().toLowerCase() === ssTeam;
        })
      : [];
    const ssTeamEmails = new Set(ssTeamUsers.map(u => String(u.email || '').toLowerCase().trim()));
    const isTeamSSDeal = matchingDeals.some(d =>
      (d.ssEmail && (d.ssEmail === userEmail || ssTeamEmails.has(String(d.ssEmail).toLowerCase().trim()))) ||
      namesMatchTokens(d.ssName, ownerName) ||
      ssTeamUsers.some(u => namesMatchTokens(d.ssName, u.fullName))
    );
    return isTeamSSDeal
      ? { authorized: true, readOnly: false }
      : { authorized: false, reason: 'Access Denied: You can only access Deal Rooms for deals attached to your SS Team.' };
  }

  if (role === 'SolutionSales') {
    const ownerName = dbUser?.fullName || user.fullName || '';
    const isAttachedSS = matchingDeals.some(d =>
      (d.ssEmail && d.ssEmail === userEmail) || namesMatchTokens(d.ssName, ownerName)
    );
    return isAttachedSS
      ? { authorized: true, readOnly: false }
      : { authorized: false, reason: 'Access Denied: You can only access Deal Rooms for deals attached to you as Solution Sales.' };
  }

  if (role === 'ProjectManager') {
    const ownerName = dbUser?.fullName || user.fullName || '';
    const isAttachedPM = matchingDeals.some(d =>
      (d.pmEmail && d.pmEmail === userEmail) || namesMatchTokens(d.pmName, ownerName)
    );
    return isAttachedPM
      ? { authorized: true, readOnly: false }
      : { authorized: false, reason: 'Access Denied: You can only access Deal Rooms for deals attached to you as Project Manager.' };
  }

  if (role === 'ApacSalesViewer') {
    const ok = matchingDeals.some(d => d.source !== 'Opportunity' && adapter.isApacSalesViewerDeal(d));
    return ok
      ? { authorized: true, readOnly: false }
      : { authorized: false, reason: 'Access Denied: APAC Sales Team (Viewer) can only access Deal Rooms for Software / Software & Cloud + Microsoft opportunities.' };
  }

  if (role === 'BDM') {
    const ok = matchingDeals.some(d => adapter.isBdmDeal(d));
    return ok
      ? { authorized: true, readOnly: false }
      : { authorized: false, reason: 'Access Denied: BDM can only access Deal Rooms for Services + Non-AWS + Recurring opportunities.' };
  }

  if (role === 'SalesManager') {
    const teamUsers = users.filter(u => adapter.normalizeTeamKey(u.assignedTeam) === userNormTeam);
    const teamEmails = new Set(teamUsers.map(u => u.email));
    const teamNames = new Set(teamUsers.map(u => u.fullName.toLowerCase().replace(/[^a-z0-9]/g, '')));

    const isTeamDeal = matchingDeals.some(d => {
      const dTeamNorm = adapter.normalizeTeamKey(d.team);
      const dAmNorm = (d.amName || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      return (userNormTeam && dTeamNorm === userNormTeam) || (d.amEmail && teamEmails.has(d.amEmail)) || (dAmNorm && teamNames.has(dAmNorm));
    });
    return isTeamDeal
      ? { authorized: true, readOnly: false }
      : { authorized: false, reason: `Access Denied: You can only access Deal Rooms for ${effectiveTeam || 'your sales team'}.` };
  }

  return { authorized: false, reason: 'Access Denied: Insufficient permissions.' };
}

/**
 * GET /api/dealroom/rooms — Returns RBAC-filtered Opportunity-ID Deal Rooms ONLY
 */
async function getDealRoomRooms(req, res) {
  try {
    if (req.isRejected) return res.status(403).json({ error: 'Access Denied' });
    const user = req.currentUser || req.user;
    if (!user) return res.status(401).json({ error: 'Authentication required.' });

    const [allDeals, allUsers, commentStats] = await Promise.all([
      adapter.getAllDeals(),
      adapter.getAllUsers(),
      typeof adapter.getDealRoomCommentStats === 'function' ? adapter.getDealRoomCommentStats() : Promise.resolve({})
    ]);
    const role = adapter.normalizeRole(user.role);
    const userEmail = String(user.email || '').toLowerCase().trim();
    const userTeamNorm = adapter.normalizeTeamKey(user.assignedTeam);
    const fullNameNorm = String(user.fullName || '').toLowerCase().replace(/[^a-z0-9]/g, '');

    // Group strictly by Opportunity ID (oppId) so multi-milestone rows share one room
    const oppGroups = new Map();
    for (const d of allDeals) {
      const key = getOpportunityKey(d);
      if (!key) continue;
      if (!oppGroups.has(key)) oppGroups.set(key, []);
      oppGroups.get(key).push(d);
    }

    const oppRooms = [];
    for (const [oppId, deals] of oppGroups.entries()) {
      const first = deals[0];
      const uniqueTeams = [...new Set(deals.map(d => d.team).filter(Boolean))];
      const uniqueAMs = [...new Set(deals.map(d => d.amName).filter(Boolean))];
      const uniqueAmEmails = [...new Set(deals.map(d => d.amEmail).filter(Boolean))];
      const uniqueSS = [...new Set(deals.map(d => d.ssName).filter(Boolean))];
      const uniqueSSEmails = [...new Set(deals.map(d => d.ssEmail).filter(Boolean))];
      const uniquePM = [...new Set(deals.map(d => d.pmName).filter(Boolean))];
      const uniquePMEmails = [...new Set(deals.map(d => d.pmEmail).filter(Boolean))];
      const totalRev = deals.reduce((s, d) => s + Number(d.revenue || 0), 0);
      const totalProfit = deals.reduce((s, d) => s + Number(d.profit || 0), 0);

      const st = commentStats[String(oppId).toLowerCase()] || { lastCommentAt: null, commentCount: 0 };
      oppRooms.push({
        id: oppId,
        oppId,
        tier: 'opportunity',
        name: `${oppId} — ${first.oppName || oppId}`,
        oppName: first.oppName || oppId,
        accountName: first.accountName || 'Unknown Account',
        salesTeam: uniqueTeams[0] || 'Others',
        assignedAM: uniqueAMs.join(', ') || 'Unassigned',
        assignedAMEmails: uniqueAmEmails,
        assignedSS: uniqueSS.join(', ') || '',
        assignedSSEmails: uniqueSSEmails,
        assignedPM: uniquePM.join(', ') || '',
        assignedPMEmails: uniquePMEmails,
        stage: first.stage || first.status || 'Open',
        totalRevenue: totalRev,
        totalProfit,
        marginPct: totalRev > 0 ? (totalProfit / totalRev) * 100 : 0,
        lastCommentAt: st.lastCommentAt || null,
        commentCount: st.commentCount || 0,
        lastHumanChatAt: st.lastHumanChatAt || null,
        humanCommentCount: st.humanCommentCount || 0,
        systemUpdateCount: st.systemUpdateCount || 0,
        deals: deals.map(d => ({
          id: d.id,
          lineId: d.lineId,
          source: d.source || 'Pipeline',
          solutionFamily: d.solutionFamily || '',
          manufacturer: d.manufacturer || '',
          paymentNature: d.paymentNature || '',
          stage: d.stage || d.status || 'Open',
          quarter: d.quarter || '-',
          revenue: Number(d.revenue || 0),
          profit: Number(d.profit || 0)
        }))
      });
    }

    // Sort by latest human chat activity descending first (so system [Pipeline Update]s never bury real conversations),
    // then latest system activity, then highest profit descending
    oppRooms.sort((a, b) => {
      const ha = a.lastHumanChatAt ? new Date(a.lastHumanChatAt).getTime() : 0;
      const hb = b.lastHumanChatAt ? new Date(b.lastHumanChatAt).getTime() : 0;
      if (hb !== ha) return hb - ha;
      const ta = a.lastCommentAt ? new Date(a.lastCommentAt).getTime() : 0;
      const tb = b.lastCommentAt ? new Date(b.lastCommentAt).getTime() : 0;
      if (tb !== ta) return tb - ta;
      return b.totalProfit - a.totalProfit;
    });

    let visibleRooms = oppRooms;
    if (!adapter.isGlobalLeadRole(role)) {
      if (role === 'AccountManager') {
        visibleRooms = oppRooms.filter(r =>
          r.assignedAMEmails.includes(userEmail) ||
          r.assignedAM.split(',').some(an => namesMatchTokens(an, user.fullName))
        );
      } else if (role === 'SolutionSalesLead') {
        const ssTeam = String(user.assignedTeam || '').trim().toLowerCase();
        const ssTeamUsers = ssTeam
          ? allUsers.filter(u => {
              const r = adapter.normalizeRole(u.role);
              return (r === 'SolutionSales' || r === 'SolutionSalesLead') && String(u.assignedTeam || '').trim().toLowerCase() === ssTeam;
            })
          : [];
        const ssTeamEmails = new Set(ssTeamUsers.map(u => String(u.email || '').toLowerCase().trim()));
        visibleRooms = oppRooms.filter(r =>
          (r.assignedSSEmails && (r.assignedSSEmails.includes(userEmail) || r.assignedSSEmails.some(em => ssTeamEmails.has(String(em).toLowerCase().trim())))) ||
          (r.assignedSS && r.assignedSS.split(',').some(sn => namesMatchTokens(sn, user.fullName) || ssTeamUsers.some(u => namesMatchTokens(sn, u.fullName))))
        );
      } else if (role === 'SolutionSales') {
        visibleRooms = oppRooms.filter(r =>
          (r.assignedSSEmails && r.assignedSSEmails.includes(userEmail)) ||
          (r.assignedSS && r.assignedSS.split(',').some(sn => namesMatchTokens(sn, user.fullName)))
        );
      } else if (role === 'ProjectManager') {
        visibleRooms = oppRooms.filter(r =>
          (r.assignedPMEmails && r.assignedPMEmails.includes(userEmail)) ||
          (r.assignedPM && r.assignedPM.split(',').some(pn => namesMatchTokens(pn, user.fullName)))
        );
      } else if (role === 'ApacSalesViewer') {
        visibleRooms = oppRooms.filter(r => (r.deals || []).some(d => d.source !== 'Opportunity' && adapter.isApacSalesViewerDeal(d)));
      } else if (role === 'BDM') {
        visibleRooms = oppRooms.filter(r => (r.deals || []).some(d => adapter.isBdmDeal(d)));
      } else if (role === 'SalesManager') {
        visibleRooms = oppRooms.filter(r => adapter.normalizeTeamKey(r.salesTeam) === userTeamNorm);
      } else {
        visibleRooms = [];
      }
    }

    res.json({
      success: true,
      readOnly: adapter.isReadOnlyRole(role),
      rooms: visibleRooms,
      users: allUsers
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load Opportunity Deal Rooms.', details: err.message });
  }
}

let activeMailboxSyncPromise = null;
let lastMailboxSyncAt = 0;

async function syncInboundMailboxReplies() {
  if (!config.sharedMailbox || !graphMailService.isConfigured()) return 0;
  if (activeMailboxSyncPromise) return activeMailboxSyncPromise;
  activeMailboxSyncPromise = (async () => {
    try {
      const messages = await graphMailService.fetchInboxMessages(60);
      if (!messages || messages.length === 0) return 0;

      const [allDeals, allUsers] = await Promise.all([
        adapter.getAllDeals(),
        adapter.getAllUsers()
      ]);
      const oppMap = new Map();
      allDeals.forEach(d => {
        const k = getOpportunityKey(d).toUpperCase().trim();
        if (k && !oppMap.has(k)) oppMap.set(k, d);
      });

      const userMap = new Map();
      allUsers.forEach(u => userMap.set(u.email, u));

      // Pre-filter matching emails and batch-fetch existing comments once instead of N+1 SQL queries
      const candidates = [];
      const matchedEntityIds = new Set();
      for (const msg of messages) {
        const subject = msg.subject || '';
        const rawBody = msg.body?.content || msg.bodyPreview || '';
        const cleanedText = cleanEmailReplyBody(rawBody);
        if (!cleanedText || cleanedText.length < 2) continue;

        const senderEmail = String(msg.from?.emailAddress?.address || '').toLowerCase().trim();
        if (!senderEmail || senderEmail === config.sharedMailbox.toLowerCase()) continue;

        const bracketMatch = subject.match(/\[DEALROOM-REF:(.*?)\]/i) || subject.match(/\[Ref:\s*(.*?)\]/i);
        if (!bracketMatch || !bracketMatch[1]) continue;

        const refKey = bracketMatch[1].trim();
        const matchedDeal = oppMap.get(refKey.toUpperCase());
        if (!matchedDeal) continue;

        const entityId = getOpportunityKey(matchedDeal);
        matchedEntityIds.add(entityId);
        candidates.push({ msg, subject, cleanedText, senderEmail, matchedDeal, entityId });
      }

      if (candidates.length === 0) return 0;

      const existingComments = await adapter.getDealRoomComments([...matchedEntityIds]);
      const existingByEntity = new Map();
      for (const c of existingComments) {
        const k = String(c.entityId || '').toLowerCase().trim();
        if (!existingByEntity.has(k)) existingByEntity.set(k, []);
        existingByEntity.get(k).push(c);
      }

      let count = 0;
      for (const { msg, subject, cleanedText, senderEmail, matchedDeal, entityId } of candidates) {
        const k = String(entityId || '').toLowerCase().trim();
        const existing = existingByEntity.get(k) || [];
        const snippet = cleanedText.substring(0, 40).trim();
        const alreadyExists = existing.some(c =>
          String(c.userEmail || '').toLowerCase() === senderEmail &&
          (String(c.commentText || '').includes(snippet) || (subject && String(c.commentText || '').includes(subject)))
        );
        if (alreadyExists) continue;

        const staffUser = userMap.get(senderEmail);
        const displayName = staffUser
          ? `${staffUser.fullName} (${staffUser.role}) (via Outlook)`
          : `${msg.from?.emailAddress?.name || senderEmail.split('@')[0]} (via Outlook)`;

        const commentText = `📧 [Outlook Email: ${subject}]\n\n${cleanedText}`;
        await adapter.createDealRoomComment({
          entityId,
          accountName: matchedDeal.accountName,
          userEmail: senderEmail,
          userName: displayName,
          commentText
        });
        existing.push({ userEmail: senderEmail, commentText });
        existingByEntity.set(k, existing);

        await adapter.appendAuditLog({
          entityType: 'DealRoom',
          entityId,
          action: 'OUTLOOK_REPLY',
          newValues: `Outlook Reply: "${subject}". ${cleanedText.substring(0, 140)}`,
          changedBy: senderEmail
        });
        count++;
      }
      return count;
    } catch (err) {
      console.warn('[DealRoom] syncInboundMailboxReplies error:', err.message);
      return 0;
    } finally {
      lastMailboxSyncAt = Date.now();
      activeMailboxSyncPromise = null;
    }
  })();
  return activeMailboxSyncPromise;
}

async function getDealRoomComments(req, res) {
  try {
    if (req.isRejected) return res.status(403).json({ error: 'Access Denied' });
    const user = req.currentUser || req.user;
    const { entityId } = req.params;
    const { entityIds } = req.query;

    let targets = [entityId];
    if (entityIds) {
      const extra = String(entityIds).split(',').map(s => s.trim()).filter(Boolean);
      targets = [...new Set([...targets, ...extra])];
    }

    const access = await verifyDealRoomAccess(user, targets);
    if (!access.authorized) return res.status(403).json({ error: access.reason });

    // Non-blocking background Outlook sync (throttled to 45s) so room message loading is instant
    if (Date.now() - lastMailboxSyncAt > 45000) {
      syncInboundMailboxReplies().catch(() => {});
    }

    const [comments, auditLogs, allDeals] = await Promise.all([
      adapter.getDealRoomComments(targets),
      adapter.getAuditLogsForEntities(targets),
      adapter.getAllDeals()
    ]);

    const syntheticLogs = [];
    for (const log of auditLogs) {
      const act = String(log.action || '').toUpperCase();
      if (act === 'DEALROOM_COMMENT' || act === 'OUTLOOK_REPLY' || act === 'AI_SUMMARY') continue;
      const noteText = String(log.newValues || log.details || log.action || '').trim();
      const alreadyIn = noteText.length > 0 && comments.some(c => String(c.commentText || '').includes(noteText.substring(0, 50)));
      if (!alreadyIn) {
        syntheticLogs.push({
          id: `audit-${log.auditId || log.id || Math.random()}`,
          entityId: log.entityId || entityId,
          userEmail: log.changedBy || log.operator || 'system@noventiq.com',
          userName: `${log.changedBy || log.operator || 'System'} (Pipeline Audit)`,
          commentText: `📋 [Pipeline Update: ${log.action}]\n${log.oldValues ? `Previous: ${log.oldValues}\n` : ''}${noteText}`,
          createdAt: log.timestamp || new Date().toISOString()
        });
      }
    }

    // Synthesize historical Commit Level Downgrade events so trend is visible in Chat History
    const targetSet = new Set(targets.map(t => String(t || '').toLowerCase()));
    const oppNorm = String(entityId || '').toLowerCase().trim();
    for (const d of (allDeals || [])) {
      const dOpp = String(getOpportunityKey(d) || '').toLowerCase().trim();
      const dId = String(d.id || '').toLowerCase().trim();
      if (dOpp !== oppNorm && !targetSet.has(dId) && !targetSet.has(dOpp)) continue;
      const logs = Array.isArray(d.commitDowngradeLog) ? d.commitDowngradeLog : [];
      logs.forEach((ev, idx) => {
        if (!ev) return;
        const fromStr = String(ev.from || '-');
        const toStr = String(ev.to || '-');
        const alreadyLogged = comments.some(c => {
          const txt = String(c.commentText || '');
          return txt.includes('Commit Downgrade Alert') && txt.includes(fromStr) && txt.includes(toStr);
        });
        if (!alreadyLogged) {
          syntheticLogs.push({
            id: `downgrade-${d.id || oppNorm}-${idx}`,
            entityId: d.oppId || entityId,
            userEmail: ev.changedByEmail || 'system@noventiq.com',
            userName: `${ev.changedBy || 'Pipeline System'} (Commit Downgrade)`,
            commentText: `⚠️ [Commit Downgrade Alert]\nPrevious Promise: ${fromStr} → Downgraded To: ${toStr}\nSource: ${ev.source || 'Pipeline Update'}`,
            createdAt: ev.timestamp || d.updatedAt || new Date().toISOString()
          });
        }
      });
    }

    const merged = [...comments, ...syntheticLogs].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    const seen = new Set();
    const deduped = merged.filter(c => {
      const key = `${String(c.userEmail || '').toLowerCase()}:::${String(c.commentText || '').replace(/\s+/g, ' ').trim().toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    res.json({ success: true, readOnly: access.readOnly, comments: removeConsecutiveAiSummaries(deduped) });
  } catch (err) {
    res.status(500).json({ error: 'Failed to retrieve Deal Room comments.', details: err.message });
  }
}

async function addDealRoomComment(req, res) {
  try {
    if (req.isRejected) return res.status(403).json({ error: 'Access Denied' });
    const user = req.currentUser || req.user;
    if (!user) return res.status(401).json({ error: 'Authentication required.' });

    if (adapter.isReadOnlyRole(user.role)) {
      return res.status(403).json({ error: 'Access Denied: Executive Viewers are strictly read-only and cannot post Deal Room comments.' });
    }

    const { entityId } = req.params;
    let { commentText, accountName, isAiSummary } = req.body || {};

    if (!commentText || !String(commentText).trim()) {
      return res.status(400).json({ error: 'Comment text is required.' });
    }

    const scopeByRow = Boolean(req.body && req.body.scopeByRow);
    const rawTarget = (req.body.entityId && req.body.entityId !== entityId) ? req.body.entityId : entityId;
    const targetId = scopeByRow ? String(rawTarget).trim() : (rawTarget.includes('__') ? rawTarget.split('__')[0] : rawTarget);

    const access = await verifyDealRoomAccess(user, [targetId]);
    if (!access.authorized) return res.status(403).json({ error: access.reason });

    const isAi = Boolean(isAiSummary) || String(commentText).includes('[Executive AI Summary');
    if (isAi) commentText = String(commentText).replace(/@([a-zA-Z0-9._-]+)/g, '$1');

    const authorEmail = isAi ? config.aiBotEmail : user.email;
    const authorName = isAi ? `${config.aiBotName} (Executive AI Summary)` : `${user.fullName || user.email} (${user.role})`;

    const comment = await adapter.createDealRoomComment({
      entityId: targetId,
      accountName: accountName || targetId,
      userEmail: authorEmail,
      userName: authorName,
      commentText: String(commentText).trim()
    });

    await adapter.appendAuditLog({
      entityType: 'DealRoom',
      entityId: targetId,
      action: isAi ? 'AI_SUMMARY' : 'DEALROOM_COMMENT',
      newValues: String(commentText).substring(0, 140),
      changedBy: authorEmail
    });

    // Opportunity-scoped @Mention parsing & Outlook email dispatch
    const taggedNames = [];
    const hasAtMention = !isAi && String(commentText).includes('@');
    let remarkSyncedIds = [];
    if (!isAi && !hasAtMention && typeof adapter.syncDealRoomNoteToRemarks === 'function') {
      remarkSyncedIds = adapter.syncDealRoomNoteToRemarks({
        entityId: targetId,
        text: String(commentText).trim(),
        user
      });
    }
    if (hasAtMention) {
      const [allUsers, allDeals] = await Promise.all([adapter.getAllUsers(), adapter.getAllDeals()]);
      const oppDeals = findMatchingDeals(allDeals, [targetId]);
      let roomTeamNorm = '';
      const roomAmEmails = new Set();
      const roomAmRawNames = new Set();
      const roomSSEmails = new Set();
      const roomSSRawNames = new Set();
      const roomPMEmails = new Set();
      const roomPMRawNames = new Set();
      let oppTitle = accountName || targetId;
      oppDeals.forEach(s => {
        if (s.amEmail) roomAmEmails.add(String(s.amEmail).toLowerCase().trim());
        if (s.amName) roomAmRawNames.add(String(s.amName).trim());
        if (s.ssEmail) roomSSEmails.add(String(s.ssEmail).toLowerCase().trim());
        if (s.ssName) roomSSRawNames.add(String(s.ssName).trim());
        if (s.pmEmail) roomPMEmails.add(String(s.pmEmail).toLowerCase().trim());
        if (s.pmName) roomPMRawNames.add(String(s.pmName).trim());
        if (!roomTeamNorm && s.team) roomTeamNorm = adapter.normalizeTeamKey(s.team);
        if (s.oppName) oppTitle = `${targetId} — ${s.oppName}`;
      });

      const eligibleUsers = allUsers.filter(u => {
        if (u.isActive === false || u.isActive === 0) return false;
        if (typeof adapter.isMentionGlobalRole === 'function' ? adapter.isMentionGlobalRole(u.role) : adapter.isGlobalLeadRole(u.role)) return true;
        const uRole = adapter.normalizeRole(u.role);
        const uTeamNorm = adapter.normalizeTeamKey(u.assignedTeam);
        if (uRole === 'SalesManager' && roomTeamNorm && uTeamNorm === roomTeamNorm) return true;
        if (uRole === 'SolutionSalesLead' && u.assignedTeam) {
          const leadTeam = String(u.assignedTeam).trim().toLowerCase();
          const teamMembers = allUsers.filter(m => {
            const mr = adapter.normalizeRole(m.role);
            return (mr === 'SolutionSales' || mr === 'SolutionSalesLead') && String(m.assignedTeam || '').trim().toLowerCase() === leadTeam;
          });
          const teamEmails = new Set(teamMembers.map(m => String(m.email || '').toLowerCase().trim()));
          if (Array.from(roomSSEmails).some(em => teamEmails.has(em))) return true;
          if (Array.from(roomSSRawNames).some(sn => teamMembers.some(m => namesMatchTokens(m.fullName, sn)))) return true;
        }
        if (uRole === 'ApacSalesViewer') {
          return oppDeals.some(d => d.source !== 'Opportunity' && adapter.isApacSalesViewerDeal(d));
        }
        if (uRole === 'BDM') {
          return oppDeals.some(d => adapter.isBdmDeal(d));
        }
        const uEmail = String(u.email || '').toLowerCase().trim();
        const isAssignedAM = roomAmEmails.has(uEmail) || Array.from(roomAmRawNames).some(an => namesMatchTokens(u.fullName, an));
        const isAttachedSS = roomSSEmails.has(uEmail) || Array.from(roomSSRawNames).some(sn => namesMatchTokens(u.fullName, sn));
        const isAttachedPM = roomPMEmails.has(uEmail) || Array.from(roomPMRawNames).some(pn => namesMatchTokens(u.fullName, pn));
        return isAssignedAM || isAttachedSS || isAttachedPM;
      });

      const lowerComment = String(commentText).toLowerCase();
      // Extract 1..4-word @mention phrases so reversed token-order names (e.g. @Zhancheng Hong vs Hong Zhancheng) match cleanly
      const mentionPhrases = [];
      const atRe = /@([a-z0-9._-]+(?:\s+[a-z0-9._-]+){0,3})/gi;
      let mAt;
      while ((mAt = atRe.exec(lowerComment)) !== null) {
        const words = mAt[1].trim().split(/\s+/);
        for (let len = 1; len <= words.length; len++) {
          mentionPhrases.push(words.slice(0, len).join(' '));
        }
      }
      const taggedUsers = [];
      for (const u of eligibleUsers) {
        if (u.email === String(user.email).toLowerCase()) continue;
        const uName = u.fullName.toLowerCase().trim();
        const prefix = u.email.split('@')[0];
        const firstName = uName.split(/\s+/)[0];
        const hit =
          lowerComment.includes('@' + u.email) ||
          new RegExp(`@${escapeRegex(prefix)}(?:\\b|[^a-zA-Z0-9])`, 'i').test(lowerComment) ||
          (uName.length >= 3 && new RegExp(`@${escapeRegex(uName)}(?:\\b|[^a-zA-Z0-9])`, 'i').test(lowerComment)) ||
          (firstName.length >= 3 && new RegExp(`@${escapeRegex(firstName)}(?:\\b|[^a-zA-Z0-9])`, 'i').test(lowerComment)) ||
          mentionPhrases.some(ph => ph.split(/\s+/).length >= 2 && namesMatchTokens(u.fullName, ph));
        if (hit) taggedUsers.push(u);
      }

      const customerDisplay = accountName || (oppDeals[0] && oppDeals[0].accountName) || '-';
      const commitDisplay = (oppDeals[0] && oppDeals[0].stage) || '-';
      const emailResults = [];
      for (const tagged of taggedUsers) {
        taggedNames.push(tagged.fullName || tagged.email);
        const emailSubject = `[${config.appName} Deal Room] ${oppTitle} [DEALROOM-REF:${targetId}]`;
        const htmlBody = `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #CBD5E1; border-radius: 8px; overflow: hidden;">
            <div style="background-color: #0F172A; color: white; padding: 18px; border-bottom: 3px solid #E30613;">
              <h2 style="margin: 0; font-size: 17px;">${config.appName} — Opportunity Deal Room Mention</h2>
            </div>
            <div style="padding: 22px; color: #334155; line-height: 1.6;">
              <p>Hi <strong>${tagged.fullName}</strong>,</p>
              <p><strong>${user.fullName || user.email}</strong> tagged you in Opportunity Deal Room <strong>${oppTitle}</strong>:</p>
              <table style="width:100%; border-collapse:collapse; margin: 12px 0; font-size:13px; background:#F8FAFC; border:1px solid #E2E8F0; border-radius:6px;">
                <tr>
                  <td style="padding:7px 12px; color:#64748B; font-weight:700; width:155px; border-bottom:1px solid #E2E8F0;">Customer / Company</td>
                  <td style="padding:7px 12px; color:#0F172A; font-weight:700; border-bottom:1px solid #E2E8F0;">${String(customerDisplay).replace(/</g, '&lt;')}</td>
                </tr>
                <tr>
                  <td style="padding:7px 12px; color:#64748B; font-weight:700;">Commitment Level</td>
                  <td style="padding:7px 12px; color:#0F172A; font-weight:700;">${String(commitDisplay).replace(/</g, '&lt;')}</td>
                </tr>
              </table>
              <div style="background-color: #EFF6FF; border-left: 4px solid #2563EB; padding: 14px; margin: 14px 0; border-radius: 4px;">
                <p style="margin: 0; font-size: 14px; color: #1E40AF;">${String(commentText).replace(/</g, '&lt;')}</p>
              </div>
              <p style="font-size: 12px; color: #475569;">Reply directly to this email in Outlook and your message will sync automatically into this Opportunity Deal Room.</p>
              <p style="font-size: 11px; color: #94A3B8; margin-top: 20px;">Thread Key: [DEALROOM-REF:${targetId}]</p>
            </div>
          </div>`;
        const mailRes = await graphMailService.sendCustomEmail({ toEmail: tagged.email, subject: emailSubject, htmlBody, ccEmails: [] });
        emailResults.push({
          email: tagged.email,
          name: tagged.fullName || tagged.email,
          success: Boolean(mailRes && mailRes.success),
          isGraphSent: Boolean(mailRes && mailRes.isGraphSent),
          message: (mailRes && mailRes.message) || ''
        });
      }
      return res.json({ success: true, comment, taggedNames, emailResults, remarkSyncedIds });
    }

    res.json({ success: true, comment, taggedNames, emailResults: [], remarkSyncedIds });
  } catch (err) {
    res.status(500).json({ error: 'Failed to add Deal Room comment.', details: err.message });
  }
}

async function getDealRoomDailyRecap(req, res) {
  try {
    if (req.isRejected) return res.status(403).json({ error: 'Access Denied' });
    const user = req.currentUser || req.user;
    if (!user) return res.status(401).json({ error: 'Authentication required.' });

    if (adapter.isReadOnlyRole(user.role)) {
      return res.status(403).json({ error: 'Access Denied: Executive Viewers cannot trigger AI Recap generation.' });
    }

    const { roomName, entityId } = req.query;
    const force = req.query.force === 'true';

    const targetId = String(entityId || roomName || '').split(',')[0].trim();
    const oppKey = targetId.includes('__') ? targetId.split('__')[0] : targetId;

    const access = await verifyDealRoomAccess(user, [oppKey]);
    if (!access.authorized) return res.status(403).json({ error: access.reason });

    const allDeals = await adapter.getAllDeals();
    const matchedDeals = findMatchingDeals(allDeals, [oppKey]);
    const comments = await adapter.getDealRoomComments([oppKey]);
    const newInputs = countNewInputAfterLastAiSummary(comments);
    if (!force && newInputs === 0) {
      return res.json({ success: true, recap: { skipped: true, skipReason: 'No new human updates since last AI summary.' } });
    }

    const totalRev = matchedDeals.reduce((s, d) => s + Number(d.revenue || 0), 0);
    const totalProfit = matchedDeals.reduce((s, d) => s + Number(d.profit || 0), 0);
    const margin = totalRev > 0 ? ((totalProfit / totalRev) * 100).toFixed(1) : '0.0';
    const pipelineContext = matchedDeals.length > 0
      ? `Opportunity ID: ${oppKey} (${matchedDeals[0].oppName}). Customer: ${matchedDeals[0].accountName}. Milestones: ${matchedDeals.length}. Forecast/Revenue: $${totalRev.toLocaleString()} USD. Profit: $${totalProfit.toLocaleString()} USD (${margin}%). Stages: ${[...new Set(matchedDeals.map(d => d.stage))].join(', ')}. Assigned AM: ${matchedDeals[0].amName} (${matchedDeals[0].amEmail}). Team: ${matchedDeals[0].team}.`
      : `Opportunity: ${roomName || oppKey}`;

    const formatted = comments.slice(-30).map(c => ({ userName: c.userName, commentText: c.commentText, createdAt: c.createdAt }));
    const recap = await synthesizeDailyStandupRecap(String(roomName || oppKey), formatted, Math.max(newInputs, 1), pipelineContext);
    res.json({ success: true, recap });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to generate AI recap.' });
  }
}

async function syncMailboxEndpoint(req, res) {
  try {
    const count = await syncInboundMailboxReplies();
    res.json({ success: true, count, message: `Shared mailbox sync complete. ${count} new email comments ingested.` });
  } catch (err) {
    res.status(500).json({ error: 'Failed to sync shared mailbox.', details: err.message });
  }
}

async function runAutomated10pmStandup() {
  try {
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const recentComments = await adapter.getDealRoomComments([], since);
    if (!recentComments || recentComments.length === 0) return;

    const allDeals = await adapter.getAllDeals();
    const oppMap = new Map();
    allDeals.forEach(d => {
      const k = getOpportunityKey(d).toLowerCase();
      if (!oppMap.has(k)) oppMap.set(k, []);
      oppMap.get(k).push(d);
    });

    const roomsMap = new Map();
    for (const c of recentComments) {
      const rawEid = String(c.entityId || '').trim();
      const oppKey = rawEid.includes('__') ? rawEid.split('__')[0] : rawEid;
      if (!roomsMap.has(oppKey.toLowerCase())) {
        const deals = oppMap.get(oppKey.toLowerCase()) || [];
        roomsMap.set(oppKey.toLowerCase(), {
          oppKey,
          accountName: deals[0]?.accountName || c.accountName || oppKey,
          oppName: deals[0]?.oppName || oppKey,
          deals,
          comments: []
        });
      }
      roomsMap.get(oppKey.toLowerCase()).comments.push(c);
    }

    for (const room of roomsMap.values()) {
      const cleaned = removeConsecutiveAiSummaries(room.comments);
      const newCount = countNewInputAfterLastAiSummary(cleaned);
      if (newCount === 0) continue;

      const totalRev = room.deals.reduce((s, d) => s + Number(d.revenue || 0), 0);
      const totalProfit = room.deals.reduce((s, d) => s + Number(d.profit || 0), 0);
      const ctx = room.deals.length > 0
        ? `Opportunity: ${room.oppKey} (${room.oppName}). Customer: ${room.accountName}. Milestones: ${room.deals.length}. Revenue: $${totalRev.toLocaleString()} USD. Profit: $${totalProfit.toLocaleString()} USD. Assigned AM: ${room.deals[0].amName} (${room.deals[0].amEmail}).`
        : `Opportunity: ${room.oppKey}`;

      const recap = await synthesizeDailyStandupRecap(`${room.oppKey} — ${room.oppName}`, cleaned.slice(-30), newCount, ctx);
      if (recap && !recap.skipped && recap.executiveSummary) {
        await adapter.createDealRoomComment({
          entityId: room.oppKey,
          accountName: room.accountName,
          userEmail: config.aiBotEmail,
          userName: `${config.aiBotName} (End-of-Day AI Summary)`,
          commentText: formatDailyStandupRecapText(recap)
        });
      }
    }
  } catch (err) {
    console.warn('[10 PM Standup] warning:', err.message);
  }
}

async function logDealRoomActivity({ entityId, accountName, userEmail, userName, actionLabel, details }) {
  const oppKey = String(entityId || '').includes('__') ? String(entityId).split('__')[0] : String(entityId || '');
  return adapter.createDealRoomComment({
    entityId: oppKey,
    accountName,
    userEmail: userEmail || 'system@noventiq.com',
    userName: userName || 'Pipeline System',
    commentText: `📝 [${actionLabel}]\n${details}`
  });
}

module.exports = {
  getDealRoomRooms,
  getDealRoomComments,
  addDealRoomComment,
  getDealRoomDailyRecap,
  syncMailboxEndpoint,
  syncInboundMailboxReplies,
  runAutomated10pmStandup,
  logDealRoomActivity
};
