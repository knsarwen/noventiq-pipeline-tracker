/**
 * Noventiq Malaysia Pipeline Tracker App
 * Node.js 24 LTS Server Entrypoint with Role Permission Matrix Enforcement
 */
const fs = require('fs');
const path = require('path');

const envPath = path.join(__dirname, '../../.env');
if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  try { process.loadEnvFile(envPath); } catch (e) {}
}

const express = require('express');
const cors = require('cors');
const db = require('./config/db');
const azureSql = require('./config/azureSql');
const dealRoomKit = require('./dealroom-kit/routes/dealRoomCopilotRouter');

dealRoomKit.initAdapter({ azureSql, db });

const app = express();
const PORT = process.env.PORT || process.env.WEBSITES_PORT || 8080;

app.use(cors());
app.use(express.json({ limit: '20mb' }));
app.use(express.urlencoded({ extended: true, limit: '20mb' }));

// Prevent browser/proxy caching for real-time datastore synchronization
app.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

// Middleware to attach current user (Supports Azure Easy Auth header and x-user-email header)
app.use(async (req, res, next) => {
  const easyAuthPrincipal = req.headers['x-ms-client-principal-name'];
  const headerEmail = easyAuthPrincipal || req.headers['x-user-email'];
  if (headerEmail) {
    // Ensure Azure SQL Users are synced before evaluating Zero-Trust access on cold start
    if (req.path.startsWith('/api/') && req.path !== '/api/health') {
      await ensureSqlSynced();
    }
    const cleanEmail = String(headerEmail).trim().toLowerCase();
    let userFromHeader = db.getUserByEmail(cleanEmail);
    if (!userFromHeader) {
      if (cleanEmail === 'sarwen.kumar@noventiq.com') {
        userFromHeader = {
          id: 'usr-000',
          email: 'sarwen.kumar@noventiq.com',
          fullName: 'Sarwen Kumar Naidu',
          role: 'SuperAdmin',
          assignedTeam: null,
          isActive: 1
        };
      } else {
        // Zero-Trust Access Enforcement: Colleague is NOT in User Management -> REJECT
        req.isRejected = true;
        req.rejectedEmail = cleanEmail;
        req.currentUser = null;
        return next();
      }
    } else if (userFromHeader.isActive === 0) {
      // Deactivated user -> REJECT
      req.isRejected = true;
      req.rejectedEmail = cleanEmail;
      req.currentUser = null;
      return next();
    }
    req.currentUser = userFromHeader;
    req.isAuthorized = true;
    return next();
  }
  req.currentUser = db.getCurrentUser();
  req.isAuthorized = true;
  next();
});

// Serve Static Frontend Assets with zero-cache policy
app.use(express.static(path.join(__dirname, '../client'), { etag: false, maxAge: 0 }));

// 1. Health check endpoint (Reports Azure SQL connectivity & live row counts)
app.get('/api/health', async (req, res) => {
  const isSqlConfigured = azureSql.isAzureSqlConfigured();
  let sqlStatus = 'DISCONNECTED';
  let sqlError = null;
  let sqlCounts = { pipeline: 0, opportunities: 0, users: 0 };

  try {
    const p = await azureSql.getPool();
    if (p) {
      sqlStatus = 'CONNECTED';
      const [pipe, opp, usr] = await Promise.all([
        p.request().query('SELECT COUNT(*) AS c FROM PipelineDeals'),
        p.request().query('SELECT COUNT(*) AS c FROM OpportunityDeals'),
        p.request().query('SELECT COUNT(*) AS c FROM Users')
      ]);
      sqlCounts.pipeline = pipe.recordset[0].c;
      sqlCounts.opportunities = opp.recordset[0].c;
      sqlCounts.users = usr.recordset[0].c;
    }
  } catch (err) {
    sqlStatus = 'ERROR';
    sqlError = err.message;
  }

  res.json({
    status: 'HEALTHY',
    service: 'Noventiq Pipeline Tracker App',
    runtime: process.version,
    activeUser: req.currentUser ? req.currentUser.email : 'None',
    activeRole: req.currentUser ? req.currentUser.role : 'None',
    azureSql: {
      configured: isSqlConfigured,
      status: sqlStatus,
      counts: sqlCounts,
      error: sqlError
    },
    inMemoryCounts: {
      pipeline: db.getAllPipelineDeals().length,
      opportunities: db.getAllOpportunities().length
    },
    timestamp: new Date().toISOString()
  });
});

