/**
 * Noventiq Pipeline AI Assistant Vanilla JS Widget
 * Queries live PipelineDeals, OpportunityDeals, Users, and AuditLogs via /api/copilot/chat
 * Canonical Currency: USD ($)
 */
(function (global) {
  function escHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function resolveUserEmail(options) {
    if (options && typeof options.getUserEmail === 'function') return options.getUserEmail() || '';
    if (options && options.userEmail) return options.userEmail;
    if (global.currentUser && global.currentUser.email) return global.currentUser.email;
    return '';
  }

  let drawerEl = null;
  let history = [
    {
      sender: 'bot',
      text: 'Hello! I am your Noventiq Pipeline AI Assistant. Ask me about USD ($) forecast vs. actual, quota attainment, GP margin %, or revenue by sales team, AM, or Opportunity ID.'
    }
  ];

  const SUGGESTIONS = [
    'What is our forecast vs. quota by team?',
    'Which AMs are currently below quota?',
    'Show top opportunities by GP % and profit ($)',
    'Summarize pipeline risks and stalled deals'
  ];

  function open(options = {}) {
    if (drawerEl) return;
    const apiBase = options.apiBase || '/api';

    drawerEl = document.createElement('div');
    drawerEl.className = 'ndr-drawer-backdrop';
    drawerEl.innerHTML = `
      <div class="ndr-drawer">
        <div style="background:#0f172a;color:#fff;padding:16px 20px;border-bottom:3px solid #e30613;display:flex;justify-content:space-between;align-items:center;">
          <div>
            <div style="font-size:15px;font-weight:800;">✨ Pipeline AI Assistant</div>
            <div style="font-size:11px;color:#94a3b8;">RBAC-scoped live intelligence over Pipeline & Quota DB (USD $)</div>
          </div>
          <button id="ncp-close" style="background:none;border:none;color:#94a3b8;font-size:20px;cursor:pointer;">✕</button>
        </div>
        <div class="ndr-messages" id="ncp-msgs" style="background:#f8fafc;"></div>
        <div style="padding:8px 14px;background:#fff;border-top:1px solid #e2e8f0;" id="ncp-chips">
          ${SUGGESTIONS.map(s => `<button type="button" class="ncp-chip">${escHtml(s)}</button>`).join('')}
        </div>
        <form class="ndr-composer" id="ncp-form">
          <input class="ndr-input" id="ncp-input" placeholder="Ask about forecast ($), quota, GP%, or deals..." />
          <button type="submit" class="ndr-btn ndr-btn-primary">Ask</button>
        </form>
      </div>`;
    document.body.appendChild(drawerEl);

    let isThinking = false;

    const render = () => {
      const box = drawerEl.querySelector('#ncp-msgs');
      const msgsHtml = history.map(m => `
        <div class="ndr-msg ${m.sender === 'bot' ? 'ai' : ''}">
          <div class="ndr-msg-head"><span>${m.sender === 'bot' ? '🤖 Pipeline AI' : 'You'}</span></div>
          <p class="ndr-msg-text">${escHtml(m.text)}</p>
        </div>`).join('');
      const thinkingHtml = isThinking
        ? `<div class="ndr-msg ai" id="ncp-thinking-msg">
             <div class="ndr-msg-head"><span>🤖 Pipeline AI</span></div>
             <div class="ncp-thinking"><span>Thinking</span><span class="ncp-dots"><span></span><span></span><span></span></span></div>
           </div>`
        : '';
      box.innerHTML = msgsHtml + thinkingHtml;
      box.scrollTop = box.scrollHeight;

      const askBtn = drawerEl.querySelector('#ncp-form button[type="submit"]');
      const inp = drawerEl.querySelector('#ncp-input');
      if (askBtn) {
        askBtn.disabled = isThinking;
        askBtn.textContent = isThinking ? 'Thinking...' : 'Ask';
      }
      if (inp) inp.disabled = isThinking;
      drawerEl.querySelectorAll('.ncp-chip').forEach(btn => { btn.disabled = isThinking; });
    };
    render();

    const send = async (text) => {
      if (!text || isThinking) return;
      history.push({ sender: 'user', text });
      isThinking = true;
      render();
      try {
        const headers = { 'Content-Type': 'application/json' };
        const userEmail = resolveUserEmail(options);
        if (userEmail) headers['x-user-email'] = userEmail;
        const r = await fetch(`${apiBase}/copilot/chat`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ message: text, history: history.slice(-8) })
        });
        const ct = (r.headers.get('content-type') || '').toLowerCase();
        const raw = await r.text();
        if (!ct.includes('application/json') && raw.trim().startsWith('<')) {
          history.push({ sender: 'bot', text: 'Copilot API route not active on the running server yet. Please restart the Node server (or wait for Azure deployment) and refresh.' });
        } else {
          const data = JSON.parse(raw);
          history.push({ sender: 'bot', text: r.ok ? (data.reply || 'No response.') : (data.error || 'Request failed.') });
        }
      } catch (err) {
        history.push({ sender: 'bot', text: 'Connection error: ' + err.message });
      } finally {
        isThinking = false;
        if (drawerEl) render();
      }
    };

    drawerEl.querySelector('#ncp-close').onclick = close;
    drawerEl.onclick = e => { if (e.target === drawerEl) close(); };
    drawerEl.querySelectorAll('.ncp-chip').forEach(btn => {
      btn.onclick = () => send(btn.textContent);
    });
    drawerEl.querySelector('#ncp-form').onsubmit = e => {
      e.preventDefault();
      const inp = drawerEl.querySelector('#ncp-input');
      const q = inp.value.trim();
      inp.value = '';
      send(q);
    };
  }

  function close() {
    if (drawerEl) { drawerEl.remove(); drawerEl = null; }
  }

  function mountFloatingButton(options = {}) {
    if (document.querySelector('.ncp-fab')) return;
    const btn = document.createElement('button');
    btn.className = 'ncp-fab';
    btn.textContent = '✨ Ask Pipeline AI';
    btn.onclick = () => open(options);
    document.body.appendChild(btn);
  }

  global.NoventiqCopilot = { open, close, mountFloatingButton };
})(window);
