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

const app = express();
const PORT = process.env.PORT || process.env.WEBSITES_PORT || 8080;

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Middleware to attach current user (Supports session switch and x-user-email header for RBAC testing)
app.use((req, res, next) => {
  const headerEmail = req.headers['x-user-email'];
  if (headerEmail) {
    const userFromHeader = db.getUserByEmail(headerEmail);
    if (userFromHeader) {
      req.currentUser = userFromHeader;
      return next();
    }
  }
  req.currentUser = db.getCurrentUser();
  next();
});

// Serve Static Frontend Assets
app.use(express.static(path.join(__dirname, '../client')));

// 1. Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'HEALTHY',
    service: 'Noventiq Pipeline Tracker App',
    runtime: process.version,
    activeUser: req.currentUser.email,
    activeRole: req.currentUser.role,
    timestamp: new Date().toISOString()
  });
});

// 2. Authentication & Persona Switcher (Dev Mode)
app.get('/api/auth/me', (req, res) => {
  res.json({ user: req.currentUser });
});

app.post('/api/auth/switch-persona', (req, res) => {
  const { emailOrId } = req.body;
  const switched = db.switchUserPersona(emailOrId);
  if (!switched) return res.status(404).json({ error: 'User persona not found.' });
  res.json({ success: true, user: switched });
});

// 3. User Management APIs (Super Admin Only)
app.get('/api/users', (req, res) => {
  if (!db.canUserManageUsers(req.currentUser)) {
    return res.status(403).json({ error: 'Access Denied: Super Admin privileges required.' });
  }
  res.json({ users: db.getUsers() });
});

app.post('/api/users', (req, res) => {
  if (!db.canUserManageUsers(req.currentUser)) {
    return res.status(403).json({ error: 'Access Denied: Super Admin privileges required.' });
  }
  try {
    const newUser = db.createUser(req.body, req.currentUser.email);
    res.status(201).json({ success: true, user: newUser });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/users/:id', (req, res) => {
  if (!db.canUserManageUsers(req.currentUser)) {
    return res.status(403).json({ error: 'Access Denied: Super Admin privileges required.' });
  }
  const updated = db.updateUser(req.params.id, req.body, req.currentUser.email);
  if (!updated) return res.status(404).json({ error: 'User not found.' });
  res.json({ success: true, user: updated });
});

// 4. Pipeline Deals API with Scoped RBAC Visibility
app.get('/api/pipeline/deals', (req, res) => {
  const showAll = req.query.view === 'all';
  const deals = db.getPipelineDeals(req.currentUser, { all: showAll });
  res.json({ count: deals.length, data: deals });
});

app.put('/api/pipeline/deals/:id', (req, res) => {
  const result = db.updatePipelineDeal(req.params.id, req.body, req.currentUser);
  if (result.error) {
    return res.status(result.code || 400).json({ error: result.error });
  }
  res.json({ success: true, deal: result.deal });
});

// 5. Opportunity Deals API with Scoped RBAC Visibility
app.get('/api/opportunities', (req, res) => {
  const showAll = req.query.view === 'all';
  const opps = db.getOpportunities(req.currentUser, { all: showAll });
  res.json({ count: opps.length, data: opps });
});

app.put('/api/opportunities/:id', (req, res) => {
  const result = db.updateOpportunity(req.params.id, req.body, req.currentUser);
  if (result.error) {
    return res.status(result.code || 400).json({ error: result.error });
  }
  res.json({ success: true, opportunity: result.opp });
});

app.post('/api/opportunities/:id/promote', (req, res) => {
  if (!db.canUserIngestAndPromote(req.currentUser)) {
    return res.status(403).json({ error: 'Access Denied: Only Super Admin and Co-Admin can promote deals.' });
  }
  const result = db.promoteOpportunityToPipeline(req.params.id, req.currentUser);
  if (result.error) {
    return res.status(result.code || 400).json({ error: result.error });
  }
  res.json({ success: true, promoted: result });
});

// 6. Competitor Ingestion API (Phase 2 - Super Admin & Co-Admin Only)
app.post(['/api/ingest/opportunity', '/api/ingest/competitor'], (req, res) => {
  if (!db.canUserIngestAndPromote(req.currentUser)) {
    return res.status(403).json({ error: 'Access Denied: Only Super Admin and Co-Admin can ingest opportunity renewal files.' });
  }

  const { records } = req.body;
  if (!records || !Array.isArray(records) || records.length === 0) {
    return res.status(400).json({ error: 'Invalid or empty spreadsheet records.' });
  }

  try {
    const result = db.ingestCompetitorRecords(records, req.currentUser);
    res.json({ success: true, importedCount: result.importedCount, batchId: result.batchId });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 7. Pipeline Ingestion API (Super Admin & Co-Admin Only)
app.post('/api/ingest/pipeline', (req, res) => {
  if (!db.canUserIngestAndPromote(req.currentUser)) {
    return res.status(403).json({ error: 'Access Denied: Only Super Admin and Co-Admin can ingest pipeline files.' });
  }

  const { records } = req.body;
  if (!records || !Array.isArray(records) || records.length === 0) {
    return res.status(400).json({ error: 'Invalid or empty spreadsheet records.' });
  }

  try {
    const result = db.ingestPipelineRecords(records, req.currentUser);
    res.json({ success: true, importedCount: result.importedCount, updatedCount: result.updatedCount });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Fallback route for client
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../client/index.html'));
});

if (process.env.NODE_ENV !== 'test') {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Noventiq Server] Running on http://0.0.0.0:${PORT} (Node ${process.version})`);
  });
}

module.exports = app;