// 2. Authentication (Returns authenticated SSO persona or rejection status)
app.get('/api/auth/me', (req, res) => {
  if (req.isRejected || !req.currentUser) {
    return res.status(403).json({
      authorized: false,
      error: 'Access Denied',
      email: req.rejectedEmail || 'User',
      message: 'Your Noventiq account is not authorized to access the Pipeline & Opportunity Tracker. Please contact the Super Administrator (Sarwen Kumar Naidu) to request access.'
    });
  }
  res.json({ authorized: true, user: req.currentUser });
});

// Persona switch endpoint (Only active during automated unit tests)
app.post('/api/auth/switch-persona', (req, res) => {
  if (process.env.NODE_ENV !== 'test') {
    return res.status(403).json({ error: 'Role simulation is disabled in production. Access is governed by Entra ID SSO.' });
  }
  const { emailOrId } = req.body;
  const switched = db.switchUserPersona(emailOrId);
  if (!switched) return res.status(404).json({ error: 'User persona not found.' });
  res.json({ success: true, user: switched });
});

// Global API Authorization Guard: Block any unprovisioned users from accessing deals, opportunities, or settings
app.use('/api', (req, res, next) => {
  if (req.path === '/health' || req.path === '/auth/me') return next();
  if (req.isRejected || !req.currentUser) {
    return res.status(403).json({
      error: 'Access Denied: Your account is not authorized in User Management. Please contact the Super Administrator (Sarwen Kumar Naidu).'
    });
  }
  next();
});

// Mount Opportunity Deal Rooms & AI Copilot API
app.use('/api', dealRoomKit.router);

// 3. User Management APIs (Super Admin Only + Read-Only Directory)
app.get('/api/users/directory', (req, res) => {
  const dir = db.getUsers()
    .filter(u => u && u.isActive !== 0)
    .map(u => ({
      id: u.id,
      fullName: u.fullName,
      role: u.role,
      assignedTeam: u.assignedTeam || null,
      isActive: u.isActive
    }));
  res.json({ users: dir });
});

app.get('/api/users', (req, res) => {
  if (!db.canUserManageUsers(req.currentUser)) {
    return res.status(403).json({ error: 'Access Denied: Super Admin privileges required.' });
  }
  res.json({ users: db.getUsers() });
});

app.post('/api/users/import-csv', async (req, res) => {
  if (!db.canUserManageUsers(req.currentUser)) {
    return res.status(403).json({ error: 'Access Denied: Super Admin privileges required.' });
  }
  const result = db.bulkImportUsersFromCsvRows(req.body && req.body.rows, req.currentUser);
  if (result.error) {
    return res.status(result.code || 400).json({ error: result.error });
  }
  if (azureSql.isAzureSqlConfigured() && Array.isArray(result.users) && result.users.length > 0) {
    const sqlRes = await azureSql.syncUsersToSql(result.users);
    if (sqlRes && sqlRes.ok === false) {
      return res.status(500).json({ error: 'Users imported in memory, but failed to persist to Azure SQL: ' + sqlRes.error });
    }
  }
  res.json({ success: true, added: result.added, updated: result.updated, users: result.allUsers });
});

