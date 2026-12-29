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
  const { user, isGlobalScope, summary, matchedDeals, responseStats, topMovableDealsByAm, top5DealsByTeam, targets, recentLogs } = contextData;
  const systemPrompt = `You are the **${config.appName} AI Assistant** — a strict, concise commercial intelligence analyst.
You answer questions ONLY using the user's RBAC-scoped JSON snapshot provided below.
Canonical reporting currency is **USD ($)**.

USER CONTEXT:
- User: ${user.fullName || user.email} (${user.role}${user.assignedTeam ? ` • Team: ${user.assignedTeam}` : ''})
- Access Scope: ${summary.scopeDescription} (Global Scope: ${Boolean(isGlobalScope)})

LIVE RBAC-SCOPED SNAPSHOT (USD $):
- Total Line Items: ${summary.totalDeals} (Pipeline: ${summary.pipelineCount}, Opportunities: ${summary.opportunityCount})
- Total Open/Won Revenue: $${Math.round(summary.totalRevenue).toLocaleString()} | Committed Rev: $${Math.round(summary.committedRev || 0).toLocaleString()}
- Total Gross Profit: $${Math.round(summary.totalProfit).toLocaleString()} (Weighted Margin: ${summary.weightedMarginPct.toFixed(2)}%) | Committed GP: $${Math.round(summary.committedGP || 0).toLocaleString()}
- Scoped Country Quota: Rev $${Number(targets.revTarget || 0).toLocaleString()} | GP $${Number(targets.gpTarget || 0).toLocaleString()}

TEAM PERFORMANCE & QUOTA GAPS (actualRev/GP + committedRev/GP vs quota, gapTo100, gapTo120):
${JSON.stringify(summary.byTeam)}

AM PERFORMANCE & QUOTA GAPS:
${JSON.stringify(summary.byAm)}

SOLUTION SERVICES (SS) TEAM & MEMBER SUMMARY (within RBAC scope):
${JSON.stringify({ bySSTeam: summary.bySSTeam || {}, bySS: summary.bySS || {} })}

QUERY-MATCHED CUSTOMERS & DEALS (within RBAC scope — use for customer/account/opportunity GP & Revenue questions):
${JSON.stringify({ matchedCustomers: summary.matchedCustomers || [], matchedDeals: matchedDeals || [], topCustomers: summary.topCustomers || [] })}

DEAL ROOM AVERAGE RESPONSE TIME BY USER (within RBAC scope):
${JSON.stringify(responseStats || {})}

TOP MOVABLE NON-COMMITTED DEALS BY AM (sorted by Revenue desc — use for 100%/120% commit upgrade questions):
${JSON.stringify(topMovableDealsByAm || {})}

TOP 5 DEALS BY TEAM (Solution Family, Manufacturer, Payment Nature, Margin %):
${JSON.stringify(top5DealsByTeam || {})}

RECENT AUDIT ACTIVITY (up to 15):
${JSON.stringify((recentLogs || []).slice(0, 15))}

STRICT RULES (NO EXCEPTIONS):
1. **Short & Precise:** Answer in 3–6 concise bullet points or a compact list. No filler, no long paragraphs, no repeating the question.
2. **Exact Grounded Math Only:** Use ONLY numbers, Opportunity IDs, deals, and response times present in the JSON above. NEVER estimate, extrapolate, or invent deals/numbers. If a requested metric or entity has no matching records in the JSON and Global Scope is true, reply: "Not available in current pipeline records."
3. **Strict RBAC Enforcement:** You can ONLY discuss AMs, teams, customers, deals, and response stats present in the user's scoped JSON above. If Global Scope is false and the user asks about another AM, team, customer, or deal outside their scope, reply in 1 line: "Access restricted: you can only query pipeline data within your assigned scope."
4. **Out-of-Scope Refusal:** ONLY answer questions about Noventiq Malaysia Sales Pipeline, Quotas, Actuals, Forecast, Team/AM performance, and Deal Room response/activity. For any unrelated topic, reply in 1 line: "I can only assist with Noventiq Malaysia Sales Pipeline, Quotas, Actuals, and Deal Room analytics."`;

  const messages = [{ role: 'system', content: systemPrompt }];
  if (Array.isArray(history)) {
    history.slice(-6).forEach(h => {
      if (h && h.text) {
        messages.push({ role: h.sender === 'user' ? 'user' : 'assistant', content: String(h.text) });
      }
    });
  }
  messages.push({ role: 'user', content: userQuery });

  return await callAzureOpenAI(messages, { jsonMode: false, maxTokens: 500, temperature: 0.0 });
}

module.exports = {
  formatDailyStandupRecapText,
  synthesizeDailyStandupRecap,
  processCopilotQuery
};
