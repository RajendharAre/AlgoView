import { test, describe, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import {
  generateVerificationCode,
  findPendingVerification,
  isVerificationExpired,
  checkVerificationSendCooldown,
  markVerificationSent,
  verificationSendCooldowns,
  resolveVerificationSendRequest,
  validateVerificationCode,
} from './emailVerification.js'
import { RESET_CODE_TTL_MS, hashCode } from './passwordReset.js'

// Fake Firestore document
function makeDoc(data) {
  const real = { ...data }
  return {
    data: () => real,
    ref: {
      delete: async () => {
        real._deleted = true
      },
      update: async patch => {
        Object.assign(real, patch)
      },
    },
  }
}

// Fake Firestore query chain returning a single pendingVerification doc
function makeDb(doc) {
  return {
    collection(coll) {
      assert.equal(coll, 'pendingVerifications')
      return {
        where(field, op, value) {
          assert.equal(field, 'email')
          assert.equal(op, '==')
          assert.equal(value, EMAIL)
          return this
        },
        limit(n) {
          assert.equal(n, 1)
          return this
        },
        async get() {
          return doc ? { empty: false, docs: [doc] } : { empty: true, docs: [] }
        },
      }
    },
  }
}

const EMAIL = 'student@example.com'
const FUTURE_EXPIRY = Date.now() + RESET_CODE_TTL_MS
const PAST_EXPIRY = Date.now() - 1000

describe('generateVerificationCode', () => {
  test('returns a 6-digit numeric string', () => {
    for (let i = 0; i < 50; i++) {
      const code = generateVerificationCode()
      assert.match(code, /^\d{6}$/)
      const num = Number(code)
      assert.ok(num >= 100000 && num <= 999999)
    }
  })

  test('produces varying codes', () => {
    const seen = new Set()
    for (let i = 0; i < 50; i++) seen.add(generateVerificationCode())
    assert.ok(seen.size > 1)
  })
})

describe('isVerificationExpired', () => {
  test('false while the code is still valid (ms number)', () => {
    assert.equal(isVerificationExpired({ expiryTime: FUTURE_EXPIRY }), false)
  })

  test('true once the code is past its expiry', () => {
    assert.equal(isVerificationExpired({ expiryTime: PAST_EXPIRY }), true)
  })

  test('handles Firestore Timestamp-like objects via toMillis()', () => {
    assert.equal(isVerificationExpired({ expiryTime: { toMillis: () => FUTURE_EXPIRY } }), false)
  })

  test('missing/invalid expiry is treated as expired', () => {
    assert.equal(isVerificationExpired({}), true)
  })
})

describe('checkVerificationSendCooldown / markVerificationSent', () => {
  beforeEach(() => {
    verificationSendCooldowns.clear()
  })

  test('allows the first send', () => {
    assert.deepEqual(checkVerificationSendCooldown(EMAIL), { ok: true })
  })

  test('blocks a send within the cooldown window', () => {
    const now = 1_000_000
    markVerificationSent(EMAIL, now)
    const result = checkVerificationSendCooldown(EMAIL, now + 1000)
    assert.equal(result.ok, false)
    assert.ok(result.waitSeconds > 0)
  })

  test('allows a send after the cooldown window', () => {
    markVerificationSent(EMAIL, 1_000_000)
    const result = checkVerificationSendCooldown(EMAIL, 1_000_000 + 60 * 1000 + 1)
    assert.deepEqual(result, { ok: true })
  })
})

describe('findPendingVerification', () => {
  test('returns the doc when one exists', async () => {
    const doc = makeDoc({ email: EMAIL })
    const result = await findPendingVerification(makeDb(doc), EMAIL)
    assert.equal(result, doc)
  })

  test('returns null when nothing exists', async () => {
    const result = await findPendingVerification(makeDb(null), EMAIL)
    assert.equal(result, null)
  })
})

describe('resolveVerificationSendRequest', () => {
  test('fresh request with no record → send a new code', () => {
    assert.deepEqual(resolveVerificationSendRequest(null, null, false), {
      action: 'send',
      resendCount: 0,
    })
  })

  test('expired record → send a new code', () => {
    assert.deepEqual(resolveVerificationSendRequest({}, { expiryTime: PAST_EXPIRY }, false), {
      action: 'send',
      resendCount: 0,
    })
  })

  test('active code + normal request → alreadyActive (no new email)', () => {
    assert.deepEqual(resolveVerificationSendRequest({}, { expiryTime: FUTURE_EXPIRY }, false), {
      action: 'alreadyActive',
    })
  })

  test('active code + resend → send, incrementing resendCount', () => {
    assert.deepEqual(
      resolveVerificationSendRequest({}, { expiryTime: FUTURE_EXPIRY, resendCount: 2 }, true),
      { action: 'send', resendCount: 3 }
    )
  })

  test('active code + resend beyond the max → blocked', () => {
    assert.deepEqual(
      resolveVerificationSendRequest({}, { expiryTime: FUTURE_EXPIRY, resendCount: 3 }, true),
      { action: 'blocked', message: 'Maximum resend attempts reached. Please sign up again.' }
    )
  })
})

describe('validateVerificationCode', () => {
  test('rejects a malformed code', async () => {
    const result = await validateVerificationCode(makeDb(null), EMAIL, '12345')
    assert.equal(result.ok, false)
    assert.equal(result.status, 400)
    assert.match(result.message, /Invalid code format/)
  })

  test('rejects when no verification record exists', async () => {
    const result = await validateVerificationCode(makeDb(null), EMAIL, '123456')
    assert.equal(result.ok, false)
    assert.equal(result.status, 400)
    assert.match(result.message, /Verification record not found/)
  })

  test('rejects an expired code and deletes the record', async () => {
    const doc = makeDoc({
      email: EMAIL,
      codeHash: hashCode('123456'),
      expiryTime: PAST_EXPIRY,
      attempts: 0,
    })
    const result = await validateVerificationCode(makeDb(doc), EMAIL, '123456')
    assert.equal(result.ok, false)
    assert.equal(result.status, 400)
    assert.match(result.message, /expired/)
    assert.equal(doc.data()._deleted, true)
  })

  test('rejects a wrong code, increments attempts, keeps record', async () => {
    const doc = makeDoc({
      email: EMAIL,
      codeHash: hashCode('123456'),
      expiryTime: FUTURE_EXPIRY,
      attempts: 0,
    })
    const result = await validateVerificationCode(makeDb(doc), EMAIL, '000000')
    assert.equal(result.ok, false)
    assert.equal(result.status, 400)
    assert.match(result.message, /attempts remaining/)
    assert.equal(doc.data().attempts, 1)
    assert.notEqual(doc.data()._deleted, true)
  })

  test('locks and deletes the record after the max attempts', async () => {
    const doc = makeDoc({
      email: EMAIL,
      codeHash: hashCode('123456'),
      expiryTime: FUTURE_EXPIRY,
      attempts: 4,
    })
    const result = await validateVerificationCode(makeDb(doc), EMAIL, '000000')
    assert.equal(result.ok, false)
    assert.equal(result.status, 429)
    assert.match(result.message, /Too many failed attempts/)
    assert.equal(doc.data()._deleted, true)
  })

  test('accepts the correct code', async () => {
    const doc = makeDoc({
      email: EMAIL,
      codeHash: hashCode('123456'),
      expiryTime: FUTURE_EXPIRY,
      attempts: 0,
    })
    const result = await validateVerificationCode(makeDb(doc), EMAIL, '123456')
    assert.equal(result.ok, true)
    assert.equal(result.doc, doc)
  })
})
