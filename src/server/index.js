/**
 * Noventiq Malaysia Pipeline Tracker App
 * Node.js 24 LTS Server Entrypoint
 */
const express = require('express');
const cors = require('cors');
const path = require('path');
const db = require('./config/db');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve Static Frontend Assets
app.use(express.static(path.join(__dirname, '../client')));

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'HEALTHY',
    service: 'Noventiq Pipeline Tracker App',
    runtime: process.version,
    timestamp: new Date().toISOString()
  });
});

// Pipeline Deals API
app.get('/api/pipeline/deals', (req, res) => {
  const deals = db.getPipelineDeals(req.query);
  res.json({ count: deals.length, data: deals });
});

app.put('/api/pipeline/deals/:id', (req, res) => {
  const updated = db.updatePipelineDeal(req.params.id, req.body);
  if (!updated) return res.status(404).json({ error: 'Deal not found' });
  res.json({ success: true, deal: updated });
});

// Opportunity Deals API
app.get('/api/opportunities', (req, res) => {
  const opps = db.getOpportunities();
  res.json({ count: opps.length, data: opps });
});

app.put('/api/opportunities/:id', (req, res) => {
  const updated = db.updateOpportunity(req.params.id, req.body);
  if (!updated) return res.status(404).json({ error: 'Opportunity not found' });
  res.json({ success: true, opportunity: updated });
});

app.post('/api/opportunities/:id/promote', (req, res) => {
  const result = db.promoteOpportunityToPipeline(req.params.id);
  if (!result) return res.status(404).json({ error: 'Opportunity not found' });
  res.json({ success: true, promoted: result });
});

// Fallback to index.html for client routing
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../client/index.html'));
});

// Start Server if run directly
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`[Noventiq Server] Running on http://localhost:${PORT} (Node ${process.version})`);
  });
}

module.exports = app;
