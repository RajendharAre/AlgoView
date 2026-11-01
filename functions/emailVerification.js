import { generateResetCode, hashCode } from './passwordReset.js'

// Pure signup-email-verification logic. No Firebase imports here so it can be
// unit tested without the emulator. Callers inject a Firestore-like `db` object.
export const VERIFY_CODE_TTL_MS = 10 * 60 * 1000
export const MAX_VERIFY_RESENDS = 3
export const MAX_VERIFY_ATTEMPTS = 5
export const VERIFY_SEND_COOLDOWN_MS = 60 * 1000

// Per-email last-send timestamps (in-memory; best-effort cooldown)
export const verificationSendCooldowns = new Map()

export function generateVerificationCode() {
  return generateResetCode()
}

export async function findPendingVerification(db, email) {
  const snapshot = await db
    .collection('pendingVerifications')
    .where('email', '==', email)
    .limit(1)
    .get()
  return snapshot.empty ? null : snapshot.docs[0]
}

export function isVerificationExpired(data) {
  const expiryMs =
    typeof data.expiryTime === 'number'
      ? data.expiryTime
      : data.expiryTime?.toMillis?.() || Date.parse(data.expiryTime || '') || 0
  return Date.now() > expiryMs
}

export function checkVerificationSendCooldown(email, now = Date.now()) {
  const lastSent = verificationSendCooldowns.get(email)
  if (!lastSent) {
    return { ok: true }
  }
  const elapsed = now - lastSent
  if (elapsed < VERIFY_SEND_COOLDOWN_MS) {
    return {
      ok: false,
      waitSeconds: Math.ceil((VERIFY_SEND_COOLDOWN_MS - elapsed) / 1000),
    }
  }
  return { ok: true }
}

export function markVerificationSent(email, now = Date.now()) {
  verificationSendCooldowns.set(email, now)
}

// Decides what sendVerificationEmail should do given the current record.
export function resolveVerificationSendRequest(doc, data, resend) {
  const hasActiveCode = Boolean(doc) && !isVerificationExpired(data)

  if (hasActiveCode && !resend) {
    return { action: 'alreadyActive' }
  }

  if (hasActiveCode && resend) {
    const resendCount = (data.resendCount || 0) + 1
    if (resendCount > MAX_VERIFY_RESENDS) {
      return {
        action: 'blocked',
        message: 'Maximum resend attempts reached. Please sign up again.',
      }
    }
    return { action: 'send', resendCount }
  }

  return { action: 'send', resendCount: 0 }
}

// Validates the submitted verification code against the stored hash.
// On failure it bumps the attempts counter (and deletes the record after 5).
export async function validateVerificationCode(db, email, code) {
  if (!/^\d{6}$/.test(String(code))) {
    return { ok: false, status: 400, message: 'Invalid code format.' }
  }

  const doc = await findPendingVerification(db, email)
  if (!doc) {
    return {
      ok: false,
      status: 400,
      message: 'Verification record not found. Please sign up again.',
    }
  }

  const data = doc.data()
  if (isVerificationExpired(data)) {
    await doc.ref.delete()
    return {
      ok: false,
      status: 400,
      message: 'Verification code has expired. Please sign up again.',
    }
  }

  if (hashCode(String(code)) !== data.codeHash) {
    const attempts = (data.attempts || 0) + 1
    if (attempts >= MAX_VERIFY_ATTEMPTS) {
      await doc.ref.delete()
      return {
        ok: false,
        status: 429,
        message: 'Too many failed attempts. Please sign up again.',
      }
    }
    await doc.ref.update({ attempts })
    return {
      ok: false,
      status: 400,
      message: `Invalid code. ${MAX_VERIFY_ATTEMPTS - attempts} attempts remaining.`,
    }
  }

  return { ok: true, doc }
}
