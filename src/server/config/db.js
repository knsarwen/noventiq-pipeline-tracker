const fs = require('fs');
const path = require('path');
const { calculateMarginPercentage, calculateGrossProfit } = require('../services/financialService');

const DB_FILE = path.join(__dirname, '../../../database/pipeline_store.json');
const SEED_FILE = path.join(__dirname, '../../../database/seeds/data_bundle.js');

let pipelineDeals = [];
let opportunityDeals = [];
let auditLogs = [];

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
      if (pipelineDeals.length > 0) {
        console.log(`[DB] Loaded ${pipelineDeals.length} pipeline deals and ${opportunityDeals.length} opportunities from persistent store.`);
        return;
      }
    } catch (e) {
      console.error('[DB] Error loading store, falling back to seed file:', e.message);
    }
  }

  // Pre-seed from seed file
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
        console.log(`[DB] Successfully seeded ${pipelineDeals.length} pipeline deals and ${opportunityDeals.length} opportunities.`);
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
      auditLogs
    }, null, 2), 'utf8');
  } catch (err) {
    console.error('[DB] Error saving store:', err.message);
  }
}

// Initial load
loadData();

module.exports = {
  getPipelineDeals: (filters = {}) => {
    return pipelineDeals;
  },
  updatePipelineDeal: (id, updates, userEmail = 'system@noventiq.com') => {
    const deal = pipelineDeals.find(d => d.id === id);
    if (!deal) return null;

    const oldValues = { ...deal };
    Object.assign(deal, updates);

    // Recalculate financial fields with canonical precedence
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
    deal.updatedBy = userEmail;

    auditLogs.push({
      auditId: Date.now(),
      entityType: 'PipelineDeal',
      entityId: id,
      action: 'UPDATE',
      oldValues,
      newValues: deal,
      changedBy: userEmail,
      timestamp: new Date().toISOString()
    });

    saveData();
    return deal;
  },
  getOpportunities: () => {
    return opportunityDeals;
  },
  updateOpportunity: (id, updates, userEmail = 'system@noventiq.com') => {
    const opp = opportunityDeals.find(o => o.id === id);
    if (!opp) return null;
    Object.assign(opp, updates);
    opp.updatedAt = new Date().toISOString();
    saveData();
    return opp;
  },
  promoteOpportunityToPipeline: (id, userEmail = 'system@noventiq.com') => {
    const oppIdx = opportunityDeals.findIndex(o => o.id === id);
    if (oppIdx === -1) return null;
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
      updatedBy: userEmail
    };

    pipelineDeals.unshift(newDeal);
    opportunityDeals.splice(oppIdx, 1);

    auditLogs.push({
      auditId: Date.now(),
      entityType: 'Opportunity',
      entityId: id,
      action: 'PROMOTE',
      newValues: { promotedToDealId: newDealId },
      changedBy: userEmail,
      timestamp: new Date().toISOString()
    });

    saveData();
    return { deal: newDeal, promotedOppId: id };
  }
};
