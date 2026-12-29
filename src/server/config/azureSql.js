const fs = require('fs');
const path = require('path');

const envPath = path.join(__dirname, '../../../.env');
if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  try { process.loadEnvFile(envPath); } catch (e) {}
}

const sql = require('mssql');
const { calculateMarginPercentage, calculateGrossProfit } = require('../services/financialService');

const DEFAULT_STAGING_CONN_STR = 'Server=tcp:sql-noventiq-pipeline-staging.database.windows.net,1433;Initial Catalog=sqldb-noventiq-pipeline-staging;User ID=noventiqadmin;Password=123456Abcd???;Encrypt=True;TrustServerCertificate=False;Connection Timeout=60;';

const connectionString = process.env.AZURE_SQL_CONNECTIONSTRING ||
                         process.env.SQLAZURECONNSTR_AZURE_SQL_CONNECTIONSTRING ||
                         DEFAULT_STAGING_CONN_STR;

let pool = null;
let isConnected = false;

function isTestMode() {
  return process.env.NODE_ENV === 'test' || process.argv.some(arg => String(arg).includes('test'));
}

async function getPool() {
  if (isTestMode() && !process.env.TEST_ENABLE_AZURE_SQL) return null;
  if (pool && isConnected) return pool;

  const candidates = [
    { name: 'AZURE_SQL_CONNECTIONSTRING', val: process.env.AZURE_SQL_CONNECTIONSTRING },
    { name: 'SQLAZURECONNSTR_AZURE_SQL_CONNECTIONSTRING', val: process.env.SQLAZURECONNSTR_AZURE_SQL_CONNECTIONSTRING },
    { name: 'DEFAULT_STAGING_CONN_STR', val: DEFAULT_STAGING_CONN_STR }
  ].filter(c => !!c.val);

  for (const cand of candidates) {
    try {
      await sql.close().catch(() => {});
      const connStr = /request\s*timeout/i.test(cand.val)
        ? cand.val
        : `${cand.val.replace(/;+$/, '')};Request Timeout=60000;`;
      pool = await sql.connect(connStr);
      isConnected = true;
      console.log(`[Azure SQL] Successfully connected to Azure SQL Database via ${cand.name}.`);
      await initSchema(pool);
      return pool;
    } catch (err) {
      console.warn(`[Azure SQL] Connection could not be established via ${cand.name}:`, err.message);
    }
  }

  isConnected = false;
  pool = null;
  return null;
}

async function closePool() {
  if (pool) {
    try {
      await pool.close();
    } catch (e) {}
    pool = null;
    isConnected = false;
  }
}

