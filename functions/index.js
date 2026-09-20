import functions from 'firebase-functions'
import admin from 'firebase-admin'
import sgMail from '@sendgrid/mail'
import {
  RESET_CODE_TTL_MS,
  checkSendCooldown,
  findPendingReset,
  generateResetCode,
  hashCode,
  markCodeSent,
  resolveSendRequest,
  validateResetCode,
} from './passwordReset.js'
import {
  VERIFY_CODE_TTL_MS,
  checkVerificationSendCooldown,
  findPendingVerification,
  generateVerificationCode,
  isVerificationExpired,
  markVerificationSent,
  resolveVerificationSendRequest,
  validateVerificationCode,
} from './emailVerification.js'

// Initialize Firebase Admin SDK (needed for password reset)
admin.initializeApp()

// Only allow the app's own origins. Requests proxied through Firebase
// Hosting rewrites (same-origin /cf/*) never need CORS headers at all.
const ALLOWED_ORIGINS = [
  'https://algoview.me',
  'https://www.algoview.me',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
]

function isAllowedOrigin(origin) {
  return Boolean(origin) && ALLOWED_ORIGINS.includes(origin)
}

// Set CORS headers on every response
function setCors(req, res) {
  const origin = req.headers.origin
  if (isAllowedOrigin(origin)) {
    res.set('Access-Control-Allow-Origin', origin)
    res.set('Vary', 'Origin')
  }
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.set('Access-Control-Allow-Headers', 'Content-Type')
}

// Initialize SendGrid later, not at module load time
let sendgridKey = null

// Per-email cooldown for the contact form (in-memory; best-effort)
const contactSendCooldowns = new Map()
const CONTACT_SEND_COOLDOWN_MS = 5 * 60 * 1000
const MAX_CONTACT_NAME_LENGTH = 100
const MAX_CONTACT_MESSAGE_LENGTH = 5000

function checkContactCooldown(email, now = Date.now()) {
  const lastSent = contactSendCooldowns.get(email)
  if (lastSent && now - lastSent < CONTACT_SEND_COOLDOWN_MS) {
    return {
      ok: false,
      waitSeconds: Math.ceil((CONTACT_SEND_COOLDOWN_MS - (now - lastSent)) / 1000),
    }
  }
  return { ok: true }
}

function ensureSendgridConfigured() {
  if (!sendgridKey) {
    sendgridKey = functions.config().sendgrid?.api_key
    if (!sendgridKey) {
      console.error('SendGrid API key not configured!')
      throw new Error('SendGrid API key not configured')
    }
    sgMail.setApiKey(sendgridKey)
  }
}

/**
 * Contact form email function
 * Sends notification to admin when user submits contact form
 */
