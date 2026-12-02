/**
 * Centralized Environment Configuration for Deal Room & AI Copilot Kit
 * Zero hardcoded mailbox addresses — all configurable via .env
 */
function cleanEnv(val, fallback = '') {
  const s = String(val || '').trim();
  if (!s || s.startsWith('your-')) return fallback;
  return s;
}

module.exports = {
  appName: process.env.APP_NAME || 'Noventiq Malaysia Pipeline Tracker',
  sharedMailbox: cleanEnv(process.env.SHARED_MAILBOX, ''),
  allowLiveOutboundEmail: String(process.env.ALLOW_LIVE_OUTBOUND_EMAIL || 'FALSE').toUpperCase() === 'TRUE',
  aiBotEmail: (process.env.AI_BOT_EMAIL || 'pipeline-copilot@noventiq.com').toLowerCase().trim(),
  aiBotName: process.env.AI_BOT_NAME || 'Noventiq Pipeline Assistant',

  azureAd: {
    tenantId: cleanEnv(process.env.AZURE_TENANT_ID, ''),
    clientId: cleanEnv(process.env.AZURE_CLIENT_ID, ''),
    clientSecret: cleanEnv(process.env.AZURE_CLIENT_SECRET, '')
  },

  azureOpenAi: {
    endpoint: cleanEnv(process.env.AZURE_OPENAI_ENDPOINT, '').replace(/\/$/, '').replace(/^https:\/\/your-resource\.openai\.azure\.com$/, ''),
    apiKey: cleanEnv(process.env.AZURE_OPENAI_KEY || process.env.AZURE_OPENAI_API_KEY, ''),
    deploymentName: cleanEnv(process.env.AZURE_OPENAI_DEPLOYMENT_NAME, 'gpt-4.1-mini'),
    apiVersion: cleanEnv(process.env.AZURE_OPENAI_API_VERSION, '2024-12-01-preview')
  }
};
