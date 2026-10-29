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

async function getPool() {
  if (process.env.NODE_ENV === 'test' && !process.env.TEST_ENABLE_AZURE_SQL) return null;
  if (pool && isConnected) return pool;
  if (!connectionString) return null;

  try {
    pool = await sql.connect(connectionString);
    isConnected = true;
    console.log('[Azure SQL] Successfully connected to Azure SQL Database.');
    await initSchema(pool);
    return pool;
  } catch (err) {
    console.warn('[Azure SQL] Connection could not be established:', err.message);
    isConnected = false;
    pool = null;
    return null;
  }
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
        createdAt DATETIME2 DEFAULT SYSUTCDATETIME(),
        updatedAt DATETIME2 DEFAULT SYSUTCDATETIME()
      );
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

      IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('OpportunityDeals') AND name = 'campaign')
        ALTER TABLE OpportunityDeals ADD campaign NVARCHAR(100);
      IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('OpportunityDeals') AND name = 'mainLineItem')
        ALTER TABLE OpportunityDeals ADD mainLineItem NVARCHAR(255);
      IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('OpportunityDeals') AND name = 'creatioId')
        ALTER TABLE OpportunityDeals ADD creatioId NVARCHAR(50);
      IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('OpportunityDeals') AND name = 'remarksHistory')
        ALTER TABLE OpportunityDeals ADD remarksHistory NVARCHAR(MAX);
    `);

    console.log('[Azure SQL] Database schema verified and initialized.');
  } catch (err) {
    console.error('[Azure SQL] Schema initialization error:', err.message);
  }
}

async function loadDataFromSql() {
  const p = await getPool();
  if (!p) return null;
  try {
    const [pipeRes, oppRes, userRes] = await Promise.all([
      p.request().query('SELECT * FROM PipelineDeals ORDER BY updatedAt DESC'),
      p.request().query('SELECT * FROM OpportunityDeals ORDER BY updatedAt DESC'),
      p.request().query('SELECT * FROM Users ORDER BY createdAt ASC')
    ]);
    return {
      pipeline: pipeRes.recordset || [],
      pipelineDeals: pipeRes.recordset || [],
      opportunities: oppRes.recordset || [],
      opportunityDeals: oppRes.recordset || [],
      users: userRes.recordset || []
    };
  } catch (err) {
    console.error('[Azure SQL] Failed to query tables:', err.message);
    return { pipeline: [], pipelineDeals: [], opportunities: [], opportunityDeals: [], users: [] };
  }
}

async function bulkSavePipelineDealsToSql(deals) {
  const p = await getPool();
  if (!p || !deals || deals.length === 0) return;

  try {
    const CHUNK_SIZE = 50;
    for (let i = 0; i < deals.length; i += CHUNK_SIZE) {
      const chunk = deals.slice(i, i + CHUNK_SIZE);
      await Promise.all(chunk.map(d => {
        const dealId = String(d.id || d.ID || d.displayId || ('APAC-' + Math.floor(100000 + Math.random() * 900000))).trim();
        const remarksHistStr = typeof d.remarksHistory === 'string' ? d.remarksHistory : JSON.stringify(d.remarksHistory || []);
        return p.request()
          .input('id', sql.NVarChar(50), dealId)
          .input('status', sql.NVarChar(50), d.status || 'Won')
          .input('shipDate', sql.NVarChar(50), d.shipDate || '')
          .input('am', sql.NVarChar(255), d.am || '')
          .input('ss', sql.NVarChar(255), d.ss || '')
          .input('team', sql.NVarChar(50), d.team || '')
          .input('customer', sql.NVarChar(255), d.customer || '')
          .input('oppName', sql.NVarChar(500), d.oppName || '')
          .input('stage', sql.NVarChar(100), d.stage || '')
          .input('solutionFamily', sql.NVarChar(100), d.solutionFamily || '')
          .input('quarter', sql.NVarChar(50), d.quarter || '')
          .input('revenue', sql.Float, d.revenue || 0)
          .input('cost', sql.Float, d.cost || 0)
          .input('profit', sql.Float, d.profit || 0)
          .input('marginPct', sql.Float, d.marginPct || 0)
          .input('remarks', sql.NVarChar(sql.MAX), d.remarks || '')
          .input('promotedFromOppId', sql.NVarChar(50), d.promotedFromOppId || null)
          .input('campaign', sql.NVarChar(100), d.campaign || '')
          .input('manufacturer', sql.NVarChar(100), d.manufacturer || '')
          .input('lob', sql.NVarChar(100), d.lob || '')
          .input('mainLineItem', sql.NVarChar(255), d.mainLineItem || '')
          .input('remarksHistory', sql.NVarChar(sql.MAX), remarksHistStr)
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
                         remarksHistory=@remarksHistory, updatedAt=SYSUTCDATETIME()
            WHEN NOT MATCHED THEN
              INSERT (id, status, shipDate, am, ss, team, customer, oppName, stage, solutionFamily, quarter, revenue, cost, profit, marginPct, remarks, promotedFromOppId, campaign, manufacturer, lob, mainLineItem, remarksHistory, updatedAt)
              VALUES (@id, @status, @shipDate, @am, @ss, @team, @customer, @oppName, @stage, @solutionFamily, @quarter, @revenue, @cost, @profit, @marginPct, @remarks, @promotedFromOppId, @campaign, @manufacturer, @lob, @mainLineItem, @remarksHistory, SYSUTCDATETIME());
          `);
      }));
    }
    console.log(`[Azure SQL] Successfully synchronized ${deals.length} pipeline deals.`);
  } catch (err) {
    console.error('[Azure SQL] Error bulk saving pipeline deals:', err.message);
  }
}

