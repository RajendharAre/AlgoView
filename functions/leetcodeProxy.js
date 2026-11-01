import functions from 'firebase-functions'
import { setCors } from './cors.js'

const LEETCODE_GRAPHQL_URL = 'https://leetcode.com/graphql'
const REQUEST_TIMEOUT_MS = 8000
const CACHE_TTL_MS = 30_000
const MAX_CACHE_ENTRIES = 500
const USERNAME_PATTERN = /^[A-Za-z0-9_-]{1,30}$/
const ROUTE_PATTERN = /^\/api\/leetcode\/([^/]+)\/recent-submissions\/?$/
const STATUS_ACCEPTED = 10

const QUERY = `
  query getUserProfile($username: String!) {
    recentAcSubmissionList(username: $username, limit: 20) {
      id
      title
      titleSlug
      status
      lang
      timestamp
      url
    }
  }
`

// Short-lived cache so window-focus re-checks do not hammer LeetCode.
const cache = new Map()

function readCache(username) {
  const entry = cache.get(username)
  if (!entry) return null
  if (Date.now() - entry.createdAt > CACHE_TTL_MS) {
    cache.delete(username)
    return null
  }
  return entry.submissions
}

function writeCache(username, submissions) {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value
    cache.delete(oldestKey)
  }
  cache.set(username, { submissions, createdAt: Date.now() })
}

export const leetcodeProxy = functions.https.onRequest(async (req, res) => {
  setCors(req, res)

  if (req.method === 'OPTIONS') {
    res.status(204).send('')
    return
  }

  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed.' })
    return
  }

  const match = req.path.match(ROUTE_PATTERN)
  if (!match) {
    res.status(404).json({ error: 'Route not found.' })
    return
  }

  const username = decodeURIComponent(match[1])
  if (!USERNAME_PATTERN.test(username)) {
    res.status(400).json({ error: 'Invalid LeetCode username.' })
    return
  }

  const cached = readCache(username)
  if (cached) {
    res.status(200).json({ submissions: cached })
    return
  }

  try {
    const upstream = await fetch(LEETCODE_GRAPHQL_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Referer: 'https://leetcode.com',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      },
      body: JSON.stringify({ query: QUERY, variables: { username } }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })

    if (upstream.status === 403) {
      res.status(403).json({ error: 'This LeetCode profile is private.' })
      return
    }

    if (!upstream.ok) {
      res.status(502).json({ error: 'LeetCode is not responding right now.' })
      return
    }

    const payload = await upstream.json().catch(() => null)
    const submissions = payload?.data?.recentAcSubmissionList

    if (!Array.isArray(submissions)) {
      res.status(404).json({
        error:
          'Could not fetch submissions. Check the username and make sure the profile is public.',
      })
      return
    }

    const normalized = submissions.map(submission => ({
      ...submission,
      status: submission.status === STATUS_ACCEPTED ? 'Accepted' : submission.status,
    }))

    writeCache(username, normalized)
    res.status(200).json({ submissions: normalized })
  } catch (error) {
    console.error('LeetCode proxy error:', error?.message)

    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      res.status(504).json({ error: 'LeetCode took too long to respond.' })
      return
    }

    res.status(502).json({ error: 'LeetCode is not responding right now.' })
  }
})
