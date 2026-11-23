const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');

function seedManagementReport() {
  const filePath = path.join(__dirname, '../Management report (2).xlsx');
  if (!fs.existsSync(filePath)) {
    console.error('Management report (2).xlsx not found.');
    return;
  }

  const wb = XLSX.readFile(filePath);
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1 });

  let headerRowIdx = 2;
  for (let r = 0; r < Math.min(10, rows.length); r++) {
    if (rows[r] && rows[r].includes('Opportunity ID')) {
      headerRowIdx = r;
      break;
    }
  }

  const headers = rows[headerRowIdx];
  const colIndexMap = {};
  headers.forEach((h, idx) => {
    if (h) colIndexMap[String(h).trim()] = idx;
  });

  function getCol(row, colName) {
    const idx = colIndexMap[colName];
    return idx !== undefined ? row[idx] : undefined;
  }

  function formatExcelDate(v) {
    if (v === undefined || v === null || v === '') return '';
    if (typeof v === 'number') {
      const d = new Date(Math.round((v - 25569) * 86400 * 1000));
      return d.toISOString().split('T')[0];
    }
    const str = String(v).trim();
    const d = new Date(str);
    if (!isNaN(d.getTime())) {
      return d.toISOString().split('T')[0];
    }
    return str;
  }

  function normalizeTeam(rawTeam, am) {
    const t = String(rawTeam || '').trim().toLowerCase();
    if (t.includes('eddie')) return 'Eddie';
    if (t.includes('lily')) return 'Lily';
    if (t.includes('edwin')) return 'Edwin';
    if (am) {
      const a = String(am).toLowerCase();
      if (a.includes('effa') || a.includes('sharul') || a.includes('eddie') || a.includes('ameer') || a.includes('shukri') || a.includes('amirul')) return 'Eddie';
      if (a.includes('lily') || a.includes('syafiq') || a.includes('yvonne') || a.includes('aqilah') || a.includes('shum')) return 'Lily';
      if (a.includes('edwin') || a.includes('isabel') || a.includes('zulia') || a.includes('ryugi') || a.includes('wong') || a.includes('wailun') || a.includes('will')) return 'Edwin';
    }
    return 'Others';
  }

  const parsedDeals = [];
  for (let r = headerRowIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.length === 0) continue;

    const oppId = String(getCol(row, 'Opportunity ID') || '').trim();
    const customer = String(getCol(row, 'Customer (Account)') || '').trim();
    if (!oppId && !customer) continue;

    const rowGuid = String(getCol(row, 'Id') || '').trim();
    const lineId = String(getCol(row, 'Line ID') || '').trim();
    const id = oppId || (lineId ? `APAC-${lineId}` : ('APAC-' + (30000 + r)));
    const status = String(getCol(row, 'Status') || 'Open').trim();
    const am = String(getCol(row, 'Opportunity owner') || '').trim();
    const rawTeam = getCol(row, 'Sales Team');
    const team = normalizeTeam(rawTeam, am);
    const oppName = String(getCol(row, 'Opportunity name') || '').trim();
    const campaign = String(getCol(row, 'Campaign') || '').trim();
    const estInvDate = formatExcelDate(getCol(row, 'Est. Inv. Date'));
    const invoiceAmount = parseFloat(getCol(row, 'Invoice amount, $')) || 0;
    const profit = parseFloat(getCol(row, 'Profit, $')) || 0;
    const marginPct = invoiceAmount > 0 ? parseFloat(((profit / invoiceAmount) * 100).toFixed(2)) : 0;
    const commitmentLevel = String(getCol(row, 'Commitment Level') || 'Uncommitted').trim();
    const solutionFamily = String(getCol(row, 'Solution Family') || 'Software & Cloud').trim();
    const solutionSales = String(getCol(row, 'Solution Sales') || '').trim();

    const details = {
      accountId: String(getCol(row, 'Account ID') || '').trim(),
      createdOn: formatExcelDate(getCol(row, 'Created on')),
      solutionGroup: String(getCol(row, 'Solution Group') || '').trim(),
      mainLineItem: String(getCol(row, 'Main Line Item') || '').trim()
    };

    const rawAttributes = {};
    headers.forEach((h, idx) => {
      if (h) rawAttributes[h] = row[idx] !== undefined ? row[idx] : null;
    });

    parsedDeals.push({
      id,
      oppId: oppId || id,
      rowGuid,
      lineId,
      status,
      team,
      am,
      customer,
      oppName,
      campaign,
      estInvDate,
      shipDate: estInvDate,
      invoiceAmount,
      revenue: invoiceAmount,
      cost: invoiceAmount > profit ? invoiceAmount - profit : 0,
      profit,
      marginPct,
      commitmentLevel,
      stage: commitmentLevel,
      solutionFamily,
      lob: solutionFamily,
      manufacturer: String(getCol(row, 'Manufacturer') || 'Microsoft').trim(),
      solutionSales,
      ss: solutionSales,
      mainLineItem: details.mainLineItem,
      quarter: '',
      isNewCustomer: 'Existing', // Default to Existing, editable to New Logo
      customerType: 'Existing',
      remarks: '',
      remarksHistory: [],
      needsCreatioSync: false,
      creatioDiff: [],
      creatioSyncedBy: null,
      creatioSyncedAt: null,
      details,
      rawAttributes,
      createdAt: details.createdOn ? new Date(details.createdOn).toISOString() : new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });
  }

  const storePath = path.join(__dirname, '../database/pipeline_store.json');
  let store = {};
  if (fs.existsSync(storePath)) {
    store = JSON.parse(fs.readFileSync(storePath, 'utf8'));
  }

  store.pipeline = parsedDeals;
  store.opportunities = []; // Retiring Opportunity Tracker
  fs.writeFileSync(storePath, JSON.stringify(store, null, 2), 'utf8');
  console.log(`Successfully seeded ${parsedDeals.length} pipeline deals into ${storePath}`);
}

seedManagementReport();
