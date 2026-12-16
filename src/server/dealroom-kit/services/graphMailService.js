/**
 * Microsoft Graph Shared Mailbox Service (Pure Node.js CommonJS, zero extra npm deps)
 * Configurable via process.env.SHARED_MAILBOX
 */
const https = require('https');
const config = require('../config/dealRoomConfig');

class GraphMailService {
  get mailbox() {
    return config.sharedMailbox;
  }

  isConfigured() {
    const { tenantId, clientId, clientSecret } = config.azureAd;
    return Boolean(this.mailbox && tenantId && clientId && clientSecret);
  }

  async getAccessToken() {
    const { tenantId, clientId, clientSecret } = config.azureAd;
    if (!tenantId || !clientId || !clientSecret) {
      throw new Error('MS Graph credentials (AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET) are not configured in .env.');
    }
    if (!this.mailbox) {
      throw new Error('SHARED_MAILBOX is not configured in .env.');
    }

    const url = `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`;
    const body = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      scope: 'https://graph.microsoft.com/.default',
      grant_type: 'client_credentials'
    }).toString();

    return new Promise((resolve, reject) => {
      const u = new URL(url);
      const req = https.request({
        hostname: u.hostname,
        path: u.pathname,
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': Buffer.byteLength(body)
        }
      }, (res) => {
        let data = '';
        res.on('data', chunk => { data += chunk; });
        res.on('end', () => {
          try {
            const json = JSON.parse(data);
            if (json.access_token) resolve(json.access_token);
            else reject(new Error('Azure AD token error: ' + (json.error_description || data)));
          } catch (e) { reject(e); }
        });
      });
      req.on('error', reject);
      req.write(body);
      req.end();
    });
  }

  async sendCustomEmail({ toEmail, subject, htmlBody, ccEmails = [] }) {
    if (process.env.NODE_ENV === 'test' && process.env.TEST_ENABLE_GRAPH_MAIL !== 'true') {
      return { success: true, message: 'Test mode: outbound Graph email suppressed.', isGraphSent: false };
    }
    if (!this.isConfigured()) {
      return { success: false, message: 'MS Graph / SHARED_MAILBOX not configured yet.', isGraphSent: false };
    }
    const isInternal = String(toEmail || '').toLowerCase().endsWith('@noventiq.com');
    const isLiveAllowed = config.allowLiveOutboundEmail || isInternal;
    if (!isLiveAllowed) {
      return { success: true, message: 'Safety Lock Active: external domain blocked.', isGraphSent: false };
    }

    try {
      const token = await this.getAccessToken();
      const ccRecipients = [];
      if (Array.isArray(ccEmails)) {
        ccEmails.forEach(cc => {
          if (cc && cc.includes('@')) ccRecipients.push({ emailAddress: { address: cc } });
        });
      }

      const payload = {
        message: {
          subject,
          body: { contentType: 'HTML', content: htmlBody },
          toRecipients: [{ emailAddress: { address: toEmail } }],
          ccRecipients
        },
        saveToSentItems: 'true'
      };

      const sendUrl = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(this.mailbox)}/sendMail`;
      const bodyStr = JSON.stringify(payload);

      return new Promise((resolve) => {
        const u = new URL(sendUrl);
        const req = https.request({
          hostname: u.hostname,
          path: u.pathname,
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(bodyStr)
          }
        }, (res) => {
          let data = '';
          res.on('data', c => { data += c; });
          res.on('end', () => {
            if (res.statusCode === 202 || res.statusCode === 200) {
              resolve({ success: true, message: `Email sent to ${toEmail} via ${this.mailbox}`, isGraphSent: true });
            } else {
              console.warn(`[MS Graph] sendMail status ${res.statusCode}:`, data);
              resolve({ success: false, message: `Graph status ${res.statusCode}`, isGraphSent: false });
            }
          });
        });
        req.on('error', (err) => resolve({ success: false, message: err.message, isGraphSent: false }));
        req.write(bodyStr);
        req.end();
      });
    } catch (err) {
      console.warn('[MS Graph] sendCustomEmail skipped:', err.message);
      return { success: false, message: err.message, isGraphSent: false };
    }
  }

  async fetchInboxMessages(limit = 60) {
    if (process.env.NODE_ENV === 'test' && process.env.TEST_ENABLE_GRAPH_MAIL !== 'true') {
      return [];
    }
    if (!this.isConfigured()) return [];
    try {
      const token = await this.getAccessToken();
      const graphUrl = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(this.mailbox)}/mailFolders/inbox/messages?$top=${limit}&$orderby=receivedDateTime%20desc&$select=id,subject,from,toRecipients,ccRecipients,body,bodyPreview,receivedDateTime`;
      return new Promise((resolve) => {
        const u = new URL(graphUrl);
        const req = https.request({
          hostname: u.hostname,
          path: u.pathname + u.search,
          method: 'GET',
          headers: { 'Authorization': `Bearer ${token}`, 'Accept': 'application/json' }
        }, (res) => {
          let data = '';
          res.on('data', c => { data += c; });
          res.on('end', () => {
            if (res.statusCode === 200) {
              try {
                const json = JSON.parse(data);
                resolve(json.value || []);
              } catch (_) { resolve([]); }
            } else {
              console.warn(`[MS Graph] fetchInboxMessages status ${res.statusCode}:`, data);
              resolve([]);
            }
          });
        });
        req.on('error', () => resolve([]));
        req.end();
      });
    } catch (err) {
      console.warn('[MS Graph] fetchInboxMessages skipped:', err.message);
      return [];
    }
  }
}

module.exports = new GraphMailService();
