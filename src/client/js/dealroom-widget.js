/**
 * Noventiq Opportunity Deal Room Vanilla JS Widget
 * - Strictly Opportunity-ID-Tied Deal Rooms (groups multi-milestone rows under oppId)
 * - Full Workspace (mountWorkspace) & Slide-Over Side Panel from Data Table (openDrawer)
 * - Canonical Currency: USD ($)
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

  function getHeaders(options) {
    const h = { 'Content-Type': 'application/json' };
    const email = resolveUserEmail(options);
    if (email) h['x-user-email'] = email;
    return h;
  }

  async function parseJsonSafe(r) {
    const ct = (r.headers.get('content-type') || '').toLowerCase();
    const txt = await r.text();
    if (!ct.includes('application/json') && txt.trim().startsWith('<')) {
      throw new Error('Deal Room API route not active on the running server yet. Please restart the Node server (or wait for Azure deployment) and refresh.');
    }
    try {
      return JSON.parse(txt);
    } catch (_) {
      throw new Error(`Invalid server response (HTTP ${r.status})`);
    }
  }

  async function apiGet(url, options) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 15000) : null;
    try {
      const r = await fetch(url, { headers: getHeaders(options), signal: controller ? controller.signal : undefined });
      const data = await parseJsonSafe(r);
      if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
      return data;
    } catch (err) {
      if (err && err.name === 'AbortError') {
        throw new Error('Request timed out loading Deal Rooms. Please click Retry.');
      }
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function apiPost(url, body, options) {
    const r = await fetch(url, { method: 'POST', headers: getHeaders(options), body: JSON.stringify(body) });
    const data = await parseJsonSafe(r);
    if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
    return data;
  }

  function classifyMsg(c) {
    const txt = String(c.commentText || '');
    const name = String(c.userName || '').toLowerCase();
    if (txt.includes('[Executive AI Summary') || name.includes('assistant') || name.includes('copilot')) return 'ai';
    if (txt.includes('Commit Downgrade Alert') || txt.startsWith('⚠️')) return 'downgrade';
    if (txt.includes('📧 [Outlook Email') || name.includes('outlook')) return 'outlook';
    if (txt.startsWith('📋 [Pipeline Update:') || txt.startsWith('📝 [')) return 'audit';
    return '';
  }

  function normalizeNameTokens(name) {
    return String(name || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(t => t.length >= 2);
  }

  function namesMatchTokenOrder(a, b) {
    const na = String(a || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const nb = String(b || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (na.length < 4 || nb.length < 4) return false;
    if (na.includes(nb) || nb.includes(na)) return true;
    const ta = normalizeNameTokens(a);
    const tb = normalizeNameTokens(b);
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

  function computeMentionCandidates(users, room) {
    const roomTeam = String(room.salesTeam || '').toLowerCase().trim();
    const amEmails = new Set((room.assignedAMEmails || []).map(e => String(e).toLowerCase().trim()).filter(Boolean));
    const amList = String(room.assignedAM || '').split(',').map(s => s.trim()).filter(Boolean);
    const ssEmails = new Set((room.assignedSSEmails || []).map(e => String(e).toLowerCase().trim()).filter(Boolean));
    const ssList = String(room.assignedSS || '').split(',').map(s => s.trim()).filter(Boolean);
    const pmEmails = new Set((room.assignedPMEmails || []).map(e => String(e).toLowerCase().trim()).filter(Boolean));
    const pmList = String(room.assignedPM || '').split(',').map(s => s.trim()).filter(Boolean);
    const roomDeals = Array.isArray(room.deals) && room.deals.length > 0 ? room.deals : [room];
    const roomIsApacSales = roomDeals.some(d => {
      const sf = String(d.solutionFamily || '').trim().toLowerCase();
      const mfg = String(d.manufacturer || '').trim().toLowerCase();
      return (sf === 'software' || sf === 'software & cloud') && (mfg === 'microsoft' || mfg === 'microsoftecif');
    });
    const roomIsBdm = roomDeals.some(d => {
      const sf = String(d.solutionFamily || '').trim().toLowerCase();
      const mfg = String(d.manufacturer || '').trim().toLowerCase();
      const pn = String(d.paymentNature || '').trim().toLowerCase();
      return sf === 'services' && mfg !== 'aws' && !mfg.includes('amazon web services') && pn === 'recurring';
    });
    const filtered = (users || []).filter(u => {
      if (!u || u.isActive === false || u.isActive === 0) return false;
      const r = String(u.role || '').toLowerCase().replace(/[^a-z]/g, '');
      if (r === 'viewer' || r.includes('readonly') || r.includes('executiveviewer')) return false;
      if (r.includes('superadmin') || r.includes('coadmin') || r === 'management' || r === 'gm' || r.includes('countrygm') || r.includes('solutionsalesmanager')) return true;
      if (r.includes('apacsales')) return roomIsApacSales;
      if (r === 'bdm' || r.includes('businessdevelopment')) return roomIsBdm;
      const uTeam = String(u.assignedTeam || '').toLowerCase().trim();
      if (r.includes('solutionsaleslead') && uTeam) {
        const teamUsers = (users || []).filter(m => {
          if (!m || m.isActive === false || m.isActive === 0) return false;
          const mr = String(m.role || '').toLowerCase().replace(/[^a-z]/g, '');
          return (mr.includes('solutionsales') || mr.includes('presales')) && String(m.assignedTeam || '').toLowerCase().trim() === uTeam;
        });
        const teamEmails = new Set(teamUsers.map(m => String(m.email || '').toLowerCase().trim()));
        if (teamUsers.some(m => ssEmails.has(String(m.email || '').toLowerCase().trim()) || ssList.some(sn => namesMatchTokenOrder(m.fullName, sn)))) return true;
      }
      if (!r.includes('account') && !r.includes('solution') && !r.includes('presales') && !r.includes('project') && (r.includes('leader') || r.includes('salesmanager')) && roomTeam && uTeam && (uTeam.includes(roomTeam) || roomTeam.includes(uTeam))) return true;
      const uEmail = String(u.email || '').toLowerCase().trim();
      const isAM = amEmails.has(uEmail) || amList.some(an => namesMatchTokenOrder(u.fullName, an));
      const isSS = ssEmails.has(uEmail) || ssList.some(sn => namesMatchTokenOrder(u.fullName, sn));
      const isPM = pmEmails.has(uEmail) || pmList.some(pn => namesMatchTokenOrder(u.fullName, pn));
      return isAM || isSS || isPM;
    });

    // Prioritize room-attached AM, SS, and PM at the top of the @mention dropdown so they are visible without scrolling
    const priorityScore = (u) => {
      const uEmail = String(u.email || '').toLowerCase().trim();
      const isAM = amEmails.has(uEmail) || amList.some(an => namesMatchTokenOrder(u.fullName, an));
      const isSS = ssEmails.has(uEmail) || ssList.some(sn => namesMatchTokenOrder(u.fullName, sn));
      const isPM = pmEmails.has(uEmail) || pmList.some(pn => namesMatchTokenOrder(u.fullName, pn));
      if (isAM || isSS || isPM) return 0;
      const r = String(u.role || '').toLowerCase().replace(/[^a-z]/g, '');
      if (r.includes('leader') || r.includes('salesmanager')) return 1;
      return 2;
    };
    return filtered.sort((a, b) => priorityScore(a) - priorityScore(b));
  }

  function wireMentionAutocomplete(inputEl, menuEl, getUsersFn, getRoomFn) {
    if (!inputEl || !menuEl) return;
    inputEl.oninput = () => {
      const val = inputEl.value;
      const lastAt = val.lastIndexOf('@');
      const room = getRoomFn();
      if (lastAt !== -1 && room) {
        const filter = val.slice(lastAt + 1).toLowerCase();
        const candidates = computeMentionCandidates(getUsersFn(), room).filter(u =>
          u.fullName.toLowerCase().includes(filter) || u.email.toLowerCase().includes(filter)
        );
        if (candidates.length > 0 && !filter.includes('  ')) {
          menuEl.style.display = 'block';
          menuEl.innerHTML = candidates.map(c => `
            <div class="ndr-mention-item" data-name="${escHtml(c.fullName)}">
              <span><strong>@${escHtml(c.fullName)}</strong> <small style="color:#64748b;">(${escHtml(c.role)})</small></span>
              <span style="color:#94a3b8;font-size:11px;">${escHtml(c.email)}</span>
            </div>`).join('');
          menuEl.querySelectorAll('.ndr-mention-item').forEach(item => {
            item.onclick = () => {
              inputEl.value = val.slice(0, lastAt) + '@' + item.dataset.name + ' ';
              menuEl.style.display = 'none';
              inputEl.focus();
            };
          });
          return;
        }
      }
      menuEl.style.display = 'none';
    };
  }

  function formatMessageBodyHtml(c, cls) {
    const raw = String(c.commentText || '');
    if (cls !== 'outlook') {
      return `<p class="ndr-msg-text">${escHtml(raw)}</p>`;
    }

    let subjectLine = '';
    let bodyText = raw;
    const subjMatch = raw.match(/^📧\s*\[Outlook Email:\s*([^\]]*(?:\[DEALROOM-REF:[^\]]+\][^\]]*)?)\]\s*\n*/i);
    if (subjMatch) {
      subjectLine = subjMatch[1].trim();
      bodyText = raw.slice(subjMatch[0].length);
    }

    const lines = bodyText.split(/\r?\n/);
    const sigMarkerRe = /^(?:best\s+regards|warm\s+regards|kind\s+regards|regards|many\s+thanks|thanks(?:\s*(?:&|and)\s*regards)?|thank\s+you|cheers|sincerely|yours\s+(?:sincerely|faithfully|truly)|sent\s+from\s+my\b|get\s+outlook\s+for\b|noventiq\s+solutions\b|from:\s|on\s.+wrote:$|--\s*$|____+|----+$)/i;
    let splitIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim();
      if (!trimmed) continue;
      if (sigMarkerRe.test(trimmed)) {
        splitIdx = i;
        break;
      }
    }

    const mainText = (splitIdx > 0 ? lines.slice(0, splitIdx) : (splitIdx === 0 ? [] : lines)).join('\n').trim();
    const extraParts = [];
    if (splitIdx >= 0) {
      const sigText = lines.slice(splitIdx).join('\n').trim();
      if (sigText) extraParts.push(sigText);
    }
    if (subjectLine) {
      extraParts.push(`Subject: ${subjectLine}`);
    }

    const badge = `<div style="margin-bottom:4px;"><span style="display:inline-block;font-size:10px;font-weight:700;color:#1d4ed8;background:#dbeafe;padding:1px 7px;border-radius:999px;" title="${escHtml(subjectLine)}">📧 Outlook Reply</span></div>`;
    const mainHtml = mainText ? `<p class="ndr-msg-text">${escHtml(mainText)}</p>` : '';
    const extraHtml = extraParts.length > 0
      ? `<details style="margin-top:6px;"><summary style="font-size:10.5px;color:#64748b;cursor:pointer;user-select:none;list-style:none;">⋯ Show signature / email details</summary><div style="margin-top:5px;padding-top:6px;border-top:1px dashed #cbd5e1;font-size:11px;color:#64748b;white-space:pre-wrap;line-height:1.4;">${escHtml(extraParts.join('\n\n'))}</div></details>`
      : '';
    return badge + mainHtml + extraHtml;
  }

  function renderMessagesHtml(comments, showSystemUpdates = true) {
    if (!comments || comments.length === 0) {
      return '<div class="ndr-empty-hint" style="text-align:center;color:#94a3b8;padding:40px;font-size:12px;">No messages yet. Start the conversation or tag a colleague with @Name.</div>';
    }
    const hiddenSysCount = showSystemUpdates ? 0 : comments.filter(c => classifyMsg(c) === 'remark').length;
    const visibleComments = showSystemUpdates ? comments : comments.filter(c => classifyMsg(c) !== 'remark');
    if (visibleComments.length === 0) {
      return `<div class="ndr-empty-hint" style="text-align:center;color:#94a3b8;padding:40px;font-size:12px;">No human conversation yet.${hiddenSysCount > 0 ? ` (${hiddenSysCount} system pipeline update(s) hidden — click <strong>Show Updates</strong> above to view.)` : ''} Start the conversation or tag a colleague with @Name.</div>`;
    }
    return visibleComments.map(c => {
      const cls = classifyMsg(c);
      const time = c.createdAt ? new Date(c.createdAt).toLocaleString() : 'Just now';
      const extraStyle = cls === 'downgrade' ? ' style="background:#fef2f2;border-color:#fecaca;"' : '';
      return `
        <div class="ndr-msg ${cls}"${extraStyle}>
          <div class="ndr-msg-head">
            <span>${escHtml(c.userName || c.userEmail)}</span>
            <span class="ndr-msg-time">${escHtml(time)}</span>
          </div>
          ${formatMessageBodyHtml(c, cls)}
        </div>`;
    }).join('');
  }

  async function submitCommentOptimistic({ apiBase, oppId, accountName, text, msgBox, sendBtn, options, onDone }) {
    const tempId = 'ndr-opt-' + Date.now();
    const authorLabel = (global.currentUser && global.currentUser.fullName) ? global.currentUser.fullName : (resolveUserEmail(options) || 'You');
    const emptyHint = msgBox ? msgBox.querySelector('.ndr-empty-hint') : null;
    if (emptyHint) emptyHint.remove();
    if (msgBox) {
      const optNode = document.createElement('div');
      optNode.id = tempId;
      optNode.className = 'ndr-msg';
      optNode.style.opacity = '0.78';
      optNode.innerHTML = `<div class="ndr-msg-head"><span>${escHtml(authorLabel)}</span><span class="ndr-msg-time">Sending...</span></div><p class="ndr-msg-text">${escHtml(text)}</p>`;
      msgBox.appendChild(optNode);
      msgBox.scrollTop = msgBox.scrollHeight;
    }
    const origBtnText = sendBtn ? sendBtn.textContent : 'Send';
    if (sendBtn) { sendBtn.disabled = true; sendBtn.textContent = 'Sending...'; }
    try {
      const res = await apiPost(`${apiBase}/dealroom/${encodeURIComponent(oppId)}/comments`, {
        commentText: text,
        accountName,
        entityId: oppId,
        scopeByRow: Boolean(options && options.scopeByRow)
      }, options);
      const optNode = msgBox ? msgBox.querySelector('#' + tempId) : null;
      if (optNode) {
        optNode.style.opacity = '1';
        const timeEl = optNode.querySelector('.ndr-msg-time');
        const sent = (res.emailResults || []).filter(r => r.isGraphSent);
        const failed = (res.emailResults || []).filter(r => !r.isGraphSent);
        let statusBadge = 'Saved';
        if (sent.length > 0) statusBadge = `📧 Sent to ${sent.map(r => r.email).join(', ')}`;
        else if (failed.length > 0) statusBadge = `⚠️ Email not sent (${failed.map(r => r.email).join(', ')})`;
        else if (Array.isArray(res.remarkSyncedIds) && res.remarkSyncedIds.length > 0) {
          statusBadge = 'Saved & synced to Remarks';
          if (Array.isArray(global.pipelineData)) {
            res.remarkSyncedIds.forEach(did => {
              const pd = global.pipelineData.find(d => String(d.id) === String(did));
              if (pd) {
                pd.remarks = text;
                if (!Array.isArray(pd.remarksHistory)) pd.remarksHistory = [];
                pd.remarksHistory.push({
                  timestamp: new Date().toISOString(),
                  author: authorLabel,
                  authorEmail: resolveUserEmail(options),
                  text
                });
              }
            });
            if (typeof global.renderPipelineTable === 'function') global.renderPipelineTable();
          }
        }
        if (timeEl) timeEl.textContent = `${new Date().toLocaleTimeString()} • ${statusBadge}`;
      }
      if (typeof onDone === 'function') await onDone(res);
    } catch (err) {
      const optNode = msgBox ? msgBox.querySelector('#' + tempId) : null;
      if (optNode) {
        optNode.style.borderColor = '#ef4444';
        const timeEl = optNode.querySelector('.ndr-msg-time');
        if (timeEl) timeEl.textContent = 'Failed';
      }
      alert(err.message || 'Failed to post message.');
    } finally {
      if (sendBtn) { sendBtn.disabled = false; sendBtn.textContent = origBtnText; }
    }
  }

  function mountWorkspace(target, options = {}) {
    const el = typeof target === 'string' ? document.querySelector(target) : target;
    if (!el) return;
    const apiBase = options.apiBase || '/api';

    let state = { rooms: [], users: [], readOnly: false, teamFilter: 'All', search: '', chatScope: 'active', showSystemUpdates: false, selectedId: '', comments: [] };
    let pollTimer = null;

    el.innerHTML = `
      <div class="ndr-wrap">
        <div class="ndr-sidebar">
          <div class="ndr-sidebar-head">
            <div style="font-size:14px;font-weight:800;">Chat Rooms</div>
            <div style="font-size:11px;color:#cbd5e1;margin-top:3px;">1-to-1 Opportunity Chat &amp; Activity Threads</div>
          </div>
          <div class="ndr-filters">
            <div id="ndr-chat-scope-tabs" style="display:flex;gap:4px;margin-bottom:6px;">
              <button type="button" class="ndr-btn" data-scope="active" style="flex:1;font-size:10.5px;padding:4px 6px;background:#0f172a;color:#fff;border-color:#0f172a;">💬 Active Chats</button>
              <button type="button" class="ndr-btn" data-scope="nochat" style="flex:1;font-size:10.5px;padding:4px 6px;">📝 No Chat</button>
              <button type="button" class="ndr-btn" data-scope="all" style="flex:0 0 auto;font-size:10.5px;padding:4px 8px;">All</button>
            </div>
            <select class="ndr-select" id="ndr-team-filter"><option value="All">All Teams</option></select>
            <input class="ndr-input" id="ndr-search" placeholder="Search Opp ID, Opp Name, Customer, or AM..." />
          </div>
          <div class="ndr-room-list" id="ndr-room-list">Loading Chat Rooms...</div>
        </div>
        <div class="ndr-main">
          <div class="ndr-main-head">
            <div style="min-width:0;">
              <div id="ndr-active-title" style="font-size:15px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Select a Chat Room</div>
              <div id="ndr-active-sub" style="font-size:11.5px;color:#64748b;"></div>
            </div>
            <div style="display:flex;gap:8px;flex-shrink:0;">
              <button type="button" class="ndr-btn" id="ndr-sys-toggle" title="Show or hide automated [Pipeline Update] yellow boxes">Show Updates</button>
              <button class="ndr-btn" id="ndr-sync-btn">Sync Outlook</button>
              <button class="ndr-btn ndr-btn-ai" id="ndr-recap-btn">AI Recap</button>
            </div>
          </div>
          <div class="ndr-body">
            <div class="ndr-dossier" id="ndr-dossier"></div>
            <div class="ndr-chat-col">
              <div class="ndr-messages" id="ndr-messages"></div>
              <div class="ndr-mention-menu" id="ndr-mention-menu" style="display:none;"></div>
              <form class="ndr-composer" id="ndr-form">
                <input class="ndr-input" id="ndr-chat-input" placeholder="Type a message... (@Name to tag & send Outlook email)" />
                <button type="submit" class="ndr-btn ndr-btn-primary">Send</button>
              </form>
            </div>
          </div>
        </div>
      </div>`;

    const q = sel => el.querySelector(sel);
    const getFilteredRooms = () => state.rooms.filter(r => {
      const humanCnt = Number(r.humanCommentCount || 0);
      if (state.chatScope === 'active' && humanCnt === 0) return false;
      if (state.chatScope === 'nochat' && humanCnt > 0) return false;
      if (state.teamFilter !== 'All' && r.salesTeam !== state.teamFilter) return false;
      if (state.search) {
        const s = state.search.toLowerCase();
        return `${r.oppId} ${r.oppName} ${r.accountName} ${r.assignedAM} ${r.salesTeam}`.toLowerCase().includes(s);
      }
      return true;
    });

    const getSelectedRoom = () => {
      const filtered = getFilteredRooms();
      return filtered.find(r => r.id === state.selectedId) || filtered[0] || null;
    };

    let loadSeq = 0;
    let lastLoadedRoomId = '';

    async function loadMessages(forceSpinner = false) {
      const room = getSelectedRoom();
      if (!room) { q('#ndr-messages').innerHTML = ''; return; }
      const isRoomSwitch = room.id !== lastLoadedRoomId;
      state.selectedId = room.id;
      const mySeq = ++loadSeq;
      const box = q('#ndr-messages');
      if (isRoomSwitch || forceSpinner) {
        box.innerHTML = '<div style="color:#64748b;padding:24px;text-align:center;font-size:12px;">Loading messages...</div>';
      }
      const url = `${apiBase}/dealroom/${encodeURIComponent(room.oppId)}/comments`;
      try {
        const res = await apiGet(url, options);
        if (mySeq !== loadSeq) return;
        lastLoadedRoomId = room.id;
        state.comments = res.comments || [];
        box.innerHTML = renderMessagesHtml(state.comments, state.showSystemUpdates);
        box.scrollTop = box.scrollHeight;
      } catch (e) {
        if (mySeq !== loadSeq) return;
        box.innerHTML = `<div style="color:#b91c1c;padding:20px;font-size:12px;">${escHtml(e.message)}</div>`;
      }
    }

    function renderRoom() {
      const list = getFilteredRooms();
      const selected = getSelectedRoom();
      if (selected) state.selectedId = selected.id;
      el.querySelectorAll('#ndr-chat-scope-tabs button').forEach(b => {
        const active = b.dataset.scope === state.chatScope;
        b.style.background = active ? '#0f172a' : '#fff';
        b.style.color = active ? '#fff' : '#334155';
        b.style.borderColor = active ? '#0f172a' : '#cbd5e1';
      });
      const sysBtn = q('#ndr-sys-toggle');
      if (sysBtn) {
        sysBtn.textContent = state.showSystemUpdates ? 'Hide Updates' : 'Show Updates';
        sysBtn.style.background = state.showSystemUpdates ? '#fef3c7' : '#fff';
        sysBtn.style.borderColor = state.showSystemUpdates ? '#f59e0b' : '#cbd5e1';
      }

      q('#ndr-room-list').innerHTML = list.length === 0
        ? `<div style="color:#94a3b8;font-size:12px;padding:16px;text-align:center;">${state.chatScope === 'active' ? 'No active human chats yet. Switch to <strong>No Chat</strong> or <strong>All</strong> to start a conversation.' : 'No accessible Opportunity Deal Rooms match your filter.'}</div>`
        : list.slice(0, 250).map(r => {
          const humanCnt = Number(r.humanCommentCount || 0);
          const sysCnt = Number(r.systemUpdateCount || 0);
          const chatHint = humanCnt > 0 && r.lastHumanChatAt
            ? `<div style="font-size:10px;color:#0284c7;font-weight:600;margin-top:3px;">💬 ${humanCnt} · ${escHtml(new Date(r.lastHumanChatAt).toLocaleString())}</div>`
            : (sysCnt > 0
              ? `<div style="font-size:10px;color:#94a3b8;font-weight:500;margin-top:3px;">📝 ${sysCnt} system update(s)</div>`
              : '');
          return `
          <div class="ndr-room-item ${selected && r.id === selected.id ? 'active' : ''}" data-id="${escHtml(r.id)}">
            <div class="ndr-room-title">${escHtml(r.oppId)} — ${escHtml(r.oppName)}</div>
            <div class="ndr-room-meta">${escHtml(r.accountName)} • ${escHtml(r.salesTeam)} • $${Number(r.totalRevenue || 0).toLocaleString()}</div>
            ${chatHint}
          </div>`;
        }).join('');

      el.querySelectorAll('.ndr-room-item').forEach(node => {
        node.onclick = () => { state.selectedId = node.dataset.id; renderRoom(); loadMessages(); };
      });

      if (selected) {
        q('#ndr-active-title').textContent = `${selected.oppId} — ${selected.oppName}`;
        q('#ndr-active-sub').textContent = `${selected.accountName} • ${selected.salesTeam} • ${selected.assignedAM} • $${Number(selected.totalRevenue || 0).toLocaleString()} USD (${Number(selected.marginPct || 0).toFixed(1)}% GP)`;
        q('#ndr-dossier').innerHTML = `<div style="font-size:11px;font-weight:800;color:#64748b;margin-bottom:8px;text-transform:uppercase;">Milestones (${(selected.deals || []).length})</div>` +
          (selected.deals || []).map(d => `
            <div class="ndr-deal-card">
              <div style="font-weight:700;color:#0f172a;">${escHtml(d.lineId || d.id)}</div>
              <div style="color:#64748b;margin-top:2px;">Stage: <strong>${escHtml(d.stage)}</strong> • ${escHtml(d.quarter || '-')}</div>
              <div style="color:#0f172a;margin-top:2px;">Rev: $${Number(d.revenue || 0).toLocaleString()} | GP: $${Number(d.profit || 0).toLocaleString()}</div>
            </div>`).join('');
      }
    }

    async function init() {
      const data = await apiGet(`${apiBase}/dealroom/rooms`, options);
      state.rooms = data.rooms || [];
      state.users = data.users || [];
      state.readOnly = Boolean(data.readOnly);
      if (state.readOnly) {
        q('#ndr-form').innerHTML = '<div style="font-size:12px;color:#64748b;padding:4px 0;">🔒 Read-only access (Executive Viewer)</div>';
        q('#ndr-recap-btn').style.display = 'none';
      }
      const teams = [...new Set(state.rooms.map(r => r.salesTeam).filter(Boolean))];
      q('#ndr-team-filter').innerHTML = '<option value="All">All Teams</option>' + teams.map(t => `<option value="${escHtml(t)}">${escHtml(t)}</option>`).join('');
      renderRoom();
      loadMessages().catch(() => {});
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = setInterval(() => { loadMessages().catch(() => {}); }, 15000);
    }

    el.querySelectorAll('#ndr-chat-scope-tabs button').forEach(btn => {
      btn.onclick = () => {
        state.chatScope = btn.dataset.scope;
        state.selectedId = '';
        renderRoom();
        loadMessages();
      };
    });
    const sysToggleBtn = q('#ndr-sys-toggle');
    if (sysToggleBtn) {
      sysToggleBtn.onclick = () => {
        state.showSystemUpdates = !state.showSystemUpdates;
        renderRoom();
        const box = q('#ndr-messages');
        if (box) {
          box.innerHTML = renderMessagesHtml(state.comments, state.showSystemUpdates);
          box.scrollTop = box.scrollHeight;
        }
      };
    }

    q('#ndr-team-filter').onchange = e => { state.teamFilter = e.target.value; state.selectedId = ''; renderRoom(); loadMessages(); };
    q('#ndr-search').oninput = e => { state.search = e.target.value; renderRoom(); };

    const chatInput = q('#ndr-chat-input');
    const mentionMenu = q('#ndr-mention-menu');
    wireMentionAutocomplete(chatInput, mentionMenu, () => state.users, getSelectedRoom);

    q('#ndr-form').onsubmit = async e => {
      e.preventDefault();
      const room = getSelectedRoom();
      const text = chatInput.value.trim();
      if (!room || !text) return;
      chatInput.value = '';
      mentionMenu.style.display = 'none';
      const sendBtn = q('#ndr-form button[type="submit"]');
      await submitCommentOptimistic({
        apiBase,
        oppId: room.oppId,
        accountName: room.accountName,
        text,
        msgBox: q('#ndr-messages'),
        sendBtn,
        options,
        onDone: () => {
          const nowIso = new Date().toISOString();
          room.lastCommentAt = nowIso;
          room.lastHumanChatAt = nowIso;
          room.commentCount = (Number(room.commentCount) || 0) + 1;
          room.humanCommentCount = (Number(room.humanCommentCount) || 0) + 1;
          state.rooms.sort((a, b) => {
            const ha = a.lastHumanChatAt ? new Date(a.lastHumanChatAt).getTime() : 0;
            const hb = b.lastHumanChatAt ? new Date(b.lastHumanChatAt).getTime() : 0;
            if (hb !== ha) return hb - ha;
            const ta = a.lastCommentAt ? new Date(a.lastCommentAt).getTime() : 0;
            const tb = b.lastCommentAt ? new Date(b.lastCommentAt).getTime() : 0;
            if (tb !== ta) return tb - ta;
            return (Number(b.totalProfit) || 0) - (Number(a.totalProfit) || 0);
          });
          renderRoom();
        }
      });
    };

    q('#ndr-sync-btn').onclick = async () => {
      await apiGet(`${apiBase}/dealroom/sync-mailbox`, options);
      await loadMessages();
    };

    q('#ndr-recap-btn').onclick = async () => {
      const room = getSelectedRoom();
      if (!room) return;
      const res = await apiGet(`${apiBase}/dealroom/daily-recap?roomName=${encodeURIComponent(room.name)}&entityId=${encodeURIComponent(room.oppId)}&force=true`, options);
      if (res.recap && res.recap.executiveSummary) {
        const text = `🤖 [Executive AI Summary & Action Plan]\n\n📋 QUICK SUMMARY:\n${res.recap.executiveSummary}\n\n🎯 NEXT ACTION:\n• ${res.recap.nextAction || 'Follow up with AM'}`;
        await apiPost(`${apiBase}/dealroom/${encodeURIComponent(room.oppId)}/comments`, {
          commentText: text,
          accountName: room.accountName,
          entityId: room.oppId,
          isAiSummary: true
        }, options);
        await loadMessages();
      } else if (res.recap && res.recap.skipReason) {
        alert(res.recap.skipReason);
      }
    };

    init().catch(err => {
      const listEl = q('#ndr-room-list');
      if (listEl) {
        listEl.innerHTML = `<div style="padding:16px;color:#b91c1c;font-size:12px;">Deal Room Error: ${escHtml(err.message)}<div style="margin-top:8px;"><button type="button" class="ndr-btn" id="ndr-retry-btn">Retry</button></div></div>`;
        const retryBtn = q('#ndr-retry-btn');
        if (retryBtn) retryBtn.onclick = () => { listEl.textContent = 'Loading Opportunity Deal Rooms...'; init().catch(() => {}); };
      } else {
        el.innerHTML = `<div style="padding:24px;color:#b91c1c;">Deal Room Error: ${escHtml(err.message)}</div>`;
      }
    });
  }

  function openDrawer(deal, options = {}) {
    const existing = document.querySelector('.ndr-drawer-backdrop[data-ndr-dealroom="1"]');
    if (existing) existing.remove();

    const apiBase = options.apiBase || '/api';
    const scopeByRow = Boolean(options && options.scopeByRow);
    const rawOppId = String((scopeByRow ? (deal.id || deal.oppId) : (deal.oppId || deal.id)) || deal.entityId || '').trim();
    const oppId = scopeByRow ? rawOppId : (rawOppId.includes('__') ? rawOppId.split('__')[0] : rawOppId);
    const drawerOptions = { ...options, scopeByRow };
    const accountName = deal.customer || deal.accountName || oppId;
    const oppName = deal.oppName || oppId;
    const rev = Number(deal.invoiceAmount !== undefined ? deal.invoiceAmount : (deal.revenue || 0));
    const profit = Number(deal.profit || 0);
    const marginPct = rev > 0 ? ((profit / rev) * 100).toFixed(1) : '0.0';

    let drawerUsers = [];
    let drawerRoom = {
      id: oppId,
      oppId,
      salesTeam: deal.team || '',
      assignedAM: deal.am || '',
      assignedAMEmails: deal.amEmail ? [deal.amEmail] : [],
      assignedSS: deal.ss || deal.solutionSales || '',
      assignedSSEmails: deal.ssEmail ? [deal.ssEmail] : [],
      assignedPM: deal.projectManager || deal.pm || (deal.details && deal.details.projectManager) || '',
      assignedPMEmails: deal.pmEmail ? [deal.pmEmail] : [],
      solutionFamily: deal.solutionFamily || (deal.rawAttributes && deal.rawAttributes['Solution Family']) || '',
      manufacturer: deal.manufacturer || (deal.rawAttributes && (deal.rawAttributes['Manufacturer'] || deal.rawAttributes['Dynamics Vendor'] || deal.rawAttributes['Vendor'])) || '',
      paymentNature: deal.paymentNature || (deal.rawAttributes && (deal.rawAttributes['Payment nature'] || deal.rawAttributes['Payment Nature'])) || ''
    };
    let pollTimer = null;

    const remList = Array.isArray(deal.remarksHistory) ? deal.remarksHistory : [];
    const renderUnifiedFeedHtml = (comments) => {
      const feed = [];
      const commentTexts = new Set((comments || []).map(c => String(c.commentText || '').trim()));

      // Include historical/Excel remarks not already mirrored in DealRoomComments
      if (remList.length > 0) {
        remList.forEach(r => {
          const txt = String(r.text || r.note || '').trim();
          if (!txt) return;
          const cleanTxt = txt.replace(/^\[Chat Room\]\s*/i, '').trim();
          if (commentTexts.has(cleanTxt) || commentTexts.has(txt)) return;
          feed.push({
            kind: 'remark',
            author: r.author || r.user || 'Remark',
            createdAt: r.timestamp || r.date || '',
            text: cleanTxt
          });
        });
      } else {
        const dealNote = String(deal.remarks || '').trim();
        if (dealNote && dealNote !== '-' && !commentTexts.has(dealNote)) {
          feed.push({
            kind: 'remark',
            author: deal.am || 'Excel Remark',
            createdAt: deal.updatedAt || '',
            text: dealNote
          });
        }
      }

      (comments || []).forEach(c => {
        feed.push({ kind: 'comment', comment: c, createdAt: c.createdAt || '' });
      });

      feed.sort((a, b) => {
        const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return (isNaN(ta) ? 0 : ta) - (isNaN(tb) ? 0 : tb);
      });

      if (feed.length === 0) {
        return '<div class="ndr-empty-hint" style="text-align:center;color:#94a3b8;padding:40px;font-size:12px;">No remarks or messages yet. Type a remark below, or @Name to notify via Outlook.</div>';
      }

      return feed.map(item => {
        if (item.kind === 'remark') {
          const tStr = item.createdAt ? new Date(item.createdAt).toLocaleString() : 'Logged Remark';
          return `
            <div class="ndr-msg" style="background:#fffbeb;border-color:#fde68a;">
              <div class="ndr-msg-head">
                <span>${escHtml(item.author)} <span style="display:inline-block;margin-left:6px;font-size:10px;font-weight:700;color:#92400e;background:#fef3c7;padding:1px 6px;border-radius:999px;">📝 Remark</span></span>
                <span class="ndr-msg-time">${escHtml(tStr)}</span>
              </div>
              <p class="ndr-msg-text">${escHtml(item.text)}</p>
            </div>`;
        }
        const c = item.comment;
        const cls = classifyMsg(c);
        const time = c.createdAt ? new Date(c.createdAt).toLocaleString() : 'Just now';
        const extraStyle = cls === 'downgrade' ? ' style="background:#fef2f2;border-color:#fecaca;"' : '';
        return `
          <div class="ndr-msg ${cls}"${extraStyle}>
            <div class="ndr-msg-head">
              <span>${escHtml(c.userName || c.userEmail)}</span>
              <span class="ndr-msg-time">${escHtml(time)}</span>
            </div>
            ${formatMessageBodyHtml(c, cls)}
          </div>`;
      }).join('');
    };

    const renderDetailsTabHtml = () => {
      const det = deal.details || {};
      const raw = deal.rawAttributes || {};
      const coreFields = [
        ['Opportunity ID', deal.displayId || deal.oppId || deal.id || '-'],
        ['Customer (Account)', accountName || '-'],
        ['Opportunity Name', oppName || '-'],
        ['Status', deal.status || 'Open'],
        ['Commitment Level', deal.commitmentLevel || deal.stage || '-'],
        ['Invoice Amount ($)', `$${rev.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`],
        ['Gross Profit ($)', `$${profit.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`],
        ['GP %', `${marginPct}%`],
        ['Created Date', deal.createdOn || det.createdOn || raw['Created on'] || '-'],
        ['Est. Inv. Date', deal.shipDate || raw['Est. Inv. Date'] || '-'],
        ['Quarter', deal.quarter || '-'],
        ['Account Manager', deal.am || '-'],
        ['Sales Team', deal.team || '-'],
        ['Solution Sales', deal.ss || raw['Solution Sales'] || raw['SS Owner'] || '-'],
        ['Solution Family', deal.solutionFamily || det.solutionGroup || raw['Solution Family'] || '-'],
        ['Campaign', deal.campaign || '-'],
        ['Customer Type', deal.isNewCustomer || deal.customerType || 'Existing'],
        ['Payment Nature', deal.paymentNature || raw['Payment nature'] || raw['Payment Nature'] || '-'],
        ['Main Line Item', deal.mainLineItem || det.mainLineItem || '-'],
        ['Manufacturer', deal.manufacturer || raw['Manufacturer'] || '-'],
        ['LOB', deal.lob || raw['LOB'] || '-'],
        ['Account ID', det.accountId || raw['Account ID'] || '-'],
        ['Row GUID', deal.rowGuid || '-'],
        ['Line ID', deal.lineId || '-']
      ];
      const coreGrid = coreFields.map(([k, v]) => `
        <div style="background:#fff;border:1px solid #e2e8f0;border-radius:6px;padding:7px 10px;">
          <div style="font-size:10px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:0.03em;">${escHtml(k)}</div>
          <div style="font-size:12px;font-weight:600;color:#0f172a;margin-top:2px;word-break:break-word;">${escHtml(String(v || '-'))}</div>
        </div>`).join('');

      const rawEntries = Object.entries(raw).filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '');
      const rawRows = rawEntries.length > 0
        ? rawEntries.map(([k, v]) => `
            <tr style="border-bottom:1px solid #f1f5f9;">
              <td style="padding:5px 8px;font-size:11px;font-weight:600;color:#475569;width:42%;vertical-align:top;">${escHtml(k)}</td>
              <td style="padding:5px 8px;font-size:11px;color:#0f172a;word-break:break-word;">${escHtml(String(v))}</td>
            </tr>`).join('')
        : '<tr><td colspan="2" style="padding:10px;font-size:11px;color:#94a3b8;text-align:center;">No additional raw Excel columns stored.</td></tr>';

      return `
        <div style="padding:4px 2px 16px;">
          <div style="font-size:11.5px;font-weight:800;color:#0f2744;margin-bottom:8px;">Core Deal Attributes</div>
          <div style="display:grid;grid-template-columns:repeat(2, minmax(0, 1fr));gap:8px;margin-bottom:14px;">
            ${coreGrid}
          </div>
          <div style="font-size:11.5px;font-weight:800;color:#0f2744;margin-bottom:6px;">All Hidden / Excel Columns (${rawEntries.length})</div>
          <div style="background:#fff;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
            <table style="width:100%;border-collapse:collapse;">${rawRows}</table>
          </div>
        </div>`;
    };

    const backdrop = document.createElement('div');
    backdrop.className = 'ndr-drawer-backdrop';
    backdrop.setAttribute('data-ndr-dealroom', '1');
    backdrop.innerHTML = `
      <div class="ndr-drawer">
        <div style="background:#0f172a;color:#fff;padding:14px 18px;border-bottom:3px solid #e30613;display:flex;justify-content:space-between;align-items:flex-start;gap:10px;">
          <div style="min-width:0;">
            <div style="font-size:14.5px;font-weight:800;">Chat Room · ${escHtml(oppId)} — ${escHtml(accountName)}</div>
            <div style="font-size:11.5px;color:#cbd5e1;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escHtml(oppName)}</div>
            <div style="font-size:11px;color:#94a3b8;margin-top:4px;">Stage: <strong style="color:#fff;">${escHtml(deal.commitmentLevel || deal.stage || deal.status || 'Open')}</strong> • Rev: <strong style="color:#38bdf8;">$${rev.toLocaleString()}</strong> • GP: <strong style="color:#4ade80;">$${profit.toLocaleString()} (${marginPct}%)</strong></div>
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
            <button type="button" class="ndr-btn" id="ndr-drawer-sync" style="padding:4px 8px;font-size:10.5px;">Sync Outlook</button>
            <button type="button" class="ndr-btn ndr-btn-ai" id="ndr-drawer-recap" style="padding:4px 8px;font-size:10.5px;">AI Recap</button>
            <button type="button" id="ndr-drawer-close" style="background:none;border:none;color:#94a3b8;font-size:20px;cursor:pointer;padding:0 4px;">✕</button>
          </div>
        </div>
        <div style="display:flex;gap:6px;padding:8px 14px;background:#ffffff;border-bottom:1px solid #e2e8f0;">
          <button type="button" id="ndr-tab-chat" style="padding:5px 12px;border-radius:6px;border:none;background:#0f2744;color:#fff;font-size:12px;font-weight:700;cursor:pointer;">Chat &amp; Remarks</button>
          <button type="button" id="ndr-tab-details" style="padding:5px 12px;border-radius:6px;border:1px solid #cbd5e1;background:#f8fafc;color:#334155;font-size:12px;font-weight:700;cursor:pointer;">Deal Details</button>
        </div>
        <div class="ndr-messages" id="ndr-drawer-msgs" style="background:#f8fafc;">Loading Chat &amp; Remarks...</div>
        <div class="ndr-messages" id="ndr-drawer-details" style="display:none;background:#f8fafc;"></div>
        <div class="ndr-mention-menu" id="ndr-drawer-mention-menu" style="display:none;"></div>
        <form class="ndr-composer" id="ndr-drawer-form">
          <input class="ndr-input" id="ndr-drawer-input" placeholder="Type a remark, or @Name to chat &amp; send Outlook email..." />
          <button type="submit" class="ndr-btn ndr-btn-primary">Send</button>
        </form>
      </div>`;
    document.body.appendChild(backdrop);

    const tabChat = backdrop.querySelector('#ndr-tab-chat');
    const tabDetails = backdrop.querySelector('#ndr-tab-details');
    const msgsPane = backdrop.querySelector('#ndr-drawer-msgs');
    const detailsPane = backdrop.querySelector('#ndr-drawer-details');
    const composerForm = backdrop.querySelector('#ndr-drawer-form');
    const switchDrawerTab = (which) => {
      const isChat = which === 'chat';
      if (msgsPane) msgsPane.style.display = isChat ? 'flex' : 'none';
      if (detailsPane) {
        detailsPane.style.display = isChat ? 'none' : 'block';
        if (!isChat) {
          detailsPane.innerHTML = renderDetailsTabHtml();
        }
      }
      if (composerForm) composerForm.style.display = isChat ? 'flex' : 'none';
      if (tabChat) {
        tabChat.style.background = isChat ? '#0f2744' : '#f8fafc';
        tabChat.style.color = isChat ? '#fff' : '#334155';
        tabChat.style.border = isChat ? 'none' : '1px solid #cbd5e1';
      }
      if (tabDetails) {
        tabDetails.style.background = !isChat ? '#0f2744' : '#f8fafc';
        tabDetails.style.color = !isChat ? '#fff' : '#334155';
        tabDetails.style.border = !isChat ? 'none' : '1px solid #cbd5e1';
      }
    };
    if (tabChat) tabChat.onclick = () => switchDrawerTab('chat');
    if (tabDetails) tabDetails.onclick = () => switchDrawerTab('details');

    const closeDrawer = () => {
      if (pollTimer) clearInterval(pollTimer);
      backdrop.remove();
    };

    const loadComments = async () => {
      const res = await apiGet(`${apiBase}/dealroom/${encodeURIComponent(oppId)}/comments`, drawerOptions);
      const box = backdrop.querySelector('#ndr-drawer-msgs');
      if (!box) return;
      box.innerHTML = renderUnifiedFeedHtml(res.comments || []);
      box.scrollTop = box.scrollHeight;
      if (res.readOnly) {
        const form = backdrop.querySelector('#ndr-drawer-form');
        const recapBtn = backdrop.querySelector('#ndr-drawer-recap');
        if (form) form.innerHTML = '<div style="font-size:12px;color:#64748b;padding:4px 0;">🔒 Read-only access (Executive Viewer)</div>';
        if (recapBtn) recapBtn.style.display = 'none';
      }
    };

    apiGet(`${apiBase}/dealroom/rooms`, drawerOptions)
      .then(data => {
        drawerUsers = data.users || [];
        if (!scopeByRow) {
          const baseOpp = String(deal.oppId || oppId).split('__')[0].toLowerCase();
          const found = (data.rooms || []).find(r => r.oppId && (r.oppId.toLowerCase() === oppId.toLowerCase() || r.oppId.toLowerCase() === baseOpp));
          if (found) drawerRoom = found;
        }
      })
      .catch(() => {});

    loadComments().catch(e => {
      const box = backdrop.querySelector('#ndr-drawer-msgs');
      if (box) box.innerHTML = `<div style="color:#b91c1c;padding:20px;font-size:12px;">${escHtml(e.message)}</div>`;
    });

    pollTimer = setInterval(() => { loadComments().catch(() => {}); }, 15000);

    const drawerInput = backdrop.querySelector('#ndr-drawer-input');
    const drawerMention = backdrop.querySelector('#ndr-drawer-mention-menu');
    wireMentionAutocomplete(drawerInput, drawerMention, () => drawerUsers, () => drawerRoom);

    backdrop.querySelector('#ndr-drawer-close').onclick = closeDrawer;
    backdrop.onclick = e => { if (e.target === backdrop) closeDrawer(); };

    backdrop.querySelector('#ndr-drawer-sync').onclick = async () => {
      await apiGet(`${apiBase}/dealroom/sync-mailbox`, drawerOptions);
      await loadComments();
    };

    backdrop.querySelector('#ndr-drawer-recap').onclick = async () => {
      try {
        const res = await apiGet(`${apiBase}/dealroom/daily-recap?roomName=${encodeURIComponent(oppName)}&entityId=${encodeURIComponent(oppId)}&force=true`, drawerOptions);
        if (res.recap && res.recap.executiveSummary) {
          const text = `🤖 [Executive AI Summary & Action Plan]\n\n📋 QUICK SUMMARY:\n${res.recap.executiveSummary}\n\n🎯 NEXT ACTION:\n• ${res.recap.nextAction || 'Follow up with AM'}`;
          await apiPost(`${apiBase}/dealroom/${encodeURIComponent(oppId)}/comments`, {
            commentText: text,
            accountName,
            entityId: oppId,
            scopeByRow,
            isAiSummary: true
          }, drawerOptions);
          await loadComments();
        } else if (res.recap && res.recap.skipReason) {
          alert(res.recap.skipReason);
        }
      } catch (err) {
        alert(err.message);
      }
    };

    backdrop.querySelector('#ndr-drawer-form').onsubmit = async e => {
      e.preventDefault();
      const inp = backdrop.querySelector('#ndr-drawer-input');
      if (!inp) return;
      const text = inp.value.trim();
      if (!text) return;
      inp.value = '';
      if (drawerMention) drawerMention.style.display = 'none';
      const sendBtn = backdrop.querySelector('#ndr-drawer-form button[type="submit"]');
      await submitCommentOptimistic({
        apiBase,
        oppId,
        accountName,
        text,
        msgBox: backdrop.querySelector('#ndr-drawer-msgs'),
        sendBtn,
        options: drawerOptions,
        onDone: () => {
          const sender = (typeof options.getUserEmail === 'function' ? options.getUserEmail() : '') || 'User';
          remList.push({ author: sender, timestamp: new Date().toISOString(), text: '[Chat Room] ' + text });
          deal.remarksHistory = remList;
          deal.remarks = text;
        }
      });
    };
  }

  global.NoventiqDealRoom = { mountWorkspace, openDrawer };
})(window);
