const sql = require('mssql');
const { calculateMarginPercentage, calculateGrossProfit } = require('../services/financialService');

const connectionString = process.env.AZURE_SQL_CONNECTIONSTRING || process.env.SQLAZURECONNSTR_AZURE_SQL_CONNECTIONSTRING;

let pool = null;
let isConnected = false;

async function getPool() {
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

    console.log('[Azure SQL] Database schema verified and initialized.');
  } catch (err) {
    console.error('[Azure SQL] Schema initialization error:', err.message);
  }
}

module.exports = {
  isAzureSqlConfigured: () => Boolean(connectionString),
  getPool,
  initSchema
};
