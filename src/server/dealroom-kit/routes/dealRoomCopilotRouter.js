/**
 * Express Router + Background Schedulers for Opportunity Deal Rooms & Pipeline AI Copilot
 */
const express = require('express');
const router = express.Router();
const adapter = require('../adapters/pipelineAdapter');
const dealRoomController = require('../controllers/dealRoomController');
const copilotController = require('../controllers/copilotController');

// Opportunity Deal Room Endpoints
router.get('/dealroom/rooms', dealRoomController.getDealRoomRooms);
router.get('/dealroom/daily-recap', dealRoomController.getDealRoomDailyRecap);
router.get('/dealroom/sync-mailbox', dealRoomController.syncMailboxEndpoint);
router.post('/dealroom/sync-mailbox', dealRoomController.syncMailboxEndpoint);
router.get('/dealroom/:entityId/comments', dealRoomController.getDealRoomComments);
router.post('/dealroom/:entityId/comments', dealRoomController.addDealRoomComment);

// AI Assistant Chatbot Endpoint
router.post('/copilot/chat', copilotController.handleCopilotChat);

let schedulersStarted = false;
function startDealRoomSchedulers() {
  if (schedulersStarted || process.env.NODE_ENV === 'test') return;
  schedulersStarted = true;

  adapter.ensureDealRoomSchema().catch(() => {});

  // 1. Poll shared mailbox every 2 minutes for Outlook replies
  setTimeout(() => {
    dealRoomController.syncInboundMailboxReplies().catch(() => {});
  }, 8000);
  setInterval(() => {
    dealRoomController.syncInboundMailboxReplies().catch(() => {});
  }, 2 * 60 * 1000);

  // 2. Automated 10:00 PM MYT Nightly AI Standup
  let lastStandupDate = '';
  setInterval(() => {
    const now = new Date();
    const myt = new Date(now.getTime() + 8 * 60 * 60 * 1000);
    const todayStr = myt.toISOString().split('T')[0];
    if (myt.getUTCHours() >= 22 && lastStandupDate !== todayStr) {
      lastStandupDate = todayStr;
      dealRoomController.runAutomated10pmStandup().catch(() => {});
    }
  }, 10 * 60 * 1000);
}

module.exports = {
  router,
  startDealRoomSchedulers,
  initAdapter: adapter.initAdapter,
  logDealRoomActivity: dealRoomController.logDealRoomActivity
};