async function initSchema(p) {
  try {
    // 1. Users Table
    await p.request().query(`
      IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='Users' and xtype='U')
      CREATE TABLE Users (
        id NVARCHAR(50) PRIMARY KEY,
        email NVARCHAR(255) NOT NULL UNIQUE,
        fullName NVARCHAR(255) NOT NULL,
        role NVARCHAR(50) NOT NULL,
        assignedTeam NVARCHAR(50),
        isActive INT NOT NULL DEFAULT 1,
        createdAt DATETIME2 DEFAULT SYSUTCDATETIME()
      );
    `);

    // 2. Pipeline Deals Table
    await p.request().query(`
      IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='PipelineDeals' and xtype='U')
      CREATE TABLE PipelineDeals (
        id NVARCHAR(50) PRIMARY KEY,
        status NVARCHAR(50),
        shipDate NVARCHAR(50),
        am NVARCHAR(255),
        ss NVARCHAR(255),
        team NVARCHAR(50),
        customer NVARCHAR(255),
        oppName NVARCHAR(500),
        stage NVARCHAR(100),
        solutionFamily NVARCHAR(100),
        quarter NVARCHAR(50),
        revenue FLOAT DEFAULT 0,
        cost FLOAT DEFAULT 0,
        profit FLOAT DEFAULT 0,
        marginPct FLOAT DEFAULT 0,
        remarks NVARCHAR(MAX),
        updatedAt DATETIME2 DEFAULT SYSUTCDATETIME()
      );
    `);

    // 3. Opportunity Deals Table (Competitor Renewal Pipeline)
    await p.request().query(`
      IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='OpportunityDeals' and xtype='U')
      CREATE TABLE OpportunityDeals (
        id NVARCHAR(50) PRIMARY KEY,
        fiscalQuarter NVARCHAR(50),
        oppName NVARCHAR(500),
        subsidiary NVARCHAR(100),
        endDate NVARCHAR(50),
        shipDate NVARCHAR(50),
        isMpl NVARCHAR(50),
        distributor NVARCHAR(100),
        reseller NVARCHAR(100),
        customer NVARCHAR(255),
        tenantName NVARCHAR(255),
        am NVARCHAR(255),
        revSumDivision NVARCHAR(255),
        segment NVARCHAR(100),
        billingType NVARCHAR(100),
        dealTranche NVARCHAR(50),
        revenue DECIMAL(18,2) DEFAULT 0.00,
        profit DECIMAL(18,2) DEFAULT 0.00,
        marginPct DECIMAL(5,2) DEFAULT 0.00,
        seats NVARCHAR(50),
        copilotEligible NVARCHAR(50),
        stage NVARCHAR(100) DEFAULT 'Open',
        status NVARCHAR(50) DEFAULT 'Open',
        isPromoted BIT DEFAULT 0,
        importBatchId NVARCHAR(50),
        remarks NVARCHAR(MAX),
        team NVARCHAR(50),
        createdAt DATETIME2 DEFAULT SYSUTCDATETIME(),
        updatedAt DATETIME2 DEFAULT SYSUTCDATETIME()
      );
      IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('OpportunityDeals') AND name = 'team')
      ALTER TABLE OpportunityDeals ADD team NVARCHAR(50);
    `);

    // 4. Audit Logs Table
    await p.request().query(`
      IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='AuditLogs' and xtype='U')
      CREATE TABLE AuditLogs (
        auditId BIGINT IDENTITY(1,1) PRIMARY KEY,
        entityType NVARCHAR(50),
        entityId NVARCHAR(50),
        action NVARCHAR(50),
        oldValues NVARCHAR(MAX),
        newValues NVARCHAR(MAX),
        changedBy NVARCHAR(255),
        timestamp DATETIME2 DEFAULT SYSUTCDATETIME()
      );
    `);

    // 5. Schema Migrations (Campaign, Creatio, Line Items & Remarks History)
    await p.request().query(`
      IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('PipelineDeals') AND name = 'campaign')
        ALTER TABLE PipelineDeals ADD campaign NVARCHAR(100);
      IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('PipelineDeals') AND name = 'manufacturer')
        ALTER TABLE PipelineDeals ADD manufacturer NVARCHAR(100);
      IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('PipelineDeals') AND name = 'lob')
        ALTER TABLE PipelineDeals ADD lob NVARCHAR(100);
      IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('PipelineDeals') AND name = 'mainLineItem')
        ALTER TABLE PipelineDeals ADD mainLineItem NVARCHAR(255);
      IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('PipelineDeals') AND name = 'promotedFromOppId')
        ALTER TABLE PipelineDeals ADD promotedFromOppId NVARCHAR(50);
      IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('PipelineDeals') AND name = 'remarksHistory')
        ALTER TABLE PipelineDeals ADD remarksHistory NVARCHAR(MAX);
      IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('PipelineDeals') AND name = 'oppId')
        ALTER TABLE PipelineDeals ADD oppId NVARCHAR(50);
      IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('PipelineDeals') AND name = 'rowGuid')
        ALTER TABLE PipelineDeals ADD rowGuid NVARCHAR(100);
      IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('PipelineDeals') AND name = 'lineId')
        ALTER TABLE PipelineDeals ADD lineId NVARCHAR(100);
      IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('PipelineDeals') AND name = 'paymentNature')
        ALTER TABLE PipelineDeals ADD paymentNature NVARCHAR(100);
      IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('PipelineDeals') AND name = 'createdOn')
        ALTER TABLE PipelineDeals ADD createdOn NVARCHAR(50);
      IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('PipelineDeals') AND name = 'needsCreatioSync')
        ALTER TABLE PipelineDeals ADD needsCreatioSync BIT DEFAULT 0;
      IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('PipelineDeals') AND name = 'creatioDiff')
        ALTER TABLE PipelineDeals ADD creatioDiff NVARCHAR(MAX);
      IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('PipelineDeals') AND name = 'commitDowngradeFlag')
        ALTER TABLE PipelineDeals ADD commitDowngradeFlag BIT DEFAULT 0;
      IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('PipelineDeals') AND name = 'commitDowngradeLog')
        ALTER TABLE PipelineDeals ADD commitDowngradeLog NVARCHAR(MAX);
      IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('PipelineDeals') AND name = 'rawAttributes')
        ALTER TABLE PipelineDeals ADD rawAttributes NVARCHAR(MAX);

      IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('OpportunityDeals') AND name = 'campaign')
        ALTER TABLE OpportunityDeals ADD campaign NVARCHAR(100);
      IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('OpportunityDeals') AND name = 'mainLineItem')
        ALTER TABLE OpportunityDeals ADD mainLineItem NVARCHAR(255);
      IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('OpportunityDeals') AND name = 'creatioId')
        ALTER TABLE OpportunityDeals ADD creatioId NVARCHAR(50);
      IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('OpportunityDeals') AND name = 'remarksHistory')
        ALTER TABLE OpportunityDeals ADD remarksHistory NVARCHAR(MAX);

      IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='SystemSettings' and xtype='U')
      CREATE TABLE SystemSettings (
        settingKey NVARCHAR(100) PRIMARY KEY,
        settingValue NVARCHAR(MAX) NOT NULL,
        updatedAt DATETIME2 DEFAULT SYSUTCDATETIME()
      );
    `);

    console.log('[Azure SQL] Database schema verified and initialized.');
  } catch (err) {
    console.error('[Azure SQL] Schema initialization error:', err.message);
  }
}

