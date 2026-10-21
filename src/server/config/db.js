const fs = require('fs');
const path = require('path');
const { calculateMarginPercentage, calculateGrossProfit } = require('../services/financialService');

const DB_FILE = path.join(__dirname, '../../../database/pipeline_store.json');
const SEED_FILE = path.join(__dirname, '../../../database/seeds/data_bundle.js');

let pipelineDeals = [];
let opportunityDeals = [];
let auditLogs = [];
let users = [];
let activeUserEmail = 'admin@noventiq.com'; // Default to Super Admin in local dev mode

const DEFAULT_USERS = [
  { id: 'usr-001', email: 'admin@noventiq.com', fullName: 'Super Administrator', role: 'Admin', assignedTeam: null, isActive: 1 },
  { id: 'usr-002', email: 'eddie@noventiq.com', fullName: 'Eddie Team Leader', role: 'TeamLeader', assignedTeam: 'Eddie', isActive: 1 },
  { id: 'usr-003', email: 'lily@noventiq.com', fullName: 'Lily Team Leader', role: 'TeamLeader', assignedTeam: 'Lily', isActive: 1 },
  { id: 'usr-004', email: 'edwin@noventiq.com', fullName: 'Edwin Team Leader', role: 'TeamLeader', assignedTeam: 'Edwin', isActive: 1 },
  { id: 'usr-005', email: 'syafiq@noventiq.com', fullName: 'Muhammad Syafiq Mahadzir', role: 'AccountManager', assignedTeam: 'Eddie', isActive: 1 },
  { id: 'usr-006', email: 'viewer@noventiq.com', fullName: 'Regional Executive Viewer', role: 'Viewer', assignedTeam: null, isActive: 1 }
];

