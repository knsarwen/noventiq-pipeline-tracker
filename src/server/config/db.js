const fs = require('fs');
const path = require('path');
const { calculateMarginPercentage, calculateGrossProfit } = require('../services/financialService');
const azureSql = require('./azureSql');

const DB_FILE = path.join(__dirname, '../../../database/pipeline_store.json');
const SEED_FILE = path.join(__dirname, '../../../database/seeds/data_bundle.js');

let pipelineDeals = [];
let opportunityDeals = [];
let auditLogs = [];
let users = [];
let activeUserEmail = 'admin@noventiq.com'; // Default to Super Admin in local dev mode

const DEFAULT_USERS = [
  { id: 'usr-001', email: 'admin@noventiq.com', fullName: 'Super Administrator', role: 'SuperAdmin', assignedTeam: null, isActive: 1 },
  { id: 'usr-002', email: 'coadmin@noventiq.com', fullName: 'Co-Administrator', role: 'CoAdmin', assignedTeam: null, isActive: 1 },
  { id: 'usr-003', email: 'gm@noventiq.com', fullName: 'General Manager / Management', role: 'Management', assignedTeam: null, isActive: 1 },
  { id: 'usr-004', email: 'eddie@noventiq.com', fullName: 'Eddie Team Leader', role: 'TeamLeader', assignedTeam: 'Eddie', isActive: 1 },
  { id: 'usr-005', email: 'lily@noventiq.com', fullName: 'Lily Team Leader', role: 'TeamLeader', assignedTeam: 'Lily', isActive: 1 },
  { id: 'usr-006', email: 'edwin@noventiq.com', fullName: 'Edwin Team Leader', role: 'TeamLeader', assignedTeam: 'Edwin', isActive: 1 },
  { id: 'usr-007', email: 'syafiq@noventiq.com', fullName: 'Muhammad Syafiq Mahadzir', role: 'AccountManager', assignedTeam: 'Eddie', isActive: 1 },
  { id: 'usr-008', email: 'viewer@noventiq.com', fullName: 'Regional Executive Viewer', role: 'Viewer', assignedTeam: null, isActive: 1 }
];

function normalizeTeams(arr) {
  // Strict file integrity: Do not auto-assign or seed empty fields
  arr.forEach(i => {
    if (i.team === undefined || i.team === null || i.team === 0 || i.team === '0') {
      i.team = '';
    }
  });
}

