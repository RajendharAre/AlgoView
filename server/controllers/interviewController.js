const crypto = require('crypto')
const { admin, db } = require('../config/firebaseAdmin')
const mailer = require('../services/mailer')

const { escapeHtml } = mailer

const SESSIONS = 'interviewSessions'
const REVIEWS = 'interviewReviews'
const WAITING_TTL_MS = 5 * 60 * 1000
const MAX_FEEDBACK_LENGTH = 2000

// Keep in sync with the options offered in src/pages/Interview.jsx.
const TOPICS = ['DSA', 'System Design', 'HR Round', 'Web Development', 'Backend', 'Frontend']
const DIFFICULTIES = ['Beginner', 'Intermediate', 'Advanced']
const DURATIONS = [15, 30, 45]

const getConfig = () => ({
  adminEmail: process.env.INTERVIEW_ADMIN_EMAIL,
  meetLink: process.env.INTERVIEW_MEET_LINK,
  apiUrl: (process.env.API_PUBLIC_URL || '').replace(/\/$/, ''),
  appUrl: (process.env.APP_URL || '').replace(/\/$/, ''),
})

const isConfigured = config => Object.values(config).every(Boolean) && mailer.isMailConfigured()

const hashToken = token => crypto.createHash('sha256').update(String(token)).digest('hex')

const tokenMatches = (token, expectedHash) => {
  if (!token || !expectedHash) return false
  return crypto.timingSafeEqual(Buffer.from(hashToken(token)), Buffer.from(expectedHash))
}

const sessionRef = sessionId => db.collection(SESSIONS).doc(sessionId)
const isValidSessionId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{10,64}$/.test(value)
const isExpired = session => session.status === 'waiting' && Date.now() > session.expiresAt

const fail = (res, status, message) => res.status(status).json({ success: false, message })

const parseRating = value => {
  const rating = Number(value)
  return Number.isInteger(rating) && rating >= 1 && rating <= 5 ? rating : null
}
const parseFeedback = value =>
  typeof value === 'string' ? value.trim().slice(0, MAX_FEEDBACK_LENGTH) : ''

// The accept token never leaves the server except inside the interviewer's
// email, and the meeting link is shared only after the interview is accepted.
const toPublicSession = (sessionId, session) => ({
  sessionId,
  topic: session.topic,
  difficulty: session.difficulty,
  duration: session.duration,
  status: session.status,
  meetLink: ['accepted', 'completed'].includes(session.status) ? session.meetLink : null,
  createdAt: session.createdAt,
  acceptedAt: session.acceptedAt || null,
  completedAt: session.completedAt || null,
  rating: session.rating ?? null,
})

/** Loads a session the caller owns; admins can load any session. */
const loadOwnedSession = async (req, res) => {
  const { sessionId } = req.params
  const snapshot = isValidSessionId(sessionId) ? await sessionRef(sessionId).get() : null
  const session = snapshot?.exists ? snapshot.data() : null
  const allowed = session && (session.userId === req.user.uid || req.user.admin === true)

  // Same answer for "missing" and "not yours", so ids cannot be probed.
  if (!allowed) {
    fail(res, 404, 'Interview session not found')
    return null
  }
  return { sessionId, session }
}

const detailsList = session => `
  <ul>
    <li><strong>Topic:</strong> ${escapeHtml(session.topic)}</li>
    <li><strong>Difficulty:</strong> ${escapeHtml(session.difficulty)}</li>
    <li><strong>Duration:</strong> ${escapeHtml(session.duration)} minutes</li>
  </ul>`

const BUTTON_STYLE =
  'background-color:#4CAF50;color:white;padding:10px 20px;text-decoration:none;border:0;border-radius:5px;display:inline-block;'

