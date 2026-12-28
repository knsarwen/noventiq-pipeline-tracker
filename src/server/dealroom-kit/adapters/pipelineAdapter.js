/**
 * Sales Pipeline Domain Adapter
 * Bridges Users, PipelineDeals, OpportunityDeals, AuditLogs, and DealRoomComments
 * across both Azure SQL and the hybrid JSON store (db.js).
 */
const fs = require('fs');
const path = require('path');

let hostAzureSql = null;
let hostDb = null;
let testCommentsMemory = [];

// Fallback local JSON store for DealRoomComments when Azure SQL is offline
const LOCAL_COMMENTS_FILE = path.join(process.cwd(), 'database', 'dealroom_comments_fallback.json');

function initAdapter({ azureSql, db } = {}) {
  if (azureSql) hostAzureSql = azureSql;
  if (db) hostDb = db;
}

function getAzureSql() {
  if (hostAzureSql) return hostAzureSql;
  try {
    hostAzureSql = require('../../config/azureSql');
  } catch (_) {}
  return hostAzureSql;
}

function getDb() {
  if (hostDb) return hostDb;
  try {
    hostDb = require('../../config/db');
  } catch (_) {}
  return hostDb;
}

function isTestMode() {
  return process.env.NODE_ENV === 'test' || process.argv.some(arg => String(arg).includes('test'));
}

function isSqlReady() {
  const sqlMod = getAzureSql();
  return Boolean(sqlMod && typeof sqlMod.isAzureSqlConfigured === 'function' && sqlMod.isAzureSqlConfigured());
}

async function getSqlPool() {
  const sqlMod = getAzureSql();
  if (!sqlMod || !isSqlReady()) return null;
  if (typeof sqlMod.getPool === 'function') return await sqlMod.getPool();
  if (typeof sqlMod.connect === 'function') return await sqlMod.connect();
  return null;
}

async function ensureDealRoomSchema() {
  try {
    const pool = await getSqlPool();
    if (!pool) return;
    await pool.request().query(`
      IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='DealRoomComments' AND xtype='U')
      BEGIN
        CREATE TABLE DealRoomComments (
          id BIGINT IDENTITY(1,1) PRIMARY KEY,
          entityId NVARCHAR(150) NOT NULL,
          accountName NVARCHAR(255) NULL,
          userEmail NVARCHAR(255) NOT NULL,
          userName NVARCHAR(255) NOT NULL,
          commentText NVARCHAR(MAX) NOT NULL,
          createdAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
        );
        CREATE INDEX IX_DealRoomComments_EntityId_CreatedAt ON DealRoomComments (entityId, createdAt ASC);
      END
    `);
  } catch (err) {
    console.warn('[DealRoom] ensureDealRoomSchema warning:', err.message);
  }
}

function normalizeRole(role) {
  const r = String(role || '').toLowerCase().replace(/[^a-z]/g, '');
  if (r.includes('superadmin')) return 'SuperAdmin';
  if (r.includes('coadmin')) return 'CoAdmin';
  if (r.includes('apacsales')) return 'ApacSalesViewer';
  if (r === 'bdm' || r.includes('businessdevelopment')) return 'BDM';
  if (r === 'viewer' || r.includes('readonly') || r.includes('executiveviewer')) return 'Viewer';
  if (r === 'gm' || r.includes('countrygm') || r.includes('cfo') || r.includes('management')) return 'GM';
  if (r.includes('finance')) return 'Finance';
  if (r.includes('solutionsalesmanager') || r === 'ssmanager') return 'SolutionSalesManager';
  if (r.includes('solutionsaleslead') || r === 'sslead') return 'SolutionSalesLead';
  if (r.includes('teamleader') || r.includes('salesmanager') || r === 'manager' || r === 'leader') return 'SalesManager';
  if (r.includes('solutionsales') || r.includes('presales') || r === 'ss') return 'SolutionSales';
  if (r.includes('projectmanager') || r === 'pm') return 'ProjectManager';
  return 'AccountManager';
}

function isGlobalLeadRole(role) {
  const norm = normalizeRole(role);
  return norm === 'SuperAdmin' || norm === 'CoAdmin' || norm === 'GM' || norm === 'Finance' || norm === 'Viewer' || norm === 'SolutionSalesManager';
}