function normalizeDealRecord(row) {
  if (!row) return row;
  const d = { ...row };
  if (typeof d.remarksHistory === 'string') {
    try {
      d.remarksHistory = JSON.parse(d.remarksHistory);
    } catch (e) {
      d.remarksHistory = [];
    }
  }
  if (!Array.isArray(d.remarksHistory)) {
    d.remarksHistory = [];
  }
  if ((!d.remarks || !String(d.remarks).trim()) && d.remarksHistory.length > 0) {
    const last = d.remarksHistory[d.remarksHistory.length - 1];
    d.remarks = (last && last.text) ? last.text : '';
  }
  if (d.remarks && String(d.remarks).trim() && d.remarksHistory.length === 0) {
    d.remarksHistory = [{
      timestamp: d.updatedAt ? new Date(d.updatedAt).toISOString() : new Date().toISOString(),
      author: 'User',
      text: String(d.remarks).trim()
    }];
  }
  if (d.isPromoted !== undefined) {
    d.isPromoted = Boolean(d.isPromoted);
  }
  if (d.needsCreatioSync !== undefined) {
    d.needsCreatioSync = Boolean(d.needsCreatioSync);
  }
  if (typeof d.creatioDiff === 'string') {
    try { d.creatioDiff = JSON.parse(d.creatioDiff); } catch (_) { d.creatioDiff = []; }
  } else if (!Array.isArray(d.creatioDiff)) {
    d.creatioDiff = [];
  }
  if (d.commitDowngradeFlag !== undefined) {
    d.commitDowngradeFlag = Boolean(d.commitDowngradeFlag);
  }
  if (typeof d.commitDowngradeLog === 'string') {
    try { d.commitDowngradeLog = JSON.parse(d.commitDowngradeLog); } catch (_) { d.commitDowngradeLog = []; }
  } else if (!Array.isArray(d.commitDowngradeLog)) {
    d.commitDowngradeLog = [];
  }
  if (typeof d.rawAttributes === 'string') {
    try { d.rawAttributes = JSON.parse(d.rawAttributes); } catch (_) { d.rawAttributes = {}; }
  } else if (!d.rawAttributes || typeof d.rawAttributes !== 'object') {
    d.rawAttributes = {};
  }
  if (d.rawAttributes && d.rawAttributes.__sysMeta && typeof d.rawAttributes.__sysMeta === 'object') {
    const meta = d.rawAttributes.__sysMeta;
    if (meta.customerType !== undefined) d.customerType = meta.customerType;
    if (meta.isNewCustomer !== undefined) d.isNewCustomer = meta.isNewCustomer;
    if (meta.projectManager) {
      d.projectManager = meta.projectManager;
      d.pm = meta.projectManager;
    }
    if (meta.deferredFlag !== undefined) d.deferredFlag = Boolean(meta.deferredFlag);
    if (meta.deferredFromQuarter) d.deferredFromQuarter = meta.deferredFromQuarter;
    if (meta.deferredToQuarter) d.deferredToQuarter = meta.deferredToQuarter;
    if (meta.statusUpdatedAt) d.statusUpdatedAt = meta.statusUpdatedAt;
    if (meta.statusUpdatedBy) d.statusUpdatedBy = meta.statusUpdatedBy;
    delete d.rawAttributes.__sysMeta;
  }
  if (!d.createdOn && d.rawAttributes) {
    const rawC = d.rawAttributes['Created on'] || d.rawAttributes['Created On'] || d.rawAttributes['Created Date'];
    if (typeof rawC === 'number' && !isNaN(rawC)) {
      d.createdOn = new Date(Math.round((rawC - 25569) * 86400 * 1000)).toISOString().split('T')[0];
    } else if (rawC) {
      const parsed = new Date(String(rawC).trim());
      d.createdOn = !isNaN(parsed.getTime()) ? parsed.toISOString().split('T')[0] : String(rawC).trim().split('T')[0];
    }
  }
  return d;
}