/** POST /api/interview/request */
exports.requestInterview = async (req, res) => {
  try {
    const { topic, difficulty } = req.body || {}
    const duration = Number(req.body?.duration)
    if (
      !TOPICS.includes(topic) ||
      !DIFFICULTIES.includes(difficulty) ||
      !DURATIONS.includes(duration)
    ) {
      return fail(res, 400, 'Choose a valid topic, difficulty and duration')
    }
    // Identity comes from the verified ID token, never from the request body.
    const { uid, email } = req.user
    if (!email) return fail(res, 400, 'Your account needs an email address')

    const config = getConfig()
    if (!isConfigured(config)) {
      return fail(res, 503, 'Live interviews are not available right now')
    }

    const sessionId = crypto.randomUUID()
    const acceptToken = crypto.randomBytes(32).toString('hex')
    const now = Date.now()
    const session = {
      userId: uid,
      userName: String(req.user.name || 'AlgoView user').slice(0, 100),
      userEmail: email,
      topic,
      difficulty,
      duration,
      meetLink: config.meetLink,
      status: 'waiting',
      acceptTokenHash: hashToken(acceptToken),
      createdAt: now,
      expiresAt: now + WAITING_TTL_MS,
    }
    await sessionRef(sessionId).set(session)

    const acceptUrl = `${config.apiUrl}/api/interview/accept?sessionId=${sessionId}&token=${acceptToken}`
    try {
      await mailer.sendMail({
        to: config.adminEmail,
        subject: `New Interview Request - ${topic} (${difficulty})`,
        html: `
          <h2>New Interview Request</h2>
          <p><strong>User:</strong> ${escapeHtml(session.userName)} (${escapeHtml(email)})</p>
          ${detailsList(session)}
          <p><a href="${escapeHtml(acceptUrl)}" style="${BUTTON_STYLE}">Review and accept</a></p>
          <p>This request expires in 5 minutes.</p>`,
      })
    } catch (error) {
      // Nobody can accept a request the interviewer never received.
      console.error('Interview request email failed:', error.message)
      await sessionRef(sessionId).delete()
      return fail(res, 502, 'We could not reach an interviewer. Please try again shortly.')
    }

    try {
      await mailer.sendMail({
        to: email,
        subject: 'Interview Request Received - AlgoView',
        html: `
          <h2>Interview Request Received</h2>
          <p>Hi ${escapeHtml(session.userName)},</p>
          ${detailsList(session)}
          <p>Please keep the interview page open. When an interviewer accepts, you will get the meeting link there and by email. Requests expire after 5 minutes.</p>
          <p>- AlgoView Team</p>`,
      })
    } catch (error) {
      console.warn('Interview confirmation email failed:', error.message)
    }

    return res.status(200).json({
      success: true,
      message: 'Interview request submitted successfully',
      sessionId,
    })
  } catch (error) {
    console.error('Error requesting interview:', error.message)
    return fail(res, 500, 'Error processing interview request')
  }
}

