import { afterEach, beforeEach, describe, mock, test } from 'node:test'
import assert from 'node:assert/strict'
import admin from 'firebase-admin'
import sgMail from '@sendgrid/mail'

process.env.GCLOUD_PROJECT = 'demo-algoview'
process.env.SENDGRID_API_KEY = 'SG.test'
process.env.GEMINI_API_KEY = 'gemini-test'
const { geminiProxy, resetUserPassword, sendContactEmail } = await import('./index.js')

const run = (handler, { body, headers = {}, method = 'POST' } = {}) =>
  new Promise((resolve, reject) => {
    const result = { headers: {} }
    const res = {
      set: (key, value) => ((result.headers[key] = value), res),
      status: code => ((result.status = code), res),
      json: data => resolve({ ...result, body: data }),
      send: data => resolve({ ...result, body: data }),
      on: () => res,
    }
    Promise.resolve(handler({ method, body, headers, path: '/' }, res)).catch(reject)
  })

let sent
beforeEach(() => {
  sent = []
  mock.method(sgMail, 'send', async message => void sent.push(message))
  mock.method(console, 'error', () => {})
})
afterEach(() => mock.restoreAll())

describe('geminiProxy', () => {
  const body = { input: 'Explain BFS', systemPrompt: 'Teach' }
  const signIn = () =>
    mock.method(Object.getPrototypeOf(admin.auth()), 'verifyIdToken', async token => {
      if (token !== 'good') throw new Error('invalid')
      return { uid: 'u1' }
    })

  test('refuses callers without a valid ID token and never calls Gemini', async () => {
    signIn()
    const upstream = mock.method(globalThis, 'fetch', async () => assert.fail('called Gemini'))
    assert.equal((await run(geminiProxy, { body })).status, 401)
    const forged = await run(geminiProxy, { body, headers: { authorization: 'Bearer bad' } })
    assert.equal(forged.status, 401)
    assert.equal(upstream.mock.callCount(), 0)
  })

  test('answers signed-in users', async () => {
    signIn()
    mock.method(globalThis, 'fetch', async () =>
      Response.json({ candidates: [{ content: { parts: [{ text: 'A queue.' }] } }] })
    )
    const response = await run(geminiProxy, { body, headers: { authorization: 'Bearer good' } })
    assert.equal(response.status, 200)
    assert.deepEqual(response.body, { text: 'A queue.' })
  })
})

describe('sendContactEmail', () => {
  test('escapes user text in both emails', async () => {
    const response = await run(sendContactEmail, {
      body: { name: '<b>n</b>', email: 'one@example.com', message: '<a href="x">\nhi</a>' },
    })
    assert.equal(response.status, 200)
    assert.equal(sent.length, 2)
    for (const mail of sent) assert.ok(!/<b>n|<a href/.test(mail.html))
    assert.match(sent[0].html, /&lt;a href=&quot;x&quot;&gt;<br>hi/)
  })

  test('does not leak provider errors', async () => {
    mock.method(sgMail, 'send', async () => {
      throw new Error('key SG.secret is invalid')
    })
    const response = await run(sendContactEmail, {
      body: { name: 'n', email: 'two@example.com', message: 'hi' },
    })
    assert.equal(response.status, 500)
    assert.ok(!JSON.stringify(response.body).includes('SG.secret'))
  })
})

describe('resetUserPassword', () => {
  test('rejects a missing code and non-string passwords', async () => {
    const email = 'a@example.com'
    const missing = await run(resetUserPassword, { body: { email, newPassword: 'abcdef' } })
    assert.equal(missing.status, 400)
    const typed = await run(resetUserPassword, {
      body: { email, code: '123456', newPassword: ['1', '2', '3', '4', '5', '6'] },
    })
    assert.equal(typed.status, 400)
  })
})

describe('CORS', () => {
  test('allows the live domain to send an Authorization header', async () => {
    const response = await run(geminiProxy, {
      method: 'OPTIONS',
      headers: { origin: 'https://algovieww.me' },
    })
    assert.equal(response.headers['Access-Control-Allow-Origin'], 'https://algovieww.me')
    assert.match(response.headers['Access-Control-Allow-Headers'], /Authorization/)
  })
})
