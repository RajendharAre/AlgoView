import crypto from 'node:crypto'

// Pure password-reset logic. No Firebase imports here so it can be unit
// tested without the emulator. Callers inject a Firestore-like `db` object.
export const RESET_CODE_TTL_MS = 10 * 60 * 1000
export const MAX_RESEND_COUNT = 3
export const MAX_CODE_ATTEMPTS = 5
export const RESET_SEND_COOLDOWN_MS = 60 * 1000

// Per-email last-send timestamps (in-memory; best-effort cooldown)
export const resetSendCooldowns = new Map()

export function generateResetCode() {
  return crypto.randomInt(100000, 1000000).toString()
}

export function hashCode(code) {
  return crypto.createHash('sha256').update(code).digest('hex')
}

export async function findPendingReset(db, email) {
  const snapshot = await db
    .collection('pendingPasswordResets')
    .where('email', '==', email)
    .orderBy('createdAt', 'desc')
    .limit(1)
    .get()
  return snapshot.empty ? null : snapshot.docs[0]
}

export function isResetExpired(data) {
  const expiryMs =
    typeof data.expiryTime === 'number'
      ? data.expiryTime
      : data.expiryTime?.toMillis?.() || Date.parse(data.expiryTime || '') || 0
  return Date.now() > expiryMs
}

export function checkSendCooldown(email, now = Date.now()) {
  const lastSent = resetSendCooldowns.get(email)
  if (!lastSent) {
    return { ok: true }
  }
  const elapsed = now - lastSent
  if (elapsed < RESET_SEND_COOLDOWN_MS) {
    return {
      ok: false,
      waitSeconds: Math.ceil((RESET_SEND_COOLDOWN_MS - elapsed) / 1000),
    }
  }
  return { ok: true }
}

export function markCodeSent(email, now = Date.now()) {
  resetSendCooldowns.set(email, now)
}

// Decides what sendPasswordResetCode should do given the current record.
export function resolveSendRequest(resetDoc, data, resend) {
  const hasActiveCode = Boolean(resetDoc) && !isResetExpired(data)

  if (hasActiveCode && !resend) {
    return { action: 'alreadyActive' }
  }

  if (hasActiveCode && resend) {
    const resendCount = (data.resendCount || 0) + 1
    if (resendCount > MAX_RESEND_COUNT) {
      return { action: 'blocked', message: 'Maximum resend attempts reached. Please start over.' }
    }
    return { action: 'send', resendCount }
  }

  return { action: 'send', resendCount: 0 }
}

// Validates the submitted reset code against the stored hash.
// On failure it bumps the attempts counter (and deletes the record after 5).
export async function validateResetCode(db, email, code) {
  if (!/^\d{6}$/.test(String(code))) {
    return { ok: false, status: 400, message: 'Invalid code format.' }
  }

  const resetDoc = await findPendingReset(db, email)
  if (!resetDoc) {
    return { ok: false, status: 400, message: 'No reset request found. Please request a new code.' }
  }

  const data = resetDoc.data()
  if (isResetExpired(data)) {
    await resetDoc.ref.delete()
    return { ok: false, status: 400, message: 'Reset code has expired. Please request a new code.' }
  }

  if (data.used) {
    await resetDoc.ref.delete()
    return {
      ok: false,
      status: 400,
      message: 'This reset code has already been used. Please request a new code.',
    }
  }

  if (hashCode(String(code)) !== data.codeHash) {
    const attempts = (data.attempts || 0) + 1
    if (attempts >= MAX_CODE_ATTEMPTS) {
      await resetDoc.ref.delete()
      return {
        ok: false,
        status: 429,
        message: 'Too many failed attempts. Please request a new code.',
      }
    }
    await resetDoc.ref.update({ attempts })
    return {
      ok: false,
      status: 400,
      message: `Invalid code. ${MAX_CODE_ATTEMPTS - attempts} attempts remaining.`,
    }
  }

  return { ok: true, resetDoc }
}