const page = (title, body) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title></head><body style="font-family:Arial,sans-serif;max-width:520px;margin:48px auto;padding:0 16px"><h1>${title}</h1>${body}</body></html>`

const EXPIRED_PAGE = page(
  'Request unavailable',
  '<p>This interview request has expired or was already accepted.</p>'
)

/**
 * GET /api/interview/accept
 * Only shows a confirmation page. Mail scanners and link previews open links,
 * so opening one must never accept the interview.
 */
exports.showAcceptPage = async (req, res) => {
  try {
    const { sessionId, token } = req.query
    const snapshot = isValidSessionId(sessionId) ? await sessionRef(sessionId).get() : null
    const session = snapshot?.exists ? snapshot.data() : null
    if (
      !session ||
      session.status !== 'waiting' ||
      isExpired(session) ||
      !tokenMatches(token, session.acceptTokenHash)
    ) {
      return res.status(404).send(EXPIRED_PAGE)
    }
    return res.status(200).send(
      page(
        'Accept interview',
        `<p>${escapeHtml(session.userName)} asked for a mock interview.</p>${detailsList(session)}
        <form method="post" action="/api/interview/accept">
          <input type="hidden" name="sessionId" value="${escapeHtml(sessionId)}">
          <input type="hidden" name="token" value="${escapeHtml(token)}">
          <button type="submit" style="${BUTTON_STYLE}">Accept interview</button>
        </form>`
      )
    )
  } catch (error) {
    console.error('Error showing interview request:', error.message)
    return res.status(500).send(page('Something went wrong', '<p>Please try again.</p>'))
  }
}

/** POST /api/interview/accept — single use, checked inside a transaction. */
exports.acceptInterview = async (req, res) => {
  try {
    const { sessionId, token } = req.body || {}
    if (!isValidSessionId(sessionId)) return res.status(404).send(EXPIRED_PAGE)

    const ref = sessionRef(sessionId)
    const accepted = await db.runTransaction(async transaction => {
      const snapshot = await transaction.get(ref)
      const session = snapshot.exists ? snapshot.data() : null
      if (
        !session ||
        session.status !== 'waiting' ||
        isExpired(session) ||
        !tokenMatches(token, session.acceptTokenHash)
      ) {
        return null
      }
      transaction.update(ref, {
        status: 'accepted',
        acceptedAt: Date.now(),
        acceptTokenHash: null,
      })
      return session
    })
    if (!accepted) return res.status(404).send(EXPIRED_PAGE)

    try {
      await mailer.sendMail({
        to: accepted.userEmail,
        subject: 'Your Interview Has Been Accepted - AlgoView',
        html: `
          <h2>Interview Accepted!</h2>
          <p>Hi ${escapeHtml(accepted.userName)}, an interviewer accepted your request.</p>
          ${detailsList(accepted)}
          <p><a href="${escapeHtml(accepted.meetLink)}" style="${BUTTON_STYLE}">Join the meeting</a></p>
          <p>- AlgoView Team</p>`,
      })
    } catch (error) {
      console.warn('Interview acceptance email failed:', error.message)
    }

    return res
      .status(200)
      .send(
        page(
          'Interview accepted',
          `<p>The candidate has been told. <a href="${escapeHtml(accepted.meetLink)}">Open the meeting</a></p>`
        )
      )
  } catch (error) {
    console.error('Error accepting interview:', error.message)
    return res.status(500).send(page('Something went wrong', '<p>Please try again.</p>'))
  }
}

/** GET /api/interview/:sessionId */
exports.getInterviewSession = async (req, res) => {
  try {
    const found = await loadOwnedSession(req, res)
    if (!found) return undefined
    const { sessionId, session } = found
    const current = isExpired(session) ? { ...session, status: 'expired' } : session
    return res.status(200).json({ success: true, session: toPublicSession(sessionId, current) })
  } catch (error) {
    console.error('Error getting interview session:', error.message)
    return fail(res, 500, 'Error retrieving interview session')
  }
}

/** POST /api/interview/:sessionId/complete */
exports.completeInterview = async (req, res) => {
  try {
    const found = await loadOwnedSession(req, res)
    if (!found) return undefined
    const { sessionId, session } = found
    if (session.status !== 'accepted') return fail(res, 409, 'This interview is not in progress')

    const update = {
      status: 'completed',
      completedAt: Date.now(),
      rating: parseRating(req.body?.rating),
      feedback: parseFeedback(req.body?.feedback),
    }
    await sessionRef(sessionId).update(update)
    return res.status(200).json({
      success: true,
      message: 'Interview completed successfully',
      session: toPublicSession(sessionId, { ...session, ...update }),
    })
  } catch (error) {
    console.error('Error completing interview:', error.message)
    return fail(res, 500, 'Error completing interview')
  }
}

/** GET /api/interview/admin/sessions (admin only) */
exports.getAllSessions = async (req, res) => {
  try {
    const snapshot = await db.collection(SESSIONS).orderBy('createdAt', 'desc').limit(100).get()
    const sessions = snapshot.docs.map(doc => {
      const session = doc.data()
      return {
        ...toPublicSession(doc.id, session),
        userName: session.userName,
        userEmail: session.userEmail,
      }
    })
    return res.status(200).json({ success: true, count: sessions.length, sessions })
  } catch (error) {
    console.error('Error getting sessions:', error.message)
    return fail(res, 500, 'Error retrieving sessions')
  }
}

/** POST /api/interview/:sessionId/review — one review per interview. */
exports.submitReview = async (req, res) => {
  try {
    const rating = parseRating(req.body?.rating)
    if (!rating) return fail(res, 400, 'Rating must be an integer between 1 and 5')

    const found = await loadOwnedSession(req, res)
    if (!found) return undefined
    const { sessionId, session } = found
    if (session.userId !== req.user.uid) return fail(res, 403, 'Only the candidate can review')
    if (!['accepted', 'completed'].includes(session.status)) {
      return fail(res, 409, 'This interview has not taken place yet')
    }

    const review = {
      sessionId,
      userId: req.user.uid,
      rating,
      feedback: parseFeedback(req.body?.feedback),
    }
    try {
      await db
        .collection(REVIEWS)
        .doc(sessionId)
        .create({
          ...review,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        })
    } catch (error) {
      const ALREADY_EXISTS = 6
      if (error.code === ALREADY_EXISTS) {
        return fail(res, 409, 'You already reviewed this interview')
      }
      console.error('Failed to save review:', error.message)
      return fail(res, 502, 'Review could not be saved right now. Please try again in a moment.')
    }

    return res.status(200).json({
      success: true,
      message: 'Review submitted successfully',
      reviewId: sessionId,
      data: review,
    })
  } catch (error) {
    console.error('Error submitting review:', error.message)
    return fail(res, 500, 'Error submitting review')
  }
}
