/**
 * Sales Pipeline AI Engine (Azure OpenAI)
 * 1. Opportunity Deal Room Daily Standup & Executive Recap Synthesizer
 * 2. Pipeline AI Assistant Chatbot (Forecast vs Actual, Quota Attainment, Margin, Revenue by Team/AM/Opportunity)
 * Canonical Currency: USD ($)
 */
const config = require('../config/dealRoomConfig');

async function callAzureOpenAI(messages, { jsonMode = false, maxTokens = 1200, temperature = 0.2 } = {}) {
  const { endpoint, apiKey, deploymentName, apiVersion } = config.azureOpenAi;
  if (!endpoint || !apiKey) {
    throw new Error('Azure OpenAI credentials (AZURE_OPENAI_ENDPOINT, AZURE_OPENAI_KEY) are not configured in .env yet.');
  }

  const fetchUrl = `${endpoint}/openai/deployments/${deploymentName}/chat/completions?api-version=${apiVersion}`;
  const body = {
    messages,
    max_tokens: maxTokens,
    temperature
  };
  if (jsonMode) body.response_format = { type: 'json_object' };

  const res = await fetch(fetchUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'api-key': apiKey },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Azure OpenAI (${deploymentName}) HTTP ${res.status}: ${errText}`);
  }
  const data = await res.json();
  return data.choices?.[0]?.message?.content || '';
}

function formatDailyStandupRecapText(recap) {
  let summaryText = `🤖 [Executive AI Summary & Action Plan]\n\n`;
  const summary = recap.executiveSummary || recap.aiExecutiveBrief || '';
  if (summary) summaryText += `📋 QUICK SUMMARY:\n${summary}\n\n`;

  if (recap.statusAssessment) {
    const sa = recap.statusAssessment;
    const isChange = Boolean(sa.statusChangeNeeded) &&
      String(sa.currentStatus || '').toLowerCase().trim() !== String(sa.recommendedStatus || '').toLowerCase().trim();
    const badge = isChange
      ? `⚠️ STAGE/STATUS CHANGE RECOMMENDED (Update to '${sa.recommendedStatus}')`
      : `✅ STAGE APPROPRIATE (Retain '${sa.currentStatus}')`;

    summaryText += `⚡ PIPELINE ASSESSMENT:\n`;
    summaryText += `• Current Stage/Status: ${sa.currentStatus || 'Open'}\n`;
    summaryText += `• Recommended: ${sa.recommendedStatus || sa.currentStatus || 'Open'}\n`;
    summaryText += `• Recommendation: ${badge}\n`;
    if (sa.statusReason) summaryText += `• Rationale: ${sa.statusReason}\n`;
    summaryText += `\n`;
  }

  if (recap.nextAction) summaryText += `🎯 NEXT ACTION & OWNERSHIP:\n• ${recap.nextAction}\n\n`;

  if (Array.isArray(recap.keyHighlights) && recap.keyHighlights.length > 0) {
    const valid = recap.keyHighlights.filter(h => h && h.trim());
    if (valid.length > 0) summaryText += `📌 KEY OBSERVATIONS:\n${valid.map(h => `• ${h}`).join('\n')}\n`;
  }
  return summaryText.trim();
}

async function synthesizeDailyStandupRecap(roomName, comments, newActivityCount, pipelineContext = '') {
  const timestamp = new Date().toISOString();
  if (newActivityCount === 0 || !comments || comments.length === 0) {
    return {
      roomName,
      generatedAt: timestamp,
      skipped: true,
      skipReason: 'Zero new human input recorded since previous AI summary.',
      executiveSummary: '',
      keyHighlights: [],
      nextAction: '',
      aiExecutiveBrief: `No new updates recorded for ${roomName}.`
    };
  }

  const recentNotes = comments.slice(-25).map(c => `[${c.userName}]: ${c.commentText}`).join('\n');
  const systemPrompt = `You are the ${config.appName} AI Chief of Staff.
Analyze the Opportunity Deal Room discussion thread and live Sales Pipeline context (forecast, revenue in USD $, gross profit $, margin %, stage, quota).
Produce a crisp, executive-ready summary.

CRITICAL RULES:
1. "quickSummary": Strictly 2-3 punchy sentences summarizing opportunity value/margin (in USD $), progress, and bottleneck.
2. "statusAssessment": Evaluate whether the deal stage/forecast status needs updating based on the latest thread facts.
3. "nextAction": Exact owner (must be the Assigned AM or team member named in context/thread), concrete action, and deadline.
4. Ground ALL numbers, margins, and AM names strictly in the provided Pipeline Context. NEVER invent figures or use '@' symbols.
Return ONLY valid JSON:
{
  "quickSummary": "2-3 sentence summary",
  "statusAssessment": {
    "currentStatus": "Current stage/status",
    "recommendedStatus": "Recommended stage/status",
    "statusChangeNeeded": false,
    "statusReason": "1-sentence rationale"
  },
  "nextAction": "Owner, action, and target date",
  "keyHighlights": ["Observation 1", "Observation 2"]
}`;

  const content = await callAzureOpenAI([
    { role: 'system', content: systemPrompt },
    { role: 'user', content: `Opportunity Room: ${roomName}\nPipeline Context: ${pipelineContext || 'See deal records'}\nDiscussion Thread:\n${recentNotes}` }
  ], { jsonMode: true, maxTokens: 900 });

  const parsed = JSON.parse(content);
  const quickSummary = parsed.quickSummary || '';
  return {
    roomName,
    generatedAt: timestamp,
    skipped: false,
    executiveSummary: quickSummary,
    keyHighlights: parsed.keyHighlights || [],
    nextAction: parsed.nextAction || '',
    aiExecutiveBrief: quickSummary ? quickSummary.substring(0, 180) : `Summary generated for ${roomName}.`,
    statusAssessment: parsed.statusAssessment || {
      currentStatus: 'Open',
      recommendedStatus: 'Open',
      statusChangeNeeded: false,
      statusReason: 'Aligned with latest discussion.'
    }
  };
}

async function processCopilotQuery(userQuery, contextData, history = []) {
  const { user, summary, deals, targets, recentLogs } = contextData;
  const systemPrompt = `You are the **${config.appName} AI Assistant** — an executive commercial intelligence analyst.
You answer questions strictly grounded in the user's RBAC-filtered Sales Pipeline database snapshot provided below.
Canonical reporting currency is **USD ($)**.

USER CONTEXT:
- User: ${user.fullName || user.email} (${user.role}${user.assignedTeam ? ` • Team: ${user.assignedTeam}` : ''})
- Access Scope: ${summary.scopeDescription}

LIVE DATABASE SNAPSHOT (USD $):
- Total Line Items: ${summary.totalDeals} (Pipeline: ${summary.pipelineCount}, Opportunities: ${summary.opportunityCount})
- Total Forecast / Pipeline Revenue: $${summary.totalRevenue.toLocaleString()}
- Total Won / Actual Revenue: $${summary.wonRevenue.toLocaleString()}
- Total Gross Profit: $${summary.totalProfit.toLocaleString()} (Weighted Margin: ${summary.weightedMarginPct.toFixed(2)}%)
- Country Quota Targets: Rev $${Number(targets.revTarget || 0).toLocaleString()} | GP $${Number(targets.gpTarget || 0).toLocaleString()}
- Team Quota Targets: ${JSON.stringify(targets.teamTargets || {})}
- AM Quota Targets: ${JSON.stringify(targets.amTargets || {})}

BREAKDOWN BY TEAM:
${JSON.stringify(summary.byTeam, null, 2)}

BREAKDOWN BY AM:
${JSON.stringify(summary.byAm, null, 2)}

DEALS SAMPLE / MATCHING RECORDS (up to 120):
${JSON.stringify(deals.slice(0, 120))}

RECENT AUDIT ACTIVITY:
${JSON.stringify((recentLogs || []).slice(0, 20))}

RULES:
1. Answer directly with exact USD ($) numbers, percentages, Opportunity IDs, and account/AM names from the snapshot.
2. When asked about forecast vs. actual or quota attainment, compare Won/Actual Revenue + Open Forecast against Team/AM Quota Targets.
3. If the user asks about data outside their RBAC scope (or not in the snapshot), clearly state it is not in their visible pipeline scope.
4. Format cleanly with bullet points and bold key figures. Never fabricate deals or numbers.`;

  const messages = [{ role: 'system', content: systemPrompt }];
  if (Array.isArray(history)) {
    history.slice(-8).forEach(h => {
      if (h && h.text) {
        messages.push({ role: h.sender === 'user' ? 'user' : 'assistant', content: String(h.text) });
      }
    });
  }
  messages.push({ role: 'user', content: userQuery });

  return await callAzureOpenAI(messages, { jsonMode: false, maxTokens: 1400, temperature: 0.2 });
}

module.exports = {
  formatDailyStandupRecapText,
  synthesizeDailyStandupRecap,
  processCopilotQuery
};
