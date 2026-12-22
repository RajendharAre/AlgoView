const express = require('express')
const { requireAuth, requireAdmin } = require('../middleware/auth')
const {
  requestInterview,
  showAcceptPage,
  acceptInterview,
  getInterviewSession,
  completeInterview,
  getAllSessions,
  submitReview,
} = require('../controllers/interviewController')

// Opened by the interviewer from an email. The single-use token in the link is
// the credential, and the form posts to the API's own origin, so server.js
// mounts this router before the CORS allowlist.
const acceptRouter = express.Router()
acceptRouter.get('/', showAcceptPage)
acceptRouter.post('/', express.urlencoded({ extended: false, limit: '2kb' }), acceptInterview)

const router = express.Router()
router.use(requireAuth)
router.post('/request', requestInterview)
// Must stay above /:sessionId, which matches any single segment.
router.get('/admin/sessions', requireAdmin, getAllSessions)
router.post('/:sessionId/review', submitReview)
router.post('/:sessionId/complete', completeInterview)
router.get('/:sessionId', getInterviewSession)

module.exports = { acceptRouter, interviewRoutes: router }
