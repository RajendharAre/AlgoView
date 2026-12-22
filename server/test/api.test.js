const assert = require('node:assert/strict')
const { after, before, beforeEach, describe, test } = require('node:test')

// Swap the two modules that reach the network for in-memory versions before
// the app loads them; everything else is the real Express stack.
const store = new Map()
const makeRef = path => ({
  path,
  get: async () => ({ exists: store.has(path), data: () => store.get(path) }),
  set: async data => void store.set(path, { ...data }),
  update: async patch => void store.set(path, { ...store.get(path), ...patch }),
  delete: async () => void store.delete(path),
  create: async data => {
    if (store.has(path)) throw Object.assign(new Error('exists'), { code: 6 })
    store.set(path, data)
  },
})
const db = {
  collection: name => ({
    doc: id => makeRef(`${name}/${id}`),
    orderBy: () => ({
      limit: () => ({
        get: async () => ({
          docs: [...store]
            .filter(([path]) => path.startsWith(`${name}/`))
            .map(([path, data]) => ({ id: path.split('/')[1], data: () => data })),
        }),
      }),
    }),
  }),
  runTransaction: async run =>
    run({ get: ref => ref.get(), update: (ref, patch) => void ref.update(patch) }),
}
const USERS = {
  alice: { uid: 'alice', email: 'alice@example.com', name: '<b>Alice</b>' },
  bob: { uid: 'bob', email: 'bob@example.com' },
  admin: { uid: 'root', email: 'root@example.com', admin: true },
}
const admin = {
  auth: () => ({
    verifyIdToken: async token => {
      if (!USERS[token]) throw new Error('bad token')
      return USERS[token]
    },
  }),
  firestore: { FieldValue: { serverTimestamp: () => 'now' } },
}
const stub = (modulePath, exports) => {
  const id = require.resolve(modulePath)
  require.cache[id] = { id, filename: id, loaded: true, exports }
}
stub('../config/firebaseAdmin', { admin, db })

const mails = []
let mailError = null
stub('nodemailer', {
  createTransport: () => ({
    sendMail: async message => {
      if (mailError) throw mailError
      mails.push(message)
    },
  }),
})

const ENV = {
  SMTP_HOST: 'smtp.test',
  SMTP_PORT: '587',
  SMTP_USER: 'mailer@example.com',
  SMTP_PASS: 'x',
  INTERVIEW_ADMIN_EMAIL: 'host@example.com',
  INTERVIEW_MEET_LINK: 'https://meet.example.com/room',
  API_PUBLIC_URL: 'http://api.test',
  APP_URL: 'http://app.test',
}
Object.assign(process.env, ENV)
// Each test sends from its own address so rate limits do not leak between tests.
process.env.TRUST_PROXY = '1'

const app = require('../server')
let server
let base
let clientIp = 0

before(async () => {
  server = app.listen(0)
  await new Promise(resolve => server.once('listening', resolve))
  base = `http://127.0.0.1:${server.address().port}`
})
after(() => server.close())
beforeEach(() => {
  store.clear()
  mails.length = 0
  mailError = null
  clientIp += 1
  Object.assign(process.env, ENV)
})

const call = (path, { as, body, form, method, headers } = {}) =>
  fetch(base + path, {
    method: method || (body || form ? 'POST' : 'GET'),
    headers: {
      'X-Forwarded-For': `10.0.0.${clientIp}`,
      ...(as && { Authorization: `Bearer ${as}` }),
      ...(body && { 'Content-Type': 'application/json' }),
      ...(form && { 'Content-Type': 'application/x-www-form-urlencoded' }),
      ...headers,
    },
    body: body ? JSON.stringify(body) : form ? new URLSearchParams(form).toString() : undefined,
  })

const REQUEST = { topic: 'DSA', difficulty: 'Beginner', duration: '30' }
const requestInterview = async () => {
  const response = await call('/api/interview/request', { as: 'alice', body: REQUEST })
  assert.equal(response.status, 200)
  const payload = await response.json()
  const link = mails[0].html.match(/href="([^"]+accept[^"]+)"/)[1].replaceAll('&amp;', '&')
  const params = new URL(link).searchParams
  return {
    payload,
    sessionId: payload.sessionId,
    token: params.get('token'),
    acceptPath: `/api/interview/accept?${params}`,
  }
}

describe('interview access', () => {
  test('every session endpoint needs a valid ID token', async () => {
    for (const [path, options] of [
      ['/api/interview/request', { body: REQUEST }],
      ['/api/interview/some-session-id', {}],
      ['/api/interview/some-session-id/complete', { body: {} }],
      ['/api/interview/some-session-id/review', { body: { rating: 5 } }],
      ['/api/interview/admin/sessions', {}],
    ]) {
      assert.equal((await call(path, options)).status, 401, path)
      assert.equal((await call(path, { ...options, as: 'forged' })).status, 401, path)
    }
  })

  test('identity comes from the token, not the body', async () => {
    const response = await call('/api/interview/request', {
      as: 'alice',
      body: { ...REQUEST, userId: 'bob', userEmail: 'victim@example.com' },
    })
    const { sessionId } = await response.json()
    assert.equal(store.get(`interviewSessions/${sessionId}`).userId, 'alice')
    assert.deepEqual(
      mails.map(mail => mail.to),
      ['host@example.com', 'alice@example.com']
    )
  })

  test('another user cannot read, complete or review a session', async () => {
    const { sessionId } = await requestInterview()
    assert.equal((await call(`/api/interview/${sessionId}`, { as: 'bob' })).status, 404)
    for (const action of ['complete', 'review']) {
      const response = await call(`/api/interview/${sessionId}/${action}`, {
        as: 'bob',
        body: { rating: 5 },
      })
      assert.equal(response.status, 404)
    }
  })

  test('only admins list sessions', async () => {
    await requestInterview()
    assert.equal((await call('/api/interview/admin/sessions', { as: 'alice' })).status, 403)
    const response = await call('/api/interview/admin/sessions', { as: 'admin' })
    const body = await response.json()
    assert.equal(body.count, 1)
    assert.ok(!JSON.stringify(body).includes('acceptTokenHash'))
  })
})