app.post('/api/users', async (req, res) => {
  if (!db.canUserManageUsers(req.currentUser)) {
    return res.status(403).json({ error: 'Access Denied: Super Admin privileges required.' });
  }
  try {
    const newUser = db.createUser(req.body, req.currentUser.email);
    if (azureSql.isAzureSqlConfigured()) {
      const sqlRes = await azureSql.syncUsersToSql([newUser]);
      if (sqlRes && sqlRes.ok === false) {
        return res.status(500).json({ error: 'User created in memory, but failed to persist to Azure SQL: ' + sqlRes.error });
      }
    }
    res.status(201).json({ success: true, user: newUser });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/users/:id', async (req, res) => {
  if (!db.canUserManageUsers(req.currentUser)) {
    return res.status(403).json({ error: 'Access Denied: Super Admin privileges required.' });
  }
  let updated;
  try {
    updated = db.updateUser(req.params.id, req.body, req.currentUser.email);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
  if (!updated) return res.status(404).json({ error: 'User not found.' });
  if (azureSql.isAzureSqlConfigured()) {
    const sqlRes = await azureSql.syncUsersToSql([updated]);
    if (sqlRes && sqlRes.ok === false) {
      return res.status(500).json({ error: 'User updated in memory, but failed to persist to Azure SQL: ' + sqlRes.error });
    }
  }
  res.json({ success: true, user: updated });
});

let initialSqlSyncDone = false;
let initialSqlSyncPromise = null;
async function ensureSqlSynced() {
  if (initialSqlSyncDone || !azureSql.isAzureSqlConfigured()) return;
  if (!initialSqlSyncPromise) {
    initialSqlSyncPromise = (async () => {
      try {
        const sqlData = await azureSql.loadDataFromSql();
        if (sqlData) {
          db.syncFromSqlData(sqlData);
          initialSqlSyncDone = true;
          console.log('[Azure SQL] Startup synchronization successfully completed.');
        } else {
          initialSqlSyncPromise = null;
        }
      } catch (err) {
        console.warn('[Azure SQL] Startup synchronization notice:', err.message);
        initialSqlSyncPromise = null;
      }
    })();
  }
  if (initialSqlSyncPromise) await initialSqlSyncPromise;
}

// 4. Pipeline Deals API with Scoped RBAC Visibility
app.get('/api/pipeline/deals', async (req, res) => {
  const showAll = req.query.view === 'all';
  await ensureSqlSynced();
  const deals = db.getPipelineDeals(req.currentUser, { all: showAll });
  res.json({ count: deals.length, data: deals, refreshMeta: db.getRefreshMeta() });
});

app.put('/api/pipeline/deals/:id', async (req, res) => {
  const result = db.updatePipelineDeal(req.params.id, req.body, req.currentUser);
  if (result.error) {
    return res.status(result.code || 400).json({ error: result.error });
  }
  if (result.sqlSyncPromise) {
    const sqlRes = await result.sqlSyncPromise;
    if (sqlRes && sqlRes.ok === false) {
      return res.status(503).json({ error: 'Failed to persist deal update to Azure SQL. Please try again. (' + (sqlRes.error || 'SQL unavailable') + ')' });
    }
  }
  const d = result.deal || {};
  dealRoomKit.logDealRoomActivity({
    entityId: d.oppId || d.id || req.params.id,
    accountName: d.customer || '',
    userEmail: req.currentUser?.email,
    userName: req.currentUser?.fullName,
    actionLabel: 'Pipeline Update',
    details: `Stage: ${d.stage || d.commitmentLevel || '-'} | Revenue: $${Number(d.revenue || 0).toLocaleString()} | Profit: $${Number(d.profit || 0).toLocaleString()} (${d.marginPct || 0}%)`
  }).catch(() => {});
  if (result.commitDowngradeEvent) {
    const ev = result.commitDowngradeEvent;
    dealRoomKit.logDealRoomActivity({
      entityId: d.oppId || d.id || req.params.id,
      accountName: d.customer || '',
      userEmail: req.currentUser?.email,
      userName: req.currentUser?.fullName,
      actionLabel: '⚠️ Commit Downgrade Alert',
      details: `${ev.field}: ${ev.from} -> ${ev.to} (via ${ev.source})`
    }).catch(() => {});
  }
  res.json({ success: true, deal: result.deal });
});

// Clear Commit Downgrade Flag (Strictly Super Admin & Co-Admin Only)
app.post('/api/pipeline/deals/:id/clear-commit-flag', (req, res) => {
  const result = db.clearCommitDowngradeFlag(req.params.id, req.currentUser);
  if (result.error) {
    return res.status(result.code || 403).json({ error: result.error });
  }
  res.json({ success: true, deal: result.deal });
});

// Creatio CRM Sync Confirmation Endpoint (Single Deal)
app.post('/api/pipeline/deals/:id/creatio-sync', (req, res) => {
  const result = db.markDealCreatioSynced(req.params.id, req.currentUser);
  if (result.error) {
    return res.status(result.code || 400).json({ error: result.error });
  }
  res.json({ success: true, deal: result.deal });
});

// Creatio CRM Sync Confirmation Endpoint (Batch Deals)
app.post('/api/pipeline/deals/batch-creatio-sync', (req, res) => {
  const { ids } = req.body;
  if (!ids || !Array.isArray(ids)) {
    return res.status(400).json({ error: 'Array of deal IDs is required.' });
  }
  const result = db.markBatchCreatioSynced(ids, req.currentUser);
  res.json({ success: true, updatedCount: result.updatedCount });
});

// 5. Opportunity Deals API with Scoped RBAC Visibility
app.get('/api/opportunities', async (req, res) => {
  const showAll = req.query.view === 'all';
  await ensureSqlSynced();
  const opps = db.getOpportunities(req.currentUser, { all: showAll });
  res.json({ count: opps.length, data: opps });
});

app.put('/api/opportunities/:id', async (req, res) => {
  const result = db.updateOpportunity(req.params.id, req.body, req.currentUser);
  if (result.error) {
    return res.status(result.code || 400).json({ error: result.error });
  }
  if (result.sqlSyncPromise) {
    const sqlRes = await result.sqlSyncPromise;
    if (sqlRes && sqlRes.ok === false) {
      return res.status(503).json({ error: 'Failed to persist opportunity update to Azure SQL. Please try again. (' + (sqlRes.error || 'SQL unavailable') + ')' });
    }
  }
  const o = result.opp || {};
  dealRoomKit.logDealRoomActivity({
    entityId: o.oppId || o.id || req.params.id,
    accountName: o.customer || '',
    userEmail: req.currentUser?.email,
    userName: req.currentUser?.fullName,
    actionLabel: 'Opportunity Update',
    details: `Status: ${o.status || '-'} | Stage: ${o.stage || '-'} | Revenue: $${Number(o.revenue || 0).toLocaleString()}`
  }).catch(() => {});
  res.json({ success: true, opportunity: result.opp });
});

// Confirmation & Creatio Transition to Pipeline
app.post(['/api/opportunities/confirm', '/api/opportunities/:id/confirm', '/api/opportunities/:id/promote'], (req, res) => {
  try {
    const oppId = req.params.id || req.body.id || req.body.oppId;
    if (!oppId) {
      return res.status(400).json({ error: 'Opportunity ID is required for confirmation.' });
    }
    const result = db.promoteOpportunityToPipeline(oppId, req.body, req.currentUser);
    if (result.error) {
      return res.status(result.code || 400).json({ error: result.error });
    }
    res.json({ success: true, promoted: result });
  } catch (err) {
    console.error('Error confirming opportunity:', err);
    res.status(500).json({ error: 'Server error confirming opportunity: ' + err.message });
  }
});

// 6. Remarks Timeline API (Append new remark with author & timestamp)
app.post('/api/deals/:type/:id/remarks', (req, res) => {
  const { type, id } = req.params;
  const { text } = req.body;
  if (!text || !text.trim()) {
    return res.status(400).json({ error: 'Remark text cannot be empty.' });
  }
  const result = db.addDealRemark(type, id, text, req.currentUser);
  if (result.error) {
    return res.status(result.code || 400).json({ error: result.error });
  }
  res.json({ success: true, deal: result.deal, remarksHistory: result.remarksHistory });
});

// 6b. Download Official Opportunity Upload Template
app.get('/api/templates/opportunity-upload', (req, res) => {
  const filePath = path.join(__dirname, '../client/templates/Opportunity_Upload_Template.xlsx');
  if (fs.existsSync(filePath)) {
    res.download(filePath, 'Opportunity_Upload_Template.xlsx');
  } else {
    res.status(404).json({ error: 'Opportunity upload template not found.' });
  }
});

// 7. Opportunity Ingestion API (Phase 2 & Campaigns - Super Admin & Co-Admin Only)
app.post(['/api/ingest/opportunity', '/api/ingest/competitor'], async (req, res) => {
  if (!db.canUserIngestAndPromote(req.currentUser)) {
    return res.status(403).json({ error: 'Access Denied: Only Super Admin and Co-Admin can ingest opportunity renewal files.' });
  }

  const campaign = req.body.campaign || req.body.campaignName || 'General';
  const { records } = req.body;
  if (!records || !Array.isArray(records) || records.length === 0) {
    return res.status(400).json({ error: 'Invalid or empty spreadsheet records.' });
  }

  try {
    const result = await db.ingestOpportunityRecords(records, req.currentUser, { campaign, campaignName: campaign });
    res.json({
      success: true,
      importedCount: result.importedCount,
      updatedCount: result.updatedCount,
      batchId: result.batchId,
      campaignName: result.campaignName
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 8. Pipeline Ingestion & Smart Creatio Reconciliation API (Super Admin & Co-Admin Only)
app.post('/api/ingest/pipeline', async (req, res) => {
  if (!db.canUserIngestAndPromote(req.currentUser)) {
    return res.status(403).json({ error: 'Access Denied: Only Super Admin and Co-Admin can ingest pipeline files.' });
  }

  const { records, pruneMissing } = req.body;
  if (!records || !Array.isArray(records) || records.length === 0) {
    return res.status(400).json({ error: 'Invalid or empty spreadsheet records.' });
  }

  try {
    const result = db.ingestPipelineRecords(records, req.currentUser, { pruneMissing: Boolean(pruneMissing) });
    if (result && result.syncPromise) {
      const sqlRes = await result.syncPromise;
      if (sqlRes && sqlRes.ok === false) {
        return res.status(500).json({ error: 'Pipeline imported in memory, but failed to persist to Azure SQL: ' + sqlRes.error });
      }
    }
    if (Array.isArray(result.downgradedEvents) && result.downgradedEvents.length > 0) {
      result.downgradedEvents.forEach(({ deal, event }) => {
        dealRoomKit.logDealRoomActivity({
          entityId: deal.oppId || deal.id,
          accountName: deal.customer || '',
          userEmail: req.currentUser?.email,
          userName: req.currentUser?.fullName,
          actionLabel: '⚠️ Commit Downgrade Alert',
          details: `${event.field}: ${event.from} -> ${event.to} (via ${event.source})`
        }).catch(() => {});
      });
    }
    res.json({
      success: true,
      importedCount: result.importedCount,
      updatedCount: result.updatedCount,
      removedCount: result.removedCount || 0,
      commitDowngradeCount: Array.isArray(result.downgradedEvents) ? result.downgradedEvents.length : 0,
      refreshMeta: result.refreshMeta
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 9. Datastore Purge to Zero-State API (Super Admin & Co-Admin Only)
app.post(['/api/admin/purge-all', '/api/system/purge-all-data', '/api/admin/clean-all-data'], async (req, res) => {
  if (req.currentUser && req.currentUser.role === 'Viewer') {
    return res.status(403).json({ error: 'Access Denied: Read-Only Viewers cannot purge data.' });
  }
  const result = await db.purgeAllData(req.currentUser ? req.currentUser.email : 'admin@noventiq.com');
  if (result.error) {
    return res.status(result.code || 403).json({ error: result.error });
  }
  res.json({ success: true, message: 'All datastores purged to zero-state.', result });
});

// 9b. Purge ONLY Opportunity Tracker to Zero-State API (Super Admin & Co-Admin Only)
app.post(['/api/admin/purge-opportunity', '/api/opportunities/purge'], async (req, res) => {
  if (req.currentUser && req.currentUser.role === 'Viewer') {
    return res.status(403).json({ error: 'Access Denied: Read-Only Viewers cannot purge data.' });
  }
  const result = await db.purgeOpportunityData(req.currentUser ? req.currentUser : 'admin@noventiq.com');
  if (result.error) {
    return res.status(result.code || 403).json({ error: result.error });
  }
  res.json({ success: true, message: 'Opportunity tracker successfully purged to 0 records.', result });
});

// 9c. Purge ONLY Pipeline Tracker deals under campaign 'General' (Super Admin & Co-Admin Only)
app.post(['/api/admin/purge-pipeline-general', '/api/pipeline/purge-general'], async (req, res) => {
  if (req.currentUser && req.currentUser.role === 'Viewer') {
    return res.status(403).json({ error: 'Access Denied: Read-Only Viewers cannot purge data.' });
  }
  const result = await db.purgePipelineGeneralCampaign(req.currentUser ? req.currentUser : 'admin@noventiq.com');
  if (result.error) {
    return res.status(result.code || 403).json({ error: result.error });
  }
  res.json({ success: true, message: 'Pipeline deals with campaign General successfully purged.', result });
});

// 9d. Targeted Opportunity Campaign Purge (e.g. 'William List') (Super Admin & Co-Admin Only)
app.post(['/api/admin/purge-opportunity-campaign', '/api/opportunities/purge-campaign'], async (req, res) => {
  if (req.currentUser && req.currentUser.role === 'Viewer') {
    return res.status(403).json({ error: 'Access Denied: Read-Only Viewers cannot purge campaign data.' });
  }
  const campaignName = req.body.campaignName || req.body.campaign;
  if (!campaignName) {
    return res.status(400).json({ error: 'campaignName is required for targeted opportunity purge.' });
  }
  const result = await db.purgeOpportunityCampaign(campaignName, req.currentUser ? req.currentUser : 'admin@noventiq.com');
  if (result.error) {
    return res.status(result.code || 400).json({ error: result.error });
  }
  res.json({ success: true, message: `Opportunities under campaign '${campaignName}' successfully purged.`, result });
});

// 10. Forecast Targets & Actuals API (Super Admin & Co-Admin Configurable)
async function handleGetTargets(req, res) {
  await ensureSqlSynced();
  const targets = typeof db.getScopedTargets === 'function'
    ? db.getScopedTargets(req.currentUser)
    : db.getTargets();
  res.json({ success: true, targets });
}

async function handlePostTargets(req, res) {
  await ensureSqlSynced();
  if (req.currentUser && req.currentUser.role === 'Viewer') {
    return res.status(403).json({ error: 'Access Denied: Read-Only Viewers cannot modify forecast targets.' });
  }
  const result = db.updateTargets(req.body, req.currentUser);
  if (result.error) {
    return res.status(result.code || 400).json({ error: result.error });
  }
  if (azureSql.isAzureSqlConfigured() && typeof azureSql.saveSystemTargetsToSql === 'function') {
    const sqlSaved = await azureSql.saveSystemTargetsToSql(result.targets);
    if (!sqlSaved) {
      return res.status(500).json({ error: 'Targets updated in memory, but failed to persist to Azure SQL SystemSettings. Please retry.' });
    }
  }
  res.json(result);
}

app.get('/api/system/targets', handleGetTargets);
app.get('/api/targets', handleGetTargets);
app.post('/api/system/targets', handlePostTargets);
app.post('/api/targets', handlePostTargets);

app.post('/api/targets/upload-actuals', async (req, res) => {
  await ensureSqlSynced();
  if (req.currentUser && req.currentUser.role === 'Viewer') {
    return res.status(403).json({ error: 'Access Denied: Read-Only Viewers cannot import actuals.' });
  }
  const result = db.ingestActualsWorkbook(req.body && req.body.sheets, req.currentUser);
  if (result.error) {
    return res.status(result.code || 400).json({ error: result.error });
  }
  if (azureSql.isAzureSqlConfigured() && typeof azureSql.saveSystemTargetsToSql === 'function') {
    const sqlSaved = await azureSql.saveSystemTargetsToSql(result.targets);
    if (!sqlSaved) {
      return res.status(500).json({ error: 'Actuals imported in memory, but failed to persist to Azure SQL SystemSettings. Please retry.' });
    }
  }
  res.json(result);
});

// Synchronize all deals currently in memory/storage directly into Azure SQL Database
app.post('/api/admin/sync-to-sql', async (req, res) => {
  if (!db.canUserIngestAndPromote(req.currentUser)) {
    return res.status(403).json({ error: 'Access Denied: Only Super Admin and Co-Admin can trigger SQL sync.' });
  }
  try {
    const pipeline = db.getAllPipelineDeals();
    const opportunities = db.getAllOpportunities();
    const users = db.getUsers();

    if (azureSql.isAzureSqlConfigured()) {
      if (users.length > 0) await azureSql.syncUsersToSql(users);
      if (pipeline.length > 0) await azureSql.bulkSavePipelineDealsToSql(pipeline);
      if (opportunities.length > 0) await azureSql.bulkSaveOpportunityDealsToSql(opportunities);
      return res.json({
        success: true,
        message: 'Successfully pushed all records to Azure SQL Database.',
        counts: {
          pipeline: pipeline.length,
          opportunities: opportunities.length,
          users: users.length
        }
      });
    } else {
      return res.status(500).json({
        success: false,
        error: 'Azure SQL is not configured or connection pool is unavailable.'
      });
    }
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Pull and synchronize records directly from Azure SQL Database into local memory and persistent storage
app.all('/api/admin/sync-from-sql', async (req, res) => {
  if (req.method === 'POST' && req.currentUser && !db.canUserIngestAndPromote(req.currentUser)) {
    return res.status(403).json({ error: 'Access Denied: Only Super Admin and Co-Admin can trigger SQL sync.' });
  }
  try {
    if (!azureSql.isAzureSqlConfigured()) {
      return res.status(500).json({ success: false, error: 'Azure SQL is not configured.' });
    }
    const sqlData = await azureSql.loadDataFromSql();
    if (!sqlData) {
      return res.status(500).json({ success: false, error: 'Unable to query Azure SQL database.' });
    }
    const result = db.syncFromSqlData(sqlData);
    res.json({
      success: true,
      message: 'Successfully synchronized data from Azure SQL Database.',
      counts: {
        pipeline: result.pipelineCount,
        opportunities: result.opportunityCount,
        users: result.userCount
      }
    });
  } catch (err) {
    console.error('Error in sync-from-sql:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Recover historical remarks and status changes by replaying Azure SQL AuditLogs
app.all('/api/admin/recover-data', async (req, res) => {
  if (req.method === 'POST' && req.currentUser && !db.canUserIngestAndPromote(req.currentUser)) {
    return res.status(403).json({ error: 'Access Denied: Only Super Admin and Co-Admin can recover data.' });
  }
  try {
    if (!azureSql.isAzureSqlConfigured()) {
      return res.status(500).json({ success: false, error: 'Azure SQL is not configured.' });
    }
    // 1. First sync any deals in SQL tables
    const sqlData = await azureSql.loadDataFromSql();
    if (sqlData) db.syncFromSqlData(sqlData);

    // 2. Query and replay audit log entries to recover any modified remarks and statuses
    const auditLogs = await azureSql.recoverAuditLogUpdates();
    const { recoveredCount } = db.recoverFromAuditLogs(auditLogs);

    res.json({
      success: true,
      message: `Data recovery completed. Replayed audit entries and restored deals.`,
      recoveredCount,
      totalAuditEntries: auditLogs.length,
      currentCounts: {
        pipeline: db.getAllPipelineDeals().length,
        opportunities: db.getAllOpportunities().length
      }
    });
  } catch (err) {
    console.error('Error in recover-data:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Diagnostics endpoint to view datastore integrity
app.get('/api/admin/db-diagnostics', (req, res) => {
  const pipeline = db.getAllPipelineDeals();
  const opportunities = db.getAllOpportunities();
  const oppWithRemarks = opportunities.filter(o => (o.remarks && o.remarks.trim()) || (Array.isArray(o.remarksHistory) && o.remarksHistory.length > 0));
  const pipeWithRemarks = pipeline.filter(p => (p.remarks && p.remarks.trim()) || (Array.isArray(p.remarksHistory) && p.remarksHistory.length > 0));
  const oppNonOpen = opportunities.filter(o => o.status && o.status !== 'Open');

  res.json({
    timestamp: new Date().toISOString(),
    azureSqlConfigured: azureSql.isAzureSqlConfigured(),
    pipelineTotal: pipeline.length,
    pipelineWithRemarks: pipeWithRemarks.length,
    opportunitiesTotal: opportunities.length,
    opportunitiesWithRemarks: oppWithRemarks.length,
    opportunitiesNonOpenStatus: oppNonOpen.length,
    userCount: db.getUsers().length
  });
});

// Fallback route for client with anti-caching headers so browsers immediately see new deployments
app.get('*', (req, res) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  res.sendFile(path.join(__dirname, '../client/index.html'));
});

if (process.env.NODE_ENV !== 'test') {
  dealRoomKit.startDealRoomSchedulers();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Noventiq Server] Running on http://0.0.0.0:${PORT} (Node ${process.version})`);
  });
}

module.exports = app;
