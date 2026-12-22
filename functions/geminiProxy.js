import functions from 'firebase-functions'
import admin from 'firebase-admin'
import { getSecret } from './config.js'
import { setCors } from './cors.js'

const MODEL = 'gemini-2.5-flash'
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`
const REQUEST_TIMEOUT_MS = 20_000
const MAX_INPUT_LENGTH = 8000
const MAX_SYSTEM_PROMPT_LENGTH = 12_000
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000
const RATE_LIMIT_MAX_REQUESTS = 30
const MAX_TRACKED_CLIENTS = 1000

// Best-effort per-instance throttle; the point is to stop runaway usage of the
// server-side key, not to be a durable quota system.
const requestLog = new Map()

function getApiKey() {
  const apiKey = getSecret('GEMINI_API_KEY', 'gemini')
  if (!apiKey) throw new Error('Gemini API key is not configured')
  return apiKey
}

/** Returns the signed-in user's id, or null without a valid ID token. */
async function getUserId(req) {
  const header = req.headers.authorization || ''
  if (!header.startsWith('Bearer ')) return null
  try {
    return (await admin.auth().verifyIdToken(header.slice(7))).uid
  } catch {
    return null
  }
}

function isRateLimited(userId, now = Date.now()) {
  if (requestLog.size > MAX_TRACKED_CLIENTS) requestLog.clear()

  const entry = requestLog.get(userId)
  if (!entry || now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
    requestLog.set(userId, { windowStart: now, count: 1 })
    return false
  }

  entry.count += 1
  return entry.count > RATE_LIMIT_MAX_REQUESTS
}

export const geminiProxy = functions.https.onRequest(async (req, res) => {
  setCors(req, res)

  if (req.method === 'OPTIONS') {
    res.status(204).send('')
    return
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed.' })
    return
  }

  const userId = await getUserId(req)
  if (!userId) {
    res.status(401).json({ error: 'Please sign in to use the AI assistant.' })
    return
  }

  if (isRateLimited(userId)) {
    res.status(429).json({ error: 'Too many requests. Please slow down.' })
    return
  }

  const { input, systemPrompt } = req.body || {}
  if (typeof input !== 'string' || input.trim().length === 0) {
    res.status(400).json({ error: 'A non-empty input is required.' })
    return
  }
  if (input.length > MAX_INPUT_LENGTH) {
    res.status(413).json({ error: 'Input is too long.' })
    return
  }
  if (typeof systemPrompt !== 'string' || systemPrompt.length > MAX_SYSTEM_PROMPT_LENGTH) {
    res.status(400).json({ error: 'Invalid system prompt.' })
    return
  }

  let key
  try {
    key = getApiKey()
  } catch (error) {
    console.error('Gemini proxy configuration error:', error.message)
    res.status(503).json({ error: 'AI assistant is not configured.' })
    return
  }

  try {
    const upstream = await fetch(`${ENDPOINT}?key=${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: input }] }],
        generationConfig: { maxOutputTokens: 2048 },
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })

    if (upstream.status === 429) {
      res.status(429).json({ error: 'AI quota reached. Please try again later.' })
      return
    }

    if (!upstream.ok) {
      console.error('Gemini upstream error status:', upstream.status)
      res.status(502).json({ error: 'AI assistant is unavailable right now.' })
      return
    }

    const payload = await upstream.json().catch(() => null)

    if (payload?.promptFeedback?.blockReason) {
      res.status(400).json({ error: 'That request was blocked by the AI safety filters.' })
      return
    }

    const text = (payload?.candidates?.[0]?.content?.parts || [])
      .map(part => part.text || '')
      .join('')
      .trim()

    if (!text) {
      res.status(502).json({ error: 'AI assistant returned an empty response.' })
      return
    }

    res.status(200).json({ text })
  } catch (error) {
    console.error('Gemini proxy error:', error?.message)

    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      res.status(504).json({ error: 'AI assistant took too long to respond.' })
      return
    }

    res.status(502).json({ error: 'AI assistant is unavailable right now.' })
  }
})