async function loadDataFromSql() {
  const p = await getPool();
  if (!p) return null;
  try {
    const [pipeRes, oppRes, userRes, refreshRes, settingsRes] = await Promise.all([
      p.request().query('SELECT * FROM PipelineDeals ORDER BY updatedAt DESC'),
      p.request().query('SELECT * FROM OpportunityDeals ORDER BY updatedAt DESC'),
      p.request().query('SELECT * FROM Users ORDER BY createdAt ASC'),
      p.request().query("SELECT TOP 1 timestamp, changedBy FROM AuditLogs WHERE action='INGEST_PIPELINE' ORDER BY timestamp DESC").catch(() => ({ recordset: [] })),
      p.request().query("SELECT settingValue FROM SystemSettings WHERE settingKey='systemTargets'").catch(() => ({ recordset: [] }))
    ]);
    let savedSystemTargets = null;
    if (settingsRes && settingsRes.recordset && settingsRes.recordset[0] && settingsRes.recordset[0].settingValue) {
      try { savedSystemTargets = JSON.parse(settingsRes.recordset[0].settingValue); } catch (_) {}
    }
    const pipeList = (pipeRes.recordset || []).map(normalizeDealRecord);
    const oppList = (oppRes.recordset || []).map(normalizeDealRecord);
    const latestRefresh = refreshRes && refreshRes.recordset && refreshRes.recordset[0];
    const refreshMeta = latestRefresh && latestRefresh.timestamp
      ? {
          refreshedAt: new Date(latestRefresh.timestamp).toISOString(),
          refreshedBy: latestRefresh.changedBy || 'System',
          source: 'Report Upload (.xlsx)'
        }
      : null;
    return {
      pipeline: pipeList,
      pipelineDeals: pipeList,
      opportunities: oppList,
      opportunityDeals: oppList,
      users: userRes.recordset || [],
      refreshMeta,
      systemTargets: savedSystemTargets
    };
  } catch (err) {
    console.error('[Azure SQL] Failed to query tables:', err.message);
    return null;
  }
}

