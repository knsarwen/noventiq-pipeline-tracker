const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('../../src/server/config/db');

test('Targeted Pipeline Cleanup Engine Verification', async (t) => {
  await t.test('1. purgePipelineGeneralCampaign purges only General campaign pipeline deals', async () => {
    const superAdmin = { fullName: 'Sarwen Kumar Naidu', email: 'sarwen.kumar@noventiq.com', role: 'SuperAdmin' };
    
    // Ingest pipeline deals with different campaigns
    const testDeals = [
      { id: 'PIPE-GEN-01', customer: 'General Client 1', campaign: 'General', revenue: 1000, profit: 200 },
      { id: 'PIPE-GEN-02', customer: 'General Client 2', campaign: 'general', revenue: 2000, profit: 400 },
      { id: 'PIPE-ATT-01', customer: 'Attack List Client', campaign: 'Attack List', revenue: 5000, profit: 1000 },
      { id: 'PIPE-WIL-01', customer: 'William List Client', campaign: 'William List', revenue: 8000, profit: 1500 }
    ];
    await db.ingestPipelineRecords(testDeals, superAdmin);

    // Ingest test opportunity deals to verify they are never touched
    const testOpp = {
      id: 'OPP-STAYS-SAFE-01',
      customer: 'Preserved Opportunity Client',
      status: 'Open',
      revenue: 15000
    };
    db.ingestOpportunityRecords([testOpp], superAdmin);

    const initialOppCount = db.getAllOpportunities().length;
    assert.ok(initialOppCount > 0, 'Opportunities must exist before purge');

    // Execute targeted purge
    const result = await db.purgePipelineGeneralCampaign(superAdmin);
    assert.ok(result.success, 'Purge must succeed');
    assert.ok(result.deletedCount >= 2, 'Should delete General campaign deals');

    // Verify remaining pipeline deals
    const remainingPipe = db.getAllPipelineDeals();
    const hasGeneral = remainingPipe.some(d => String(d.campaign || 'General').trim().toLowerCase() === 'general');
    assert.equal(hasGeneral, false, 'No General campaign deals should remain in Pipeline Tracker');

    const preservedAttack = remainingPipe.find(d => d.id === 'PIPE-ATT-01');
    const preservedWilliam = remainingPipe.find(d => d.id === 'PIPE-WIL-01');
    assert.ok(preservedAttack, 'Attack List campaign deal must be preserved');
    assert.ok(preservedWilliam, 'William List campaign deal must be preserved');

    // Verify Opportunity Tracker is 100% UNTOUCHED
    const finalOppCount = db.getAllOpportunities().length;
    assert.equal(finalOppCount, initialOppCount, 'Opportunity Tracker deal count must be exactly identical (0 deleted)');
    const foundOpp = db.getAllOpportunities().find(o => o.id === 'OPP-STAYS-SAFE-01');
    assert.ok(foundOpp, 'Opportunity records must remain completely intact');
  });

  await t.test('2. RBAC prevents non-admin roles from purging pipeline deals', async () => {
    const viewer = { email: 'viewer@noventiq.com', role: 'Viewer' };
    const am = { email: 'syafiq@noventiq.com', role: 'AccountManager' };

    const viewerRes = await db.purgePipelineGeneralCampaign(viewer);
    assert.equal(viewerRes.code, 403, 'Executive Viewer must be rejected with 403');

    const amRes = await db.purgePipelineGeneralCampaign(am);
    assert.equal(amRes.code, 403, 'Account Manager must be rejected with 403');
  });
});

