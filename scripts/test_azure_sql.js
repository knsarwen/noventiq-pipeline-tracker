/**
 * Azure SQL Connection & Table Schema Verification Script
 * Noventiq Malaysia Pipeline Tracker App
 */
const path = require('path');
const fs = require('fs');

const envPath = path.join(__dirname, '../.env');
if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  try { process.loadEnvFile(envPath); } catch (e) {}
}

const sql = require('mssql');

const connStr = process.env.AZURE_SQL_CONNECTIONSTRING;

if (!connStr || connStr.includes('<YOUR_PASSWORD>')) {
  console.log('\n❌ [Azure SQL] Connection string missing or contains placeholder password.');
  console.log('   Please ensure .env contains a valid AZURE_SQL_CONNECTIONSTRING.\n');
  process.exit(1);
}

async function verifyAzureSql() {
  console.log('\n======================================================');
  console.log('  Noventiq Azure SQL Staging Database Connection Test');
  console.log('======================================================');
  console.log('Target Server: sql-noventiq-pipeline-staging.database.windows.net');
  console.log('Target DB:     sqldb-noventiq-pipeline-staging');
  console.log('Connecting...');

  try {
    const pool = await sql.connect(connStr);
    console.log('✅ Connected successfully to Azure SQL Database!\n');

    console.log('Verifying & Initializing Tables...');
    const azureSql = require('../src/server/config/azureSql');
    await azureSql.initSchema(pool);

    const tablesRes = await pool.request().query(`
      SELECT TABLE_NAME 
      FROM INFORMATION_SCHEMA.TABLES 
      WHERE TABLE_TYPE = 'BASE TABLE'
    `);

    console.log('\nActive Tables in Azure SQL Database:');
    tablesRes.recordset.forEach(r => console.log('  - ' + r.TABLE_NAME));

    await pool.close();
    console.log('\n🎉 Azure SQL Database is fully verified, synchronized, and operational!\n');
  } catch (err) {
    console.error('\n❌ Connection Failed:');
    console.error('   ' + err.message);
    if (err.message.includes('Firewall') || err.message.includes('Cannot open server') || err.message.includes('Client with IP address')) {
      console.log('\n👉 FIREWALL NOTICE: Your client IP address needs to be whitelisted.');
      console.log('   In Azure Portal -> sql-noventiq-pipeline-staging -> Security -> Networking:');
      console.log('   Click "+ Add your client IPv4 address" and click Save.\n');
    }
  }
}

verifyAzureSql();