async function bulkSavePipelineDealsToSql(deals) {
  const p = await getPool();
  if (!p) return { ok: false, error: 'Azure SQL pool unavailable' };
  if (!deals || deals.length === 0) return { ok: true, count: 0 };

  try {
    const CHUNK_SIZE = 15;
    for (let i = 0; i < deals.length; i += CHUNK_SIZE) {
      const chunk = deals.slice(i, i + CHUNK_SIZE);
      await Promise.all(chunk.map(d => {
        const dealId = String(d.id || d.ID || d.displayId || ('APAC-' + Math.floor(100000 + Math.random() * 900000))).trim().slice(0, 50);
        const remarksHistStr = typeof d.remarksHistory === 'string' ? d.remarksHistory : JSON.stringify(d.remarksHistory || []);
        return p.request()
          .input('id', sql.NVarChar(50), dealId)
          .input('status', sql.NVarChar(50), String(d.status || 'Won').slice(0, 50))
          .input('shipDate', sql.NVarChar(50), String(d.shipDate || '').slice(0, 50))
          .input('am', sql.NVarChar(255), String(d.am || d.AM || '').slice(0, 255))
          .input('ss', sql.NVarChar(255), String(d.ss || d.SS || '').slice(0, 255))
          .input('team', sql.NVarChar(50), String(d.team || d.Team || '').slice(0, 50))
          .input('customer', sql.NVarChar(255), String(d.customer || d.Customer || '').slice(0, 255))
          .input('oppName', sql.NVarChar(500), String(d.oppName || '').slice(0, 500))
          .input('stage', sql.NVarChar(100), String(d.stage || '').slice(0, 100))
          .input('solutionFamily', sql.NVarChar(100), String(d.solutionFamily || '').slice(0, 100))
          .input('quarter', sql.NVarChar(50), String(d.quarter || '').slice(0, 50))
          .input('revenue', sql.Float, parseFloat(d.revenue || 0) || 0)
          .input('cost', sql.Float, parseFloat(d.cost || 0) || 0)
          .input('profit', sql.Float, parseFloat(d.profit || 0) || 0)
          .input('marginPct', sql.Float, parseFloat(d.marginPct || 0) || 0)
          .input('remarks', sql.NVarChar(sql.MAX), String(d.remarks || ''))
          .input('promotedFromOppId', sql.NVarChar(50), d.promotedFromOppId ? String(d.promotedFromOppId).slice(0, 50) : null)
          .input('campaign', sql.NVarChar(100), String(d.campaign || '').slice(0, 100))
          .input('manufacturer', sql.NVarChar(100), String(d.manufacturer || '').slice(0, 100))
          .input('lob', sql.NVarChar(100), String(d.lob || '').slice(0, 100))
          .input('mainLineItem', sql.NVarChar(255), String(d.mainLineItem || '').slice(0, 255))
          .input('remarksHistory', sql.NVarChar(sql.MAX), remarksHistStr)
          .input('oppId', sql.NVarChar(50), String(d.oppId || d.id || '').slice(0, 50))
          .input('rowGuid', sql.NVarChar(100), String(d.rowGuid || '').slice(0, 100))
          .input('lineId', sql.NVarChar(100), String(d.lineId || '').slice(0, 100))
          .input('paymentNature', sql.NVarChar(100), String(d.paymentNature || (d.rawAttributes && (d.rawAttributes['Payment nature'] || d.rawAttributes['Payment Nature'])) || '').slice(0, 100))
          .input('createdOn', sql.NVarChar(50), String(d.createdOn || (d.details && d.details.createdOn) || '').slice(0, 50))
          .input('needsCreatioSync', sql.Bit, d.needsCreatioSync ? 1 : 0)
          .input('creatioDiff', sql.NVarChar(sql.MAX), JSON.stringify(d.creatioDiff || []))
          .input('commitDowngradeFlag', sql.Bit, d.commitDowngradeFlag ? 1 : 0)
          .input('commitDowngradeLog', sql.NVarChar(sql.MAX), JSON.stringify(d.commitDowngradeLog || []))
          .input('rawAttributes', sql.NVarChar(sql.MAX), JSON.stringify({
            ...(d.rawAttributes || {}),
            __sysMeta: {
              customerType: d.customerType || (d.isNewCustomer === true ? 'New Logo' : (d.isNewCustomer || 'Existing')),
              isNewCustomer: d.isNewCustomer !== undefined ? d.isNewCustomer : (d.customerType || 'Existing'),
              projectManager: d.projectManager || d.pm || (d.details && d.details.projectManager) || '',
              deferredFlag: Boolean(d.deferredFlag),
              deferredFromQuarter: d.deferredFromQuarter || '',
              deferredToQuarter: d.deferredToQuarter || '',
              statusUpdatedAt: d.statusUpdatedAt || '',
              statusUpdatedBy: d.statusUpdatedBy || ''
            }
          }))
          .query(`
            MERGE PipelineDeals AS target
            USING (SELECT @id AS id) AS source
            ON (target.id = source.id)
            WHEN MATCHED THEN
              UPDATE SET status=@status, shipDate=@shipDate, am=@am, ss=@ss, team=@team,
                         customer=@customer, oppName=@oppName, stage=@stage, solutionFamily=@solutionFamily,
                         quarter=@quarter, revenue=@revenue, cost=@cost, profit=@profit, marginPct=@marginPct,
                         remarks=@remarks, promotedFromOppId=@promotedFromOppId,
                         campaign=@campaign, manufacturer=@manufacturer, lob=@lob, mainLineItem=@mainLineItem,
                         remarksHistory=@remarksHistory, oppId=@oppId, rowGuid=@rowGuid, lineId=@lineId,
                         paymentNature=@paymentNature, createdOn=@createdOn,
                         needsCreatioSync=@needsCreatioSync, creatioDiff=@creatioDiff, commitDowngradeFlag=@commitDowngradeFlag, commitDowngradeLog=@commitDowngradeLog, rawAttributes=@rawAttributes, updatedAt=SYSUTCDATETIME()
            WHEN NOT MATCHED THEN
              INSERT (id, status, shipDate, am, ss, team, customer, oppName, stage, solutionFamily, quarter, revenue, cost, profit, marginPct, remarks, promotedFromOppId, campaign, manufacturer, lob, mainLineItem, remarksHistory, oppId, rowGuid, lineId, paymentNature, createdOn, needsCreatioSync, creatioDiff, commitDowngradeFlag, commitDowngradeLog, rawAttributes, updatedAt)
              VALUES (@id, @status, @shipDate, @am, @ss, @team, @customer, @oppName, @stage, @solutionFamily, @quarter, @revenue, @cost, @profit, @marginPct, @remarks, @promotedFromOppId, @campaign, @manufacturer, @lob, @mainLineItem, @remarksHistory, @oppId, @rowGuid, @lineId, @paymentNature, @createdOn, @needsCreatioSync, @creatioDiff, @commitDowngradeFlag, @commitDowngradeLog, @rawAttributes, SYSUTCDATETIME());
          `)
          .catch(err => {
            console.warn('[Azure SQL] Skip invalid pipeline deal:', dealId, err.message);
            return null;
          });
      }));
    }
    console.log(`[Azure SQL] Successfully synchronized ${deals.length} pipeline deals.`);
    return { ok: true, count: deals.length };
  } catch (err) {
    console.error('[Azure SQL] Error bulk saving pipeline deals:', err.message);
    return { ok: false, error: err.message };
  }
}

