const fs = require('fs');
const path = require('path');
const { calculateMarginPercentage, calculateGrossProfit, calculateNoventiqQuarter } = require('../services/financialService');
const azureSql = require('./azureSql');

function getDbFilePath() {
  // If running on Azure App Service, store in persistent storage outside wwwroot
  // so automated GitHub Actions CI/CD deployments never overwrite live uploaded operational data!
  if (process.env.WEBSITE_SITE_NAME || process.env.WEBSITE_INSTANCE_ID) {
    const homeDir = process.env.HOME || process.env.USERPROFILE || 'D:\\home';
    const persistentDir = path.join(homeDir, 'data');
    if (!fs.existsSync(persistentDir)) {
      try { fs.mkdirSync(persistentDir, { recursive: true }); } catch (e) { }
    }
    const persistentFile = path.join(persistentDir, 'pipeline_store.json');
    return persistentFile;
  }
  return path.join(__dirname, '../../../database/pipeline_store.json');
}

const DB_FILE = getDbFilePath();

let pipelineDeals = [];
let opportunityDeals = [];
let auditLogs = [];
let users = [];
let activeUserEmail = 'sarwen.kumar@noventiq.com'; // Default to Sarwen Kumar Naidu (Owner & Super Admin)
let lastRefreshMeta = { refreshedAt: null, refreshedBy: null, source: null };

const DEFAULT_TARGETS = {
  fiscalYear: 'FY27',
  revTarget: 0,
  gpTarget: 0,
  qTargets: {
    Q1: 0,
    Q2: 0,
    Q3: 0,
    Q4: 0
  },
  monthlyGpTargets: {
    '2026-04': 0, '2026-05': 0, '2026-06': 0,
    '2026-07': 0, '2026-08': 0, '2026-09': 0,
    '2026-10': 0, '2026-11': 0, '2026-12': 0,
    '2027-01': 0, '2027-02': 0, '2027-03': 0
  },
  actualMarginMonthly: {
    '2026-04': 0, '2026-05': 0, '2026-06': 0,
    '2026-07': 0, '2026-08': 0, '2026-09': 0,
    '2026-10': 0, '2026-11': 0, '2026-12': 0,
    '2027-01': 0, '2027-02': 0, '2027-03': 0
  },
  actualMarginQuarterly: {
    Q1: 0,
    Q2: 0,
    Q3: 0,
    Q4: 0
  },
  actualMarginMonthlyByTeam: {},
  actualMarginQuarterlyByTeam: {},
  actualMarginMonthlyByAM: {},
  actualMarginQuarterlyByAM: {},
  actualRevenueMonthly: {
    '2026-04': 0, '2026-05': 0, '2026-06': 0,
    '2026-07': 0, '2026-08': 0, '2026-09': 0,
    '2026-10': 0, '2026-11': 0, '2026-12': 0,
    '2027-01': 0, '2027-02': 0, '2027-03': 0
  },
  actualRevenueQuarterly: {
    Q1: 0,
    Q2: 0,
    Q3: 0,
    Q4: 0
  },
  actualRevenueMonthlyByTeam: {},
  actualRevenueQuarterlyByTeam: {},
  actualRevenueMonthlyByAM: {},
  actualRevenueQuarterlyByAM: {},
  teamTargets: {},
  amTargets: {},
  amQuotaProfiles: {},
  teamQuotaProfiles: {},
  fy26Q4Actuals: {}
};

let systemTargets = JSON.parse(JSON.stringify(DEFAULT_TARGETS));

const DEFAULT_USERS = [
  { id: 'usr-000', email: 'sarwen.kumar@noventiq.com', fullName: 'Sarwen Kumar Naidu', role: 'SuperAdmin', assignedTeam: null, isActive: 1 },
  { id: 'usr-331926', email: 'dya.sahrom@noventiq.com', fullName: 'Dya Sahrom', role: 'CoAdmin', assignedTeam: null, isActive: 1 },
  { id: 'usr-753311', email: 'munir.rupiwin@noventiq.com', fullName: 'Munir Rupiwin', role: 'SuperAdmin', assignedTeam: null, isActive: 1 },
  { id: 'usr-774120', email: 'adlin.kamaruzaman@noventiq.com', fullName: 'Adlin Kamaruzaman', role: 'CoAdmin', assignedTeam: null, isActive: 1 },
  { id: 'usr-795785', email: 'william.lee@noventiq.com', fullName: 'William Lee', role: 'CoAdmin', assignedTeam: null, isActive: 1 },
  { id: 'usr-812700', email: 'yeewee.low@noventiq.com', fullName: 'Yeewee Low', role: 'Management', assignedTeam: null, isActive: 1 }
];

