const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeDealRecord } = require('../../src/server/config/azureSql');
const db = require('../../src/server/config/db');

test('Remarks Persistence & Recovery Engine Verification', async (t) => {
  await t.test('1. normalizeDealRecord correctly parses stringified remarksHistory and restores text', () => {
    // Case A: remarksHistory is a JSON string from SQL
    const rawSqlDeal = {
      id: 'OPP-TEST-001',
      status: 'In Progress',
      remarks: '',
      remarksHistory: JSON.stringify([
        { text: 'Customer requested quotation by Friday', author: 'Sarwen Kumar Naidu', timestamp: '2026-11-01T10:00:00Z' }
      ])
    };
    const normalized = normalizeDealRecord(rawSqlDeal);
    assert.ok(Array.isArray(normalized.remarksHistory), 'remarksHistory must be an Array');
    assert.equal(normalized.remarksHistory.length, 1);
    assert.equal(normalized.remarksHistory[0].text, 'Customer requested quotation by Friday');
    assert.equal(normalized.remarks, 'Customer requested quotation by Friday', 'remarks should populate from history when empty');

    // Case B: remarks is set but remarksHistory is empty
    const dealWithRemarkOnly = {
      id: 'OPP-TEST-002',
      status: 'Appointment',
      remarks: 'Scheduled meeting for next Tuesday',
      remarksHistory: '[]'
    };
    const normB = normalizeDealRecord(dealWithRemarkOnly);
    assert.ok(Array.isArray(normB.remarksHistory));
    assert.equal(normB.remarksHistory.length, 1);
    assert.equal(normB.remarksHistory[0].text, 'Scheduled meeting for next Tuesday');

    // Case C: Invalid or corrupt remarksHistory gracefully handled
    const corruptDeal = {
      id: 'OPP-TEST-003',
      status: 'Open',
      remarks: '',
      remarksHistory: '{not-valid-json}'
    };
    const normC = normalizeDealRecord(corruptDeal);
    assert.ok(Array.isArray(normC.remarksHistory));
    assert.equal(normC.remarksHistory.length, 0);
  });

  await t.test('2. syncFromSqlData merges SQL updates without losing memory state', () => {
    // Ingest a test opportunity
    const superAdmin = { fullName: 'Sarwen Kumar Naidu', email: 'sarwen.kumar@noventiq.com', role: 'SuperAdmin' };
    const initialOpp = {
      id: 'OPP-SYNC-TEST',
      customer: 'Sync Test Customer',
      tenantName: 'Sync Test Customer',
      status: 'Open',
      stage: 'Open',
      remarks: '',
      remarksHistory: []
    };
    
    // Ingest into db
    db.ingestOpportunityRecords([initialOpp], superAdmin);

    // Simulate SQL pulling updated deal with remarks and status 'Appointment'
    const sqlData = {
      opportunityDeals: [
        {
          id: 'OPP-SYNC-TEST',
          customer: 'Sync Test Customer',
          tenantName: 'Sync Test Customer',
          status: 'Appointment',
          stage: 'Open',
          remarks: 'Confirmed demo with IT director',
          remarksHistory: JSON.stringify([
            { text: 'Confirmed demo with IT director', author: 'Sarwen Kumar Naidu', timestamp: new Date().toISOString() }
          ]),
          updatedAt: new Date().toISOString()
        }
      ]
    };

    const syncRes = db.syncFromSqlData(sqlData);
    assert.ok(syncRes.opportunityCount > 0);

    const merged = db.getAllOpportunities().find(o => o.id === 'OPP-SYNC-TEST');
    assert.ok(merged, 'Deal must exist in datastore');
    assert.equal(merged.status, 'Appointment', 'Status should update from SQL');
    assert.equal(merged.remarks, 'Confirmed demo with IT director', 'Remarks should update from SQL');
    assert.ok(Array.isArray(merged.remarksHistory), 'remarksHistory must be an Array');
    assert.equal(merged.remarksHistory.length, 1);
    assert.equal(merged.remarksHistory[0].text, 'Confirmed demo with IT director');
  });

  await t.test('3. recoverFromAuditLogs accurately restores modified remarks & statuses', () => {
    const superAdmin = { fullName: 'Sarwen Kumar Naidu', email: 'sarwen.kumar@noventiq.com', role: 'SuperAdmin' };
    const opp = {
      id: 'OPP-AUDIT-RECOVER',
      customer: 'Audit Test Corp',
      status: 'Open',
      remarks: '',
      remarksHistory: []
    };
    db.ingestOpportunityRecords([opp], superAdmin);

    // Simulate audit log entries from previous user actions
    const mockAuditLogs = [
      {
        auditId: 101,
        entityType: 'Opportunity',
        entityId: 'OPP-AUDIT-RECOVER',
        action: 'UPDATE',
        changedBy: 'sarwen.kumar@noventiq.com',
        newValues: {
          status: 'Quoted',
          remarks: 'Formal RFP quote submitted',
          remarksHistory: [
            { text: 'First contact made', author: 'Sarwen', timestamp: '2026-11-01T08:00:00Z' },
            { text: 'Formal RFP quote submitted', author: 'Sarwen', timestamp: '2026-11-01T09:30:00Z' }
          ]
        }
      }
    ];

    const recoveryResult = db.recoverFromAuditLogs(mockAuditLogs);
    assert.equal(recoveryResult.recoveredCount, 1, 'Should recover 1 deal');

    const recoveredOpp = db.getAllOpportunities().find(o => o.id === 'OPP-AUDIT-RECOVER');
    assert.ok(recoveredOpp);
    assert.equal(recoveredOpp.status, 'Quoted');
    assert.equal(recoveredOpp.remarks, 'Formal RFP quote submitted');
    assert.equal(recoveredOpp.remarksHistory.length, 2);
  });
});