export const sendContactEmail = functions.https.onRequest(async (req, res) => {
  setCors(req, res)
  if (req.method === 'OPTIONS') {
    res.status(204).send('')
    return
  }
  try {
    ensureSendgridConfigured()
    const { name, email, message } = req.body || {}

    if (!name || !email || !message) {
      res.status(400).json({
        success: false,
        error: 'Missing required fields: name, email, message',
      })
      return
    }

    if (typeof name !== 'string' || name.length > MAX_CONTACT_NAME_LENGTH) {
      res.status(400).json({ success: false, error: 'Name is too long.' })
      return
    }

    if (typeof message !== 'string' || message.length > MAX_CONTACT_MESSAGE_LENGTH) {
      res.status(400).json({ success: false, error: 'Message is too long.' })
      return
    }

    if (typeof email !== 'string' || !email.includes('@')) {
      res.status(400).json({ success: false, error: 'Please enter a valid email address.' })
      return
    }

    // Limit how often the same email can trigger contact emails
    const cooldown = checkContactCooldown(email)
    if (!cooldown.ok) {
      res.status(429).json({
        success: false,
        error: `Please wait ${cooldown.waitSeconds}s before sending another message.`,
      })
      return
    }
    contactSendCooldowns.set(email, Date.now())

    // Send notification to admin
    const adminMsg = {
      to: 'arerajendhar33@gmail.com', // Your admin email
      from: 'noreply@algovieww.me',
      subject: `New Contact Form Submission from ${name}`,
      html: `
          <h2>New Contact Form Submission</h2>
          <p><strong>Name:</strong> ${name}</p>
          <p><strong>Email:</strong> ${email}</p>
          <p><strong>Message:</strong></p>
          <p>${message.replace(/\n/g, '<br>')}</p>
        `,
    }

    await sgMail.send(adminMsg)

    // Send confirmation to user
    const userMsg = {
      to: email,
      from: 'support@algovieww.me',
      subject: 'We received your message',
      html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h1>Thank You! 😌</h1>
            <p>Hi ${name},</p>
            <p>We received your message and will get back to you soon.</p>
            <p>Best regards,<br>AlgoView Team</p>
          </div>
        `,
    }

    await sgMail.send(userMsg)

    res.status(200).json({
      success: true,
      message: 'Contact email sent successfully!',
    })
  } catch (error) {
    console.error('SendGrid error:', error)
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to send contact email',
    })
  }
})

/**
 * Send verification code email function
 * Generates the 6-digit code server-side, stores only its hash, and emails it.
 * Endpoint: /sendVerificationEmail
 * Body: { email, resend?: boolean }
 */
export const sendVerificationEmail = functions.https.onRequest(async (req, res) => {
  setCors(req, res)
  if (req.method === 'OPTIONS') {
    res.status(204).send('')
    return
  }
  try {
    ensureSendgridConfigured()
    const { email, resend = false } = req.body || {}

    if (!email) {
      res.status(400).json({
        success: false,
        error: 'Missing required field: email',
      })
      return
    }

    // Block signup for emails that already have an account
    try {
      await admin.auth().getUserByEmail(email)
      res.status(409).json({
        success: false,
        error: 'This email is already registered. Please sign in instead.',
      })
      return
    } catch (error) {
      if (error.code !== 'auth/user-not-found') {
        throw error
      }
    }

    // Lightweight per-email cooldown to limit verification-email spam
    const cooldown = checkVerificationSendCooldown(email)
    if (!cooldown.ok) {
      res.status(429).json({
        success: false,
        error: `Please wait ${cooldown.waitSeconds}s before requesting a new code.`,
      })
      return
    }

    const db = admin.firestore()
    const verifyDoc = await findPendingVerification(db, email)
    const docData = verifyDoc ? verifyDoc.data() : null

    const decision = resolveVerificationSendRequest(verifyDoc, docData, resend)
    if (decision.action === 'alreadyActive') {
      res.status(200).json({
        success: true,
        alreadyActive: true,
        resendCount: docData?.resendCount || 0,
      })
      return
    }
    if (decision.action === 'blocked') {
      res.status(429).json({ success: false, error: decision.message })
      return
    }
    const resendCount = decision.resendCount

    const verificationCode = generateVerificationCode()
    const codeHash = hashCode(verificationCode)
    const expiryTime = Date.now() + VERIFY_CODE_TTL_MS

    if (verifyDoc) {
      await verifyDoc.ref.update({
        codeHash,
        expiryTime,
        attempts: 0,
        resendCount,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      })
    } else {
      await db.collection('pendingVerifications').add({
        email,
        codeHash,
        expiryTime,
        attempts: 0,
        used: false,
        resendCount: 0,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      })
    }

    markVerificationSent(email)

    const msg = {
      to: email,
      from: 'hello@algovieww.me',
      subject: 'Verify Your AlgoView Account 🚀',
      html: `
          <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; max-width: 600px; margin: 0 auto; background-color: #f8f9fa; padding: 20px; border-radius: 8px;">
            <div style="text-align: center; margin-bottom: 30px;">
              <h1 style="color: #1f2937; font-size: 28px; margin: 0;">Welcome to AlgoView! 🎓</h1>
            </div>
            
            <div style="background-color: white; padding: 30px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
              <p style="color: #4b5563; font-size: 16px; margin-bottom: 20px;">Hi there,</p>
              
              <p style="color: #4b5563; font-size: 16px; margin-bottom: 30px;">Thank you for signing up for AlgoView! To complete your registration and secure your account, please verify your email using the code below.</p>
              
              <div style="text-align: center; margin: 30px 0;">
                <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 30px; border-radius: 8px; display: inline-block;">
                  <p style="font-size: 12px; color: rgba(255,255,255,0.8); margin: 0; text-transform: uppercase; letter-spacing: 2px;">Your Verification Code</p>
                  <p style="font-size: 48px; font-weight: bold; color: white; margin: 20px 0; letter-spacing: 8px; font-family: 'Courier New', monospace;">${verificationCode}</p>
                </div>
              </div>
              
              <p style="color: #75838d; font-size: 14px; text-align: center; margin: 30px 0;">This code will expire in <strong>10 minutes</strong></p>
              
              <div style="background-color: #f0f4ff; border-left: 4px solid #667eea; padding: 15px; margin: 20px 0; border-radius: 4px;">
                <p style="color: #4b5563; font-size: 13px; margin: 0;"><strong>✓ Security tip:</strong> Never share this code with anyone. AlgoView support will never ask you for this code.</p>
              </div>
              
              <p style="color: #4b5563; font-size: 14px; margin-top: 20px;">Once verified, you'll have access to:</p>
              <ul style="color: #4b5563; font-size: 14px; margin: 10px 0; padding-left: 20px;">
                <li>Interactive Algorithm Visualizations</li>
                <li>DSA Interview Preparation</li>
                <li>Code Examples & Explanations</li>
                <li>Progress Tracking</li>
              </ul>
              
              <div style="border-top: 1px solid #e5e7eb; margin-top: 30px; padding-top: 30px; text-align: center;">
                <p style="color: #75838d; font-size: 12px; margin: 0;">If you didn't sign up for AlgoView, you can safely ignore this email.</p>
                <p style="color: #75838d; font-size: 12px; margin: 10px 0;">Questions? Contact us at support@algovieww.me</p>
              </div>
            </div>
            
            <div style="text-align: center; margin-top: 20px;">
              <p style="color: #75838d; font-size: 12px; margin: 0;">© 2026 AlgoView. All rights reserved.</p>
              <p style="color: #75838d; font-size: 12px; margin: 5px 0;">Made with ❤️ for learners</p>
            </div>
          </div>
        `,
    }

    await sgMail.send(msg)

    res.status(200).json({
      success: true,
      message: 'Verification email sent successfully!',
      email: email,
    })
  } catch (error) {
    console.error('SendGrid error:', error)
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to send verification email',
    })
  }
})

/**
 * Complete email-verified registration
 * Verifies the signup code server-side, then creates the account via the
 * Admin SDK (emailVerified: true) so codes can never be forged client-side.
 * Endpoint: /verifyRegistrationCode
 * Body: { email, name, password, code }
 */
export const verifyRegistrationCode = functions.https.onRequest(async (req, res) => {
  setCors(req, res)
  if (req.method === 'OPTIONS') {
    res.status(204).send('')
    return
  }
  try {
    const { email, name, password, code } = req.body || {}

    if (!email || !name || !password || !code) {
      res.status(400).json({
        success: false,
        error: 'Missing required fields: email, name, password, code',
      })
      return
    }

    if (password.length < 6) {
      res.status(400).json({
        success: false,
        error: 'Password must be at least 6 characters long',
      })
      return
    }

    // Verify the signup code server-side before creating the account
    const result = await validateVerificationCode(admin.firestore(), email, code)
    if (!result.ok) {
      res.status(result.status).json({ success: false, error: result.message })
      return
    }

    // Create the auth user as verified (no separate email verification needed)
    let userRecord
    try {
      userRecord = await admin.auth().createUser({
        email,
        password,
        displayName: name,
        emailVerified: true,
      })
    } catch (error) {
      await result.doc.ref.delete()
      if (error.code === 'auth/email-already-exists') {
        res.status(409).json({
          success: false,
          error: 'This email is already registered. Please sign in instead.',
        })
        return
      }
      throw error
    }

    // Create the user profile document
    await admin.firestore().doc(`users/${userRecord.uid}`).set({
      uid: userRecord.uid,
      name,
      email,
      emailVerified: true,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      lastLogin: admin.firestore.FieldValue.serverTimestamp(),
      algorithmsCompleted: 0,
      favoriteAlgorithms: [],
    })

    // Consume the code so it cannot be reused
    await result.doc.ref.delete()

    res.status(200).json({
      success: true,
      message: 'Account created successfully!',
      uid: userRecord.uid,
    })
  } catch (error) {
    console.error('Registration error:', error)
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to create account',
    })
  }
})

/**
 * Send password reset code email
 * Generates the 6-digit code server-side, stores only its hash, and emails it.
 * Endpoint: /sendPasswordResetCode
 * Body: { email, resend?: boolean }
 */
export const sendPasswordResetCode = functions.https.onRequest(async (req, res) => {
  setCors(req, res)
  if (req.method === 'OPTIONS') {
    res.status(204).send('')
    return
  }
  try {
    ensureSendgridConfigured()
    const { email, resend = false } = req.body || {}

    if (!email) {
      res.status(400).json({
        success: false,
        error: 'Missing required field: email',
      })
      return
    }

    // Lightweight per-email cooldown to limit reset-email spam
    const cooldown = checkSendCooldown(email)
    if (!cooldown.ok) {
      res.status(429).json({
        success: false,
        error: `Please wait ${cooldown.waitSeconds}s before requesting a new code.`,
      })
      return
    }

    // Only send reset codes to registered accounts
    try {
      await admin.auth().getUserByEmail(email)
    } catch (error) {
      if (error.code === 'auth/user-not-found') {
        res.status(404).json({
          success: false,
          error: 'No account found with this email address.',
        })
        return
      }
      throw error
    }

    const db = admin.firestore()
    const resetDoc = await findPendingReset(db, email)
    const docData = resetDoc ? resetDoc.data() : null

    const decision = resolveSendRequest(resetDoc, docData, resend)
    if (decision.action === 'alreadyActive') {
      res.status(200).json({ success: true, alreadyActive: true })
      return
    }
    if (decision.action === 'blocked') {
      res.status(429).json({ success: false, error: decision.message })
      return
    }
    const resendCount = decision.resendCount

    const resetCode = generateResetCode()
    const codeHash = hashCode(resetCode)
    const expiryTime = Date.now() + RESET_CODE_TTL_MS

    if (resetDoc) {
      await resetDoc.ref.update({
        codeHash,
        expiryTime,
        attempts: 0,
        used: false,
        resendCount,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      })
    } else {
      await db.collection('pendingPasswordResets').add({
        email,
        codeHash,
        expiryTime,
        attempts: 0,
        used: false,
        resendCount: 0,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      })
    }

    markCodeSent(email)

    const msg = {
      to: email,
      from: 'hello@algovieww.me',
      subject: 'Reset Your AlgoView Password',
      html: `
        <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; max-width: 600px; margin: 0 auto; background-color: #f8f9fa; padding: 20px; border-radius: 8px;">
          <div style="text-align: center; margin-bottom: 30px;">
            <h1 style="color: #1f2937; font-size: 28px; margin: 0;">Password Reset Request</h1>
          </div>
          
          <div style="background-color: white; padding: 30px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
            <p style="color: #4b5563; font-size: 16px; margin-bottom: 20px;">Hi there,</p>
            
            <p style="color: #4b5563; font-size: 16px; margin-bottom: 30px;">We received a request to reset the password for your AlgoView account. Use the code below to proceed with resetting your password.</p>
            
            <div style="text-align: center; margin: 30px 0;">
              <div style="background: linear-gradient(135deg, #f97316 0%, #ef4444 100%); padding: 30px; border-radius: 8px; display: inline-block;">
                <p style="font-size: 12px; color: rgba(255,255,255,0.8); margin: 0; text-transform: uppercase; letter-spacing: 2px;">Your Reset Code</p>
                <p style="font-size: 48px; font-weight: bold; color: white; margin: 20px 0; letter-spacing: 8px; font-family: 'Courier New', monospace;">${resetCode}</p>
              </div>
            </div>
            
            <p style="color: #75838d; font-size: 14px; text-align: center; margin: 30px 0;">This code will expire in <strong>10 minutes</strong></p>
            
            <div style="background-color: #fff7ed; border-left: 4px solid #f97316; padding: 15px; margin: 20px 0; border-radius: 4px;">
              <p style="color: #4b5563; font-size: 13px; margin: 0;"><strong>Security tip:</strong> If you did not request a password reset, please ignore this email. Your account is safe.</p>
            </div>
            
            <div style="border-top: 1px solid #e5e7eb; margin-top: 30px; padding-top: 30px; text-align: center;">
              <p style="color: #75838d; font-size: 12px; margin: 0;">If you didn't request this, you can safely ignore this email.</p>
              <p style="color: #75838d; font-size: 12px; margin: 10px 0;">Questions? Contact us at support@algovieww.me</p>
            </div>
          </div>
          
          <div style="text-align: center; margin-top: 20px;">
            <p style="color: #75838d; font-size: 12px; margin: 0;">&copy; 2026 AlgoView. All rights reserved.</p>
          </div>
        </div>
      `,
    }

    await sgMail.send(msg)

    res.status(200).json({
      success: true,
      message: 'Password reset code sent successfully!',
    })
  } catch (error) {
    console.error('SendGrid error:', error)
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to send password reset email',
    })
  }
})

/**
 * Verify a password reset code
 * Checks the code server-side against the stored hash before the user sets a new password.
 * Endpoint: /verifyPasswordResetCode
 * Body: { email, code }
 */
export const verifyPasswordResetCode = functions.https.onRequest(async (req, res) => {
  setCors(req, res)
  if (req.method === 'OPTIONS') {
    res.status(204).send('')
    return
  }
  try {
    const { email, code } = req.body || {}

    if (!email || !code) {
      res.status(400).json({
        success: false,
        error: 'Missing required fields: email, code',
      })
      return
    }

    const result = await validateResetCode(admin.firestore(), email, code)
    if (!result.ok) {
      res.status(result.status).json({ success: false, error: result.message })
      return
    }

    res.status(200).json({
      success: true,
      message: 'Code verified successfully!',
    })
  } catch (error) {
    console.error('Code verification error:', error)
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to verify reset code',
    })
  }
})

/**
 * Reset user password using Firebase Admin SDK
 * Requires the valid 6-digit code, which is verified server-side before the password is changed.
 * Endpoint: /resetUserPassword
 * Body: { email, code, newPassword }
 */
export const resetUserPassword = functions.https.onRequest(async (req, res) => {
  setCors(req, res)
  if (req.method === 'OPTIONS') {
    res.status(204).send('')
    return
  }
  try {
    const { email, code, newPassword } = req.body || {}

    if (!email || !code || !newPassword) {
      res.status(400).json({
        success: false,
        error: 'Missing required fields: email, code, newPassword',
      })
      return
    }

    if (newPassword.length < 6) {
      res.status(400).json({
        success: false,
        error: 'Password must be at least 6 characters long',
      })
      return
    }

    // Look up the user by email
    const userRecord = await admin.auth().getUserByEmail(email)

    // Verify the reset code server-side before changing anything
    const result = await validateResetCode(admin.firestore(), email, code)
    if (!result.ok) {
      res.status(result.status).json({ success: false, error: result.message })
      return
    }

    // Update the password
    await admin.auth().updateUser(userRecord.uid, {
      password: newPassword,
    })

    // Consume the reset record so the code cannot be reused
    await result.resetDoc.ref.delete()

    res.status(200).json({
      success: true,
      message: 'Password reset successfully!',
    })
  } catch (error) {
    console.error('Password reset error:', error)
    if (error.code === 'auth/user-not-found') {
      res.status(404).json({
        success: false,
        error: 'No account found with this email address.',
      })
    } else {
      res.status(500).json({
        success: false,
        error: error.message || 'Failed to reset password',
      })
    }
  }
})