async function bulkSaveOpportunityDealsToSql(opps) {
  const p = await getPool();
  if (!p || !opps || opps.length === 0) return;

  try {
    const CHUNK_SIZE = 50;
    for (let i = 0; i < opps.length; i += CHUNK_SIZE) {
      const chunk = opps.slice(i, i + CHUNK_SIZE);
      await Promise.all(chunk.map(o => {
        const oppId = String(o.id || o.ID || ('OPP-' + Math.floor(100000 + Math.random() * 900000))).trim();
        const remarksHistStr = typeof o.remarksHistory === 'string' ? o.remarksHistory : JSON.stringify(o.remarksHistory || []);
        return p.request()
          .input('id', sql.NVarChar(50), oppId)
          .input('fiscalQuarter', sql.NVarChar(50), o.fiscalQuarter || '')
          .input('oppName', sql.NVarChar(500), o.oppName || '')
          .input('subsidiary', sql.NVarChar(100), o.subsidiary || '')
          .input('endDate', sql.NVarChar(50), o.endDate || '')
          .input('shipDate', sql.NVarChar(50), o.shipDate || '')
          .input('isMpl', sql.NVarChar(50), o.isMpl || '')
          .input('distributor', sql.NVarChar(100), o.distributor || '')
          .input('reseller', sql.NVarChar(100), o.reseller || '')
          .input('customer', sql.NVarChar(255), o.customer || '')
          .input('tenantName', sql.NVarChar(255), o.tenantName || '')
          .input('am', sql.NVarChar(255), o.am || '')
          .input('revSumDivision', sql.NVarChar(255), o.revSumDivision || '')
          .input('segment', sql.NVarChar(100), o.segment || '')
          .input('billingType', sql.NVarChar(100), o.billingType || '')
          .input('dealTranche', sql.NVarChar(50), o.dealTranche || '')
          .input('revenue', sql.Decimal(18, 2), o.revenue || 0)
          .input('profit', sql.Decimal(18, 2), o.profit || 0)
          .input('marginPct', sql.Decimal(5, 2), o.marginPct || 0)
          .input('seats', sql.NVarChar(50), String(o.seats !== undefined && o.seats !== null ? o.seats : ''))
          .input('copilotEligible', sql.NVarChar(50), o.copilotEligible || '')
          .input('stage', sql.NVarChar(100), o.stage || 'Open')
          .input('status', sql.NVarChar(50), o.status || 'Open')
          .input('isPromoted', sql.Bit, o.isPromoted ? 1 : 0)
          .input('importBatchId', sql.NVarChar(50), o.importBatchId || '')
          .input('remarks', sql.NVarChar(sql.MAX), o.remarks || '')
          .input('campaign', sql.NVarChar(100), o.campaign || '')
          .input('mainLineItem', sql.NVarChar(255), o.mainLineItem || o.revSumDivision || '')
          .input('creatioId', sql.NVarChar(50), o.creatioId || '')
          .input('remarksHistory', sql.NVarChar(sql.MAX), remarksHistStr)
          .query(`
            MERGE OpportunityDeals AS target
            USING (SELECT @id AS id) AS source
            ON (target.id = source.id)
            WHEN MATCHED THEN
              UPDATE SET fiscalQuarter=@fiscalQuarter, oppName=@oppName, subsidiary=@subsidiary,
                         endDate=@endDate, shipDate=@shipDate, isMpl=@isMpl, distributor=@distributor,
                         reseller=@reseller, customer=@customer, tenantName=@tenantName, am=@am,
                         revSumDivision=@revSumDivision, segment=@segment, billingType=@billingType,
                         dealTranche=@dealTranche, revenue=@revenue, profit=@profit, marginPct=@marginPct,
                         seats=@seats, copilotEligible=@copilotEligible, stage=@stage, status=@status,
                         isPromoted=@isPromoted, remarks=@remarks,
                         campaign=@campaign, mainLineItem=@mainLineItem, creatioId=@creatioId,
                         remarksHistory=@remarksHistory, updatedAt=SYSUTCDATETIME()
            WHEN NOT MATCHED THEN
              INSERT (id, fiscalQuarter, oppName, subsidiary, endDate, shipDate, isMpl, distributor, reseller, customer, tenantName, am, revSumDivision, segment, billingType, dealTranche, revenue, profit, marginPct, seats, copilotEligible, stage, status, isPromoted, importBatchId, remarks, campaign, mainLineItem, creatioId, remarksHistory, createdAt, updatedAt)
              VALUES (@id, @fiscalQuarter, @oppName, @subsidiary, @endDate, @shipDate, @isMpl, @distributor, @reseller, @customer, @tenantName, @am, @revSumDivision, @segment, @billingType, @dealTranche, @revenue, @profit, @marginPct, @seats, @copilotEligible, @stage, @status, @isPromoted, @importBatchId, @remarks, @campaign, @mainLineItem, @creatioId, @remarksHistory, SYSUTCDATETIME(), SYSUTCDATETIME());
          `);
      }));
    }
    console.log(`[Azure SQL] Successfully synchronized ${opps.length} opportunity deals.`);
  } catch (err) {
    console.error('[Azure SQL] Error bulk saving opportunity deals:', err.message);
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
  if (!p || !userList || userList.length === 0) return;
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
          USING (SELECT @id AS id, @email AS email, @fullName AS fullName, @role AS role, @assignedTeam AS assignedTeam, @isActive AS isActive) AS src
          ON target.id = src.id
          WHEN MATCHED THEN
            UPDATE SET target.email = src.email, target.fullName = src.fullName, target.role = src.role, target.assignedTeam = src.assignedTeam, target.isActive = src.isActive
          WHEN NOT MATCHED THEN
            INSERT (id, email, fullName, role, assignedTeam, isActive, createdAt)
            VALUES (src.id, src.email, src.fullName, src.role, src.assignedTeam, src.isActive, SYSUTCDATETIME());
        `);
    }
  } catch (err) {
    console.error('[Azure SQL] Error syncing users:', err.message);
  }
}

module.exports = {
  isAzureSqlConfigured: () => {
    if (process.env.NODE_ENV === 'test' && !process.env.TEST_ENABLE_AZURE_SQL) return false;
    return Boolean(connectionString);
  },
  getPool,
  closePool,
  initSchema,
  loadDataFromSql,
  bulkSavePipelineDealsToSql,
  bulkSaveOpportunityDealsToSql,
  syncUsersToSql,
  resetUsersInSql,
  purgeAllDataFromSql
};