function loadData() {
  if (fs.existsSync(DB_FILE)) {
    try {
      const data = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      pipelineDeals = data.pipeline || [];
      opportunityDeals = data.opportunities || [];
      auditLogs = data.auditLogs || [];
      users = data.users && data.users.length > 0 ? data.users : [...DEFAULT_USERS];
      activeUserEmail = data.activeUserEmail || 'admin@noventiq.com';

      // Ensure all 8 default personas exist in store
      DEFAULT_USERS.forEach(def => {
        const found = users.find(u => u.email.toLowerCase() === def.email.toLowerCase());
        if (!found) {
          users.push({ ...def });
        } else {
          // Sync canonical role name if needed
          if (def.email === 'admin@noventiq.com') found.role = 'SuperAdmin';
        }
      });

      if (pipelineDeals.length > 0) {
        console.log(`[DB] Loaded ${pipelineDeals.length} pipeline deals, ${opportunityDeals.length} opportunities, and ${users.length} users.`);
        return;
      }
    } catch (e) {
      console.error('[DB] Error loading store, falling back to seed file:', e.message);
    }
  }

  // Pre-seed from seed file
  users = [...DEFAULT_USERS];
  if (fs.existsSync(SEED_FILE)) {
    try {
      const code = fs.readFileSync(SEED_FILE, 'utf8');
      const window = {};
      eval(code);
      if (window.AppBundle) {
        pipelineDeals = window.AppBundle.rawOpportunityData || [];
        opportunityDeals = window.AppBundle.pipelineInitialData || [];
        normalizeTeams(pipelineDeals);
        normalizeTeams(opportunityDeals);
        saveData();
        console.log(`[DB] Seeded ${pipelineDeals.length} pipeline deals, ${opportunityDeals.length} opportunities, and ${users.length} users.`);
      }
    } catch (err) {
      console.error('[DB] Failed to parse seed file:', err.message);
    }
  }
  // If no store or seed file exists (e.g. CI runner or clean deployment), initialize sample pilot deals
  if (pipelineDeals.length === 0) {
    pipelineDeals = [
      { id: 'APAC-1001', status: 'Committed', shipDate: '2026-11-15', am: 'Muhammad Syafiq Mahadzir', ss: 'Nurul Huda', team: 'Eddie', customer: 'Petronas Digital', oppName: 'M365 E5 Security Suite', stage: 'Committed', solutionFamily: 'Cybersecurity', quarter: 'Q3', revenue: 120000, cost: 95000, profit: 25000, marginPct: 20.8, remarks: 'Confirmed deal with customer lead.' },
      { id: 'APAC-1002', status: 'Committed', shipDate: '2026-12-01', am: 'Muhammad Syafiq Mahadzir', ss: 'Ahmad Faiz', team: 'Eddie', customer: 'Maybank Berhad', oppName: 'Azure Cloud Infrastructure Modernization', stage: 'Committed', solutionFamily: 'Azure Cloud', quarter: 'Q3', revenue: 250000, cost: 200000, profit: 50000, marginPct: 20.0, remarks: 'Contract awaiting final sign-off.' },
      { id: 'APAC-1003', status: 'Committed', shipDate: '2027-01-10', am: 'Farah Amira', ss: 'Nurul Huda', team: 'Lily', customer: 'CIMB Bank', oppName: 'Enterprise SQL Support Services', stage: 'Committed', solutionFamily: 'Infrastructure Support', quarter: 'Q4', revenue: 180000, cost: 144000, profit: 36000, marginPct: 20.0, remarks: 'Multi-year renewal confirmed.' },
      { id: 'APAC-1004', status: 'At Risk', shipDate: '2027-02-15', am: 'Farah Amira', ss: 'Ahmad Faiz', team: 'Lily', customer: 'Tenaga Nasional Berhad', oppName: 'Disaster Recovery Cloud Backup', stage: 'At Risk', solutionFamily: 'Business Continuity', quarter: 'Q4', revenue: 95000, cost: 76000, profit: 19000, marginPct: 20.0, remarks: 'Evaluating competitor pricing.' },
      { id: 'APAC-1005', status: 'Upside', shipDate: '2027-03-01', am: 'Azlan Shah', ss: 'Siti Sarah', team: 'Edwin', customer: 'Axiata Digital', oppName: 'Modern Workplace Collaboration Hub', stage: 'Upside', solutionFamily: 'Digital Workplace', quarter: 'Q4', revenue: 150000, cost: 120000, profit: 30000, marginPct: 20.0, remarks: 'In technical validation stage.' }
    ];
    opportunityDeals = [];
    normalizeTeams(pipelineDeals);
    saveData();
    console.log('[DB] Initialized sample pilot pipeline deals for clean deployment / CI.');
  }

}

