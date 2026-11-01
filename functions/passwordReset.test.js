import { test, describe, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import {
  RESET_CODE_TTL_MS,
  MAX_RESEND_COUNT,
  MAX_CODE_ATTEMPTS,
  RESET_SEND_COOLDOWN_MS,
  resetSendCooldowns,
  generateResetCode,
  hashCode,
  findPendingReset,
  isResetExpired,
  checkSendCooldown,
  markCodeSent,
  resolveSendRequest,
  validateResetCode,
} from './passwordReset.js'

// Fake Firestore document
function makeDoc(data, { deleted: _deleted = false } = {}) {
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

// Fake Firestore query chain returning a single doc
function makeDb(doc) {
  return {
    collection(coll) {
      assert.equal(coll, 'pendingPasswordResets')
      return {
        where(field, op, _value) {
          assert.equal(field, 'email')
          assert.equal(op, '==')
          return this
        },
        orderBy(field, dir) {
          assert.equal(field, 'createdAt')
          assert.equal(dir, 'desc')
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

describe('generateResetCode', () => {
  test('returns a 6-digit numeric string', () => {
    for (let i = 0; i < 50; i++) {
      const code = generateResetCode()
      assert.match(code, /^\d{6}$/)
      const num = Number(code)
      assert.ok(num >= 100000 && num <= 999999)
    }
  })

  test('produces varying codes', () => {
    const seen = new Set()
    for (let i = 0; i < 50; i++) seen.add(generateResetCode())
    assert.ok(seen.size > 1)
  })
})

describe('hashCode', () => {
  test('produces a 64-char sha256 hex digest', () => {
    assert.match(hashCode('123456'), /^[0-9a-f]{64}$/)
  })

  test('is deterministic for the same code', () => {
    assert.equal(hashCode('123456'), hashCode('123456'))
  })

  test('differs for different codes', () => {
    assert.notEqual(hashCode('123456'), hashCode('123457'))
  })
})

describe('isResetExpired', () => {
  test('false while the code is still valid (ms number)', () => {
    assert.equal(isResetExpired({ expiryTime: FUTURE_EXPIRY }), false)
  })

  test('true once the code is past its expiry', () => {
    assert.equal(isResetExpired({ expiryTime: PAST_EXPIRY }), true)
  })

  test('handles Firestore Timestamp-like objects via toMillis()', () => {
    const ts = { toMillis: () => FUTURE_EXPIRY }
    assert.equal(isResetExpired({ expiryTime: ts }), false)
  })

  test('missing/invalid expiry is treated as expired', () => {
    assert.equal(isResetExpired({}), true)
  })
})

describe('checkSendCooldown / markCodeSent', () => {
  beforeEach(() => {
    resetSendCooldowns.clear()
  })

  test('allows the first send', () => {
    assert.deepEqual(checkSendCooldown(EMAIL), { ok: true })
  })

  test('blocks a send within the cooldown window', () => {
    const now = 1_000_000
    markCodeSent(EMAIL, now)
    const result = checkSendCooldown(EMAIL, now + 1000)
    assert.equal(result.ok, false)
    assert.equal(result.waitSeconds, Math.ceil((RESET_SEND_COOLDOWN_MS - 1000) / 1000))
  })

  test('allows a send after the cooldown window', () => {
    markCodeSent(EMAIL, 1_000_000)
    assert.deepEqual(checkSendCooldown(EMAIL, 1_000_000 + RESET_SEND_COOLDOWN_MS + 1), {
      ok: true,
    })
  })
})

describe('findPendingReset', () => {
  test('returns the doc when one exists', async () => {
    const doc = makeDoc({ email: EMAIL })
    const result = await findPendingReset(makeDb(doc), EMAIL)
    assert.equal(result, doc)
  })

  test('returns null when nothing exists', async () => {
    const result = await findPendingReset(makeDb(null), EMAIL)
    assert.equal(result, null)
  })
})

describe('resolveSendRequest', () => {
  test('fresh request with no record → send a new code', () => {
    const decision = resolveSendRequest(null, null, false)
    assert.deepEqual(decision, { action: 'send', resendCount: 0 })
  })

  test('expired record → send a new code', () => {
    const decision = resolveSendRequest({}, { expiryTime: PAST_EXPIRY }, false)
    assert.deepEqual(decision, { action: 'send', resendCount: 0 })
  })

  test('active code + normal request → alreadyActive (no new email)', () => {
    const decision = resolveSendRequest({}, { expiryTime: FUTURE_EXPIRY }, false)
    assert.deepEqual(decision, { action: 'alreadyActive' })
  })

  test('active code + resend → send, incrementing resendCount', () => {
    const decision = resolveSendRequest({}, { expiryTime: FUTURE_EXPIRY, resendCount: 2 }, true)
    assert.deepEqual(decision, { action: 'send', resendCount: 3 })
  })

  test('active code + resend beyond the max → blocked', () => {
    const decision = resolveSendRequest(
      {},
      { expiryTime: FUTURE_EXPIRY, resendCount: MAX_RESEND_COUNT },
      true
    )
    assert.deepEqual(decision, {
      action: 'blocked',
      message: 'Maximum resend attempts reached. Please start over.',
    })
  })
})

describe('validateResetCode', () => {
  beforeEach(() => {
    resetSendCooldowns.clear()
  })

  test('rejects a malformed code', async () => {
    const result = await validateResetCode(makeDb(null), EMAIL, '12345')
    assert.equal(result.ok, false)
    assert.equal(result.status, 400)
    assert.match(result.message, /Invalid code format/)
  })

  test('rejects when no reset request exists', async () => {
    const result = await validateResetCode(makeDb(null), EMAIL, '123456')
    assert.equal(result.ok, false)
    assert.equal(result.status, 400)
    assert.match(result.message, /No reset request found/)
  })

  test('rejects an expired code and deletes the record', async () => {
    const doc = makeDoc({
      email: EMAIL,
      codeHash: hashCode('123456'),
      expiryTime: PAST_EXPIRY,
      used: false,
    })
    const result = await validateResetCode(makeDb(doc), EMAIL, '123456')
    assert.equal(result.ok, false)
    assert.equal(result.status, 400)
    assert.match(result.message, /expired/)
    assert.equal(doc.data()._deleted, true)
  })

  test('rejects a used code and deletes the record', async () => {
    const doc = makeDoc({
      email: EMAIL,
      codeHash: hashCode('123456'),
      expiryTime: FUTURE_EXPIRY,
      used: true,
    })
    const result = await validateResetCode(makeDb(doc), EMAIL, '123456')
    assert.equal(result.ok, false)
    assert.equal(result.status, 400)
    assert.match(result.message, /already been used/)
    assert.equal(doc.data()._deleted, true)
  })

  test('rejects a wrong code, increments attempts, keeps record', async () => {
    const doc = makeDoc({
      email: EMAIL,
      codeHash: hashCode('123456'),
      expiryTime: FUTURE_EXPIRY,
      used: false,
      attempts: 0,
    })
    const result = await validateResetCode(makeDb(doc), EMAIL, '000000')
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
      used: false,
      attempts: MAX_CODE_ATTEMPTS - 1,
    })
    const result = await validateResetCode(makeDb(doc), EMAIL, '000000')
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
      used: false,
    })
    const result = await validateResetCode(makeDb(doc), EMAIL, '123456')
    assert.equal(result.ok, true)
    assert.equal(result.resetDoc, doc)
  })
})