async function bulkSaveOpportunityDealsToSql(opps) {
  const p = await getPool();
  if (!p || !opps || opps.length === 0) return;

  try {
    const CHUNK_SIZE = 15;
    for (let i = 0; i < opps.length; i += CHUNK_SIZE) {
      const chunk = opps.slice(i, i + CHUNK_SIZE);
      await Promise.all(chunk.map(o => {
        const oppId = String(o.id || o.ID || ('OPP-' + Math.floor(100000 + Math.random() * 900000))).trim().slice(0, 50);
        const safeMargin = Math.min(999.99, Math.max(-999.99, parseFloat(o.marginPct || 0) || 0));
        const safeRev = parseFloat(o.revenue || 0) || 0;
        const safeProfit = parseFloat(o.profit || 0) || 0;
        const remarksHistStr = typeof o.remarksHistory === 'string' ? o.remarksHistory : JSON.stringify(o.remarksHistory || []);
        return p.request()
          .input('id', sql.NVarChar(50), oppId)
          .input('fiscalQuarter', sql.NVarChar(50), String(o.fiscalQuarter || '').slice(0, 50))
          .input('oppName', sql.NVarChar(500), String(o.oppName || '').slice(0, 500))
          .input('subsidiary', sql.NVarChar(100), String(o.subsidiary || '').slice(0, 100))
          .input('endDate', sql.NVarChar(50), String(o.endDate || '').slice(0, 50))
          .input('shipDate', sql.NVarChar(50), String(o.shipDate || '').slice(0, 50))
          .input('isMpl', sql.NVarChar(50), String(o.isMpl || '').slice(0, 50))
          .input('distributor', sql.NVarChar(100), String(o.distributor || '').slice(0, 100))
          .input('reseller', sql.NVarChar(100), String(o.reseller || '').slice(0, 100))
          .input('customer', sql.NVarChar(255), String(o.customer || o.Customer || '').slice(0, 255))
          .input('tenantName', sql.NVarChar(255), String(o.tenantName || o.TenantName || '').slice(0, 255))
          .input('am', sql.NVarChar(255), String(o.am || o.AM || '').slice(0, 255))
          .input('revSumDivision', sql.NVarChar(255), String(o.revSumDivision || o.mainLineItem || '').slice(0, 255))
          .input('segment', sql.NVarChar(100), String(o.segment || '').slice(0, 100))
          .input('billingType', sql.NVarChar(100), String(o.billingType || '').slice(0, 100))
          .input('dealTranche', sql.NVarChar(50), String(o.dealTranche || '').slice(0, 50))
          .input('revenue', sql.Decimal(18, 2), safeRev)
          .input('profit', sql.Decimal(18, 2), safeProfit)
          .input('marginPct', sql.Decimal(5, 2), safeMargin)
          .input('seats', sql.NVarChar(50), String(o.seats !== undefined && o.seats !== null ? o.seats : '').slice(0, 50))
          .input('copilotEligible', sql.NVarChar(50), String(o.copilotEligible || '').slice(0, 50))
          .input('stage', sql.NVarChar(100), String(o.stage || 'Open').slice(0, 100))
          .input('status', sql.NVarChar(50), String(o.status || 'Open').slice(0, 50))
          .input('isPromoted', sql.Bit, o.isPromoted ? 1 : 0)
          .input('importBatchId', sql.NVarChar(50), String(o.importBatchId || '').slice(0, 50))
          .input('remarks', sql.NVarChar(sql.MAX), String(o.remarks || ''))
          .input('campaign', sql.NVarChar(100), String(o.campaign || '').slice(0, 100))
          .input('mainLineItem', sql.NVarChar(255), String(o.mainLineItem || o.revSumDivision || '').slice(0, 255))
          .input('team', sql.NVarChar(50), String(o.team || o.Team || '').slice(0, 50))
          .input('creatioId', sql.NVarChar(50), String(o.creatioId || '').slice(0, 50))
          .input('remarksHistory', sql.NVarChar(sql.MAX), remarksHistStr)
          .query(`
            MERGE OpportunityDeals AS target
            USING (SELECT @id AS id) AS source
            ON (target.id = source.id)
            WHEN MATCHED THEN
              UPDATE SET fiscalQuarter=@fiscalQuarter, oppName=@oppName, subsidiary=@subsidiary,
                         endDate=@endDate, shipDate=@shipDate, isMpl=@isMpl, distributor=@distributor,
                         reseller=@reseller, customer=@customer, tenantName=@tenantName, am=@am,
                         team=@team,
                         revSumDivision=@revSumDivision, segment=@segment, billingType=@billingType,
                         dealTranche=@dealTranche, revenue=@revenue, profit=@profit, marginPct=@marginPct,
                         seats=@seats, copilotEligible=@copilotEligible, stage=@stage, status=@status,
                         isPromoted=@isPromoted, remarks=@remarks,
                         campaign=@campaign, mainLineItem=@mainLineItem, creatioId=@creatioId,
                         remarksHistory=@remarksHistory, updatedAt=SYSUTCDATETIME()
            WHEN NOT MATCHED THEN
              INSERT (id, fiscalQuarter, oppName, subsidiary, endDate, shipDate, isMpl, distributor, reseller, customer, tenantName, am, team, revSumDivision, segment, billingType, dealTranche, revenue, profit, marginPct, seats, copilotEligible, stage, status, isPromoted, importBatchId, remarks, campaign, mainLineItem, creatioId, remarksHistory, createdAt, updatedAt)
              VALUES (@id, @fiscalQuarter, @oppName, @subsidiary, @endDate, @shipDate, @isMpl, @distributor, @reseller, @customer, @tenantName, @am, @team, @revSumDivision, @segment, @billingType, @dealTranche, @revenue, @profit, @marginPct, @seats, @copilotEligible, @stage, @status, @isPromoted, @importBatchId, @remarks, @campaign, @mainLineItem, @creatioId, @remarksHistory, SYSUTCDATETIME(), SYSUTCDATETIME());
          `)
          .catch(err => {
            console.warn('[Azure SQL] Skip invalid opp deal:', oppId, err.message);
            return null;
          });
      }));
    }
    console.log(`[Azure SQL] Successfully synchronized ${opps.length} opportunity deals.`);
  } catch (err) {
    console.error('[Azure SQL] Error bulk saving opportunity deals:', err.message);
  }
}