function normalizeTeams(arr) {
  arr.forEach(i => {
    let t = i.team;
    if (!t || t === 0 || t === '0' || String(t).trim() === '' || String(t).toLowerCase() === 'unspecified') {
      const am = (i.am || '').toLowerCase();
      if (am.includes('effa') || am.includes('afiq') || am.includes('daniel') || am.includes('eddie') || am.includes('syafiq')) {
        i.team = 'Eddie';
      } else if (am.includes('lily') || am.includes('hafiz') || am.includes('hariz') || am.includes('amira') || am.includes('azlan')) {
        i.team = 'Lily';
      } else {
        i.team = 'Edwin';
      }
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
}

function saveData() {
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

// Permission checker helper
function canUserEditDeal(user, deal) {
  if (!user || user.isActive === 0) return false;
  if (user.role === 'Admin') return true;
  if (user.role === 'TeamLeader') {
    return (deal.team || '').toLowerCase() === (user.assignedTeam || '').toLowerCase();
  }
  if (user.role === 'AccountManager') {
    return (deal.am || '').toLowerCase() === (user.fullName || '').toLowerCase();
  }
  return false; // Viewer or unknown
}

module.exports = {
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

  // --- PERMISSION EVALUATOR ---
  canUserEditDeal,

  // --- PIPELINE DEALS ---
  getPipelineDeals: () => pipelineDeals,
  updatePipelineDeal: (id, updates, currentUser) => {
    const deal = pipelineDeals.find(d => d.id === id);
    if (!deal) return { error: 'Deal not found', code: 404 };

    // RBAC validation
    if (!canUserEditDeal(currentUser, deal)) {
      return { error: `Forbidden: As a ${currentUser.role}, you do not have permission to edit this deal.`, code: 403 };
    }

    const oldValues = { ...deal };
    Object.assign(deal, updates);

    // Canonical financial recalculation
    if (updates.revenue !== undefined && updates.marginPct !== undefined) {
      deal.revenue = parseFloat(deal.revenue) || 0;
      deal.marginPct = parseFloat(deal.marginPct) || 0;
      deal.profit = calculateGrossProfit(deal.revenue, deal.marginPct);
    } else if (updates.profit !== undefined) {
      deal.profit = parseFloat(deal.profit) || 0;
      deal.revenue = parseFloat(deal.revenue) || 0;
      deal.marginPct = calculateMarginPercentage(deal.revenue, deal.profit);
    } else if (updates.marginPct !== undefined) {
      deal.marginPct = parseFloat(deal.marginPct) || 0;
      deal.revenue = parseFloat(deal.revenue) || 0;
      deal.profit = calculateGrossProfit(deal.revenue, deal.marginPct);
    } else if (updates.revenue !== undefined) {
      deal.revenue = parseFloat(deal.revenue) || 0;
      deal.marginPct = parseFloat(deal.marginPct) || 0;
      deal.profit = calculateGrossProfit(deal.revenue, deal.marginPct);
    }

    deal.updatedAt = new Date().toISOString();
    deal.updatedBy = currentUser.email;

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
  getOpportunities: () => opportunityDeals,
  updateOpportunity: (id, updates, currentUser) => {
    const opp = opportunityDeals.find(o => o.id === id);
    if (!opp) return { error: 'Opportunity not found', code: 404 };

    // RBAC validation
    if (!canUserEditDeal(currentUser, opp)) {
      return { error: `Forbidden: As a ${currentUser.role}, you do not have permission to edit this opportunity.`, code: 403 };
    }

    Object.assign(opp, updates);
    opp.updatedAt = new Date().toISOString();
    saveData();
    return { opportunity: opp };
  },
  promoteOpportunityToPipeline: (id, currentUser) => {
    if (currentUser.role === 'Viewer') {
      return { error: 'Forbidden: Viewers cannot promote opportunities.', code: 403 };
    }

    const oppIdx = opportunityDeals.findIndex(o => o.id === id);
    if (oppIdx === -1) return { error: 'Opportunity not found', code: 404 };
    const opp = opportunityDeals[oppIdx];

    const newDealId = 'NVQ-FY27-' + Math.floor(100000 + Math.random() * 900000);
    const newDeal = {
      id: newDealId,
      status: 'Won',
      shipDate: opp.shipDate || '2026-11',
      am: opp.am || 'Unassigned',
      team: opp.team || 'Eddie',
      ss: opp.ss || '',
      customer: opp.customer || 'Customer',
      oppName: opp.oppName || 'New Deal',
      stage: 'Committed',
      solutionFamily: opp.solutionFamily || 'Software & Cloud',
      quarter: opp.quarter || 'Q3',
      revenue: parseFloat(opp.revenue) || 0,
      profit: parseFloat(opp.profit) || 0,
      marginPct: calculateMarginPercentage(opp.revenue, opp.profit),
      promotedFromOppId: id,
      promotedAt: new Date().toISOString(),
      updatedBy: currentUser.email
    };

    pipelineDeals.unshift(newDeal);
    opportunityDeals.splice(oppIdx, 1);

    auditLogs.push({
      auditId: Date.now(),
      entityType: 'Opportunity',
      entityId: id,
      action: 'PROMOTE',
      newValues: { promotedToDealId: newDealId },
      changedBy: currentUser.email,
      timestamp: new Date().toISOString()
    });

    saveData();
    return { deal: newDeal, promotedOppId: id };
  },

  // --- COMPETITOR INGESTION ENGINE (Phase 2) ---
  ingestCompetitorRecords: (records, currentUser) => {
    if (currentUser.role === 'Viewer' || currentUser.role === 'AccountManager') {
      return { error: 'Forbidden: Only Admins and Team Leaders can ingest competitor renewal lists.', code: 403 };
    }

    const batchId = 'BATCH-' + Date.now();
    let importedCount = 0;

    records.forEach(row => {
      // Rule 1: Formula for Opportunity Name: [FQ] - [Term: AT/AB/MB] - [RevDivision]
      const fq = row.FiscalQuarter || row.quarter || 'FY27_Q3';
      const term = row.ContractTerm || row.term || 'AT w/ AB';
      const division = row.RevSumDivision || row.product || row.division || 'Commercial License';
      const oppName = `${fq} - ${term} - ${division}`;

      // Rule 2: Roll forward shipment date by +1 year from End Date
      let shipDate = '2026-11';
      const rawEndDate = row.EndDate || row.ExpiryDate || row.endDate;
      if (rawEndDate) {
        const d = new Date(rawEndDate);
        if (!isNaN(d.getTime())) {
          d.setFullYear(d.getFullYear() + 1);
          shipDate = d.toISOString().slice(0, 7); // YYYY-MM
        }
      }

      // Rule 3: Gross Profit = $0, Revenue initialized from row
      const rev = parseFloat(row.Revenue || row.revenue || row.Amount || 0);
      const newOpp = {
        id: 'COMP-' + Math.floor(1000 + Math.random() * 9000),
        status: 'Open',
        shipDate,
        am: row.Owner || row.am || 'Unassigned',
        team: row.Team || 'Eddie',
        ss: row.SolutionSales || row.ss || '',
        customer: row.CustomerName || row.customer || 'Prospective Account',
        oppName,
        stage: 'Open',
        solutionFamily: row.SolutionFamily || 'Software & Cloud',
        quarter: row.Quarter || 'Q3',
        revenue: rev,
        profit: 0.00, // Rule 3: strictly $0
        marginPct: 0.0,
        importBatchId: batchId,
        createdAt: new Date().toISOString()
      };

      normalizeTeams([newOpp]);
      opportunityDeals.unshift(newOpp);
      importedCount++;
    });

    auditLogs.push({
      auditId: Date.now(),
      entityType: 'ExcelImport',
      entityId: batchId,
      action: 'INGEST',
      newValues: { count: importedCount, user: currentUser.email },
      changedBy: currentUser.email,
      timestamp: new Date().toISOString()
    });

    saveData();
    return { batchId, importedCount };
  }
};