function isMentionGlobalRole(role) {
  const norm = normalizeRole(role);
  return norm === 'SuperAdmin' || norm === 'CoAdmin' || norm === 'GM' || norm === 'SolutionSalesManager';
}

function isReadOnlyRole(role) {
  return normalizeRole(role) === 'Viewer';
}

function normalizeTeamKey(team) {
  const lower = String(team || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (lower.includes('lily')) return 'lilyteam';
  if (lower.includes('edwin')) return 'edwinteam';
  if (lower.includes('eddie')) return 'eddieteam';
  return lower;
}

async function getAllUsers() {
  const db = getDb();
  let rows = [];
  if (db && typeof db.getUsers === 'function') {
    rows = (db.getUsers() || []).filter(u => u.isActive !== 0 && u.isActive !== false);
  }
  if ((!rows || rows.length === 0) && isSqlReady()) {
    try {
      const pool = await getSqlPool();
      if (pool) {
        const res = await pool.request().query(`SELECT id, email, fullName, role, assignedTeam, isActive FROM Users WHERE isActive = 1`);
        rows = res.recordset || [];
      }
    } catch (e) {
      console.warn('[DealRoom] SQL Users query fallback:', e.message);
    }
  }
  return rows.map(u => ({
    id: u.id,
    email: String(u.email || '').toLowerCase().trim(),
    fullName: u.fullName || String(u.email || '').split('@')[0],
    role: u.role || 'AccountManager',
    assignedTeam: u.assignedTeam || '',
    isActive: u.isActive !== 0
  }));
}

async function getAllDeals() {
  const db = getDb();
  const users = await getAllUsers();
  const nameToUser = new Map();
  users.forEach(u => {
    nameToUser.set(u.fullName.toLowerCase().trim(), u);
    nameToUser.set(u.email.split('@')[0].toLowerCase().replace(/[^a-z0-9]/g, ''), u);
  });

  const resolveAmEmail = (amField) => {
    if (!amField) return '';
    const raw = String(amField).trim();
    if (raw.includes('@')) return raw.toLowerCase();
    const byName = nameToUser.get(raw.toLowerCase());
    if (byName) return byName.email;
    const norm = raw.toLowerCase().replace(/[^a-z0-9]/g, '');
    const tokA = raw.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(t => t.length >= 2);
    for (const u of users) {
      const uNorm = u.fullName.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (uNorm && norm.length >= 4 && uNorm === norm) return u.email;
      const tokB = u.fullName.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(t => t.length >= 2);
      if (tokA.length > 0 && tokB.length > 0) {
        const [shorter, longer] = tokA.length <= tokB.length ? [tokA, tokB] : [tokB, tokA];
        const used = new Set();
        if (shorter.every(t => { const idx = longer.findIndex((lt, i) => !used.has(i) && lt === t); if (idx === -1) return false; used.add(idx); return true; })) return u.email;
      }
    }
    return '';
  };

  let pipeRows = [];
  let oppRows = [];

  if (db) {
    if (typeof db.getAllPipelineDeals === 'function') pipeRows = db.getAllPipelineDeals() || [];
    else if (typeof db.getPipelineDeals === 'function') pipeRows = db.getPipelineDeals({ role: 'SuperAdmin' }, { all: true }) || [];
    if (typeof db.getAllOpportunities === 'function') oppRows = db.getAllOpportunities() || [];
    else if (typeof db.getOpportunities === 'function') oppRows = db.getOpportunities({ role: 'SuperAdmin' }, { all: true }) || [];
  }

  if (pipeRows.length === 0 && isSqlReady()) {
    try {
      const pool = await getSqlPool();
      if (pool) {
        const [pRes, oRes] = await Promise.all([
          pool.request().query(`SELECT id, oppId, lineId, status, shipDate, am, ss, team, customer, oppName, stage, solutionFamily, quarter, revenue, cost, profit, marginPct, remarks, updatedAt FROM PipelineDeals`),
          oppRows.length === 0
            ? pool.request().query(`SELECT id, fiscalQuarter, oppName, customer, am, team, revenue, profit, marginPct, stage, status, remarks, updatedAt FROM OpportunityDeals`)
            : Promise.resolve({ recordset: oppRows })
        ]);
        pipeRows = pRes.recordset || [];
        oppRows = oRes.recordset || [];
      }
    } catch (e) {
      console.warn('[DealRoom] SQL Deals query fallback:', e.message);
    }
  }

  const normalized = [];
  for (const d of pipeRows) {
    const amName = d.am || 'Unassigned';
    const ssName = d.ss || d.solutionSales || '';
    const pmName = d.projectManager || d.pm || (d.details && d.details.projectManager) || '';
    const rawOppId = String(d.oppId || d.id || d.displayId || '').trim();
    const oppId = rawOppId.includes('__') ? rawOppId.split('__')[0] : rawOppId;
    normalized.push({
      id: String(d.id || d.displayId),
      oppId,
      lineId: d.lineId || '',
      source: 'Pipeline',
      accountName: d.customer || 'Unknown Account',
      oppName: d.oppName || oppId,
      amName,
      amEmail: resolveAmEmail(amName),
      ssName,
      ssEmail: resolveAmEmail(ssName),
      pmName,
      pmEmail: resolveAmEmail(pmName),
      team: d.team || '',
      stage: d.stage || d.commitmentLevel || d.status || 'Open',
      status: d.status || d.stage || 'Open',
      quarter: d.quarter || '',
      shipDate: d.shipDate || d.estInvDate || '',
      revenue: Number(d.invoiceAmount !== undefined ? d.invoiceAmount : (d.revenue || 0)),
      cost: Number(d.cost || 0),
      profit: Number(d.profit || 0),
      marginPct: Number(d.marginPct || 0),
      solutionFamily: d.solutionFamily || (d.rawAttributes && d.rawAttributes['Solution Family']) || '',
      manufacturer: d.manufacturer || (d.rawAttributes && (d.rawAttributes['Manufacturer'] || d.rawAttributes['Dynamics Vendor'] || d.rawAttributes['Vendor'])) || '',
      paymentNature: d.paymentNature || (d.rawAttributes && (d.rawAttributes['Payment nature'] || d.rawAttributes['Payment Nature'])) || '',
      remarks: d.remarks || '',
      commitDowngradeFlag: Boolean(d.commitDowngradeFlag),
      commitDowngradeLog: Array.isArray(d.commitDowngradeLog) ? d.commitDowngradeLog : [],
      updatedAt: d.updatedAt || ''
    });
  }
  for (const o of oppRows) {
    const amName = o.am || 'Unassigned';
    const ssName = o.ss || o.solutionSales || '';
    const pmName = o.projectManager || o.pm || '';
    const oppId = String(o.oppId || o.id).trim();
    normalized.push({
      id: String(o.id),
      oppId,
      lineId: o.lineId || '',
      source: 'Opportunity',
      accountName: o.customer || 'Unknown Account',
      oppName: o.oppName || oppId,
      amName,
      amEmail: resolveAmEmail(amName),
      ssName,
      ssEmail: resolveAmEmail(ssName),
      pmName,
      pmEmail: resolveAmEmail(pmName),
      team: o.team || '',
      stage: o.stage || o.status || 'Open',
      status: o.status || o.stage || 'Open',
      quarter: o.fiscalQuarter || o.quarter || '',
      shipDate: o.shipDate || '',
      revenue: Number(o.revenue || 0),
      cost: 0,
      profit: Number(o.profit || 0),
      marginPct: Number(o.marginPct || 0),
      solutionFamily: o.solutionFamily || '',
      manufacturer: o.manufacturer || (o.rawAttributes && (o.rawAttributes['Manufacturer'] || o.rawAttributes['Dynamics Vendor'] || o.rawAttributes['Vendor'])) || '',
      paymentNature: o.paymentNature || (o.rawAttributes && (o.rawAttributes['Payment nature'] || o.rawAttributes['Payment Nature'])) || '',
      remarks: o.remarks || ''
    });
  }
  return normalized;
}

function getQuotaTargets() {
  const db = getDb();
  if (!db) return { teamTargets: {}, amTargets: {} };
  if (typeof db.getTargets === 'function') return db.getTargets();
  return {
    teamTargets: db.teamTargets || {},
    amTargets: db.amTargets || {}
  };
}

function getScopedQuotaTargets(user) {
  const db = getDb();
  if (db && typeof db.getScopedTargets === 'function') {
    return db.getScopedTargets(user);
  }
  return getQuotaTargets();
}

function readLocalComments() {
  if (isTestMode()) return testCommentsMemory;
  try {
    if (fs.existsSync(LOCAL_COMMENTS_FILE)) {
      return JSON.parse(fs.readFileSync(LOCAL_COMMENTS_FILE, 'utf8')) || [];
    }
  } catch (_) {}
  return [];
}

function writeLocalComments(list) {
  if (isTestMode()) {
    testCommentsMemory = list;
    return;
  }
  try {
    const dir = path.dirname(LOCAL_COMMENTS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(LOCAL_COMMENTS_FILE, JSON.stringify(list, null, 2), 'utf8');
  } catch (e) {
    console.warn('[DealRoom] Local comments save warning:', e.message);
  }
}

async function getDealRoomComments(entityIds, sinceDate = null) {
  const ids = Array.isArray(entityIds) ? entityIds.filter(Boolean) : [entityIds].filter(Boolean);
  if (isSqlReady()) {
    try {
      const pool = await getSqlPool();
      if (pool) {
        if (ids.length === 0 && sinceDate) {
          const res = await pool.request()
            .input('since', sinceDate)
            .query(`SELECT id, entityId, accountName, userEmail, userName, commentText, createdAt FROM DealRoomComments WHERE createdAt >= @since ORDER BY createdAt ASC`);
          return res.recordset || [];
        }
        if (ids.length > 0) {
          const placeholders = ids.map((_, idx) => `@id${idx}`).join(',');
          const req = pool.request();
          ids.forEach((v, idx) => req.input(`id${idx}`, String(v)));
          const res = await req.query(`SELECT id, entityId, accountName, userEmail, userName, commentText, createdAt FROM DealRoomComments WHERE entityId IN (${placeholders}) ORDER BY createdAt ASC`);
          return res.recordset || [];
        }
      }
    } catch (e) {
      console.warn('[DealRoom] SQL getDealRoomComments fallback:', e.message);
    }
  }

  let local = readLocalComments();
  if (ids.length > 0) {
    const set = new Set(ids.map(x => String(x).toLowerCase()));
    local = local.filter(c => set.has(String(c.entityId || '').toLowerCase()));
  }
  if (sinceDate) {
    const t = new Date(sinceDate).getTime();
    local = local.filter(c => new Date(c.createdAt).getTime() >= t);
  }
  return local.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
}

function isSystemUpdateComment(txt) {
  const s = String(txt || '').trim();
  return s.includes('[Pipeline Update]') || s.includes('[Stage Downgrade');
}

async function getDealRoomCommentStats() {
  const stats = {};
  const mergeRow = (oppK, ts, isSys, cnt) => {
    const prev = stats[oppK] || { lastCommentAt: '', commentCount: 0, lastHumanChatAt: '', humanCommentCount: 0, systemUpdateCount: 0 };
    if (ts && (!prev.lastCommentAt || ts > prev.lastCommentAt)) prev.lastCommentAt = ts;
    prev.commentCount += cnt;
    if (isSys) {
      prev.systemUpdateCount += cnt;
    } else {
      if (ts && (!prev.lastHumanChatAt || ts > prev.lastHumanChatAt)) prev.lastHumanChatAt = ts;
      prev.humanCommentCount += cnt;
    }
    stats[oppK] = prev;
  };

  if (isSqlReady()) {
    try {
      const pool = await getSqlPool();
      if (pool) {
        const res = await pool.request().query(`
          SELECT entityId,
                 MAX(createdAt) AS lastCommentAt,
                 COUNT(*) AS commentCount,
                 MAX(CASE WHEN CHARINDEX(N'[Pipeline Update]', commentText) = 0 AND CHARINDEX(N'[Stage Downgrade', commentText) = 0 THEN createdAt END) AS lastHumanChatAt,
                 SUM(CASE WHEN CHARINDEX(N'[Pipeline Update]', commentText) = 0 AND CHARINDEX(N'[Stage Downgrade', commentText) = 0 THEN 1 ELSE 0 END) AS humanCount,
                 SUM(CASE WHEN CHARINDEX(N'[Pipeline Update]', commentText) > 0 OR CHARINDEX(N'[Stage Downgrade', commentText) > 0 THEN 1 ELSE 0 END) AS sysCount
          FROM DealRoomComments
          GROUP BY entityId
        `);
        for (const row of (res.recordset || [])) {
          const k = String(row.entityId || '').toLowerCase().trim();
          if (!k) continue;
          const oppK = k.includes('__') ? k.split('__')[0] : k;
          const tsAll = row.lastCommentAt ? new Date(row.lastCommentAt).toISOString() : '';
          const tsHuman = row.lastHumanChatAt ? new Date(row.lastHumanChatAt).toISOString() : '';
          const prev = stats[oppK] || { lastCommentAt: '', commentCount: 0, lastHumanChatAt: '', humanCommentCount: 0, systemUpdateCount: 0 };
          if (tsAll && (!prev.lastCommentAt || tsAll > prev.lastCommentAt)) prev.lastCommentAt = tsAll;
          if (tsHuman && (!prev.lastHumanChatAt || tsHuman > prev.lastHumanChatAt)) prev.lastHumanChatAt = tsHuman;
          prev.commentCount += Number(row.commentCount || 0);
          prev.humanCommentCount += Number(row.humanCount || 0);
          prev.systemUpdateCount += Number(row.sysCount || 0);
          stats[oppK] = prev;
        }
        return stats;
      }
    } catch (e) {
      console.warn('[DealRoom] SQL getDealRoomCommentStats fallback:', e.message);
    }
  }

  for (const c of readLocalComments()) {
    const k = String(c.entityId || '').toLowerCase().trim();
    if (!k) continue;
    const oppK = k.includes('__') ? k.split('__')[0] : k;
    const ts = c.createdAt ? new Date(c.createdAt).toISOString() : '';
    mergeRow(oppK, ts, isSystemUpdateComment(c.commentText), 1);
  }
  return stats;
}

async function createDealRoomComment({ entityId, accountName, userEmail, userName, commentText }) {
  const createdAt = new Date().toISOString();
  if (isSqlReady()) {
    try {
      const pool = await getSqlPool();
      if (pool) {
        const res = await pool.request()
          .input('entityId', String(entityId))
          .input('accountName', accountName ? String(accountName) : null)
          .input('userEmail', String(userEmail))
          .input('userName', String(userName))
          .input('commentText', String(commentText))
          .query(`
            INSERT INTO DealRoomComments (entityId, accountName, userEmail, userName, commentText)
            OUTPUT INSERTED.id, INSERTED.entityId, INSERTED.accountName, INSERTED.userEmail, INSERTED.userName, INSERTED.commentText, INSERTED.createdAt
            VALUES (@entityId, @accountName, @userEmail, @userName, @commentText)
          `);
        if (res.recordset && res.recordset[0]) return res.recordset[0];
      }
    } catch (e) {
      console.warn('[DealRoom] SQL createDealRoomComment fallback:', e.message);
    }
  }

  const local = readLocalComments();
  const item = { id: Date.now() + Math.floor(Math.random() * 1000), entityId, accountName: accountName || null, userEmail, userName, commentText, createdAt };
  local.push(item);
  writeLocalComments(local);
  return item;
}

async function getAuditLogsForEntities(entityIds) {
  const ids = Array.isArray(entityIds) ? entityIds.filter(Boolean) : [entityIds].filter(Boolean);
  if (ids.length === 0) return [];
  if (isSqlReady()) {
    try {
      const pool = await getSqlPool();
      if (pool) {
        const placeholders = ids.map((_, idx) => `@id${idx}`).join(',');
        const req = pool.request();
        ids.forEach((v, idx) => req.input(`id${idx}`, String(v)));
        const res = await req.query(`SELECT auditId, entityType, entityId, action, oldValues, newValues, changedBy, timestamp FROM AuditLogs WHERE entityId IN (${placeholders}) ORDER BY timestamp ASC`);
        return res.recordset || [];
      }
    } catch (e) {
      console.warn('[DealRoom] SQL AuditLogs fallback:', e.message);
    }
  }
  const db = getDb();
  if (db && typeof db.getAuditLogs === 'function') {
    const set = new Set(ids.map(s => String(s).toLowerCase()));
    return (db.getAuditLogs() || []).filter(l => set.has(String(l.entityId || l.target || '').toLowerCase()));
  }
  return [];
}

async function appendAuditLog({ entityType, entityId, action, oldValues, newValues, changedBy }) {
  if (isSqlReady()) {
    try {
      const pool = await getSqlPool();
      if (pool) {
        await pool.request()
          .input('entityType', String(entityType || 'DealRoom'))
          .input('entityId', String(entityId))
          .input('action', String(action))
          .input('oldValues', oldValues ? String(oldValues) : '')
          .input('newValues', newValues ? String(newValues) : '')
          .input('changedBy', String(changedBy || 'system'))
          .query(`INSERT INTO AuditLogs (entityType, entityId, action, oldValues, newValues, changedBy) VALUES (@entityType, @entityId, @action, @oldValues, @newValues, @changedBy)`);
        return;
      }
    } catch (e) {
      console.warn('[DealRoom] SQL appendAuditLog fallback:', e.message);
    }
  }
  const db = getDb();
  if (db && typeof db.addAuditLog === 'function') {
    db.addAuditLog({ entityType, entityId, action, oldValues, newValues, changedBy });
  }
}

function syncDealRoomNoteToRemarks({ entityId, text, user }) {
  const db = getDb();
  if (!db || typeof db.getAllPipelineDeals !== 'function' || typeof db.addDealRemark !== 'function') return [];
  const cleanId = String(entityId || '').toLowerCase().trim();
  const cleanText = String(text || '').trim();
  if (!cleanId || !cleanText) return [];
  const allDeals = db.getAllPipelineDeals() || [];
  const exactMatches = allDeals.filter(d => String(d.id || '').toLowerCase().trim() === cleanId);
  const deals = exactMatches.length > 0
    ? exactMatches
    : allDeals.filter(d => {
        const dOppId = String(d.oppId || '').toLowerCase().trim();
        return dOppId && dOppId === cleanId;
      });
  const syncedIds = [];
  deals.forEach(d => {
    const res = db.addDealRemark('pipeline', d.id, cleanText, user);
    if (res && !res.error) syncedIds.push(d.id);
  });
  return syncedIds;
}

function isApacSalesViewerDeal(d) {
  if (!d) return false;
  const sf = String(d.solutionFamily || '').trim().toLowerCase();
  if (sf !== 'software' && sf !== 'software & cloud') return false;
  const mfg = String(d.manufacturer || '').trim().toLowerCase();
  return mfg === 'microsoft' || mfg === 'microsoftecif';
}

function isBdmDeal(d) {
  if (!d) return false;
  const sf = String(d.solutionFamily || '').trim().toLowerCase();
  if (sf !== 'services') return false;
  const mfg = String(d.manufacturer || '').trim().toLowerCase();
  if (mfg === 'aws' || mfg === 'amazon web services' || mfg.includes('amazon web services')) return false;
  const pn = String(d.paymentNature || '').trim().toLowerCase();
  return pn === 'recurring';
}

module.exports = {
  initAdapter,
  ensureDealRoomSchema,
  normalizeRole,
  isGlobalLeadRole,
  isMentionGlobalRole,
  isReadOnlyRole,
  isApacSalesViewerDeal,
  isBdmDeal,
  normalizeTeamKey,
  getAllUsers,
  getAllDeals,
  getQuotaTargets,
  getScopedQuotaTargets,
  getDealRoomComments,
  getDealRoomCommentStats,
  createDealRoomComment,
  getAuditLogsForEntities,
  appendAuditLog,
  syncDealRoomNoteToRemarks,
  _resetTestComments: () => { testCommentsMemory = []; }
};
