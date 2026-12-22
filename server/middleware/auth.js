const { admin } = require('../config/firebaseAdmin')

/**
 * Verifies the Firebase ID token sent as `Authorization: Bearer <token>`
 * and exposes the decoded token as `req.user`.
 */
const requireAuth = async (req, res, next) => {
  const header = req.headers.authorization || ''
  if (!header.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, message: 'Authentication required' })
  }

  try {
    req.user = await admin.auth().verifyIdToken(header.slice(7))
    return next()
  } catch {
    return res
      .status(401)
      .json({ success: false, message: 'Invalid or expired authentication token' })
  }
}

const requireAdmin = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ success: false, message: 'Authentication required' })
  }
  if (req.user.admin !== true) {
    return res.status(403).json({ success: false, message: 'Administrator access required' })
  }
  return next()
}

module.exports = { requireAuth, requireAdmin }