describe('interview flow', () => {
  test('keeps the meeting link and token private until accepted', async () => {
    const { payload, sessionId } = await requestInterview()
    assert.equal(payload.meetLink, undefined)
    const body = await (await call(`/api/interview/${sessionId}`, { as: 'alice' })).json()
    assert.equal(body.session.status, 'waiting')
    assert.equal(body.session.meetLink, null)
    assert.ok(!mails[1].html.includes(ENV.INTERVIEW_MEET_LINK))
  })

  test('opening the email link changes nothing; submitting it accepts once', async () => {
    const { sessionId, token, acceptPath } = await requestInterview()
    const page = await call(acceptPath)
    assert.equal(page.status, 200)
    assert.match(await page.text(), /<form method="post"/)
    assert.equal(store.get(`interviewSessions/${sessionId}`).status, 'waiting')

    const form = { sessionId, token }
    // Browsers send the API's own origin, or "null", with this form.
    const accepted = await call('/api/interview/accept', { form, headers: { Origin: 'null' } })
    assert.equal(accepted.status, 200)
    assert.equal((await call('/api/interview/accept', { form })).status, 404)

    const body = await (await call(`/api/interview/${sessionId}`, { as: 'alice' })).json()
    assert.equal(body.session.status, 'accepted')
    assert.equal(body.session.meetLink, ENV.INTERVIEW_MEET_LINK)
  })

  test('rejects a wrong token and an expired request', async () => {
    const { sessionId, token } = await requestInterview()
    const wrong = await call('/api/interview/accept', { form: { sessionId, token: 'nope' } })
    assert.equal(wrong.status, 404)

    store.get(`interviewSessions/${sessionId}`).expiresAt = Date.now() - 1
    assert.equal((await call('/api/interview/accept', { form: { sessionId, token } })).status, 404)
    const body = await (await call(`/api/interview/${sessionId}`, { as: 'alice' })).json()
    assert.equal(body.session.status, 'expired')
  })

  test('accepts one review, and only after the interview was accepted', async () => {
    const { sessionId, token } = await requestInterview()
    const review = () =>
      call(`/api/interview/${sessionId}/review`, { as: 'alice', body: { rating: 4 } })
    assert.equal((await review()).status, 409)
    await call('/api/interview/accept', { form: { sessionId, token } })
    assert.equal((await review()).status, 200)
    assert.equal((await review()).status, 409)
  })

  test('validates the request', async () => {
    for (const patch of [{ topic: 'Hacking' }, { difficulty: 1 }, { duration: 9999 }]) {
      const response = await call('/api/interview/request', {
        as: 'alice',
        body: { ...REQUEST, ...patch },
      })
      assert.equal(response.status, 400)
    }
  })

  test('answers 503 when not configured and 502 when the interviewer is unreachable', async () => {
    delete process.env.INTERVIEW_ADMIN_EMAIL
    const unconfigured = await call('/api/interview/request', { as: 'alice', body: REQUEST })
    assert.equal(unconfigured.status, 503)

    Object.assign(process.env, ENV)
    mailError = new Error('smtp down')
    const failed = await call('/api/interview/request', { as: 'alice', body: REQUEST })
    assert.equal(failed.status, 502)
    assert.equal(store.size, 0)
  })

  test('escapes user text in emails', async () => {
    await requestInterview()
    for (const mail of mails) assert.ok(!mail.html.includes('<b>Alice</b>'))
  })
})

describe('support, LeetCode and platform routes', () => {
  const MESSAGE = { name: '<img src=x>', email: 'a@example.com', message: '<script>1</script>' }

  test('escapes every field of a support email', async () => {
    assert.equal((await call('/api/support/contact', { body: MESSAGE })).status, 200)
    assert.ok(!/<img|<script/.test(mails[0].html))
  })

  test('answers 503 when email is not configured', async () => {
    delete process.env.SMTP_PASS
    assert.equal((await call('/api/support/contact', { body: MESSAGE })).status, 503)
  })

  test('rejects malformed support requests', async () => {
    for (const patch of [{ message: ['x'] }, { email: { $gt: '' } }, { name: '' }]) {
      const response = await call('/api/support/contact', { body: { ...MESSAGE, ...patch } })
      assert.equal(response.status, 400)
    }
  })

  test('rejects invalid LeetCode usernames before calling LeetCode', async () => {
    assert.equal((await call('/api/leetcode/a%20b/recent-submissions')).status, 400)
  })

  test('allows the live domain and blocks unknown origins', async () => {
    const live = await call('/', { headers: { Origin: 'https://algovieww.me' } })
    assert.equal(live.headers.get('access-control-allow-origin'), 'https://algovieww.me')
    assert.equal((await call('/', { headers: { Origin: 'https://evil.test' } })).status, 403)
  })

  test('reports liveness', async () => {
    assert.deepEqual(await (await call('/healthz')).json(), { status: 'ok' })
  })
})