async function deletePipelineDealsByIdsFromSql(ids) {
  const p = await getPool();
  if (!p || !Array.isArray(ids) || ids.length === 0) return 0;
  let deleted = 0;
  try {
    const batchSize = 15;
    for (let i = 0; i < ids.length; i += batchSize) {
      const batch = ids.slice(i, i + batchSize);
      await Promise.all(batch.map(idVal =>
        p.request()
          .input('id', sql.NVarChar(50), String(idVal).slice(0, 50))
          .query('DELETE FROM PipelineDeals WHERE id = @id;')
          .then(r => { if (r.rowsAffected && r.rowsAffected[0]) deleted += r.rowsAffected[0]; })
          .catch(() => null)
      ));
    }
    console.log(`[Azure SQL] Pruned ${deleted} stale PipelineDeals not in latest report.`);
    return deleted;
  } catch (err) {
    console.error('[Azure SQL] Error pruning stale pipeline deals:', err.message);
    return deleted;
  }
}

async function purgePipelineGeneralCampaignFromSql() {
  const p = await getPool();
  if (!p) return 0;
  try {
    const res = await p.request().query(`
      DELETE FROM PipelineDeals
      WHERE LOWER(TRIM(ISNULL(campaign, 'General'))) = 'general';
    `);
    const count = res.rowsAffected ? res.rowsAffected[0] : 0;
    console.log(`[Azure SQL] Successfully purged ${count} Pipeline deals with campaign 'General'.`);
    return count;
  } catch (err) {
    console.error('[Azure SQL] Error purging General pipeline deals:', err.message);
    throw err;
  }
}

async function purgeOpportunityCampaignFromSql(campaignName) {
  const p = await getPool();
  if (!p || !campaignName) return 0;
  try {
    const res = await p.request()
      .input('campaign', sql.NVarChar(100), campaignName)
      .query(`
        DELETE FROM OpportunityDeals
        WHERE LOWER(LTRIM(RTRIM(campaign))) = LOWER(LTRIM(RTRIM(@campaign)));
      `);
    const count = res.rowsAffected ? res.rowsAffected[0] : 0;
    console.log(`[Azure SQL] Successfully purged ${count} Opportunity deals with campaign '${campaignName}'.`);
    return count;
  } catch (err) {
    console.error(`[Azure SQL] Error purging campaign '${campaignName}' opportunity deals:`, err.message);
    throw err;
  }
}

async function purgeOpportunityDataFromSql() {
  const p = await getPool();
  if (!p) return;
  try {
    await p.request().query('DELETE FROM OpportunityDeals;');
    console.log('[Azure SQL] Successfully purged OpportunityDeals.');
  } catch (err) {
    console.error('[Azure SQL] Error purging OpportunityDeals:', err.message);
    throw err;
  }
}

async function purgeAllDataFromSql() {
  const p = await getPool();
  if (!p) return;
  try {
    await p.request().query(`
      DELETE FROM PipelineDeals;
      DELETE FROM OpportunityDeals;
      DELETE FROM AuditLogs;
    `);
    console.log('[Azure SQL] Successfully purged PipelineDeals, OpportunityDeals, and AuditLogs.');
  } catch (err) {
    console.error('[Azure SQL] Error purging datastore:', err.message);
  }
}

async function resetUsersInSql(userList) {
  const p = await getPool();
  if (!p || !userList || userList.length === 0) return;
  try {
    await p.request().query('DELETE FROM Users;');
    for (const u of userList) {
      await p.request()
        .input('id', sql.NVarChar(50), u.id)
        .input('email', sql.NVarChar(255), u.email)
        .input('fullName', sql.NVarChar(255), u.fullName)
        .input('role', sql.NVarChar(50), u.role)
        .input('assignedTeam', sql.NVarChar(50), u.assignedTeam || null)
        .input('isActive', sql.Int, u.isActive !== undefined ? u.isActive : 1)
        .query(`
          INSERT INTO Users (id, email, fullName, role, assignedTeam, isActive, createdAt)
          VALUES (@id, @email, @fullName, @role, @assignedTeam, @isActive, SYSUTCDATETIME());
        `);
    }
    console.log(`[Azure SQL] Successfully reset Users table to ${userList.length} user(s).`);
  } catch (err) {
    console.error('[Azure SQL] Error resetting users:', err.message);
  }
}