function saveData() {
  if (process.env.NODE_ENV === 'test' || process.argv.some(arg => String(arg).includes('test'))) {
    // Keep test mutations strictly in-memory to prevent polluting persistent store
    return;
  }
  try {
    const dir = path.dirname(DB_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(DB_FILE, JSON.stringify({
      pipeline: pipelineDeals,
      opportunities: opportunityDeals,
      users,
      activeUserEmail,
      auditLogs
    }, null, 2), 'utf8');
  } catch (err) {
    console.error('[DB] Error saving store:', err.message);
  }
}

// Initial load
loadData();

// ============================================================================
// RBAC PERMISSION EVALUATION HELPERS
// ============================================================================

function isSuperAdmin(user) {
  if (!user || user.isActive === 0) return false;
  return user.role === 'SuperAdmin' || user.role === 'Admin';
}

function canUserManageUsers(user) {
  return isSuperAdmin(user);
}

function canUserIngestAndPromote(user) {
  if (!user || user.isActive === 0) return false;
  return isSuperAdmin(user) || user.role === 'CoAdmin';
}

/**
 * Deal editing permission:
 * - SuperAdmin, CoAdmin, Management: Can edit all deals across all teams.
 * - TeamLeader: Can edit own team deals. Can add remarks for ANY deal.
 * - AccountManager: Can edit deals assigned to them. Can add remarks for ANY deal.
 * - Viewer: Strictly Read-Only (all inputs locked 🔒).
 */
function canUserEditDeal(user, deal, field) {
  if (!user || user.isActive === 0) return false;
  if (user.role === 'Viewer') return false; // Executive Viewer is strictly Read-Only

  // SuperAdmin, CoAdmin, Management can edit all deals and remarks across all teams
  if (user.role === 'SuperAdmin' || user.role === 'Admin' || user.role === 'CoAdmin' || user.role === 'Management') {
    return true;
  }

  // Team Leader: Can ONLY edit and add remarks for their own team deals
  if (user.role === 'TeamLeader') {
    return (deal.team || '').toLowerCase() === (user.assignedTeam || '').toLowerCase();
  }

  // Account Manager: Can ONLY edit and add remarks for deals assigned to them
  if (user.role === 'AccountManager') {
    return (deal.am || '').toLowerCase() === (user.fullName || '').toLowerCase();
  }

  return false;
}

module.exports = {
  // Permission checks
  isSuperAdmin,
  canUserManageUsers,
  canUserIngestAndPromote,
  canUserEditDeal,

  // --- USER MANAGEMENT (Super Admin Only) ---
  getUsers: () => users,
  getUserByEmail: (email) => users.find(u => u.email.toLowerCase() === (email || '').toLowerCase()),
  getUserById: (id) => users.find(u => u.id === id),
  getCurrentUser: () => {
    let u = users.find(u => u.email.toLowerCase() === activeUserEmail.toLowerCase());
    if (!u) u = users[0];
    return u;
  },
  switchUserPersona: (emailOrId) => {
    const u = users.find(u => u.email.toLowerCase() === emailOrId.toLowerCase() || u.id === emailOrId);
    if (!u) return null;
    activeUserEmail = u.email;
    saveData();
    return u;
  },
  createUser: (userData, actorEmail = 'admin@noventiq.com') => {
    const existing = users.find(u => u.email.toLowerCase() === (userData.email || '').toLowerCase());
    if (existing) throw new Error('A user with this corporate email already exists.');

    const newUser = {
      id: 'usr-' + Date.now().toString().slice(-6),
      email: userData.email.trim().toLowerCase(),
      fullName: userData.fullName.trim(),
      role: userData.role || 'Viewer',
      assignedTeam: userData.assignedTeam || null,
      isActive: 1,
      createdAt: new Date().toISOString()
    };

    users.push(newUser);
    auditLogs.push({
      auditId: Date.now(),
      entityType: 'User',
      entityId: newUser.id,
      action: 'CREATE',
      newValues: newUser,
      changedBy: actorEmail,
      timestamp: new Date().toISOString()
    });

    saveData();
    return newUser;
  },
  updateUser: (id, updates, actorEmail = 'admin@noventiq.com') => {
    const u = users.find(u => u.id === id);
    if (!u) return null;

    const oldValues = { ...u };
    if (updates.fullName) u.fullName = updates.fullName.trim();
    if (updates.role) u.role = updates.role;
    if (updates.assignedTeam !== undefined) u.assignedTeam = updates.assignedTeam;
    if (updates.isActive !== undefined) u.isActive = updates.isActive ? 1 : 0;
    u.updatedAt = new Date().toISOString();

    auditLogs.push({
      auditId: Date.now(),
      entityType: 'User',
      entityId: id,
      action: 'UPDATE',
      oldValues,
      newValues: u,
      changedBy: actorEmail,
      timestamp: new Date().toISOString()
    });

    saveData();
    return u;
  },

  // --- PIPELINE DEALS ---
  getAllPipelineDeals: () => pipelineDeals,
  getPipelineDeals: (currentUser, options = {}) => {
    if (options.all || !currentUser) return pipelineDeals;
    if (currentUser.role === 'TeamLeader') {
      const team = (currentUser.assignedTeam || '').toLowerCase();
      return pipelineDeals.filter(d => (d.team || '').toLowerCase() === team);
    }
    if (currentUser.role === 'AccountManager') {
      const am = (currentUser.fullName || '').toLowerCase();
      return pipelineDeals.filter(d => (d.am || '').toLowerCase() === am);
    }
    return pipelineDeals;
  },
  updatePipelineDeal: (id, updates, currentUser) => {
    const deal = pipelineDeals.find(d => d.id === id);
    if (!deal) return { error: 'Deal not found', code: 404 };

    // Determine if update contains non-remarks fields
    const updatedKeys = Object.keys(updates);
    const isOnlyRemarks = updatedKeys.length > 0 && updatedKeys.every(k => k === 'remarks' || k === 'comment' || k === 'notes');

    if (isOnlyRemarks) {
      if (!canUserEditDeal(currentUser, deal, 'remarks')) {
        return { error: 'Forbidden: Executive Viewers cannot edit remarks.', code: 403 };
      }
    } else {
      if (!canUserEditDeal(currentUser, deal, updatedKeys[0])) {
        return { error: `Forbidden: Role '${currentUser.role}' is not authorized to edit this deal.`, code: 403 };
      }
    }

    const oldValues = { ...deal };
    Object.assign(deal, updates);

    // Auto-recalculate profit/margin if financial fields changed
    if (updates.revenue !== undefined || updates.cost !== undefined) {
      const rev = parseFloat(deal.revenue) || 0;
      const cst = parseFloat(deal.cost) || 0;
      deal.profit = calculateGrossProfit(rev, cst);
      deal.marginPct = calculateMarginPercentage(deal.profit, rev);
    }

    auditLogs.push({
      auditId: Date.now(),
      entityType: 'PipelineDeal',
      entityId: id,
      action: 'UPDATE',
      oldValues,
      newValues: deal,
      changedBy: currentUser.email,
      timestamp: new Date().toISOString()
    });

    saveData();
    return { deal };
  },

  // --- OPPORTUNITY DEALS ---
  getAllOpportunities: () => opportunityDeals,
  getOpportunities: (currentUser, options = {}) => {
    if (options.all || !currentUser) return opportunityDeals;
    if (currentUser.role === 'TeamLeader') {
      const team = (currentUser.assignedTeam || '').toLowerCase();
      return opportunityDeals.filter(d => (d.team || '').toLowerCase() === team);
    }
    if (currentUser.role === 'AccountManager') {
      const am = (currentUser.fullName || '').toLowerCase();
      return opportunityDeals.filter(d => (d.am || '').toLowerCase() === am);
    }
    return opportunityDeals;
  },
  updateOpportunity: (id, updates, currentUser) => {
    const opp = opportunityDeals.find(o => o.id === id);
    if (!opp) return { error: 'Opportunity not found', code: 404 };

    const updatedKeys = Object.keys(updates);
    const isOnlyRemarks = updatedKeys.length > 0 && updatedKeys.every(k => k === 'remarks' || k === 'comment' || k === 'notes');

    if (isOnlyRemarks) {
      if (!canUserEditDeal(currentUser, opp, 'remarks')) {
        return { error: 'Forbidden: Executive Viewers cannot edit remarks.', code: 403 };
      }
    } else {
      if (!canUserEditDeal(currentUser, opp, updatedKeys[0])) {
        return { error: `Forbidden: Role '${currentUser.role}' is not authorized to edit this opportunity.`, code: 403 };
      }
    }

    const oldValues = { ...opp };
    Object.assign(opp, updates);

    if (updates.revenue !== undefined || updates.cost !== undefined) {
      const rev = parseFloat(opp.revenue) || 0;
      const cst = parseFloat(opp.cost) || 0;
      opp.profit = calculateGrossProfit(rev, cst);
      opp.marginPct = calculateMarginPercentage(opp.profit, rev);
    }

    auditLogs.push({
      auditId: Date.now(),
      entityType: 'Opportunity',
      entityId: id,
      action: 'UPDATE',
      oldValues,
      newValues: opp,
      changedBy: currentUser.email,
      timestamp: new Date().toISOString()
    });

    saveData();
    return { opp };
  },

  // --- PHASE 2: COMPETITOR INGESTION ENGINE ---
  ingestOpportunityRecords: (records, actor) => {
    return module.exports.ingestCompetitorRecords(records, actor);
  },
  ingestCompetitorRecords: (records, actor) => {
    if (!canUserIngestAndPromote(actor)) {
      throw new Error('Access Denied: Only Super Admin and Co-Admin can ingest competitor files.');
    }

    function formatBillingAbbrev(bt) {
      if (!bt) return '';
      return String(bt).trim()
        .replace(/1YR\s*/gi, '')
        .replace(/3YR\s*/gi, '')
        .replace(/Annual Term/gi, 'AT')
        .replace(/Annual Billing/gi, 'AB')
        .replace(/Monthly Billing/gi, 'MB')
        .replace(/Monthly Term/gi, 'MT')
        .trim();
    }

    function calcShipDate(dateVal) {
      if (!dateVal) return '';
      if (typeof dateVal === 'number' || (!isNaN(dateVal) && String(dateVal).trim().length >= 4 && !String(dateVal).includes('-') && !String(dateVal).includes('/'))) {
        const num = parseFloat(dateVal);
        if (num > 20000 && num < 70000) {
          const d = new Date(Math.round((num - 25569) * 86400 * 1000));
          d.setFullYear(d.getFullYear() + 1);
          return d.toISOString().split('T')[0];
        }
      }
      const str = String(dateVal).trim();
      const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (isoMatch) {
        const y = parseInt(isoMatch[1], 10) + 1;
        return `${y}-${isoMatch[2]}-${isoMatch[3]}`;
      }
      const cleanStr = str.replace(/'/g, '20');
      const parsed = new Date(cleanStr);
      if (!isNaN(parsed.getTime())) {
        parsed.setFullYear(parsed.getFullYear() + 1);
        const yr = parsed.getFullYear();
        const mo = String(parsed.getMonth() + 1).padStart(2, '0');
        const dy = String(parsed.getDate()).padStart(2, '0');
        return `${yr}-${mo}-${dy}`;
      }
      return str;
    }

    function buildOppName(fq, bt, rsd, cust) {
      const q = fq ? String(fq).trim() : '';
      const b = formatBillingAbbrev(bt);
      const r = rsd ? String(rsd).trim() : '';
      const parts = [];
      if (q) parts.push(q);
      if (b) parts.push(b);
      if (r) parts.push(r);
      else if (cust) parts.push(String(cust).trim());
      return parts.join(' - ');
    }

    let importedCount = 0;
    const batchId = 'batch-' + Date.now().toString().slice(-6);

    records.forEach(rec => {
      const customer = String(rec.Customer || rec.CustomerName || rec['Customer Name'] || rec.TenantName || '').trim();
      const rev = parseFloat(rec.Revenue || rec.revenue || 0) || 0;
      const fq = String(rec.FiscalQuarter || rec['Fiscal Quarter'] || rec.fiscalQuarter || '').trim();
      const billing = String(rec['Billing Type'] || rec.billingType || '').trim();
      const revSumDiv = String(rec.RevSumDivision || rec['Rev Sum Division'] || rec.revSumDivision || '').trim();
      const origEndDate = String(rec.EndDate || rec['End Date'] || rec.endDate || '').trim();
      const shipDate = rec.shipDate || calcShipDate(origEndDate);
      const oppName = rec.oppName || buildOppName(fq, billing, revSumDiv, customer);

      const newOpp = {
        id: rec.id || ('OPP-COMP-' + (opportunityDeals.length + importedCount + 100)),
        fiscalQuarter: fq,
        oppName: oppName,
        subsidiary: String(rec.Subsidiary || rec.subsidiary || '').trim(),
        endDate: origEndDate,
        shipDate: shipDate,
        isMpl: String(rec['Is MPL'] || rec.isMpl || '').trim(),
        distributor: String(rec.Distributor || rec.distributor || '').trim(),
        reseller: String(rec.Reseller || rec.reseller || '').trim(),
        customer: customer,
        tenantName: String(rec.TenantName || rec['Tenant Name'] || rec.tenantName || '').trim(),
        am: String(rec.AM || rec.Owner || rec.am || '').trim(),
        revSumDivision: revSumDiv,
        segment: String(rec.Segment || rec.segment || '').trim(),
        billingType: billing,
        dealTranche: String(rec['Deal $ Tranche'] || rec.dealTranche || '').trim(),
        revenue: rev,
        profit: 0,
        marginPct: 0,
        seats: rec.Seats !== undefined ? rec.Seats : (rec.seats !== undefined ? rec.seats : ''),
        copilotEligible: String(rec['Copilot Eligible'] || rec.copilotEligible || '').trim(),
        stage: rec.stage || 'Open',
        status: rec.status || 'Open',
        isPromoted: false,
        importBatchId: batchId,
        createdAt: new Date().toISOString()
      };

      opportunityDeals.unshift(newOpp);
      importedCount++;
    });

    saveData();
    return { success: true, importedCount, batchId };
  },

  // --- PIPELINE INGESTION ENGINE ---
  ingestPipelineRecords: (records, actor) => {
    if (!canUserIngestAndPromote(actor)) {
      throw new Error('Access Denied: Only Super Admin and Co-Admin can ingest pipeline files.');
    }

    let importedCount = 0;
    let updatedCount = 0;
    const idMap = new Map();
    pipelineDeals.forEach(d => idMap.set(d.id, d));

    records.forEach(rec => {
      const id = String(rec.ID || rec.id || ('APAC-' + (pipelineDeals.length + importedCount + 1000))).trim();
      const rev = parseFloat(rec.Revenue || rec.revenue || 0) || 0;
      const cost = parseFloat(rec.Cost || rec.cost || (rev > 0 ? rev - (parseFloat(rec.Profit || rec.profit || 0)) : 0)) || 0;
      const profit = parseFloat(rec.Profit || rec.profit || 0) || 0;
      const marginPct = rev > 0 ? parseFloat(((profit / rev) * 100).toFixed(1)) : 0.0;

      const deal = {
        id,
        status: rec.Status || rec.status || 'Won',
        shipDate: rec.ShipDate || rec['Ship Date'] || rec.shipDate || '',
        am: String(rec.AM || rec.am || rec.Owner || '').trim(),
        team: rec.Team || rec.team || '',
        ss: String(rec.SS || rec['Solution Sales'] || rec.ss || '').trim(),
        customer: String(rec.Customer || rec['Customer Name'] || rec.customer || '').trim(),
        oppName: String(rec['Opportunity name'] || rec['Opportunity Name'] || rec.oppName || '').trim(),
        stage: rec.Stage || rec.stage || '',
        solutionFamily: rec.SolutionFamily || rec['Solution Family'] || rec.LOB || rec.solutionFamily || '',
        quarter: rec.Quarter || rec.quarter || '',
        revenue: rev,
        cost,
        profit,
        marginPct,
        remarks: rec.Remarks || rec.remarks || '',
        updatedAt: new Date().toISOString()
      };

      if (idMap.has(id)) {
        Object.assign(idMap.get(id), deal);
        updatedCount++;
      } else {
        idMap.set(id, deal);
        pipelineDeals.unshift(deal);
        importedCount++;
      }
    });

    normalizeTeams(pipelineDeals);
    saveData();
    return { success: true, importedCount, updatedCount };
  },

  // --- PROMOTE OPPORTUNITY TO PIPELINE ---
  promoteOpportunityToPipeline: (oppId, actor) => {
    if (!canUserIngestAndPromote(actor)) {
      return { error: 'Access Denied: Only Super Admin and Co-Admin can promote opportunities.', code: 403 };
    }

    const opp = opportunityDeals.find(o => o.id === oppId);
    if (!opp) return { error: 'Opportunity not found', code: 404 };
    if (opp.isPromoted) return { error: 'Opportunity is already promoted', code: 400 };

    opp.isPromoted = true;
    opp.stage = 'Confirmed';
    opp.status = 'Won';

    const newDealId = 'APAC-' + (pipelineDeals.length + 35000);
    const rev = parseFloat(opp.revenue) || 0;
    const cust = opp.customer || opp.tenantName || 'Opportunity Customer';
    const oppTitle = opp.oppName || ((opp.fiscalQuarter ? opp.fiscalQuarter + ' - ' : '') + cust + (opp.revSumDivision ? ' - ' + opp.revSumDivision : ''));

    const newDeal = {
      id: newDealId,
      status: 'Won',
      shipDate: opp.endDate || opp.shipDate || '',
      am: opp.am || '',
      team: opp.team || '',
      ss: opp.ss || '',
      customer: cust,
      oppName: oppTitle,
      stage: 'Committed',
      solutionFamily: opp.revSumDivision || opp.solutionFamily || 'Software & Cloud',
      quarter: opp.fiscalQuarter || opp.quarter || 'Q3',
      revenue: rev,
      cost: rev,
      profit: 0,
      marginPct: 0,
      remarks: opp.remarks || 'Promoted from Competitor Opportunity',
      promotedFromOppId: opp.id,
      createdAt: new Date().toISOString()
    };

    pipelineDeals.unshift(newDeal);
    saveData();
    return { success: true, deal: newDeal };
  }
};

// Background Azure SQL pool & schema bootstrap when environment variable is present
if (azureSql.isAzureSqlConfigured()) {
  azureSql.getPool()
    .then(p => {
      if (p) console.log('[DB] Azure SQL Database connection verified and schema synchronized.');
    })
    .catch(err => console.warn('[DB] Azure SQL connection notice:', err.message));
}