function addOneYearToDate(dateStr) {
  if (!dateStr) return '';
  const str = String(dateStr).trim();
  const parsed = new Date(str);
  if (!isNaN(parsed.getTime()) && !/^\d{4}$/.test(str)) {
    parsed.setFullYear(parsed.getFullYear() + 1);
    const day = parsed.getDate();
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const month = months[parsed.getMonth()];
    const yr = String(parsed.getFullYear()).slice(-2);
    return `${day} ${month} '${yr}`;
  }
  const match = str.match(/(\d{1,2}\s+[A-Za-z]{3}\s+['’]?)([0-9]{2,4})/);
  if (match) {
    let yearNum = parseInt(match[2]);
    if (yearNum < 100) yearNum += 2000;
    yearNum += 1;
    const yrStr = match[2].length === 2 ? `'${String(yearNum).slice(-2)}` : String(yearNum);
    return match[1].replace(/['’]?$/, '') + yrStr;
  }
  return str;
}

function normalizeAmLookupKey(name) {
  const s = String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const ALIASES = {
    leeyvonne: 'yvonnelee',
    muhammadsyafiqmahadzir: 'syafiqmahadzir',
    kukuhpratama: 'kukuhwahyudinpratama',
    effasyedyusof: 'effasyedyusof',
    syjiunnwong: 'syjiunnwong'
  };
  return ALIASES[s] || s;
}

function findActiveUserByAMName(am) {
  if (!am || !Array.isArray(users)) return null;
  const target = normalizeAmLookupKey(am);
  if (!target) return null;
  return users.find(u => {
    if (!u || u.isActive === 0) return false;
    if (!['AccountManager', 'TeamLeader', 'CoAdmin'].includes(u.role)) return false;
    if (u.role === 'CoAdmin' && !u.assignedTeam) return false;
    const uKey = normalizeAmLookupKey(u.fullName);
    return uKey === target || uKey.includes(target) || target.includes(uKey);
  }) || null;
}

function normalizeTeams(arr) {
  const hasDirectoryAMs = Array.isArray(users) && users.some(u => u && u.isActive !== 0 && u.role === 'AccountManager');
  // If team column is 0, blank, or unspecified (or AM is not an active AM in User Management), categorize as Others
  arr.forEach(i => {
    if (hasDirectoryAMs && i.am && !findActiveUserByAMName(i.am)) {
      i.team = 'Others';
      return;
    }
    let t = String(i.team !== undefined && i.team !== null ? i.team : '').trim();
    if (t === '0' || t === '' || t.toLowerCase() === 'null' || t.toLowerCase() === 'undefined') {
      const mapped = getTeamForAM(i.am);
      i.team = mapped || 'Others';
    } else {
      const lower = t.toLowerCase();
      if (lower.includes('eddie')) i.team = 'Eddie';
      else if (lower.includes('lily')) i.team = 'Lily';
      else if (lower.includes('edwin')) i.team = 'Edwin';
      else i.team = 'Others';
    }
  });
}

function getTeamForAM(am) {
  if (!am) return '';
  const hasDirectoryAMs = Array.isArray(users) && users.some(u => u && u.isActive !== 0 && u.role === 'AccountManager');
  const matchedUser = findActiveUserByAMName(am);
  if (matchedUser) {
    return matchedUser.assignedTeam || 'Others';
  }
  if (hasDirectoryAMs) {
    return 'Others';
  }
  const a = am.toLowerCase().trim();
  if (a.includes('effa') || a.includes('sharul') || a.includes('eddie') || a.includes('ameer') || a.includes('shukri') || a.includes('amirul')) return 'Eddie';
  if (a.includes('lily') || a.includes('syafiq') || a.includes('yvonne') || a.includes('aqilah') || a.includes('shum')) return 'Lily';
  if (a.includes('edwin') || a.includes('isabel') || a.includes('zulia') || a.includes('ryugi') || a.includes('wong') || a.includes('wailun') || a.includes('will')) return 'Edwin';
  return '';
}

function loadData() {
  if (fs.existsSync(DB_FILE)) {
    try {
      const data = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      pipelineDeals = (data.pipeline || []).filter(deal => {
        const oid = String(deal.oppId || deal.id || deal.customer || '').trim();
        return Boolean(oid);
      });
      pipelineDeals.forEach(deal => {
        if (!deal.quarter && (deal.estInvDate || deal.shipDate)) {
          deal.quarter = calculateNoventiqQuarter(deal.estInvDate || deal.shipDate);
        }
      });
      opportunityDeals = data.opportunities || [];
      auditLogs = data.auditLogs || [];
      users = data.users && data.users.length > 0 ? data.users : [...DEFAULT_USERS];
      activeUserEmail = data.activeUserEmail || 'admin@noventiq.com';
      if (data.lastRefreshMeta && typeof data.lastRefreshMeta === 'object') {
        lastRefreshMeta = {
          refreshedAt: data.lastRefreshMeta.refreshedAt || null,
          refreshedBy: data.lastRefreshMeta.refreshedBy || null,
          source: data.lastRefreshMeta.source || null
        };
      }
      pipelineDeals.forEach(d => {
        if (!d.paymentNature && d.rawAttributes) {
          const pn = d.rawAttributes['Payment nature'] || d.rawAttributes['Payment Nature'] || '';
          if (pn) d.paymentNature = String(pn).trim();
        }
        if (!d.createdOn) {
          const rawC = (d.details && d.details.createdOn) || (d.rawAttributes && (d.rawAttributes['Created on'] || d.rawAttributes['Created On'])) || '';
          if (rawC) d.createdOn = String(rawC).trim().split('T')[0];
        }
        if (d.estInvDate || d.shipDate) {
          d.quarter = calculateNoventiqQuarter(d.estInvDate || d.shipDate);
        } else if (!d.quarter && d.createdOn) {
          d.quarter = calculateNoventiqQuarter(d.createdOn);
        }
      });
      if (data.targets && typeof data.targets === 'object') {
        const defaultTargetsCopy = JSON.parse(JSON.stringify(DEFAULT_TARGETS));
        systemTargets = {
          ...defaultTargetsCopy,
          ...data.targets,
          fiscalYear: data.targets.fiscalYear || defaultTargetsCopy.fiscalYear,
          revTarget: data.targets.revTarget !== undefined && !isNaN(data.targets.revTarget) ? parseFloat(data.targets.revTarget) : defaultTargetsCopy.revTarget,
          gpTarget: data.targets.gpTarget !== undefined && !isNaN(data.targets.gpTarget) ? parseFloat(data.targets.gpTarget) : defaultTargetsCopy.gpTarget,
          qTargets: {
            Q1: data.targets.qTargets?.Q1 !== undefined && !isNaN(data.targets.qTargets.Q1) ? parseFloat(data.targets.qTargets.Q1) : defaultTargetsCopy.qTargets.Q1,
            Q2: data.targets.qTargets?.Q2 !== undefined && !isNaN(data.targets.qTargets.Q2) ? parseFloat(data.targets.qTargets.Q2) : defaultTargetsCopy.qTargets.Q2,
            Q3: data.targets.qTargets?.Q3 !== undefined && !isNaN(data.targets.qTargets.Q3) ? parseFloat(data.targets.qTargets.Q3) : defaultTargetsCopy.qTargets.Q3,
            Q4: data.targets.qTargets?.Q4 !== undefined && !isNaN(data.targets.qTargets.Q4) ? parseFloat(data.targets.qTargets.Q4) : defaultTargetsCopy.qTargets.Q4
          },
          monthlyGpTargets: data.targets.monthlyGpTargets || defaultTargetsCopy.monthlyGpTargets,
          teamTargets: data.targets.teamTargets || defaultTargetsCopy.teamTargets,
          amTargets: data.targets.amTargets || defaultTargetsCopy.amTargets,
          amQuotaProfiles: data.targets.amQuotaProfiles || defaultTargetsCopy.amQuotaProfiles,
          teamQuotaProfiles: data.targets.teamQuotaProfiles || defaultTargetsCopy.teamQuotaProfiles,
          actualMarginMonthly: data.targets.actualMarginMonthly || defaultTargetsCopy.actualMarginMonthly,
          actualMarginQuarterly: data.targets.actualMarginQuarterly || defaultTargetsCopy.actualMarginQuarterly,
          actualMarginMonthlyByTeam: data.targets.actualMarginMonthlyByTeam || {},
          actualMarginQuarterlyByTeam: data.targets.actualMarginQuarterlyByTeam || {},
          actualMarginMonthlyByAM: data.targets.actualMarginMonthlyByAM || {},
          actualMarginQuarterlyByAM: data.targets.actualMarginQuarterlyByAM || {},
          actualRevenueMonthly: data.targets.actualRevenueMonthly || defaultTargetsCopy.actualRevenueMonthly,
          actualRevenueQuarterly: data.targets.actualRevenueQuarterly || defaultTargetsCopy.actualRevenueQuarterly,
          actualRevenueMonthlyByTeam: data.targets.actualRevenueMonthlyByTeam || {},
          actualRevenueQuarterlyByTeam: data.targets.actualRevenueQuarterlyByTeam || {},
          actualRevenueMonthlyByAM: data.targets.actualRevenueMonthlyByAM || {},
          actualRevenueQuarterlyByAM: data.targets.actualRevenueQuarterlyByAM || {},
          fy26Q4Actuals: data.targets.fy26Q4Actuals || defaultTargetsCopy.fy26Q4Actuals
        };
      }

      // Clean user list of mock personas, keeping Sarwen Kumar Naidu as primary Super Admin and preserving all genuine users
      if (process.env.RESET_USERS === 'true') {
        console.log('[DB] Explicit RESET_USERS requested. Resetting User Management to Sarwen Kumar Naidu only...');
        users = [...DEFAULT_USERS];
        activeUserEmail = 'sarwen.kumar@noventiq.com';
        saveData();
      } else {
        // Remove only legacy mock emails if present, strictly preserving all real corporate users
        const beforeCount = users.length;
        users = users.filter(u => u.email !== 'admin@noventiq.com' && u.email !== 'coadmin@noventiq.com' && u.email !== 'viewer@noventiq.com' && !u.email.startsWith('new_am_'));
        if (users.length !== beforeCount) {
          saveData();
        }
        let owner = users.find(u => u.email.toLowerCase() === 'sarwen.kumar@noventiq.com');
        if (!owner) {
          users.unshift({ id: 'usr-000', email: 'sarwen.kumar@noventiq.com', fullName: 'Sarwen Kumar Naidu', role: 'SuperAdmin', assignedTeam: null, isActive: 1 });
        } else {
          owner.fullName = 'Sarwen Kumar Naidu';
          owner.role = 'SuperAdmin';
          owner.assignedTeam = null;
          owner.isActive = 1;
        }
      }

      if (process.env.RESET_DB === 'true') {
        console.log('[DB] Explicit RESET_DB requested. Enforcing clean zero-state datastore...');
        pipelineDeals = [];
        opportunityDeals = [];
        auditLogs = [];
        saveData();
      }

      console.log(`[DB] Loaded ${pipelineDeals.length} pipeline deals, ${opportunityDeals.length} opportunities, and ${users.length} users.`);
      return;
    } catch (e) {
      console.error('[DB] Error loading store:', e.message);
    }
  }

  // Clean initial state (0 deals, 0 opportunities)
  users = [...DEFAULT_USERS];
  pipelineDeals = [];
  opportunityDeals = [];
  auditLogs = [];
  saveData();
  console.log('[DB] Initialized clean datastore (0 pipeline deals, 0 opportunities, 8 default users).');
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
      auditLogs,
      targets: systemTargets,
      lastRefreshMeta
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
function normalizeTeamScope(t) {
  const s = String(t || '').trim().toLowerCase().replace(/\s*&\s*team\b/g, '').trim();
  if (!s || s === '0') return 'others';
  if (s.includes('eddie')) return 'eddie';
  if (s.includes('lily')) return 'lily';
  if (s.includes('edwin')) return 'edwin';
  return s;
}

function extractLicensingProgram(rec) {
  if (!rec || typeof rec !== 'object') return '';
  const direct = rec.licensingProgram ||
    rec['Licensing program (Program type)'] ||
    rec['Licensing Program (Program Type)'] ||
    rec['Licensing program'] ||
    rec['Licensing Program'] ||
    rec['Program type'] ||
    rec['Licensing'];
  if (direct && String(direct).trim()) return String(direct).trim();
  const findInObj = (obj) => {
    if (!obj || typeof obj !== 'object') return '';
    for (const k of Object.keys(obj)) {
      const kl = k.toLowerCase();
      if (kl.includes('licensing program') || kl === 'program type') {
        const v = String(obj[k] || '').trim();
        if (v) return v;
      }
    }
    return '';
  };
  return findInObj(rec) || findInObj(rec.rawAttributes);
}

function getDealManufacturer(deal) {
  if (!deal) return '';
  const raw = deal.rawAttributes || {};
  return String(deal.manufacturer || raw['Manufacturer'] || raw['Dynamics Vendor'] || raw['Vendor'] || '').trim().toLowerCase();
}

function getDealSolutionFamily(deal) {
  if (!deal) return '';
  const raw = deal.rawAttributes || {};
  return String(deal.solutionFamily || deal.lob || raw['Solution Family'] || '').trim().toLowerCase();
}

function getDealPaymentNature(deal) {
  if (!deal) return '';
  const raw = deal.rawAttributes || {};
  return String(deal.paymentNature || raw['Payment nature'] || raw['Payment Nature'] || '').trim().toLowerCase();
}

function isApacSalesViewerDeal(deal) {
  const sf = getDealSolutionFamily(deal);
  if (sf !== 'software' && sf !== 'software & cloud') return false;
  const mfg = getDealManufacturer(deal);
  return mfg === 'microsoft' || mfg === 'microsoftecif';
}

function isBdmDeal(deal) {
  const sf = getDealSolutionFamily(deal);
  if (sf !== 'services') return false;
  const mfg = getDealManufacturer(deal);
  if (mfg === 'aws' || mfg === 'amazon web services' || mfg.includes('amazon web services')) return false;
  const pn = getDealPaymentNature(deal);
  return pn === 'recurring';
}

function namesMatchTokenOrder(a, b) {
  const sA = String(a || '').trim().toLowerCase();
  const sB = String(b || '').trim().toLowerCase();
  if (!sA || !sB) return false;
  if (sA === sB) return true;
  const nA = sA.replace(/[^a-z0-9]/g, '');
  const nB = sB.replace(/[^a-z0-9]/g, '');
  if (nA.length >= 4 && nB.length >= 4 && nA === nB) return true;
  const tokA = sA.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(t => t.length >= 2);
  const tokB = sB.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(t => t.length >= 2);
  if (tokA.length === 0 || tokB.length === 0) return false;
  const [shorter, longer] = tokA.length <= tokB.length ? [tokA, tokB] : [tokB, tokA];
  const used = new Set();
  return shorter.every(t => {
    const idx = longer.findIndex((lt, i) => !used.has(i) && lt === t);
    if (idx === -1) return false;
    used.add(idx);
    return true;
  });
}

function getSSTeamMemberNames(ssTeamName) {
  const target = String(ssTeamName || '').trim().toLowerCase();
  if (!target) return [];
  return (users || [])
    .filter(u =>
      u &&
      u.isActive !== 0 &&
      (u.role === 'SolutionSales' || u.role === 'SolutionSalesLead') &&
      String(u.assignedTeam || '').trim().toLowerCase() === target
    )
    .map(u => String(u.fullName || '').trim())
    .filter(Boolean);
}

function isSSTeamDealForLead(deal, user) {
  if (!deal || !user) return false;
  const ssVal = deal.ss || deal.solutionSales || '';
  if (!ssVal) return false;
  if (namesMatchTokenOrder(ssVal, user.fullName)) return true;
  const members = getSSTeamMemberNames(user.assignedTeam);
  return members.some(m => namesMatchTokenOrder(ssVal, m));
}

function canUserEditDeal(user, deal, field) {
  if (!user || user.isActive === 0) return false;
  if (user.role === 'Viewer') return false; // Executive Viewer is strictly Read-Only

  // SuperAdmin, CoAdmin, Management, SolutionSalesManager can edit all deals and remarks across all teams
  if (user.role === 'SuperAdmin' || user.role === 'Admin' || user.role === 'CoAdmin' || user.role === 'Management' || user.role === 'SolutionSalesManager') {
    return true;
  }

  // Team Leader: Can ONLY edit and add remarks for their own team deals
  if (user.role === 'TeamLeader') {
    return normalizeTeamScope(deal.team) === normalizeTeamScope(user.assignedTeam);
  }

  // Solution Sales Lead: Can edit and add remarks for all deals attached to their SS Team members
  if (user.role === 'SolutionSalesLead') {
    return isSSTeamDealForLead(deal, user);
  }

  // Account Manager: Can ONLY edit and add remarks for deals assigned to them
  if (user.role === 'AccountManager') {
    return namesMatchTokenOrder(deal.am, user.fullName);
  }

  // SS / Presales: Can ONLY edit and add remarks for deals attached to them as Solution Sales
  if (user.role === 'SolutionSales') {
    return namesMatchTokenOrder(deal.ss || deal.solutionSales, user.fullName);
  }

  // APAC Sales Team (Viewer): Strictly Read-Only across all fields
  if (user.role === 'ApacSalesViewer') {
    return false;
  }

  // BDM: Can edit deals within Services + Non-AWS + Recurring scope
  if (user.role === 'BDM') {
    return isBdmDeal(deal);
  }

  // Project Manager: Can ONLY edit and add remarks for deals attached to them as Project Manager
  if (user.role === 'ProjectManager') {
    return namesMatchTokenOrder(deal.projectManager || deal.pm || (deal.details && deal.details.projectManager), user.fullName);
  }

  return false;
}

function detectQuarterDeferral(prevDate, prevQuarter, nextDate, nextQuarter) {
  const pQ = String(prevQuarter || '').trim();
  const nQ = String(nextQuarter || '').trim();
  if (!pQ || !nQ || pQ === nQ) return null;
  const pYm = String(prevDate || '').trim().slice(0, 7);
  const nYm = String(nextDate || '').trim().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(pYm) || !/^\d{4}-\d{2}$/.test(nYm)) return null;
  if (nYm > pYm) return { fromQuarter: pQ, toQuarter: nQ };
  return null;
}

function safeRemarksArray(val, defaultAuthor = 'System') {
  if (Array.isArray(val)) return val;
  if (typeof val === 'string' && val.trim()) {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) return parsed;
    } catch (e) { }
    return [{ timestamp: new Date().toISOString(), author: defaultAuthor, text: val }];
  }
  return [];
}

function isPromisedCommitmentLevel(val) {
  const s = String(val || '').trim().toLowerCase();
  return s === 'committed' || s === 'committed at risk' || s === 'at risk';
}

function detectCommitDowngrade(prevStage, prevStatus, nextStage, nextStatus) {
  if (!isPromisedCommitmentLevel(prevStage)) return null;
  const pStage = String(prevStage || '').trim();
  const nStage = String(nextStage !== undefined ? nextStage : prevStage).trim();
  const pStatus = String(prevStatus || '').trim();
  const nStatus = String(nextStatus !== undefined ? nextStatus : prevStatus).trim();

  const nStageLower = nStage.toLowerCase();
  const nStatusLower = nStatus.toLowerCase();
  const isDropToUpsideOrUncommitted = nStageLower === 'upside' || nStageLower === 'uncommitted';
  const isLostOrCancelled =
    nStatusLower === 'lost' || nStatusLower === 'cancelled' || nStatusLower === 'canceled' ||
    nStageLower === 'lost' || nStageLower === 'cancelled' || nStageLower === 'canceled';

  if (isLostOrCancelled && (nStatusLower !== pStatus.toLowerCase() || nStageLower !== pStage.toLowerCase())) {
    const fromLabel = pStage + (pStatus && pStatus.toLowerCase() !== 'open' ? ` (${pStatus})` : '');
    const toLabel = (nStatusLower === 'lost' || nStatusLower === 'cancelled' || nStatusLower === 'canceled') ? nStatus : nStage;
    return { field: 'Status / Commitment', from: fromLabel, to: toLabel };
  }
  if (isDropToUpsideOrUncommitted && nStageLower !== pStage.toLowerCase()) {
    return { field: 'Commitment Level', from: pStage, to: nStage };
  }
  return null;
}

module.exports = {
  saveData,
  getTeamForAM,
  calculateNoventiqQuarter,
  // Permission checks
  isSuperAdmin,
  canUserManageUsers,
  canUserIngestAndPromote,
  canUserEditDeal,

  // --- USER MANAGEMENT (Super Admin Only) ---
  getUsers: () => users,
  getUserByEmail: (email) => {
    if (!email) return null;
    const found = users.find(u => u.email.toLowerCase() === email.toLowerCase());
    if (found) return found;
    if (process.env.NODE_ENV === 'test') {
      const testPersonas = {
        'admin@noventiq.com': { id: 'usr-001', email: 'admin@noventiq.com', fullName: 'Super Administrator', role: 'SuperAdmin', assignedTeam: null, isActive: 1 },
        'coadmin@noventiq.com': { id: 'usr-002', email: 'coadmin@noventiq.com', fullName: 'Co-Administrator', role: 'CoAdmin', assignedTeam: null, isActive: 1 },
        'gm@noventiq.com': { id: 'usr-003', email: 'gm@noventiq.com', fullName: 'General Manager / Management', role: 'Management', assignedTeam: null, isActive: 1 },
        'eddie@noventiq.com': { id: 'usr-004', email: 'eddie@noventiq.com', fullName: 'Eddie Team Leader', role: 'TeamLeader', assignedTeam: 'Eddie', isActive: 1 },
        'lily@noventiq.com': { id: 'usr-005', email: 'lily@noventiq.com', fullName: 'Lily Team Leader', role: 'TeamLeader', assignedTeam: 'Lily', isActive: 1 },
        'edwin@noventiq.com': { id: 'usr-006', email: 'edwin@noventiq.com', fullName: 'Edwin Team Leader', role: 'TeamLeader', assignedTeam: 'Edwin', isActive: 1 },
        'syafiq@noventiq.com': { id: 'usr-007', email: 'syafiq@noventiq.com', fullName: 'Muhammad Syafiq Mahadzir', role: 'AccountManager', assignedTeam: 'Eddie', isActive: 1 },
        'viewer@noventiq.com': { id: 'usr-008', email: 'viewer@noventiq.com', fullName: 'Regional Executive Viewer', role: 'Viewer', assignedTeam: null, isActive: 1 }
      };
      return testPersonas[email.toLowerCase()] || null;
    }
    return null;
  },
  getUserById: (id) => users.find(u => u.id === id),
  getCurrentUser: () => {
    let u = users.find(u => u.email.toLowerCase() === activeUserEmail.toLowerCase());
    if (!u && process.env.NODE_ENV === 'test') {
      u = module.exports.getUserByEmail(activeUserEmail);
    }
    if (!u) u = users[0];
    return u;
  },
  switchUserPersona: (emailOrId) => {
    const u = users.find(u => u.email.toLowerCase() === String(emailOrId).toLowerCase() || u.id === emailOrId);
    if (u) {
      activeUserEmail = u.email;
      saveData();
      return u;
    }
    if (process.env.NODE_ENV === 'test') {
      const testU = module.exports.getUserByEmail(emailOrId);
      if (testU) {
        activeUserEmail = testU.email;
        return testU;
      }
    }
    return null;
  },
  createUser: (userData, actorEmail = 'sarwen.kumar@noventiq.com') => {
    const email = (userData.email || '').trim().toLowerCase();
    const fullName = (userData.fullName || '').trim();
    if (!email) throw new Error('Corporate email is required.');
    if (!fullName) throw new Error('Full Name is required.');

    const existing = users.find(u => u.email.toLowerCase() === email);
    if (existing) {
      if (existing.isActive !== 0) {
        throw new Error('A user with this corporate email already exists.');
      }
      // Reactivate and update previously deactivated user with the same corporate email
      const oldValues = { ...existing };
      existing.fullName = fullName;
      existing.role = userData.role || existing.role || 'Viewer';
      existing.assignedTeam = userData.assignedTeam !== undefined ? (userData.assignedTeam || null) : existing.assignedTeam;
      existing.isActive = 1;
      existing.updatedAt = new Date().toISOString();

      auditLogs.push({
        auditId: Date.now(),
        entityType: 'User',
        entityId: existing.id,
        action: 'REACTIVATE',
        oldValues,
        newValues: existing,
        changedBy: actorEmail,
        timestamp: new Date().toISOString()
      });

      saveData();
      if (azureSql.isAzureSqlConfigured()) {
        azureSql.syncUsersToSql([existing]).catch(e => console.warn('[DB] Error syncing reactivated user to Azure SQL:', e.message));
      }
      return existing;
    }

    const newUser = {
      id: 'usr-' + Date.now().toString().slice(-6),
      email,
      fullName,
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
    if (azureSql.isAzureSqlConfigured()) {
      azureSql.syncUsersToSql([newUser]).catch(e => console.warn('[DB] Error syncing new user to Azure SQL:', e.message));
    }
    return newUser;
  },
  updateUser: (id, updates, actorEmail = 'admin@noventiq.com') => {
    const u = users.find(u => u.id === id);
    if (!u) return null;

    if (updates.fullName !== undefined) {
      const trimmedName = String(updates.fullName || '').trim();
      if (!trimmedName) {
        throw new Error('Full Name cannot be empty.');
      }
      updates = { ...updates, fullName: trimmedName };
    }

    const oldValues = { ...u };
    if (updates.fullName) u.fullName = updates.fullName;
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
    if (azureSql.isAzureSqlConfigured()) {
      azureSql.syncUsersToSql([u]).catch(e => console.warn('[DB] Error syncing updated user to Azure SQL:', e.message));
    }
    return u;
  },
  bulkImportUsersFromCsvRows: (rows, actor) => {
    if (actor && !canUserManageUsers(actor)) {
      return { error: 'Forbidden: Super Admin privileges required.', code: 403 };
    }
    if (!Array.isArray(rows) || rows.length === 0) {
      return { error: 'No user rows provided.', code: 400 };
    }
    const mapCsvRole = (r) => {
      const s = String(r || '').toLowerCase().trim();
      if (s.includes('solution sales manager') || s.includes('solutions sales manager') || s.includes('ss manager') || s.includes('services manager') || s === 'solutionsalesmanager') return 'SolutionSalesManager';
      if (s.includes('solution sales lead') || s.includes('solutions sales lead') || s.includes('ss lead') || s === 'solutionsaleslead') return 'SolutionSalesLead';
      if (s.includes('solution sales') || s.includes('solutions sales') || s.includes('presales') || s === 'solutionsales') return 'SolutionSales';
      if (s.includes('project manager') || s === 'projectmanager') return 'ProjectManager';
      if (s.includes('apac sales') || s === 'apacsalesviewer') return 'ApacSalesViewer';
      if (s === 'bdm' || s.startsWith('bdm ')) return 'BDM';
      if (s.includes('account manager') || s === 'accountmanager') return 'AccountManager';
      if (s.includes('sales manager') || s.includes('sales leader') || s.includes('team leader') || s === 'teamleader') return 'TeamLeader';
      if (s.includes('country gm') || s.includes('management')) return 'Management';
      if (s.includes('co-admin') || s === 'coadmin') return 'CoAdmin';
      if (s.includes('super admin') || s === 'superadmin') return 'SuperAdmin';
      return 'Viewer';
    };
    const mapCsvTeam = (t) => {
      const raw = String(t || '').trim();
      const s = raw.toLowerCase();
      if (s.includes('none') || !s) return null;
      if (s.includes('eddie')) return 'Eddie';
      if (s.includes('lily')) return 'Lily';
      if (s.includes('edwin')) return 'Edwin';
      if (s === 'others') return 'Others';
      return raw;
    };

    let added = 0, updated = 0;
    const syncedUsers = [];
    rows.forEach(r => {
      const fullName = String(r['Full Name'] || r.fullName || '').trim();
      const email = String(r['Email'] || r.email || '').trim().toLowerCase();
      if (!email || !fullName) return;
      const role = mapCsvRole(r['Role'] || r.role);
      const assignedTeam = mapCsvTeam(r['Sales Team'] || r.assignedTeam);
      const isActive = String(r['Status'] || 'Active').toLowerCase() === 'active' ? 1 : 0;

      const existing = users.find(u => u.email.toLowerCase() === email);
      if (existing) {
        if (!['SuperAdmin', 'CoAdmin'].includes(existing.role)) {
          existing.role = role;
        }
        existing.fullName = fullName;
        if (assignedTeam !== null) existing.assignedTeam = assignedTeam;
        existing.isActive = isActive;
        syncedUsers.push(existing);
        updated++;
      } else {
        const newU = {
          id: `usr-${Math.floor(100000 + Math.random() * 900000)}`,
          email,
          fullName,
          role,
          assignedTeam,
          isActive
        };
        users.push(newU);
        syncedUsers.push(newU);
        added++;
      }
    });

    auditLogs.unshift({
      id: `log-${Date.now()}`,
      timestamp: new Date().toISOString(),
      operator: (actor && actor.email) || 'admin@noventiq.com',
      action: 'BULK_IMPORT_USERS',
      target: 'USERS_REGISTRY',
      details: `Imported ${added} new users, updated ${updated} users from CSV`
    });
    saveData();
    return { success: true, added, updated, users: syncedUsers, allUsers: users };
  },

  // --- PIPELINE DEALS ---
  getAuditLogs: () => auditLogs,
  addAuditLog: (entry) => {
    auditLogs.unshift({
      id: `log-${Date.now()}`,
      timestamp: new Date().toISOString(),
      entityType: entry.entityType || 'DealRoom',
      entityId: entry.entityId || '',
      action: entry.action || 'ACTIVITY',
      oldValues: entry.oldValues || '',
      newValues: entry.newValues || '',
      changedBy: entry.changedBy || 'system'
    });
    saveData();
  },
  getAllPipelineDeals: () => pipelineDeals.filter(d => Boolean(String(d.id || d.displayId || d.oppId || '').trim())),
  getPipelineDeals: (currentUser, options = {}) => {
    const list = pipelineDeals.filter(d => Boolean(String(d.id || d.displayId || d.oppId || '').trim()));
    if (!currentUser) return list;
    if (currentUser.role === 'TeamLeader') {
      const team = normalizeTeamScope(currentUser.assignedTeam);
      return list.filter(d => normalizeTeamScope(d.team) === team);
    }
    if (currentUser.role === 'AccountManager') {
      return list.filter(d => namesMatchTokenOrder(d.am, currentUser.fullName));
    }
    if (currentUser.role === 'SolutionSalesLead') {
      return list.filter(d => isSSTeamDealForLead(d, currentUser));
    }
    if (currentUser.role === 'SolutionSales') {
      return list.filter(d => namesMatchTokenOrder(d.ss || d.solutionSales, currentUser.fullName));
    }
    if (currentUser.role === 'ProjectManager') {
      return list.filter(d => namesMatchTokenOrder(d.projectManager || d.pm || (d.details && d.details.projectManager), currentUser.fullName));
    }
    if (currentUser.role === 'ApacSalesViewer') {
      return list.filter(isApacSalesViewerDeal);
    }
    if (currentUser.role === 'BDM') {
      return list.filter(isBdmDeal);
    }
    if (options.all) return list;
    return list;
  },
  updatePipelineDeal: (id, updates, currentUser) => {
    const deal = pipelineDeals.find(d =>
      String(d.id).toLowerCase() === String(id).toLowerCase() ||
      (d.oppId && String(d.oppId).toLowerCase() === String(id).toLowerCase()) ||
      (d.rowGuid && String(d.rowGuid).toLowerCase() === String(id).toLowerCase())
    );
    if (!deal) return { error: 'Deal not found', code: 404 };

    // Synchronize field aliases
    if (updates.solutionSales !== undefined && updates.ss === undefined) updates.ss = updates.solutionSales;
    if (updates.ss !== undefined && updates.solutionSales === undefined) updates.solutionSales = updates.ss;
    if (updates.projectManager !== undefined && updates.pm === undefined) updates.pm = updates.projectManager;
    if (updates.pm !== undefined && updates.projectManager === undefined) updates.projectManager = updates.pm;
    if (updates.projectManager !== undefined) {
      if (!deal.details) deal.details = {};
      deal.details.projectManager = String(updates.projectManager || '').trim();
    }
    if (updates.customerType !== undefined && updates.isNewCustomer === undefined) updates.isNewCustomer = updates.customerType;
    if (updates.isNewCustomer !== undefined && updates.customerType === undefined) updates.customerType = updates.isNewCustomer;
    if (updates.customerType !== undefined) {
      const isNew = updates.customerType === 'New Logo' || updates.customerType === 'New' || updates.customerType === true;
      updates.customerType = isNew ? 'New Logo' : (updates.customerType === 'To Be Assigned' ? 'To Be Assigned' : 'Existing');
      updates.isNewCustomer = updates.customerType;
    }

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
    if (updates.commitDowngradeFlag === false && !canUserIngestAndPromote(currentUser)) {
      return { error: 'Forbidden: Only Super Admin and Co-Admin can clear Commit Downgrade flags.', code: 403 };
    }
    if (updates.commitmentLevel !== undefined && updates.stage === undefined) updates.stage = updates.commitmentLevel;
    if (updates.stage !== undefined && updates.commitmentLevel === undefined) updates.commitmentLevel = updates.stage;
    Object.assign(deal, updates);

    // Commit Level Downgrade Detection (Committed / At Risk -> Upside / Uncommitted or Lost / Cancelled)
    let commitDowngradeEvent = null;
    const downgradeInfo = detectCommitDowngrade(
      oldValues.stage || oldValues.commitmentLevel,
      oldValues.status,
      deal.stage || deal.commitmentLevel,
      deal.status
    );
    if (downgradeInfo) {
      deal.commitDowngradeFlag = true;
      deal.commitDowngradeLog = Array.isArray(deal.commitDowngradeLog) ? deal.commitDowngradeLog : [];
      commitDowngradeEvent = {
        timestamp: new Date().toISOString(),
        changedBy: currentUser.fullName || currentUser.email || 'User',
        changedByEmail: currentUser.email || '',
        source: 'Dashboard Edit',
        field: downgradeInfo.field,
        from: downgradeInfo.from,
        to: downgradeInfo.to
      };
      deal.commitDowngradeLog.push(commitDowngradeEvent);
    }

    // If remarks was updated, synchronize remarksHistory timeline
    if (updates.remarks !== undefined) {
      deal.remarks = String(updates.remarks || '').trim();
      deal.remarksHistory = safeRemarksArray(deal.remarksHistory, currentUser.fullName || 'User');
      if (deal.remarks) {
        const alreadyHas = deal.remarksHistory.some(r => r.text === deal.remarks);
        if (!alreadyHas) {
          deal.remarksHistory.push({
            timestamp: new Date().toISOString(),
            author: currentUser.fullName || 'User',
            authorEmail: currentUser.email,
            role: currentUser.role,
            text: deal.remarks
          });
        }
      }
    }

    // Status / Stage change audit tracking with actor and timestamp
    if ((updates.stage !== undefined && oldValues.stage !== updates.stage) || (updates.status !== undefined && oldValues.status !== updates.status)) {
      deal.remarksHistory = safeRemarksArray(deal.remarksHistory, currentUser.fullName || 'User');
      const changedField = updates.stage !== undefined ? 'Stage' : 'Status';
      const fromVal = updates.stage !== undefined ? oldValues.stage : oldValues.status;
      const toVal = updates.stage !== undefined ? updates.stage : updates.status;
      deal.remarksHistory.push({
        timestamp: new Date().toISOString(),
        author: currentUser.fullName || 'User',
        authorEmail: currentUser.email,
        role: currentUser.role,
        action: `${changedField} Change`,
        from: fromVal || 'None',
        to: toVal,
        text: `${changedField} updated from "${fromVal || 'None'}" to "${toVal}"`
      });
      deal.statusUpdatedAt = new Date().toISOString();
      deal.statusUpdatedBy = currentUser.fullName || currentUser.email || 'User';
    }

    deal.updatedAt = new Date().toISOString();

    // Auto-recalculate profit/margin if financial fields changed
    if (updates.revenue !== undefined || updates.cost !== undefined || updates.invoiceAmount !== undefined || updates.profit !== undefined) {
      if (updates.invoiceAmount !== undefined) deal.invoiceAmount = parseFloat(updates.invoiceAmount) || 0;
      if (updates.revenue !== undefined) deal.revenue = parseFloat(updates.revenue) || 0;
      if (deal.invoiceAmount !== undefined && (updates.revenue === undefined)) deal.revenue = deal.invoiceAmount;
      if (updates.profit !== undefined) deal.profit = parseFloat(updates.profit) || 0;
      const rev = parseFloat(deal.revenue || deal.invoiceAmount) || 0;
      const cst = updates.cost !== undefined ? parseFloat(updates.cost) : (rev > deal.profit ? rev - deal.profit : 0);
      deal.cost = cst;
      if (updates.profit === undefined) {
        deal.profit = calculateGrossProfit(rev, cst);
      }
      deal.marginPct = calculateMarginPercentage(deal.profit, rev);
    }

    // Auto-recalculate Noventiq Fiscal Quarter (anchored on Est. Inv. Date, fallback Created Date)
    if (updates.createdOn !== undefined) {
      deal.createdOn = updates.createdOn;
      if (!deal.details) deal.details = {};
      deal.details.createdOn = updates.createdOn;
      if (!deal.estInvDate && !deal.shipDate) {
        deal.quarter = calculateNoventiqQuarter(deal.createdOn);
      }
    }
    if (updates.manufacturer !== undefined) {
      deal.manufacturer = String(updates.manufacturer || '').trim();
      if (!deal.rawAttributes) deal.rawAttributes = {};
      deal.rawAttributes['Manufacturer'] = deal.manufacturer;
    }
    if (updates.licensingProgram !== undefined) {
      deal.licensingProgram = String(updates.licensingProgram || '').trim();
      if (!deal.rawAttributes) deal.rawAttributes = {};
      deal.rawAttributes['Licensing program'] = deal.licensingProgram;
    }
    if (updates.estInvDate !== undefined || updates.shipDate !== undefined) {
      const targetDate = updates.estInvDate !== undefined ? updates.estInvDate : updates.shipDate;
      const prevDate = oldValues.estInvDate || oldValues.shipDate;
      const prevQ = oldValues.quarter || calculateNoventiqQuarter(prevDate || oldValues.createdOn);
      deal.estInvDate = targetDate;
      deal.shipDate = targetDate;
      deal.quarter = calculateNoventiqQuarter(targetDate || deal.createdOn);
      const deferInfo = detectQuarterDeferral(prevDate, prevQ, targetDate, deal.quarter);
      if (deferInfo) {
        deal.deferredFlag = true;
        deal.deferredFromQuarter = deferInfo.fromQuarter;
        deal.deferredToQuarter = deferInfo.toQuarter;
        deal.deferredAt = new Date().toISOString();
      }
    }

    // Creatio Sync Detection: Flag row if any operational field changed (excluding remarks and isNewCustomer)
    const operationalKeys = updatedKeys.filter(k =>
      k !== 'remarks' && k !== 'comment' && k !== 'notes' &&
      k !== 'isNewCustomer' && k !== 'customerType' &&
      k !== 'needsCreatioSync' && k !== 'creatioDiff' &&
      k !== 'creatioSyncedBy' && k !== 'creatioSyncedAt' &&
      k !== 'commitDowngradeFlag' && k !== 'commitDowngradeLog' &&
      k !== 'updatedAt' && k !== 'statusUpdatedAt' && k !== 'statusUpdatedBy'
    );
    if (operationalKeys.length > 0) {
      deal.needsCreatioSync = true;
      deal.creatioDiff = Array.isArray(deal.creatioDiff) ? deal.creatioDiff : [];
      operationalKeys.forEach(field => {
        const fromVal = oldValues[field];
        const toVal = deal[field];
        if (fromVal !== toVal) {
          deal.creatioDiff.push({
            field,
            from: fromVal !== undefined ? fromVal : '',
            to: toVal !== undefined ? toVal : '',
            changedBy: currentUser.fullName || currentUser.email || 'User',
            changedAt: new Date().toISOString()
          });
        }
      });
    }

    auditLogs.push({
      auditId: Date.now(),
      entityType: 'PipelineDeal',
      entityId: id,
      action: 'UPDATE',
      oldValues,
      newValues: { ...deal },
      changedBy: currentUser.email,
      timestamp: new Date().toISOString()
    });

    saveData();
    const sqlSyncPromise = azureSql.isAzureSqlConfigured()
      ? (async () => {
          for (let attempt = 0; attempt < 2; attempt++) {
            try {
              const r = await azureSql.bulkSavePipelineDealsToSql([deal]);
              if (r && r.ok !== false) return { ok: true };
              if (attempt === 1) return { ok: false, error: (r && r.error) || 'Azure SQL sync failed' };
            } catch (err) {
              if (attempt === 1) return { ok: false, error: err.message };
            }
            await new Promise(res => setTimeout(res, 250));
          }
          return { ok: false, error: 'Azure SQL sync failed' };
        })()
      : Promise.resolve({ ok: true });
    return { deal, commitDowngradeEvent, sqlSyncPromise };
  },

  // --- OPPORTUNITY DEALS ---
  getAllOpportunities: () => opportunityDeals,
  getOpportunities: (currentUser, options = {}) => {
    if (!currentUser) return opportunityDeals;
    if (currentUser.role === 'TeamLeader') {
      const team = normalizeTeamScope(currentUser.assignedTeam);
      return opportunityDeals.filter(d => normalizeTeamScope(d.team) === team);
    }
    if (currentUser.role === 'AccountManager') {
      return opportunityDeals.filter(d => namesMatchTokenOrder(d.am, currentUser.fullName));
    }
    if (currentUser.role === 'SolutionSalesLead') {
      return opportunityDeals.filter(d => isSSTeamDealForLead(d, currentUser));
    }
    if (currentUser.role === 'SolutionSales') {
      return opportunityDeals.filter(d => namesMatchTokenOrder(d.ss || d.solutionSales, currentUser.fullName));
    }
    if (currentUser.role === 'ProjectManager') {
      return opportunityDeals.filter(d => namesMatchTokenOrder(d.projectManager || d.pm || (d.details && d.details.projectManager), currentUser.fullName));
    }
    if (currentUser.role === 'ApacSalesViewer') {
      return [];
    }
    if (currentUser.role === 'BDM') {
      return opportunityDeals.filter(isBdmDeal);
    }
    if (options.all) return opportunityDeals;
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

    // If remarks was updated, synchronize remarksHistory timeline
    if (updates.remarks !== undefined) {
      opp.remarks = String(updates.remarks || '').trim();
      opp.remarksHistory = safeRemarksArray(opp.remarksHistory, currentUser.fullName || 'User');
      if (opp.remarks) {
        const alreadyHas = opp.remarksHistory.some(r => r.text === opp.remarks);
        if (!alreadyHas) {
          opp.remarksHistory.push({
            timestamp: new Date().toISOString(),
            author: currentUser.fullName || 'User',
            authorEmail: currentUser.email,
            role: currentUser.role,
            text: opp.remarks
          });
        }
      }
    }

    // Status change audit tracking with actor, previous state and exact timestamp
    if (updates.status !== undefined && oldValues.status !== updates.status) {
      opp.remarksHistory = safeRemarksArray(opp.remarksHistory, currentUser.fullName || 'User');
      opp.remarksHistory.push({
        timestamp: new Date().toISOString(),
        author: currentUser.fullName || 'User',
        authorEmail: currentUser.email,
        role: currentUser.role,
        action: 'Status Change',
        from: oldValues.status || 'None',
        to: updates.status,
        text: `Status updated from "${oldValues.status || 'None'}" to "${updates.status}"`
      });
      opp.statusUpdatedAt = new Date().toISOString();
      opp.statusUpdatedBy = currentUser.fullName || currentUser.email || 'User';
    }

    opp.updatedAt = new Date().toISOString();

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
    const sqlSyncPromise = azureSql.isAzureSqlConfigured()
      ? (async () => {
          for (let attempt = 0; attempt < 2; attempt++) {
            try {
              const r = await azureSql.bulkSaveOpportunityDealsToSql([opp]);
              if (r && r.ok !== false) return { ok: true };
              if (attempt === 1) return { ok: false, error: (r && r.error) || 'Azure SQL sync failed' };
            } catch (err) {
              if (attempt === 1) return { ok: false, error: err.message };
            }
            await new Promise(res => setTimeout(res, 250));
          }
          return { ok: false, error: 'Azure SQL sync failed' };
        })()
      : Promise.resolve({ ok: true });
    return { opp, sqlSyncPromise };
  },

  // --- DATASTORE PURGE (SUPER ADMIN & CO-ADMIN ONLY) ---
  purgePipelineGeneralCampaign: async (actorOrEmail) => {
    const email = typeof actorOrEmail === 'object' && actorOrEmail ? (actorOrEmail.email || actorOrEmail.fullName) : (actorOrEmail || 'admin@noventiq.com');
    if (typeof actorOrEmail === 'object' && actorOrEmail.role && !canUserManageUsers(actorOrEmail) && !canUserIngestAndPromote(actorOrEmail)) {
      return { error: 'Access Denied: Super Admin or Co-Admin required to purge pipeline records.', code: 403 };
    }
    const initialPipeCount = pipelineDeals.length;

    // Filter out ONLY deals where campaign is 'General' or blank/null
    pipelineDeals = pipelineDeals.filter(d => {
      const camp = String(d.campaign || 'General').trim().toLowerCase();
      return camp !== 'general';
    });

    const deletedCount = initialPipeCount - pipelineDeals.length;
    auditLogs.unshift({
      id: `log-${Date.now()}`,
      timestamp: new Date().toISOString(),
      operator: email,
      action: 'PURGE_PIPELINE_GENERAL_CAMPAIGN',
      target: 'PIPELINE_DATASTORE',
      details: `Purged ${deletedCount} pipeline deals associated with campaign 'General'. Preserved ${pipelineDeals.length} pipeline deals of other campaigns, and strictly preserved all ${opportunityDeals.length} opportunities.`
    });

    saveData();
    if (azureSql.isAzureSqlConfigured()) {
      try {
        await azureSql.purgePipelineGeneralCampaignFromSql();
      } catch (e) {
        console.warn('[Azure SQL] Purge pipeline general campaign note:', e.message);
      }
    }

    console.log(`[DB] Cleaned ${deletedCount} General pipeline deals by ${email}. Remaining pipeline deals: ${pipelineDeals.length}. Opportunities strictly preserved: ${opportunityDeals.length}.`);
    return {
      success: true,
      message: `Successfully cleaned ${deletedCount} pipeline deals under campaign 'General'.`,
      deletedCount,
      remainingPipeline: pipelineDeals.length,
      preservedOpportunities: opportunityDeals.length
    };
  },

  purgeOpportunityCampaign: async (campaignName, actorOrEmail) => {
    const email = typeof actorOrEmail === 'object' && actorOrEmail ? (actorOrEmail.email || actorOrEmail.fullName) : (actorOrEmail || 'admin@noventiq.com');
    if (typeof actorOrEmail === 'object' && actorOrEmail.role && !canUserManageUsers(actorOrEmail) && !canUserIngestAndPromote(actorOrEmail)) {
      return { error: 'Access Denied: Super Admin or Co-Admin required to purge opportunity records.', code: 403 };
    }
    const target = (campaignName || '').trim().toLowerCase();
    if (!target) {
      return { error: 'Campaign name is required for targeted opportunity purge.', code: 400 };
    }
    const initialOppCount = opportunityDeals.length;
    opportunityDeals = opportunityDeals.filter(o => {
      const camp = String(o.campaign || '').trim().toLowerCase();
      return camp !== target;
    });
    const deletedCount = initialOppCount - opportunityDeals.length;
    auditLogs.unshift({
      id: `log-${Date.now()}`,
      timestamp: new Date().toISOString(),
      operator: email,
      action: 'PURGE_OPPORTUNITY_CAMPAIGN',
      target: 'OPPORTUNITY_DATASTORE',
      details: `Purged ${deletedCount} opportunities under campaign '${campaignName}'. Remaining opportunities: ${opportunityDeals.length}. Pipeline deals strictly preserved: ${pipelineDeals.length}.`
    });

    saveData();
    if (azureSql.isAzureSqlConfigured()) {
      try {
        await azureSql.purgeOpportunityCampaignFromSql(campaignName);
      } catch (e) {
        console.warn(`[Azure SQL] Purge opportunity campaign '${campaignName}' note:`, e.message);
      }
    }

    console.log(`[DB] Cleaned ${deletedCount} opportunities under campaign '${campaignName}' by ${email}. Remaining opportunities: ${opportunityDeals.length}. Pipeline deals strictly preserved: ${pipelineDeals.length}.`);
    return {
      success: true,
      message: `Successfully cleaned ${deletedCount} opportunities under campaign '${campaignName}'.`,
      deletedCount,
      remainingOpportunities: opportunityDeals.length,
      preservedPipelineDeals: pipelineDeals.length
    };
  },

  purgeOpportunityData: async (actorOrEmail) => {
    const email = typeof actorOrEmail === 'object' && actorOrEmail ? (actorOrEmail.email || actorOrEmail.fullName) : (actorOrEmail || 'admin@noventiq.com');
    if (typeof actorOrEmail === 'object' && actorOrEmail.role && !canUserManageUsers(actorOrEmail) && !canUserIngestAndPromote(actorOrEmail)) {
      return { error: 'Access Denied: Super Admin or Co-Admin required to purge opportunity data.', code: 403 };
    }
    opportunityDeals = [];
    auditLogs.unshift({
      id: `log-${Date.now()}`,
      timestamp: new Date().toISOString(),
      operator: email,
      action: 'PURGE_OPPORTUNITY_DATA',
      target: 'OPPORTUNITY_DATASTORE',
      details: 'Opportunity Tracker purged to 0 records. Pipeline Deals and Users kept intact.'
    });
    saveData();
    if (azureSql.isAzureSqlConfigured()) {
      try {
        await azureSql.purgeOpportunityDataFromSql();
      } catch (e) {
        console.warn('[Azure SQL] Purge opportunity note:', e.message);
      }
    }
    console.log(`[DB] Opportunity Tracker successfully purged to 0 records by ${email}. Pipeline Deals (${pipelineDeals.length}) preserved.`);
    return { success: true, message: 'Opportunity records successfully purged to 0.', countOpportunities: 0, countPipeline: pipelineDeals.length };
  },

  purgeAllData: async (actorOrEmail) => {
    const email = typeof actorOrEmail === 'object' && actorOrEmail ? (actorOrEmail.email || actorOrEmail.fullName) : (actorOrEmail || 'admin@noventiq.com');
    if (typeof actorOrEmail === 'object' && actorOrEmail.role && !canUserManageUsers(actorOrEmail) && !canUserIngestAndPromote(actorOrEmail)) {
      return { error: 'Access Denied: Super Admin or Co-Admin required to purge data.', code: 403 };
    }
    pipelineDeals = [];
    opportunityDeals = [];
    auditLogs = [{
      id: `log-${Date.now()}`,
      timestamp: new Date().toISOString(),
      operator: email,
      action: 'PURGE_ALL_DATA',
      target: 'DATASTORE',
      details: 'Full datastore purge performed. Reset to zero-state (0 pipeline, 0 opportunities).'
    }];
    saveData();
    if (azureSql.isAzureSqlConfigured()) {
      try {
        await azureSql.purgeAllDataFromSql();
      } catch (e) {
        console.warn('[Azure SQL] Purge note:', e.message);
      }
    }
    console.log(`[DB] All datastores successfully purged to zero-state by ${email}.`);
    return { success: true, message: 'All pipeline and opportunity records successfully purged to zero-state.', countPipeline: 0, countOpportunities: 0 };
  },

  // --- REMARKS TIMELINE SYSTEM ---
  addDealRemark: (dealType, id, text, actor) => {
    const list = dealType === 'opportunity' ? opportunityDeals : pipelineDeals;
    const deal = list.find(d => d.id === id);
    if (!deal) return { error: 'Deal not found', code: 404 };

    if (!canUserEditDeal(actor, deal, 'remarks')) {
      return { error: 'Forbidden: You do not have permission to add remarks to this deal.', code: 403 };
    }

    deal.remarksHistory = safeRemarksArray(deal.remarksHistory, actor.fullName);
    const cleanText = String(text || '').trim();
    const nowMs = Date.now();
    const lastEntry = deal.remarksHistory[deal.remarksHistory.length - 1];
    const isDuplicateRapidSubmit = lastEntry &&
      String(lastEntry.text || '').trim() === cleanText &&
      String(lastEntry.authorEmail || '').toLowerCase() === String(actor.email || '').toLowerCase() &&
      lastEntry.timestamp && Math.abs(nowMs - new Date(lastEntry.timestamp).getTime()) < 5000;
    if (isDuplicateRapidSubmit) {
      return { success: true, deal, remarksHistory: deal.remarksHistory, deduplicated: true };
    }
    const entry = {
      timestamp: new Date(nowMs).toISOString(),
      author: actor.fullName,
      authorEmail: actor.email,
      role: actor.role,
      text: cleanText
    };
    deal.remarksHistory.push(entry);
    deal.remarks = entry.text;
    deal.updatedAt = new Date().toISOString();

    saveData();
    if (azureSql.isAzureSqlConfigured()) {
      if (dealType === 'opportunity') {
        azureSql.bulkSaveOpportunityDealsToSql([deal]).catch(e => console.warn(e.message));
      } else {
        azureSql.bulkSavePipelineDealsToSql([deal]).catch(e => console.warn(e.message));
      }
    }
    return { success: true, deal, remarksHistory: deal.remarksHistory };
  },

  // --- PHASE 2: COMPETITOR INGESTION & SMART UPSERT ENGINE ---
  ingestOpportunityRecords: (records, actor, options = {}) => {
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

    const campaign = (options && (options.campaign || options.campaignName)) || 'General';
    const batchId = 'batch-' + Date.now().toString().slice(-6);
    let importedCount = 0;
    let updatedCount = 0;

    function findField(obj, aliases) {
      if (!obj || typeof obj !== 'object') return undefined;
      for (const a of aliases) {
        if (obj[a] !== undefined && obj[a] !== null && String(obj[a]).trim() !== '') return obj[a];
      }
      const keys = Object.keys(obj);
      for (const a of aliases) {
        const cleanA = a.toLowerCase().replace(/[^a-z0-9]/g, '');
        const matchedKey = keys.find(k => k.toLowerCase().replace(/[^a-z0-9]/g, '') === cleanA);
        if (matchedKey && obj[matchedKey] !== undefined && obj[matchedKey] !== null && String(obj[matchedKey]).trim() !== '') {
          return obj[matchedKey];
        }
      }
      for (const a of aliases) {
        const cleanA = a.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (cleanA.length >= 4) {
          const matchedKey = keys.find(k => {
            const cleanK = k.toLowerCase().replace(/[^a-z0-9]/g, '');
            return cleanK.includes(cleanA);
          });
          if (matchedKey && obj[matchedKey] !== undefined && obj[matchedKey] !== null && String(obj[matchedKey]).trim() !== '') {
            return obj[matchedKey];
          }
        }
      }
      return undefined;
    }

    // Maps for fast matching: (1) Opportunity ID (2) Composite Key: (TenantName + Main Line Item + FiscalQuarter)
    const oppIdMap = new Map();
    const oppMap = new Map();
    opportunityDeals.forEach(o => {
      if (o.id) oppIdMap.set(String(o.id).trim().toLowerCase(), o);
      const t = (o.tenantName || o.customer || '').toLowerCase().trim();
      const m = (o.mainLineItem || o.revSumDivision || '').toLowerCase().trim();
      const f = (o.fiscalQuarter || '').toLowerCase().trim();
      oppMap.set(`${t}|${m}|${f}`, o);
    });

    records.forEach(rec => {
      const rawId = findField(rec, ['id', 'ID', 'OpportunityID', 'Opportunity ID', 'oppId', 'Opp ID']);
      const customer = String(findField(rec, ['customer', 'Customer', 'CustomerName', 'Customer Name', 'tenantName', 'TenantName', 'Tenant Name']) || '').trim();
      const tenant = String(findField(rec, ['tenantName', 'TenantName', 'Tenant Name']) || customer).trim();
      const fq = String(findField(rec, ['FiscalQuarter', 'Fiscal Quarter', 'fiscalQuarter', 'Quarter', 'quarter']) || '').trim();
      const rawBilling = findField(rec, ['Billing Type', 'billingType', 'BillingType', 'Billing', 'Terms', 'billing']);
      const billing = String(rawBilling || '').trim();
      const lineItem = String(findField(rec, ['Main Line Item', 'MainLineItem', 'mainLineItem', 'RevSumDivision', 'Rev Sum Division', 'revSumDivision', 'Product', 'Division']) || '').trim();
      const origEndDate = String(findField(rec, ['EndDate', 'End Date', 'endDate']) || '').trim();
      const shipDate = rec.shipDate || calcShipDate(origEndDate);
      const oppName = rec.oppName || buildOppName(fq, billing, lineItem, customer);
      const rawAm = String(findField(rec, ['AM', 'Owner', 'am', 'Account Manager']) || '').trim();
      const rawTeam = findField(rec, ['Team', 'team', 'TEAM', 'Assigned Team', 'Team Leader', 'assignedTeam']);
      const teamVal = rawTeam ? String(rawTeam).trim() : (rawAm ? getTeamForAM(rawAm) : 'Others');
      const rawRev = findField(rec, ['Revenue', 'revenue', 'Amount', 'Total Revenue']);
      const rev = parseFloat(rawRev || 0) || 0;
      const rawDealTranche = findField(rec, ['Deal $ Tranche', 'dealTranche', 'Deal Tranche', 'Deal Amount Tranche', 'Deal Amount', 'Tranche', 'Deal $', 'deal_tranche']);
      const dealTranche = String(rawDealTranche || '').trim();
      const rawSeats = findField(rec, ['Seats', 'seats', 'Seat Count', 'Total Seats', 'License Seats', 'Qty', 'Quantity']);
      const seats = rawSeats !== undefined && rawSeats !== null && String(rawSeats).trim() !== '' ? rawSeats : '';
      const rawCopilot = findField(rec, ['Copilot Eligible', 'copilotEligible', 'CopilotEligible', 'Copilot', 'copilot', 'Copilot Enabled', 'Copilot?']);
      const copilot = String(rawCopilot || '').trim();
      const rawStatus = findField(rec, ['Status', 'status']);
      const status = rawStatus ? String(rawStatus).trim() : '';
      const recCampaign = String(findField(rec, ['Campaign', 'campaign']) || campaign).trim();

      const compositeKey = `${tenant.toLowerCase()}|${lineItem.toLowerCase()}|${fq.toLowerCase()}`;
      let existing = null;
      if (rawId && oppIdMap.has(String(rawId).trim().toLowerCase())) {
        existing = oppIdMap.get(String(rawId).trim().toLowerCase());
      } else if (oppMap.has(compositeKey)) {
        existing = oppMap.get(compositeKey);
      }

      if (existing) {
        // Smart UPSERT: Update attributes without losing promotion state, remarks, or existing values
        if (rawTeam && String(rawTeam).trim()) {
          existing.team = String(rawTeam).trim();
        } else if (rawAm && (!existing.team || existing.team === 'Others')) {
          existing.team = getTeamForAM(rawAm);
        }

        if (rawAm && (!existing.am || existing.am.trim() === '')) {
          existing.am = rawAm;
        } else if (rawAm && rawAm !== existing.am) {
          existing.am = rawAm;
        }

        const existingStatusLower = String(existing.status || '').trim().toLowerCase();
        const incomingStatusLower = String(status || '').trim().toLowerCase();
        const hasManualOppStatus = Boolean(existing.statusUpdatedAt) && existingStatusLower && existingStatusLower !== 'open';
        const isIncomingTerminalOpp = ['won', 'lost', 'cancelled', 'canceled'].includes(incomingStatusLower);
        if (status && status !== existing.status && !(hasManualOppStatus && !isIncomingTerminalOpp)) {
          existing.status = status;
        }

        if (rev > 0) existing.revenue = rev;
        if (billing) existing.billingType = billing;
        if (dealTranche) existing.dealTranche = dealTranche;
        if (seats !== '') existing.seats = seats;
        if (copilot) existing.copilotEligible = copilot;
        if (origEndDate && !existing.endDate) existing.endDate = origEndDate;
        if (shipDate && !existing.shipDate) existing.shipDate = shipDate;
        if (recCampaign && (!existing.campaign || existing.campaign === 'General')) existing.campaign = recCampaign;

        existing.updatedAt = new Date().toISOString();
        updatedCount++;
      } else {
        // Insert new Opportunity
        const newId = rawId || ('OPP-' + (Math.floor(10000 + Math.random() * 90000)));
        const newOpp = {
          id: newId,
          fiscalQuarter: fq,
          oppName: oppName,
          subsidiary: String(findField(rec, ['Subsidiary', 'subsidiary']) || 'Malaysia').trim(),
          endDate: origEndDate,
          shipDate: shipDate,
          isMpl: String(findField(rec, ['Is MPL', 'isMpl', 'IsMPL']) || '').trim(),
          distributor: String(findField(rec, ['Distributor', 'distributor']) || '').trim(),
          reseller: String(findField(rec, ['Reseller', 'reseller']) || '').trim(),
          customer: customer,
          tenantName: tenant,
          am: rawAm,
          team: teamVal,
          mainLineItem: lineItem,
          revSumDivision: lineItem,
          segment: String(findField(rec, ['Segment', 'segment']) || '').trim(),
          billingType: billing,
          dealTranche: dealTranche,
          revenue: rev,
          profit: 0,
          marginPct: 0,
          seats: seats,
          copilotEligible: copilot,
          stage: rec.stage || 'Open',
          status: status || 'Open',
          isPromoted: false,
          campaign: recCampaign,
          importBatchId: batchId,
          remarks: rec.remarks || '',
          remarksHistory: rec.remarks ? [{ timestamp: new Date().toISOString(), author: actor.fullName, authorEmail: actor.email, text: rec.remarks }] : [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };

        oppIdMap.set(String(newId).trim().toLowerCase(), newOpp);
        oppMap.set(compositeKey, newOpp);
        opportunityDeals.unshift(newOpp);
        importedCount++;
      }
    });

    saveData();
    if (azureSql.isAzureSqlConfigured()) {
      azureSql.bulkSaveOpportunityDealsToSql(opportunityDeals).catch(e => console.warn('[Azure SQL] Ingestion sync note:', e.message));
    }
    return { success: true, importedCount, updatedCount, batchId, campaignName: campaign };
  },
  ingestCompetitorRecords: (records, actor, options) => {
    return module.exports.ingestOpportunityRecords(records, actor, options);
  },

  // --- PIPELINE INGESTION & SMART CREATIO RECONCILIATION ENGINE ---
  ingestPipelineRecords: (records, actor, options = {}) => {
    if (!canUserIngestAndPromote(actor)) {
      throw new Error('Access Denied: Only Super Admin and Co-Admin can ingest pipeline files.');
    }

    let importedCount = 0;
    let updatedCount = 0;
    let removedCount = 0;
    const matchedOrCreatedIds = new Set();
    const idMap = new Map();
    const guidMap = new Map();
    const lineIdMap = new Map();
    pipelineDeals.forEach(d => {
      if (d.id) idMap.set(String(d.id).trim().toLowerCase(), d);
      if (d.rowGuid) guidMap.set(String(d.rowGuid).trim().toLowerCase(), d);
      if (d.lineId) lineIdMap.set(String(d.lineId).trim().toLowerCase(), d);
    });

    function formatExcelDateStr(v) {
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

    const downgradedEvents = [];

    records.forEach(rec => {
      // Handle both raw spreadsheet keys (Management Report) and camelCase payload keys
      const rowGuid = String(rec['Id'] || rec.rowGuid || '').trim();
      const lineId = String(rec['Line ID'] || rec.lineId || '').trim();
      const oppId = String(rec['Opportunity ID'] || rec.oppId || rec.id || rec.ID || '').trim();
      const customer = String(rec['Customer (Account)'] || rec.customer || rec.Customer || rec['Customer Name'] || '').trim();
      if (!oppId && !customer && !rowGuid) return;

      // Check existing deal by unique rowGuid, then lineId (only if no conflicting rowGuid), then oppId (only if no conflicting rowGuid/lineId)
      let existing = null;
      if (rowGuid && guidMap.has(rowGuid.toLowerCase())) {
        existing = guidMap.get(rowGuid.toLowerCase());
      } else if (lineId && lineIdMap.has(lineId.toLowerCase())) {
        const candidate = lineIdMap.get(lineId.toLowerCase());
        const sameGuid = !rowGuid || !candidate.rowGuid || candidate.rowGuid.toLowerCase() === rowGuid.toLowerCase();
        if (sameGuid) {
          existing = candidate;
        }
      } else if (oppId && idMap.has(oppId.toLowerCase())) {
        const candidate = idMap.get(oppId.toLowerCase());
        const sameGuid = !rowGuid || !candidate.rowGuid || candidate.rowGuid.toLowerCase() === rowGuid.toLowerCase();
        const sameLine = !lineId || !candidate.lineId || candidate.lineId.toLowerCase() === lineId.toLowerCase();
        if (sameGuid && sameLine) {
          existing = candidate;
        }
      }

      // Unique deal key: always keep APAC prefix so SQL sync never drops multi-milestone lines, and stay <= 50 chars
      let id = '';
      if (existing) {
        id = existing.id;
      } else if (oppId && !idMap.has(oppId.toLowerCase())) {
        id = oppId.slice(0, 50);
      } else {
        const basePrefix = oppId || 'APAC';
        const suffix = lineId ? lineId.replace(/^S\./i, '') : (rowGuid ? rowGuid.slice(0, 8) : String(pipelineDeals.length + importedCount + 1000));
        let candidateId = `${basePrefix}__${suffix}`.slice(0, 50);
        if (idMap.has(candidateId.toLowerCase()) && rowGuid) {
          candidateId = `${basePrefix}__${rowGuid.slice(0, 8)}`.slice(0, 50);
        }
        if (idMap.has(candidateId.toLowerCase())) {
          candidateId = `${basePrefix}__${pipelineDeals.length + importedCount + 1}`.slice(0, 50);
        }
        id = candidateId;
      }
      const invoiceAmount = parseFloat(
        rec['Invoice amount, $'] !== undefined ? rec['Invoice amount, $'] :
          (rec.invoiceAmount !== undefined ? rec.invoiceAmount :
            (rec.revenue !== undefined ? rec.revenue :
              (rec.Revenue !== undefined ? rec.Revenue : 0)))
      ) || 0;

      const profit = parseFloat(
        rec['Profit, $'] !== undefined ? rec['Profit, $'] :
          (rec.profit !== undefined ? rec.profit :
            (rec.Profit !== undefined ? rec.Profit : 0))
      ) || 0;

      const cost = invoiceAmount > profit ? invoiceAmount - profit : (parseFloat(rec.cost || rec.Cost) || 0);
      const marginPct = invoiceAmount > 0 ? parseFloat(((profit / invoiceAmount) * 100).toFixed(2)) : 0.0;

      const am = String(rec['Opportunity owner'] || rec.am || rec.AM || rec.Owner || '').trim();
      const rawTeam = String(rec['Sales Team'] !== undefined ? rec['Sales Team'] : (rec.team !== undefined ? rec.team : (rec.Team !== undefined ? rec.Team : ''))).trim();
      let team = 'Others';
      if (rawTeam && rawTeam !== '0' && rawTeam.toLowerCase() !== 'null' && rawTeam.toLowerCase() !== 'undefined') {
        const lower = rawTeam.toLowerCase();
        if (lower.includes('eddie')) team = 'Eddie';
        else if (lower.includes('lily')) team = 'Lily';
        else if (lower.includes('edwin')) team = 'Edwin';
        else team = 'Others';
      } else {
        team = getTeamForAM(am) || 'Others';
      }

      const status = String(rec['Status'] || rec.status || rec.Status || 'Open').trim();
      const oppName = String(rec['Opportunity name'] || rec.oppName || rec.OpportunityName || rec['Opportunity Name'] || '').trim();
      const campaign = String(rec['Campaign'] || rec.campaign || rec.Campaign || '').trim();
      const estInvDate = formatExcelDateStr(rec['Est. Inv. Date'] || rec.estInvDate || rec.shipDate || rec.ShipDate || rec['Ship Date'] || '');
      const createdOn = formatExcelDateStr(rec['Created on'] || rec['Created On'] || rec.createdOn || (rec.details && rec.details.createdOn) || '');
      const quarter = calculateNoventiqQuarter(estInvDate || createdOn);
      const commitmentLevel = String(rec['Commitment Level'] || rec.commitmentLevel || rec.stage || rec.Stage || rec.Stages || 'Uncommitted').trim();
      const solutionFamily = String(rec['Solution Family'] || rec.solutionFamily || rec.lob || rec.LOB || 'Software & Cloud').trim();
      const solutionSales = String(rec['Solution Sales'] || rec.solutionSales || rec.ss || rec.SS || '').trim();
      const projectManager = String(rec['Project Manager'] || rec.projectManager || rec.pm || rec.PM || '').trim();
      const paymentNature = String(
        rec['Payment nature'] || rec['Payment Nature'] || rec.paymentNature ||
        (rec.rawAttributes && (rec.rawAttributes['Payment nature'] || rec.rawAttributes['Payment Nature'])) || ''
      ).trim();

      const noteVal = String(rec['Notes'] || rec.notes || rec['Description'] || rec.description || rec['Remarks'] || rec.remarks || '').trim();
      const details = {
        accountId: String(rec['Account ID'] || (rec.details && rec.details.accountId) || '').trim(),
        createdOn,
        solutionGroup: String(rec['Solution Group'] || (rec.details && rec.details.solutionGroup) || '').trim(),
        solutionSubGroup: String(rec['Solution Sub-Group'] || (rec.details && rec.details.solutionSubGroup) || '').trim(),
        mainLineItem: String(rec['Main Line Item'] || rec.mainLineItem || (rec.details && rec.details.mainLineItem) || '').trim(),
        notes: String(rec['Notes'] || rec.notes || (rec.details && rec.details.notes) || '').trim(),
        description: String(rec['Description'] || rec.description || (rec.details && rec.details.description) || '').trim()
      };

      // Raw attributes preservation: keep all 83 columns
      let rawAttributes = rec.rawAttributes || {};
      if (Object.keys(rawAttributes).length === 0) {
        rawAttributes = { ...rec };
      }

      if (existing) {
        // Smart Re-Upload: Update financial values while PRESERVING user-modified overrides:
        // 1. isNewCustomer is locked & preserved!
        // 2. remarksHistory is preserved & never erased!
        // Note: Incoming spreadsheet represents official data, so do NOT mark incoming deals as pending Creatio sync.
        // In-app changes made by users in updatePipelineDeal are what set needsCreatioSync.

        // Detect Commit Level Downgrade on Excel Management Report ingestion BEFORE overwriting
        const downgradeInfo = detectCommitDowngrade(
          existing.stage || existing.commitmentLevel,
          existing.status,
          commitmentLevel || existing.commitmentLevel,
          status || existing.status
        );
        if (downgradeInfo) {
          existing.commitDowngradeFlag = true;
          existing.commitDowngradeLog = Array.isArray(existing.commitDowngradeLog) ? existing.commitDowngradeLog : [];
          const ev = {
            timestamp: new Date().toISOString(),
            changedBy: actor ? (actor.fullName || actor.email || 'Excel Import') : 'Excel Import',
            changedByEmail: actor ? (actor.email || '') : '',
            source: 'Excel Management Report',
            field: downgradeInfo.field,
            from: downgradeInfo.from,
            to: downgradeInfo.to
          };
          existing.commitDowngradeLog.push(ev);
          downgradedEvents.push({ deal: existing, event: ev });
        }

        const prevInvDate = existing.estInvDate || existing.shipDate;
        const prevQuarter = existing.quarter || calculateNoventiqQuarter(prevInvDate || existing.createdOn);
        // Preserve in-app manual Status overrides (e.g. Won, Slipped, Submitted, Project) when incoming Excel still has non-terminal status (Open, In Progress, Submitted, etc.)
        const incomingStatusLower = String(status || '').trim().toLowerCase();
        const existingStatusLower = String(existing.status || '').trim().toLowerCase();
        const hasManualStatus = Boolean(existing.needsCreatioSync || existing.statusUpdatedAt) && existingStatusLower && existingStatusLower !== 'open';
        const isIncomingTerminal = ['won', 'lost', 'cancelled', 'canceled'].includes(incomingStatusLower);
        if (!(hasManualStatus && !isIncomingTerminal)) {
          existing.status = status || existing.status;
        }
        existing.estInvDate = estInvDate || existing.estInvDate;
        existing.shipDate = existing.estInvDate;
        existing.createdOn = createdOn || existing.createdOn || (existing.details && existing.details.createdOn) || '';
        existing.quarter = calculateNoventiqQuarter(existing.estInvDate || existing.shipDate || existing.createdOn);
        const deferInfo = detectQuarterDeferral(prevInvDate, prevQuarter, existing.estInvDate, existing.quarter);
        if (deferInfo) {
          existing.deferredFlag = true;
          existing.deferredFromQuarter = deferInfo.fromQuarter;
          existing.deferredToQuarter = deferInfo.toQuarter;
          existing.deferredAt = new Date().toISOString();
        }
        // Strictly preserve existing.needsCreatioSync and existing.creatioDiff across re-uploads!
        existing.am = am || existing.am;
        existing.team = team || existing.team;
        existing.solutionSales = solutionSales || existing.solutionSales;
        existing.ss = existing.solutionSales;
        // Strictly preserve existing.projectManager across Excel re-uploads (assigned once, never overwritten as blank)
        const preservedPm = projectManager || existing.projectManager || existing.pm || (existing.details && existing.details.projectManager) || '';
        existing.projectManager = preservedPm;
        existing.pm = preservedPm;
        if (!existing.details) existing.details = {};
        if (preservedPm) existing.details.projectManager = preservedPm;
        existing.customer = customer || existing.customer;
        existing.oppName = oppName || existing.oppName;
        existing.commitmentLevel = commitmentLevel || existing.commitmentLevel;
        existing.stage = existing.commitmentLevel;
        existing.solutionFamily = solutionFamily || existing.solutionFamily;
        existing.lob = existing.solutionFamily;
        existing.paymentNature = paymentNature || existing.paymentNature || '';
        existing.oppId = oppId || existing.oppId || existing.id;
        if (rowGuid) existing.rowGuid = rowGuid;
        if (lineId) existing.lineId = lineId;
        existing.campaign = campaign || existing.campaign;
        const mfgIn = String(rec['Manufacturer'] || rec['Associated Manufacturer'] || rec['Dynamics Vendor'] || rec['Vendor'] || rec.manufacturer || '').trim();
        if (mfgIn) existing.manufacturer = mfgIn;
        const lpIn = extractLicensingProgram(rec);
        if (lpIn) existing.licensingProgram = lpIn;
        existing.invoiceAmount = invoiceAmount;
        existing.revenue = invoiceAmount;
        existing.cost = cost;
        existing.profit = profit;
        existing.marginPct = marginPct;
        if (!existing.details) existing.details = {};
        if (details.accountId) existing.details.accountId = details.accountId;
        if (details.createdOn) existing.details.createdOn = details.createdOn;
        if (details.solutionGroup) existing.details.solutionGroup = details.solutionGroup;
        if (details.solutionSubGroup) existing.details.solutionSubGroup = details.solutionSubGroup;
        if (details.mainLineItem) existing.details.mainLineItem = details.mainLineItem;
        if (details.notes) existing.details.notes = details.notes;
        if (details.description) existing.details.description = details.description;
        existing.rawAttributes = Object.assign({}, existing.rawAttributes || {}, rawAttributes);
        existing.updatedAt = new Date().toISOString();
        matchedOrCreatedIds.add(String(existing.id).toLowerCase());
        updatedCount++;
      } else {
        // Add brand new pipeline deal
        const rawRemark = String(rec.Remarks || rec.remarks || rec['Notes'] || rec.notes || '').trim();
        const newDeal = {
          id,
          oppId: oppId || id,
          rowGuid,
          lineId,
          status: status || 'Open',
          createdOn,
          estInvDate,
          shipDate: estInvDate,
          am,
          team,
          solutionSales,
          ss: solutionSales,
          projectManager,
          pm: projectManager,
          customer,
          oppName,
          commitmentLevel,
          stage: commitmentLevel,
          solutionFamily,
          lob: solutionFamily,
          paymentNature,
          manufacturer: String(rec['Manufacturer'] || rec['Associated Manufacturer'] || rec['Dynamics Vendor'] || rec['Vendor'] || rec.manufacturer || 'Microsoft').trim(),
          licensingProgram: extractLicensingProgram(rec),
          mainLineItem: details.mainLineItem,
          quarter,
          invoiceAmount,
          revenue: invoiceAmount,
          cost,
          profit,
          marginPct,
          campaign,
          isNewCustomer: 'Existing', // Default to Existing, user can change to New Logo
          customerType: 'Existing',
          remarks: rawRemark,
          remarksHistory: rawRemark ? [{ timestamp: details.createdOn ? new Date(details.createdOn).toISOString() : new Date().toISOString(), author: 'Creatio (system)', authorEmail: 'creatio@noventiq.com', role: 'System', text: rawRemark }] : [],
          needsCreatioSync: false,
          creatioDiff: [],
          creatioSyncedBy: null,
          creatioSyncedAt: null,
          commitDowngradeFlag: false,
          commitDowngradeLog: [],
          details,
          rawAttributes,
          createdAt: details.createdOn ? new Date(details.createdOn).toISOString() : new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };
        idMap.set(id.toLowerCase(), newDeal);
        if (rowGuid) guidMap.set(rowGuid.toLowerCase(), newDeal);
        if (lineId) lineIdMap.set(lineId.toLowerCase(), newDeal);
        pipelineDeals.unshift(newDeal);
        matchedOrCreatedIds.add(String(newDeal.id).toLowerCase());
        importedCount++;
      }
    });

    let removedIds = [];
    if (options && options.pruneMissing && records.length >= 100 && matchedOrCreatedIds.size > 0) {
      removedIds = pipelineDeals
        .filter(d => !matchedOrCreatedIds.has(String(d.id).toLowerCase()))
        .map(d => d.id);
      if (removedIds.length > 0) {
        pipelineDeals = pipelineDeals.filter(d => matchedOrCreatedIds.has(String(d.id).toLowerCase()));
        removedCount = removedIds.length;
      }
    }

    normalizeTeams(pipelineDeals);
    const nowIso = new Date().toISOString();
    const uploader = (actor && (actor.fullName || actor.email)) || 'System';
    lastRefreshMeta = {
      refreshedAt: nowIso,
      refreshedBy: uploader,
      source: 'Report Upload (.xlsx)'
    };
    auditLogs.unshift({
      id: `log-${Date.now()}`,
      timestamp: nowIso,
      operator: uploader,
      action: 'INGEST_PIPELINE',
      target: 'PIPELINE_DATASTORE',
      details: `Uploaded ${records.length} pipeline rows (${importedCount} new, ${updatedCount} updated)`
    });
    saveData();
    let syncPromise = null;
    if (azureSql.isAzureSqlConfigured()) {
      syncPromise = (async () => {
        if (removedIds.length > 0 && typeof azureSql.deletePipelineDealsByIdsFromSql === 'function') {
          await azureSql.deletePipelineDealsByIdsFromSql(removedIds).catch(e => console.warn('[Azure SQL] Prune stale note:', e.message));
        }
        return await azureSql.bulkSavePipelineDealsToSql(pipelineDeals);
      })();
      if (typeof azureSql.logAuditToSql === 'function') {
        azureSql.logAuditToSql('PIPELINE_DATASTORE', 'INGEST', 'INGEST_PIPELINE', null, lastRefreshMeta, uploader)
          .catch(e => console.warn('[Azure SQL] Ingest audit log note:', e.message));
      }
    }
    return { success: true, importedCount, updatedCount, removedCount, downgradedEvents, refreshMeta: { ...lastRefreshMeta }, syncPromise };
  },

  clearCommitDowngradeFlag: (id, currentUser) => {
    if (!canUserIngestAndPromote(currentUser)) {
      return { error: 'Forbidden: Only Super Admin and Co-Admin can clear Commit Downgrade flags.', code: 403 };
    }
    const deal = pipelineDeals.find(d =>
      String(d.id).toLowerCase() === String(id).toLowerCase() ||
      (d.rowGuid && d.rowGuid.toLowerCase() === String(id).toLowerCase())
    );
    if (!deal) return { error: 'Deal not found', code: 404 };
    deal.commitDowngradeFlag = false;
    deal.commitDowngradeClearedBy = currentUser ? (currentUser.fullName || currentUser.email) : 'Admin';
    deal.commitDowngradeClearedAt = new Date().toISOString();
    deal.updatedAt = new Date().toISOString();

    auditLogs.push({
      auditId: Date.now(),
      entityType: 'PipelineDeal',
      entityId: id,
      action: 'CLEAR_COMMIT_DOWNGRADE_FLAG',
      newValues: { commitDowngradeFlag: false, clearedBy: deal.commitDowngradeClearedBy, clearedAt: deal.commitDowngradeClearedAt },
      changedBy: currentUser ? currentUser.email : 'system',
      timestamp: new Date().toISOString()
    });

    saveData();
    if (azureSql.isAzureSqlConfigured()) {
      azureSql.bulkSavePipelineDealsToSql([deal]).catch(err => console.error('[Azure SQL] Sync error on clearCommitDowngradeFlag:', err.message));
    }
    return { success: true, deal };
  },

  // --- CREATIO CRM SYNC ACTIONS ---
  markDealCreatioSynced: (id, currentUser) => {
    const deal = pipelineDeals.find(d => String(d.id).toLowerCase() === String(id).toLowerCase() || (d.rowGuid && d.rowGuid.toLowerCase() === String(id).toLowerCase()));
    if (!deal) return { error: 'Deal not found', code: 404 };
    deal.needsCreatioSync = false;
    deal.creatioSyncedBy = currentUser ? (currentUser.fullName || currentUser.email) : 'User';
    deal.creatioSyncedAt = new Date().toISOString();
    deal.creatioDiff = [];
    deal.updatedAt = new Date().toISOString();

    auditLogs.push({
      auditId: Date.now(),
      entityType: 'PipelineDeal',
      entityId: id,
      action: 'CREATIO_SYNC_CONFIRMED',
      newValues: { needsCreatioSync: false, creatioSyncedBy: deal.creatioSyncedBy, creatioSyncedAt: deal.creatioSyncedAt },
      changedBy: currentUser ? currentUser.email : 'system',
      timestamp: new Date().toISOString()
    });

    saveData();
    if (azureSql.isAzureSqlConfigured()) {
      azureSql.bulkSavePipelineDealsToSql([deal]).catch(err => console.error('[Azure SQL] Sync error on markCreatioSynced:', err.message));
    }
    return { success: true, deal };
  },

  markBatchCreatioSynced: (ids, currentUser) => {
    if (!Array.isArray(ids) || ids.length === 0) return { success: true, updatedCount: 0 };
    const idSet = new Set(ids.map(s => String(s).toLowerCase()));
    let count = 0;
    const modifiedDeals = [];
    pipelineDeals.forEach(deal => {
      const matchId = String(deal.id).toLowerCase();
      const matchGuid = deal.rowGuid ? String(deal.rowGuid).toLowerCase() : '';
      if (idSet.has(matchId) || (matchGuid && idSet.has(matchGuid))) {
        deal.needsCreatioSync = false;
        deal.creatioSyncedBy = currentUser ? (currentUser.fullName || currentUser.email) : 'User';
        deal.creatioSyncedAt = new Date().toISOString();
        deal.creatioDiff = [];
        deal.updatedAt = new Date().toISOString();
        modifiedDeals.push(deal);
        count++;
      }
    });
    saveData();
    if (azureSql.isAzureSqlConfigured() && modifiedDeals.length > 0) {
      azureSql.bulkSavePipelineDealsToSql(modifiedDeals).catch(err => console.error('[Azure SQL] Sync error on markBatchCreatioSynced:', err.message));
    }
    return { success: true, updatedCount: count };
  },

  // --- PROMOTE OPPORTUNITY TO PIPELINE WITH CREATIO ID & REVENUE ---
  promoteOpportunityToPipeline: (oppId, confirmationDetailsOrActor, maybeActor) => {
    let confirmationDetails = {};
    let actor = maybeActor;
    if (!maybeActor && confirmationDetailsOrActor && confirmationDetailsOrActor.email) {
      actor = confirmationDetailsOrActor;
      confirmationDetails = {};
    } else {
      confirmationDetails = confirmationDetailsOrActor || {};
      if (!actor) actor = { fullName: 'Super Administrator', email: 'admin@noventiq.com', role: 'SuperAdmin' };
    }

    const opp = opportunityDeals.find(o => o.id === oppId);
    if (!opp) return { error: 'Opportunity not found', code: 404 };
    if (opp.isPromoted) return { error: 'Opportunity is already confirmed and transferred to Pipeline.', code: 400 };

    if (!canUserIngestAndPromote(actor) && !canUserEditDeal(actor, opp)) {
      return { error: 'Access Denied: Only Super Admin, Co-Admin or assigned deal owner can confirm opportunities.', code: 403 };
    }

    let creatioId = (confirmationDetails && confirmationDetails.creatioId ? String(confirmationDetails.creatioId).trim() : '');
    if (!creatioId) {
      creatioId = opp.creatioId || ('APAC-' + (pipelineDeals.length + 35000));
    }

    const existingDeal = pipelineDeals.find(d => d.id.toLowerCase() === creatioId.toLowerCase());
    if (existingDeal) {
      return { error: `A deal with Creatio ID '${creatioId}' already exists in Pipeline Tracker.`, code: 400 };
    }

    const confirmedRev = confirmationDetails && confirmationDetails.confirmedRevenue !== undefined && confirmationDetails.confirmedRevenue !== null && confirmationDetails.confirmedRevenue !== ''
      ? parseFloat(confirmationDetails.confirmedRevenue)
      : (parseFloat(opp.revenue) || 0);

    opp.isPromoted = true;
    opp.stage = 'Confirmed';
    opp.status = 'Won';
    opp.creatioId = creatioId;
    opp.revenue = confirmedRev;
    opp.updatedAt = new Date().toISOString();

    opp.remarksHistory = safeRemarksArray(opp.remarksHistory, actor.fullName);
    opp.remarksHistory.push({
      timestamp: new Date().toISOString(),
      author: actor.fullName,
      authorEmail: actor.email,
      role: actor.role,
      text: `Confirmed & Transferred to Pipeline Tracker under Creatio ID: ${creatioId} (Confirmed Rev: $${confirmedRev.toLocaleString()})`
    });

    const cust = opp.customer || opp.tenantName || 'Opportunity Customer';
    const oppTitle = opp.oppName || `${opp.fiscalQuarter || 'FY27'} - ${cust}`;
    const isNewCustomer = Boolean(confirmationDetails && (confirmationDetails.isNewCustomer || confirmationDetails.customerType === 'New'));
    opp.isNewCustomer = isNewCustomer;
    opp.customerType = isNewCustomer ? 'New' : 'Existing';

    const newDeal = {
      id: creatioId,
      status: 'Won',
      shipDate: addOneYearToDate(opp.endDate || opp.shipDate),
      am: opp.am || actor.fullName,
      team: (opp.team && opp.team !== '0' && opp.team !== 0) ? opp.team : (getTeamForAM(opp.am || actor.fullName) || 'Others'),
      ss: (confirmationDetails && confirmationDetails.ss) || '',
      customer: cust,
      isNewCustomer: isNewCustomer,
      customerType: isNewCustomer ? 'New' : 'Existing',
      oppName: oppTitle,
      stage: (confirmationDetails && confirmationDetails.stage) || 'Uncommitted',
      solutionFamily: opp.mainLineItem || opp.revSumDivision || 'Software & Cloud',
      manufacturer: 'Microsoft',
      lob: 'Software & Cloud',
      mainLineItem: opp.mainLineItem || opp.revSumDivision || '',
      quarter: opp.fiscalQuarter || 'Q3',
      revenue: confirmedRev,
      cost: confirmedRev,
      profit: 0,
      marginPct: 0,
      campaign: opp.campaign || 'General',
      promotedFromOppId: opp.id,
      remarks: (confirmationDetails && confirmationDetails.remarks) || `Promoted from Opportunity ${opp.id} (Campaign: ${opp.campaign || 'General'})`,
      remarksHistory: [
        ...(safeRemarksArray(opp.remarksHistory, actor.fullName).map(r => ({ ...r }))),
        ...(confirmationDetails && confirmationDetails.remarks ? [{
          timestamp: new Date().toISOString(),
          author: actor.fullName,
          authorEmail: actor.email,
          role: actor.role,
          text: confirmationDetails.remarks
        }] : [])
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    pipelineDeals.unshift(newDeal);
    saveData();
    if (azureSql.isAzureSqlConfigured()) {
      azureSql.bulkSavePipelineDealsToSql([newDeal]).catch(err => console.error('[Azure SQL] Sync error on promote (pipeline):', err.message));
      azureSql.bulkSaveOpportunityDealsToSql([opp]).catch(err => console.error('[Azure SQL] Sync error on promote (opportunity):', err.message));
    }
    return { success: true, deal: newDeal, opportunity: opp };
  },

  // --- SYSTEM FORECAST TARGETS & QUOTAS ---
  getTargets: () => {
    return {
      fiscalYear: systemTargets.fiscalYear || 'FY27',
      revTarget: systemTargets.revTarget,
      gpTarget: systemTargets.gpTarget,
      qTargets: { ...systemTargets.qTargets },
      monthlyGpTargets: { ...systemTargets.monthlyGpTargets },
      teamTargets: JSON.parse(JSON.stringify(systemTargets.teamTargets || {})),
      amTargets: JSON.parse(JSON.stringify(systemTargets.amTargets || DEFAULT_TARGETS.amTargets || {})),
      amQuotaProfiles: JSON.parse(JSON.stringify(systemTargets.amQuotaProfiles || DEFAULT_TARGETS.amQuotaProfiles || {})),
      teamQuotaProfiles: JSON.parse(JSON.stringify(systemTargets.teamQuotaProfiles || DEFAULT_TARGETS.teamQuotaProfiles || {})),
      actualMarginMonthly: { ...(systemTargets.actualMarginMonthly || DEFAULT_TARGETS.actualMarginMonthly) },
      actualMarginQuarterly: { ...(systemTargets.actualMarginQuarterly || DEFAULT_TARGETS.actualMarginQuarterly) },
      actualMarginMonthlyByTeam: JSON.parse(JSON.stringify(systemTargets.actualMarginMonthlyByTeam || {})),
      actualMarginQuarterlyByTeam: JSON.parse(JSON.stringify(systemTargets.actualMarginQuarterlyByTeam || {})),
      actualMarginMonthlyByAM: JSON.parse(JSON.stringify(systemTargets.actualMarginMonthlyByAM || {})),
      actualMarginQuarterlyByAM: JSON.parse(JSON.stringify(systemTargets.actualMarginQuarterlyByAM || {})),
      actualRevenueMonthly: { ...(systemTargets.actualRevenueMonthly || DEFAULT_TARGETS.actualRevenueMonthly) },
      actualRevenueQuarterly: { ...(systemTargets.actualRevenueQuarterly || DEFAULT_TARGETS.actualRevenueQuarterly) },
      actualRevenueMonthlyByTeam: JSON.parse(JSON.stringify(systemTargets.actualRevenueMonthlyByTeam || {})),
      actualRevenueQuarterlyByTeam: JSON.parse(JSON.stringify(systemTargets.actualRevenueQuarterlyByTeam || {})),
      actualRevenueMonthlyByAM: JSON.parse(JSON.stringify(systemTargets.actualRevenueMonthlyByAM || {})),
      actualRevenueQuarterlyByAM: JSON.parse(JSON.stringify(systemTargets.actualRevenueQuarterlyByAM || {})),
      amRevTargets: JSON.parse(JSON.stringify(systemTargets.amRevTargets || {})),
      fy26Q4Actuals: JSON.parse(JSON.stringify(systemTargets.fy26Q4Actuals || DEFAULT_TARGETS.fy26Q4Actuals)),
      ssManagerTargets: JSON.parse(JSON.stringify(systemTargets.ssManagerTargets || {})),
      ssTeamTargets: JSON.parse(JSON.stringify(systemTargets.ssTeamTargets || {})),
      ssMemberTargets: JSON.parse(JSON.stringify(systemTargets.ssMemberTargets || {})),
      ssActualMarginMonthlyByTeam: JSON.parse(JSON.stringify(systemTargets.ssActualMarginMonthlyByTeam || {})),
      ssActualMarginMonthlyByMember: JSON.parse(JSON.stringify(systemTargets.ssActualMarginMonthlyByMember || {})),
      ssActualRevenueMonthlyByTeam: JSON.parse(JSON.stringify(systemTargets.ssActualRevenueMonthlyByTeam || {})),
      ssActualRevenueMonthlyByMember: JSON.parse(JSON.stringify(systemTargets.ssActualRevenueMonthlyByMember || {}))
    };
  },
  getScopedTargets: (currentUser) => {
    const full = module.exports.getTargets();
    if (!currentUser || !currentUser.role) return full;
    const role = currentUser.role;
    if (role === 'SuperAdmin' || role === 'Admin' || role === 'CoAdmin' || role === 'Management' || role === 'SolutionSalesManager' || role === 'Viewer') {
      return full;
    }
    const emptyBase = {
      fiscalYear: full.fiscalYear,
      revTarget: 0,
      gpTarget: 0,
      qTargets: { Q1: 0, Q2: 0, Q3: 0, Q4: 0 },
      monthlyGpTargets: {},
      teamTargets: {},
      amTargets: {},
      amRevTargets: {},
      amQuotaProfiles: {},
      teamQuotaProfiles: {},
      actualMarginMonthly: {},
      actualMarginQuarterly: { Q1: 0, Q2: 0, Q3: 0, Q4: 0 },
      actualMarginMonthlyByTeam: {},
      actualMarginQuarterlyByTeam: {},
      actualMarginMonthlyByAM: {},
      actualMarginQuarterlyByAM: {},
      actualRevenueMonthly: {},
      actualRevenueQuarterly: { Q1: 0, Q2: 0, Q3: 0, Q4: 0 },
      actualRevenueMonthlyByTeam: {},
      actualRevenueQuarterlyByTeam: {},
      actualRevenueMonthlyByAM: {},
      actualRevenueQuarterlyByAM: {},
      fy26Q4Actuals: {},
      ssManagerTargets: {},
      ssTeamTargets: {},
      ssMemberTargets: {},
      ssActualMarginMonthlyByTeam: {},
      ssActualMarginMonthlyByMember: {},
      ssActualRevenueMonthlyByTeam: {},
      ssActualRevenueMonthlyByMember: {}
    };
    const pickMatchingKey = (obj, targetName) => {
      if (!obj || typeof obj !== 'object' || !targetName) return {};
      const out = {};
      Object.keys(obj).forEach(k => {
        if (namesMatchTokenOrder(k, targetName)) out[k] = obj[k];
      });
      return out;
    };
    if (role === 'AccountManager') {
      return {
        ...emptyBase,
        amTargets: pickMatchingKey(full.amTargets, currentUser.fullName),
        amRevTargets: pickMatchingKey(full.amRevTargets, currentUser.fullName),
        amQuotaProfiles: pickMatchingKey(full.amQuotaProfiles, currentUser.fullName),
        actualMarginMonthlyByAM: pickMatchingKey(full.actualMarginMonthlyByAM, currentUser.fullName),
        actualMarginQuarterlyByAM: pickMatchingKey(full.actualMarginQuarterlyByAM, currentUser.fullName),
        actualRevenueMonthlyByAM: pickMatchingKey(full.actualRevenueMonthlyByAM, currentUser.fullName),
        actualRevenueQuarterlyByAM: pickMatchingKey(full.actualRevenueQuarterlyByAM, currentUser.fullName)
      };
    }
    if (role === 'TeamLeader') {
      const teamName = String(currentUser.assignedTeam || '').trim();
      const teamAMNames = new Set(
        users
          .filter(u => u && String(u.assignedTeam || '').toLowerCase() === teamName.toLowerCase())
          .map(u => u.fullName)
      );
      pipelineDeals.forEach(d => {
        if (String(d.team || '').toLowerCase() === teamName.toLowerCase() && d.am) teamAMNames.add(d.am);
      });
      const pickTeamAMs = (obj) => {
        if (!obj || typeof obj !== 'object') return {};
        const out = {};
        Object.keys(obj).forEach(k => {
          if (Array.from(teamAMNames).some(amN => namesMatchTokenOrder(k, amN))) out[k] = obj[k];
        });
        return out;
      };
      return {
        ...emptyBase,
        teamTargets: pickMatchingKey(full.teamTargets, teamName),
        teamQuotaProfiles: pickMatchingKey(full.teamQuotaProfiles, teamName),
        actualMarginMonthlyByTeam: pickMatchingKey(full.actualMarginMonthlyByTeam, teamName),
        actualMarginQuarterlyByTeam: pickMatchingKey(full.actualMarginQuarterlyByTeam, teamName),
        actualRevenueMonthlyByTeam: pickMatchingKey(full.actualRevenueMonthlyByTeam, teamName),
        actualRevenueQuarterlyByTeam: pickMatchingKey(full.actualRevenueQuarterlyByTeam, teamName),
        fy26Q4Actuals: pickMatchingKey(full.fy26Q4Actuals, teamName),
        amTargets: pickTeamAMs(full.amTargets),
        amRevTargets: pickTeamAMs(full.amRevTargets),
        amQuotaProfiles: pickTeamAMs(full.amQuotaProfiles),
        actualMarginMonthlyByAM: pickTeamAMs(full.actualMarginMonthlyByAM),
        actualMarginQuarterlyByAM: pickTeamAMs(full.actualMarginQuarterlyByAM),
        actualRevenueMonthlyByAM: pickTeamAMs(full.actualRevenueMonthlyByAM),
        actualRevenueQuarterlyByAM: pickTeamAMs(full.actualRevenueQuarterlyByAM)
      };
    }
    if (role === 'SolutionSalesLead') {
      const ssTeamName = String(currentUser.assignedTeam || '').trim();
      const ssMembers = new Set(getSSTeamMemberNames(ssTeamName));
      ssMembers.add(currentUser.fullName);
      const pickSSMembers = (obj) => {
        if (!obj || typeof obj !== 'object') return {};
        const out = {};
        Object.keys(obj).forEach(k => {
          if (Array.from(ssMembers).some(m => namesMatchTokenOrder(k, m))) out[k] = obj[k];
        });
        return out;
      };
      const pickSSTeam = (obj) => {
        if (!obj || typeof obj !== 'object' || !ssTeamName) return {};
        const out = {};
        Object.keys(obj).forEach(k => {
          if (k.toLowerCase().trim() === ssTeamName.toLowerCase().trim()) out[k] = obj[k];
        });
        return out;
      };
      return {
        ...emptyBase,
        ssTeamTargets: pickSSTeam(full.ssTeamTargets),
        ssMemberTargets: pickSSMembers(full.ssMemberTargets),
        ssActualMarginMonthlyByTeam: pickSSTeam(full.ssActualMarginMonthlyByTeam),
        ssActualMarginMonthlyByMember: pickSSMembers(full.ssActualMarginMonthlyByMember),
        ssActualRevenueMonthlyByTeam: pickSSTeam(full.ssActualRevenueMonthlyByTeam),
        ssActualRevenueMonthlyByMember: pickSSMembers(full.ssActualRevenueMonthlyByMember)
      };
    }
    if (role === 'SolutionSales') {
      return {
        ...emptyBase,
        ssMemberTargets: pickMatchingKey(full.ssMemberTargets, currentUser.fullName),
        ssActualMarginMonthlyByMember: pickMatchingKey(full.ssActualMarginMonthlyByMember, currentUser.fullName),
        ssActualRevenueMonthlyByMember: pickMatchingKey(full.ssActualRevenueMonthlyByMember, currentUser.fullName)
      };
    }
    // ProjectManager, ApacSalesViewer, BDM: no Country/Team/AM targets leaked
    return emptyBase;
  },
  updateTargets: (newTargets, actor) => {
    if (actor && actor.role && !canUserManageUsers(actor) && actor.role !== 'CoAdmin') {
      return { error: 'Forbidden: Only Super Admin and Co-Admin can configure forecast targets.', code: 403 };
    }
    const rev = parseFloat(newTargets.revTarget);
    const gp = parseFloat(newTargets.gpTarget);
    if (isNaN(rev) || rev < 0) return { error: 'Invalid Full Year Revenue Target', code: 400 };
    if (isNaN(gp) || gp < 0) return { error: 'Invalid Full Year Gross Profit Target', code: 400 };

    const q1 = parseFloat(newTargets.qTargets?.Q1);
    const q2 = parseFloat(newTargets.qTargets?.Q2);
    const q3 = parseFloat(newTargets.qTargets?.Q3);
    const q4 = parseFloat(newTargets.qTargets?.Q4);

    systemTargets = {
      fiscalYear: newTargets.fiscalYear || systemTargets.fiscalYear || 'FY27',
      revTarget: rev,
      gpTarget: gp,
      qTargets: {
        Q1: isNaN(q1) ? (systemTargets.qTargets.Q1 || 0) : q1,
        Q2: isNaN(q2) ? (systemTargets.qTargets.Q2 || 0) : q2,
        Q3: isNaN(q3) ? (systemTargets.qTargets.Q3 || 0) : q3,
        Q4: isNaN(q4) ? (systemTargets.qTargets.Q4 || 0) : q4
      },
      monthlyGpTargets: newTargets.monthlyGpTargets ? { ...newTargets.monthlyGpTargets } : systemTargets.monthlyGpTargets,
      teamTargets: newTargets.teamTargets ? JSON.parse(JSON.stringify(newTargets.teamTargets)) : systemTargets.teamTargets,
      amTargets: newTargets.amTargets ? JSON.parse(JSON.stringify(newTargets.amTargets)) : (systemTargets.amTargets || DEFAULT_TARGETS.amTargets),
      amQuotaProfiles: newTargets.amQuotaProfiles ? JSON.parse(JSON.stringify(newTargets.amQuotaProfiles)) : (systemTargets.amQuotaProfiles || DEFAULT_TARGETS.amQuotaProfiles),
      teamQuotaProfiles: newTargets.teamQuotaProfiles ? JSON.parse(JSON.stringify(newTargets.teamQuotaProfiles)) : (systemTargets.teamQuotaProfiles || DEFAULT_TARGETS.teamQuotaProfiles),
      actualMarginMonthly: newTargets.actualMarginMonthly ? { ...newTargets.actualMarginMonthly } : (systemTargets.actualMarginMonthly || DEFAULT_TARGETS.actualMarginMonthly),
      actualMarginQuarterly: newTargets.actualMarginQuarterly ? { ...newTargets.actualMarginQuarterly } : (systemTargets.actualMarginQuarterly || DEFAULT_TARGETS.actualMarginQuarterly),
      actualMarginMonthlyByTeam: newTargets.actualMarginMonthlyByTeam ? JSON.parse(JSON.stringify(newTargets.actualMarginMonthlyByTeam)) : (systemTargets.actualMarginMonthlyByTeam || {}),
      actualMarginQuarterlyByTeam: newTargets.actualMarginQuarterlyByTeam ? JSON.parse(JSON.stringify(newTargets.actualMarginQuarterlyByTeam)) : (systemTargets.actualMarginQuarterlyByTeam || {}),
      actualMarginMonthlyByAM: newTargets.actualMarginMonthlyByAM ? JSON.parse(JSON.stringify(newTargets.actualMarginMonthlyByAM)) : (systemTargets.actualMarginMonthlyByAM || {}),
      actualMarginQuarterlyByAM: newTargets.actualMarginQuarterlyByAM ? JSON.parse(JSON.stringify(newTargets.actualMarginQuarterlyByAM)) : (systemTargets.actualMarginQuarterlyByAM || {}),
      actualRevenueMonthly: newTargets.actualRevenueMonthly ? { ...newTargets.actualRevenueMonthly } : (systemTargets.actualRevenueMonthly || DEFAULT_TARGETS.actualRevenueMonthly),
      actualRevenueQuarterly: newTargets.actualRevenueQuarterly ? { ...newTargets.actualRevenueQuarterly } : (systemTargets.actualRevenueQuarterly || DEFAULT_TARGETS.actualRevenueQuarterly),
      actualRevenueMonthlyByTeam: newTargets.actualRevenueMonthlyByTeam ? JSON.parse(JSON.stringify(newTargets.actualRevenueMonthlyByTeam)) : (systemTargets.actualRevenueMonthlyByTeam || {}),
      actualRevenueQuarterlyByTeam: newTargets.actualRevenueQuarterlyByTeam ? JSON.parse(JSON.stringify(newTargets.actualRevenueQuarterlyByTeam)) : (systemTargets.actualRevenueQuarterlyByTeam || {}),
      actualRevenueMonthlyByAM: newTargets.actualRevenueMonthlyByAM ? JSON.parse(JSON.stringify(newTargets.actualRevenueMonthlyByAM)) : (systemTargets.actualRevenueMonthlyByAM || {}),
      actualRevenueQuarterlyByAM: newTargets.actualRevenueQuarterlyByAM ? JSON.parse(JSON.stringify(newTargets.actualRevenueQuarterlyByAM)) : (systemTargets.actualRevenueQuarterlyByAM || {}),
      fy26Q4Actuals: newTargets.fy26Q4Actuals ? JSON.parse(JSON.stringify(newTargets.fy26Q4Actuals)) : (systemTargets.fy26Q4Actuals || DEFAULT_TARGETS.fy26Q4Actuals),
      ssManagerTargets: newTargets.ssManagerTargets ? JSON.parse(JSON.stringify(newTargets.ssManagerTargets)) : (systemTargets.ssManagerTargets || {}),
      ssTeamTargets: newTargets.ssTeamTargets ? JSON.parse(JSON.stringify(newTargets.ssTeamTargets)) : (systemTargets.ssTeamTargets || {}),
      ssMemberTargets: newTargets.ssMemberTargets ? JSON.parse(JSON.stringify(newTargets.ssMemberTargets)) : (systemTargets.ssMemberTargets || {}),
      ssActualMarginMonthlyByTeam: newTargets.ssActualMarginMonthlyByTeam ? JSON.parse(JSON.stringify(newTargets.ssActualMarginMonthlyByTeam)) : (systemTargets.ssActualMarginMonthlyByTeam || {}),
      ssActualMarginMonthlyByMember: newTargets.ssActualMarginMonthlyByMember ? JSON.parse(JSON.stringify(newTargets.ssActualMarginMonthlyByMember)) : (systemTargets.ssActualMarginMonthlyByMember || {}),
      ssActualRevenueMonthlyByTeam: newTargets.ssActualRevenueMonthlyByTeam ? JSON.parse(JSON.stringify(newTargets.ssActualRevenueMonthlyByTeam)) : (systemTargets.ssActualRevenueMonthlyByTeam || {}),
      ssActualRevenueMonthlyByMember: newTargets.ssActualRevenueMonthlyByMember ? JSON.parse(JSON.stringify(newTargets.ssActualRevenueMonthlyByMember)) : (systemTargets.ssActualRevenueMonthlyByMember || {})
    };

    auditLogs.unshift({
      id: `log-${Date.now()}`,
      timestamp: new Date().toISOString(),
      operator: actor ? (actor.email || actor.fullName || 'admin@noventiq.com') : 'admin@noventiq.com',
      action: 'UPDATE_FORECAST_TARGETS',
      target: 'SYSTEM_SETTINGS',
      details: `Updated forecast targets: Rev $${rev.toLocaleString()}, GP $${gp.toLocaleString()}`
    });

    saveData();
    if (azureSql.isAzureSqlConfigured() && typeof azureSql.saveSystemTargetsToSql === 'function') {
      azureSql.saveSystemTargetsToSql(systemTargets).catch(e => console.warn('[Azure SQL] Targets sync note:', e.message));
    }
    return { success: true, targets: systemTargets };
  },

  ingestActualsWorkbook: (sheets, actor) => {
    if (actor && actor.role && !canUserManageUsers(actor) && actor.role !== 'CoAdmin') {
      return { error: 'Forbidden: Only Super Admin and Co-Admin can import actuals.', code: 403 };
    }
    if (!sheets || typeof sheets !== 'object') {
      return { error: 'Invalid actuals workbook payload.', code: 400 };
    }

    const FISCAL_MONTHS = ['2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02', '2027-03'];
    const ACTUALS_AM_ALIASES = {
      'lee will liam': 'Lee Will',
      'lee will': 'Lee Will',
      'syjiunn wong': 'Sy Jiunn Wong',
      'sy jiunn wong': 'Sy Jiunn Wong',
      'wai lun choong': 'Wai Lun Choong',
      'zulia zulkifli': 'Zulia Zulkifli',
      'syafiq mahadzir': 'Muhammad Syafiq Mahadzir',
      'muhammad syafiq mahadzir': 'Muhammad Syafiq Mahadzir',
      'sharul sharom': 'Sharul Sofian Sharom',
      'sharul sofian sharom': 'Sharul Sofian Sharom',
      'yvonne lee': 'Lee Yvonne',
      'lee yvonne': 'Lee Yvonne',
      'ken shum': 'Waijian Shum',
      'waijian shum': 'Waijian Shum',
      'raja aqilah': 'Raja Aqilah',
      'effa syed yusof': 'Effa Syedyusof',
      'effa syedyusof': 'Effa Syedyusof',
      'shukri ali': 'Shukri Ali',
      'amirul yaman': 'Amirul Yaman',
      'ameer firdaus': 'Ameer Firdaus'
    };

    const SHEET_TEAM_MAP = {
      MY_Edwin: 'Edwin',
      MY_Sales_Lily: 'Lily',
      MY_Sales_Eddie: 'Eddie'
    };

    const teamMonthly = {};
    const teamQuarterly = {};
    const amMonthly = {};
    const amQuarterly = {};
    const countryMonthly = {};
    FISCAL_MONTHS.forEach(m => { countryMonthly[m] = 0; });

    let teamsProcessed = 0;
    let amsProcessed = 0;
    const monthsWithDataSet = new Set();

    function calcQuarterlyFromMonthly(mMap) {
      return {
        Q1: Math.round(((mMap['2026-04'] || 0) + (mMap['2026-05'] || 0) + (mMap['2026-06'] || 0)) * 100) / 100,
        Q2: Math.round(((mMap['2026-07'] || 0) + (mMap['2026-08'] || 0) + (mMap['2026-09'] || 0)) * 100) / 100,
        Q3: Math.round(((mMap['2026-10'] || 0) + (mMap['2026-11'] || 0) + (mMap['2026-12'] || 0)) * 100) / 100,
        Q4: Math.round(((mMap['2027-01'] || 0) + (mMap['2027-02'] || 0) + (mMap['2027-03'] || 0)) * 100) / 100
      };
    }

    Object.entries(SHEET_TEAM_MAP).forEach(([sheetName, teamName]) => {
      const rows = sheets[sheetName];
      if (!Array.isArray(rows) || rows.length === 0) return;

      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        if (!r || !r[0]) continue;
        const headerText = String(r[0]).trim();
        const isManager = /\(Sales Manager\)/i.test(headerText);
        const isAM = /\((Senior )?Account Manager\)/i.test(headerText);
        if (!isManager && !isAM) continue;

        // Find the month header row (usually i + 2) containing '2026-04'
        let hdrRow = null;
        for (let k = i + 1; k <= Math.min(i + 5, rows.length - 1); k++) {
          if (Array.isArray(rows[k]) && rows[k].some(c => String(c || '').trim() === '2026-04')) {
            hdrRow = rows[k];
            break;
          }
        }
        if (!hdrRow) continue;

        const monthColIdx = {};
        hdrRow.forEach((cell, cIdx) => {
          const val = String(cell || '').trim();
          if (FISCAL_MONTHS.includes(val)) monthColIdx[val] = cIdx;
        });

        // Sum the 4 'Actual' rows inside this person's block (up to next person or +20 rows)
        const mTotals = {};
        FISCAL_MONTHS.forEach(m => { mTotals[m] = 0; });

        for (let k = i + 1; k <= Math.min(i + 18, rows.length - 1); k++) {
          const row = rows[k];
          if (!row) continue;
          if (k > i + 1 && row[0] && /\((Sales Manager|(Senior )?Account Manager)\)/i.test(String(row[0]))) break;
          if (String(row[1] || '').trim().toLowerCase() === 'actual') {
            FISCAL_MONTHS.forEach(m => {
              const col = monthColIdx[m];
              if (col !== undefined) {
                const v = parseFloat(row[col]);
                if (!isNaN(v)) {
                  mTotals[m] = Math.round((mTotals[m] + v) * 100) / 100;
                  if (Math.abs(v) > 0.01) monthsWithDataSet.add(m);
                }
              }
            });
          }
        }

        if (isManager) {
          teamMonthly[teamName] = mTotals;
          teamQuarterly[teamName] = calcQuarterlyFromMonthly(mTotals);
          FISCAL_MONTHS.forEach(m => {
            countryMonthly[m] = Math.round((countryMonthly[m] + (mTotals[m] || 0)) * 100) / 100;
          });
          teamsProcessed++;
        } else if (isAM) {
          const rawName = headerText.replace(/\s*\([^)]*\)\s*/g, '').trim();
          const canonicalName = ACTUALS_AM_ALIASES[rawName.toLowerCase()] || rawName;
          amMonthly[canonicalName] = mTotals;
          amQuarterly[canonicalName] = calcQuarterlyFromMonthly(mTotals);
          amsProcessed++;
        }
      }
    });

    const knownAMs = Object.keys(systemTargets.amTargets || DEFAULT_TARGETS.amTargets || {});
    const missingAMs = knownAMs.filter(am => !amMonthly[am]);

    systemTargets.actualMarginMonthlyByTeam = teamMonthly;
    systemTargets.actualMarginQuarterlyByTeam = teamQuarterly;
    systemTargets.actualMarginMonthlyByAM = amMonthly;
    systemTargets.actualMarginQuarterlyByAM = amQuarterly;
    systemTargets.actualMarginMonthly = countryMonthly;
    systemTargets.actualMarginQuarterly = calcQuarterlyFromMonthly(countryMonthly);

    auditLogs.unshift({
      id: `log-${Date.now()}`,
      timestamp: new Date().toISOString(),
      operator: actor ? (actor.email || actor.fullName || 'admin@noventiq.com') : 'admin@noventiq.com',
      action: 'INGEST_ACTUALS',
      target: 'SYSTEM_SETTINGS',
      details: `Imported FY27 Actual GP for ${teamsProcessed} teams and ${amsProcessed} AMs (${missingAMs.length} AMs not in file)`
    });

    saveData();
    if (azureSql.isAzureSqlConfigured() && typeof azureSql.saveSystemTargetsToSql === 'function') {
      azureSql.saveSystemTargetsToSql(systemTargets).catch(e => console.warn('[Azure SQL] Actuals sync note:', e.message));
    }
    return {
      success: true,
      targets: systemTargets,
      summary: {
        teamsProcessed,
        amsProcessed,
        missingAMs,
        monthsWithData: Array.from(monthsWithDataSet).sort()
      }
    };
  },

  getRefreshMeta: () => {
    if (lastRefreshMeta && lastRefreshMeta.refreshedAt) {
      return { ...lastRefreshMeta };
    }
    const latestIngest = (auditLogs || []).find(l => l && l.action === 'INGEST_PIPELINE' && l.timestamp);
    if (latestIngest) {
      return {
        refreshedAt: latestIngest.timestamp,
        refreshedBy: latestIngest.operator || 'System',
        source: 'Report Upload (.xlsx)'
      };
    }
    let latestDealTs = 0;
    for (const d of (pipelineDeals || [])) {
      const rawTs = d && (d.updatedAt || d.createdOn);
      if (!rawTs) continue;
      const ms = new Date(rawTs).getTime();
      if (!isNaN(ms) && ms > latestDealTs) latestDealTs = ms;
    }
    if (latestDealTs > 0) {
      return {
        refreshedAt: new Date(latestDealTs).toISOString(),
        refreshedBy: 'System',
        source: 'Pipeline Datastore'
      };
    }
    return {
      refreshedAt: null,
      refreshedBy: null,
      source: null
    };
  },

  syncFromSqlData: (sqlData) => {
    if (!sqlData) return { pipelineCount: pipelineDeals.length, opportunityCount: opportunityDeals.length };
    if (sqlData.systemTargets && typeof sqlData.systemTargets === 'object') {
      const defaultTargetsCopy = JSON.parse(JSON.stringify(DEFAULT_TARGETS));
      systemTargets = {
        ...defaultTargetsCopy,
        ...systemTargets,
        ...sqlData.systemTargets,
        qTargets: {
          ...defaultTargetsCopy.qTargets,
          ...(systemTargets.qTargets || {}),
          ...(sqlData.systemTargets.qTargets || {})
        }
      };
    }
    if (sqlData.refreshMeta && sqlData.refreshMeta.refreshedAt) {
      if (!lastRefreshMeta.refreshedAt || new Date(sqlData.refreshMeta.refreshedAt) > new Date(lastRefreshMeta.refreshedAt)) {
        lastRefreshMeta = { ...sqlData.refreshMeta };
      }
    }

    // 1. Process pipeline deals with ID-based smart merge and remarks normalization
    if (Array.isArray(sqlData.pipelineDeals) && sqlData.pipelineDeals.length > 0) {
      if (pipelineDeals.length === 0) {
        pipelineDeals = sqlData.pipelineDeals
          .filter(d => Boolean(String(d.oppId || d.id || d.displayId || '').trim()))
          .map(d => ({
            ...d,
            remarksHistory: safeRemarksArray(d.remarksHistory, 'User')
          }));
      } else {
        const pipeMap = new Map();
        pipelineDeals.forEach(d => pipeMap.set(String(d.id || d.displayId).trim(), d));
        sqlData.pipelineDeals.forEach(sqlD => {
          const id = String(sqlD.id || sqlD.displayId).trim();
          const oppCheck = String(sqlD.oppId || sqlD.id || sqlD.displayId || '').trim();
          if (!oppCheck) return;
          const normHist = safeRemarksArray(sqlD.remarksHistory, 'User');
          const existing = pipeMap.get(id);
          if (existing) {
            if (sqlD.status) existing.status = sqlD.status;
            if (sqlD.stage) existing.stage = sqlD.stage;
            if (sqlD.oppId) existing.oppId = sqlD.oppId;
            if (sqlD.rowGuid) existing.rowGuid = sqlD.rowGuid;
            if (sqlD.lineId) existing.lineId = sqlD.lineId;
            if (sqlD.paymentNature) existing.paymentNature = sqlD.paymentNature;
            if (sqlD.createdOn) existing.createdOn = sqlD.createdOn;
            if (sqlD.customerType) existing.customerType = sqlD.customerType;
            if (sqlD.isNewCustomer !== undefined) existing.isNewCustomer = sqlD.isNewCustomer;
            const sqlPm = sqlD.projectManager || sqlD.pm || (sqlD.details && sqlD.details.projectManager) || '';
            if (sqlPm && !existing.projectManager) {
              existing.projectManager = sqlPm;
              existing.pm = sqlPm;
            }
            if (sqlD.needsCreatioSync !== undefined) existing.needsCreatioSync = Boolean(sqlD.needsCreatioSync);
            if (Array.isArray(sqlD.creatioDiff) && sqlD.creatioDiff.length > 0) existing.creatioDiff = sqlD.creatioDiff;
            if (sqlD.commitDowngradeFlag !== undefined) existing.commitDowngradeFlag = Boolean(sqlD.commitDowngradeFlag);
            if (Array.isArray(sqlD.commitDowngradeLog) && sqlD.commitDowngradeLog.length > 0) existing.commitDowngradeLog = sqlD.commitDowngradeLog;
            if (sqlD.deferredFlag !== undefined) existing.deferredFlag = Boolean(sqlD.deferredFlag);
            if (sqlD.deferredFromQuarter) existing.deferredFromQuarter = sqlD.deferredFromQuarter;
            if (sqlD.deferredToQuarter) existing.deferredToQuarter = sqlD.deferredToQuarter;
            if (sqlD.rawAttributes && typeof sqlD.rawAttributes === 'object' && Object.keys(sqlD.rawAttributes).length > 0 && (!existing.rawAttributes || Object.keys(existing.rawAttributes).length === 0)) {
              existing.rawAttributes = sqlD.rawAttributes;
            }
            if (sqlD.remarks) existing.remarks = sqlD.remarks;
            if (normHist.length > 0) {
              existing.remarksHistory = normHist;
              if (!existing.remarks) existing.remarks = normHist[normHist.length - 1].text;
            }
            if (sqlD.updatedAt) existing.updatedAt = sqlD.updatedAt;
            if (sqlD.promotedFromOppId) existing.promotedFromOppId = sqlD.promotedFromOppId;
          } else {
            pipeMap.set(id, { ...sqlD, remarksHistory: normHist });
          }
        });
        pipelineDeals = Array.from(pipeMap.values()).filter(d => Boolean(String(d.oppId || d.id || d.displayId || '').trim()));
      }
    }

    // Self-heal: Restore any un-synced manual Status edits (e.g. Won/Slipped) from creatioDiff or auditLogs if overwritten to 'Open'
    const restoredStatusDeals = [];
    pipelineDeals.forEach(d => {
      if (d && d.needsCreatioSync && String(d.status || '').trim().toLowerCase() === 'open') {
        let recoveredStatus = '';
        if (Array.isArray(d.creatioDiff) && d.creatioDiff.length > 0) {
          const statusDiffs = d.creatioDiff.filter(diff => diff && diff.field === 'status' && diff.to);
          const latestStatusDiff = statusDiffs[statusDiffs.length - 1];
          if (latestStatusDiff && String(latestStatusDiff.to).trim().toLowerCase() !== 'open') {
            recoveredStatus = String(latestStatusDiff.to).trim();
          }
        }
        if (!recoveredStatus && Array.isArray(auditLogs) && auditLogs.length > 0) {
          const latestLog = auditLogs.slice().reverse().find(l => l && l.entityType === 'PipelineDeal' && l.entityId === d.id && l.action === 'UPDATE' && l.newValues && l.newValues.status && String(l.newValues.status).trim().toLowerCase() !== 'open');
          if (latestLog) recoveredStatus = String(latestLog.newValues.status).trim();
        }
        if (recoveredStatus) {
          d.status = recoveredStatus;
          restoredStatusDeals.push(d);
        }
      }
    });
    if (restoredStatusDeals.length > 0) {
      console.log(`[DB] Self-healed ${restoredStatusDeals.length} pending Creatio status override(s) from creatioDiff.`);
      if (azureSql.isAzureSqlConfigured()) {
        azureSql.bulkSavePipelineDealsToSql(restoredStatusDeals).catch(e => console.warn('[DB] Self-heal SQL save note:', e.message));
      }
    }

    // 2. Process opportunity deals with ID-based smart merge and remarks normalization
    if (Array.isArray(sqlData.opportunityDeals) && sqlData.opportunityDeals.length > 0) {
      if (opportunityDeals.length === 0) {
        opportunityDeals = sqlData.opportunityDeals.map(o => ({
          ...o,
          remarksHistory: safeRemarksArray(o.remarksHistory, 'User')
        }));
      } else {
        const oppMap = new Map();
        opportunityDeals.forEach(o => oppMap.set(String(o.id).trim(), o));
        sqlData.opportunityDeals.forEach(sqlO => {
          const id = String(sqlO.id).trim();
          const normHist = safeRemarksArray(sqlO.remarksHistory, 'User');
          const existing = oppMap.get(id);
          if (existing) {
            if (sqlO.team) existing.team = sqlO.team;
            if (sqlO.am) existing.am = sqlO.am;
            if (sqlO.status) existing.status = sqlO.status;
            if (sqlO.stage) existing.stage = sqlO.stage;
            if (sqlO.remarks) existing.remarks = sqlO.remarks;
            if (normHist.length > 0) {
              existing.remarksHistory = normHist;
              if (!existing.remarks) existing.remarks = normHist[normHist.length - 1].text;
            }
            if (sqlO.updatedAt) existing.updatedAt = sqlO.updatedAt;
            if (sqlO.creatioId) existing.creatioId = sqlO.creatioId;
            if (sqlO.isPromoted !== undefined) existing.isPromoted = Boolean(sqlO.isPromoted);
          } else {
            oppMap.set(id, { ...sqlO, remarksHistory: normHist });
          }
        });
        opportunityDeals = Array.from(oppMap.values());
      }
    }

    // 3. Process users (always preserving Sarwen Kumar Naidu as SuperAdmin)
    if (Array.isArray(sqlData.users) && sqlData.users.length > 0) {
      const userMap = new Map();
      users.forEach(u => userMap.set(u.email.toLowerCase(), u));
      sqlData.users.forEach(u => userMap.set(u.email.toLowerCase(), u));
      let owner = userMap.get('sarwen.kumar@noventiq.com');
      if (owner) { owner.role = 'SuperAdmin'; owner.isActive = 1; }
      users = Array.from(userMap.values());
    }

    saveData();
    return {
      pipelineCount: pipelineDeals.length,
      opportunityCount: opportunityDeals.length,
      userCount: users.length
    };
  },

  recoverFromAuditLogs: (logs) => {
    if (!Array.isArray(logs) || logs.length === 0) return { recoveredCount: 0 };
    let recoveredCount = 0;
    logs.forEach(l => {
      const entityId = String(l.entityId || '').trim();
      const newVals = l.newValues;
      if (!entityId || !newVals || typeof newVals !== 'object') return;

      if (l.entityType === 'Opportunity' || l.entityType === 'opportunity') {
        const opp = opportunityDeals.find(o => o.id === entityId);
        if (opp) {
          let modified = false;
          if (newVals.status && opp.status !== newVals.status) { opp.status = newVals.status; modified = true; }
          if (newVals.stage && opp.stage !== newVals.stage) { opp.stage = newVals.stage; modified = true; }
          if (newVals.remarks && opp.remarks !== newVals.remarks) { opp.remarks = newVals.remarks; modified = true; }
          if (newVals.creatioId && opp.creatioId !== newVals.creatioId) { opp.creatioId = newVals.creatioId; modified = true; }
          if (newVals.remarksHistory) {
            const hist = safeRemarksArray(newVals.remarksHistory, l.changedBy || 'User');
            if (hist.length > 0) { opp.remarksHistory = hist; modified = true; }
          }
          if (modified) recoveredCount++;
        }
      } else if (l.entityType === 'PipelineDeal' || l.entityType === 'Pipeline' || l.entityType === 'pipeline') {
        const deal = pipelineDeals.find(d => d.id === entityId || d.displayId === entityId);
        if (deal) {
          let modified = false;
          if (newVals.status && deal.status !== newVals.status) { deal.status = newVals.status; modified = true; }
          if (newVals.stage && deal.stage !== newVals.stage) { deal.stage = newVals.stage; modified = true; }
          if (newVals.remarks && deal.remarks !== newVals.remarks) { deal.remarks = newVals.remarks; modified = true; }
          if (newVals.remarksHistory) {
            const hist = safeRemarksArray(newVals.remarksHistory, l.changedBy || 'User');
            if (hist.length > 0) { deal.remarksHistory = hist; modified = true; }
          }
          if (modified) recoveredCount++;
        }
      }
    });

    if (recoveredCount > 0) {
      saveData();
    }
    return { recoveredCount };
  },

  isApacSalesViewerDeal,
  isBdmDeal
};

// Background Azure SQL pool, schema bootstrap, and user sync when environment variable is present
if (azureSql.isAzureSqlConfigured()) {
  azureSql.getPool()
    .then(async (p) => {
      if (p) {
        console.log('[DB] Azure SQL Database connection verified and schema synchronized.');
        const sqlData = await azureSql.loadDataFromSql();
        if (sqlData) {
          // 1. Sync and merge users from Azure SQL (Never wipe users!)
          if (Array.isArray(sqlData.users) && sqlData.users.length > 0) {
            const userMap = new Map();
            // Start with local in-memory users
            users.forEach(u => userMap.set(u.email.toLowerCase(), u));
            // Layer Azure SQL users over them
            sqlData.users.forEach(u => userMap.set(u.email.toLowerCase(), u));
            // Ensure Sarwen Kumar Naidu is always present as active SuperAdmin
            let owner = userMap.get('sarwen.kumar@noventiq.com');
            if (!owner) {
              userMap.set('sarwen.kumar@noventiq.com', {
                id: 'usr-000',
                email: 'sarwen.kumar@noventiq.com',
                fullName: 'Sarwen Kumar Naidu',
                role: 'SuperAdmin',
                assignedTeam: null,
                isActive: 1
              });
            } else {
              owner.role = 'SuperAdmin';
              owner.isActive = 1;
            }
            users = Array.from(userMap.values());
            console.log(`[DB] Synced ${users.length} users from Azure SQL.`);
          } else {
            // Azure SQL has no users: persist our current users to Azure SQL
            await azureSql.syncUsersToSql(users);
          }

          // 2. Sync deals, targets, and refreshMeta from Azure SQL (always restore targets even if 0 deals)
          if (sqlData.pipelineDeals.length > 0 || sqlData.opportunityDeals.length > 0 || sqlData.systemTargets) {
            module.exports.syncFromSqlData(sqlData);
            console.log(`[DB] Smart merged ${sqlData.pipelineDeals.length} pipeline deals, ${sqlData.opportunityDeals.length} opportunities, and targets from Azure SQL.`);
          } else if (pipelineDeals.length > 0 || opportunityDeals.length > 0) {
            // Azure SQL is currently empty; sync existing deals up to Azure SQL
            if (pipelineDeals.length > 0) await azureSql.bulkSavePipelineDealsToSql(pipelineDeals);
            if (opportunityDeals.length > 0) await azureSql.bulkSaveOpportunityDealsToSql(opportunityDeals);
          }
          saveData();
        }
      }
    })
    .catch(err => console.warn('[DB] Azure SQL connection notice:', err.message));
}