async function syncUsersToSql(userList) {
  const p = await getPool();
  if (!p) return { ok: false, error: 'Azure SQL pool unavailable' };
  if (!userList || userList.length === 0) return { ok: true, count: 0 };
  try {
    for (const u of userList) {
      await p.request()
        .input('id', sql.NVarChar(50), u.id)
        .input('email', sql.NVarChar(255), u.email)
        .input('fullName', sql.NVarChar(255), u.fullName)
        .input('role', sql.NVarChar(50), u.role)
        .input('assignedTeam', sql.NVarChar(50), u.assignedTeam || null)
        .input('isActive', sql.Int, u.isActive !== undefined ? u.isActive : 1)
        .query(`
          MERGE Users AS target
          USING (SELECT @id AS id, LOWER(LTRIM(RTRIM(@email))) AS email, @fullName AS fullName, @role AS role, @assignedTeam AS assignedTeam, @isActive AS isActive) AS src
          ON (LOWER(LTRIM(RTRIM(target.email))) = src.email OR target.id = src.id)
          WHEN MATCHED THEN
            UPDATE SET target.email = src.email, target.fullName = src.fullName, target.role = src.role, target.assignedTeam = src.assignedTeam, target.isActive = src.isActive
          WHEN NOT MATCHED THEN
            INSERT (id, email, fullName, role, assignedTeam, isActive, createdAt)
            VALUES (src.id, src.email, src.fullName, src.role, src.assignedTeam, src.isActive, SYSUTCDATETIME());
        `);
    }
    return { ok: true, count: userList.length };
  } catch (err) {
    console.error('[Azure SQL] Error syncing users:', err.message);
    return { ok: false, error: err.message };
  }
}

async function recoverAuditLogUpdates() {
  const p = await getPool();
  if (!p) return [];
  try {
    const res = await p.request().query(`
      SELECT auditId, entityType, entityId, action, oldValues, newValues, changedBy, timestamp
      FROM AuditLogs
      ORDER BY auditId ASC
    `);
    const logs = res.recordset || [];
    return logs.map(l => {
      let parsedOld = null;
      let parsedNew = null;
      try { parsedOld = typeof l.oldValues === 'string' ? JSON.parse(l.oldValues) : l.oldValues; } catch (e) {}
      try { parsedNew = typeof l.newValues === 'string' ? JSON.parse(l.newValues) : l.newValues; } catch (e) {}
      return {
        auditId: l.auditId,
        entityType: l.entityType,
        entityId: l.entityId,
        action: l.action,
        oldValues: parsedOld,
        newValues: parsedNew,
        changedBy: l.changedBy,
        timestamp: l.timestamp
      };
    });
  } catch (err) {
    console.error('[Azure SQL] Failed to query AuditLogs for recovery:', err.message);
    return [];
  }
}

async function saveSystemTargetsToSql(targets) {
  const p = await getPool();
  if (!p || !targets) return false;
  try {
    const jsonVal = JSON.stringify(targets);
    await p.request()
      .input('settingKey', sql.NVarChar(100), 'systemTargets')
      .input('settingValue', sql.NVarChar(sql.MAX), jsonVal)
      .query(`
        MERGE SystemSettings AS target
        USING (SELECT @settingKey AS settingKey) AS source
        ON (target.settingKey = source.settingKey)
        WHEN MATCHED THEN
          UPDATE SET settingValue=@settingValue, updatedAt=SYSUTCDATETIME()
        WHEN NOT MATCHED THEN
          INSERT (settingKey, settingValue, updatedAt)
          VALUES (@settingKey, @settingValue, SYSUTCDATETIME());
      `);
    console.log('[Azure SQL] Synchronized systemTargets & Actuals to SystemSettings.');
    return true;
  } catch (err) {
    console.error('[Azure SQL] Error saving systemTargets:', err.message);
    return false;
  }
}

module.exports = {
  isAzureSqlConfigured: () => {
    if (isTestMode() && !process.env.TEST_ENABLE_AZURE_SQL) return false;
    return Boolean(connectionString);
  },
  getPool,
  closePool,
  initSchema,
  normalizeDealRecord,
  loadDataFromSql,
  bulkSavePipelineDealsToSql,
  bulkSaveOpportunityDealsToSql,
  syncUsersToSql,
  resetUsersInSql,
  purgeOpportunityDataFromSql,
  purgeOpportunityCampaignFromSql,
  deletePipelineDealsByIdsFromSql,
  purgePipelineGeneralCampaignFromSql,
  purgeAllDataFromSql,
  recoverAuditLogUpdates,
  saveSystemTargetsToSql
};
