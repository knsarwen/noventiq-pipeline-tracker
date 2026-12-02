/**
 * Pipeline AI Assistant Controller (RBAC-Scoped RAG over PipelineDeals, OpportunityDeals, Users, AuditLogs)
 * Canonical Currency: USD ($)
 */
const adapter = require('../adapters/pipelineAdapter');
const { processCopilotQuery } = require('../services/aiTriageService');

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

    const role = adapter.normalizeRole(user.role);
    const userEmail = String(user.email || '').toLowerCase().trim();
    const userTeamNorm = adapter.normalizeTeamKey(user.assignedTeam);

    const [allDeals, allUsers] = await Promise.all([
      adapter.getAllDeals(),
      adapter.getAllUsers()
    ]);
    const targets = adapter.getQuotaTargets();

    // Strict RBAC filtering
    let visibleDeals = allDeals;
    let scopeDescription = 'Company-Wide (All Teams & AMs)';

    if (role === 'AccountManager') {
      const userNameNorm = String(user.fullName || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      visibleDeals = allDeals.filter(d => {
        const dEmail = (d.amEmail || '').toLowerCase().trim();
        const dNameNorm = (d.amName || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        return dEmail === userEmail || (userNameNorm.length >= 4 && dNameNorm.includes(userNameNorm));
      });
      scopeDescription = `Account Manager (${user.fullName || userEmail} only)`;
    } else if (role === 'SalesManager') {
      const teamUsers = allUsers.filter(u => adapter.normalizeTeamKey(u.assignedTeam) === userTeamNorm);
      const teamEmails = new Set(teamUsers.map(u => u.email));
      const teamNames = new Set(teamUsers.map(u => u.fullName.toLowerCase().replace(/[^a-z0-9]/g, '')));
      visibleDeals = allDeals.filter(d => {
        const dTeam = adapter.normalizeTeamKey(d.team);
        const dNameNorm = (d.amName || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        return (userTeamNorm && dTeam === userTeamNorm) ||
          (d.amEmail && teamEmails.has(d.amEmail)) ||
          (dNameNorm && teamNames.has(dNameNorm));
      });
      scopeDescription = `Team Leader (${user.assignedTeam || 'Your Team'} only)`;
    }

    // Aggregate metrics for grounded AI answers (USD $)
    let totalRevenue = 0;
    let wonRevenue = 0;
    let totalProfit = 0;
    let pipelineCount = 0;
    let opportunityCount = 0;
    const byTeam = {};
    const byAm = {};

    for (const d of visibleDeals) {
      if (d.source === 'Pipeline') pipelineCount++;
      else opportunityCount++;

      const rev = Number(d.revenue || 0);
      const prof = Number(d.profit || 0);
      const stLower = String(d.stage || d.status || '').toLowerCase();
      const isWon = stLower.includes('won') || stLower.includes('closed won') || stLower.includes('billed');

      totalRevenue += rev;
      totalProfit += prof;
      if (isWon) wonRevenue += rev;

      const tKey = d.team || 'Unassigned';
      if (!byTeam[tKey]) byTeam[tKey] = { deals: 0, forecastRevenue: 0, wonRevenue: 0, profit: 0 };
      byTeam[tKey].deals++;
      byTeam[tKey].forecastRevenue += rev;
      byTeam[tKey].profit += prof;
      if (isWon) byTeam[tKey].wonRevenue += rev;

      const aKey = d.amName || d.amEmail || 'Unassigned';
      if (!byAm[aKey]) byAm[aKey] = { team: tKey, deals: 0, forecastRevenue: 0, wonRevenue: 0, profit: 0 };
      byAm[aKey].deals++;
      byAm[aKey].forecastRevenue += rev;
      byAm[aKey].profit += prof;
      if (isWon) byAm[aKey].wonRevenue += rev;
    }

    const weightedMarginPct = totalRevenue > 0 ? (totalProfit / totalRevenue) * 100 : 0;

    // Fetch recent audit logs for top opportunities
    const topIds = [...new Set(visibleDeals.slice(0, 30).flatMap(d => [d.oppId, d.id]).filter(Boolean))];
    const recentLogs = await adapter.getAuditLogsForEntities(topIds);

    const reply = await processCopilotQuery(String(message), {
      user,
      summary: {
        scopeDescription,
        totalDeals: visibleDeals.length,
        pipelineCount,
        opportunityCount,
        totalRevenue,
        wonRevenue,
        totalProfit,
        weightedMarginPct,
        byTeam,
        byAm
      },
      deals: visibleDeals,
      targets,
      recentLogs
    }, history);

    res.json({ success: true, reply });
  } catch (err) {
    console.error('[Copilot] handleCopilotChat error:', err);
    res.status(500).json({ error: err.message || 'Pipeline AI Assistant error.' });
  }
}

module.exports = { handleCopilotChat };
