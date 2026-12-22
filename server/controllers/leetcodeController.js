const axios = require('axios')

// Mirrors functions/leetcodeProxy.js, which serves this route in production.
const USERNAME_PATTERN = /^[A-Za-z0-9_-]{1,30}$/
const CACHE_TTL_MS = 30_000
const MAX_CACHE_ENTRIES = 500
const REQUEST_TIMEOUT_MS = 8000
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

const cache = new Map()

const readCache = username => {
  const entry = cache.get(username)
  return entry && Date.now() - entry.createdAt <= CACHE_TTL_MS ? entry.submissions : null
}

const writeCache = (username, submissions) => {
  if (cache.size >= MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value)
  cache.set(username, { submissions, createdAt: Date.now() })
}

/** GET /api/leetcode/:username/recent-submissions */
const getRecentSubmissions = async (req, res) => {
  const { username } = req.params
  if (!USERNAME_PATTERN.test(username)) {
    return res.status(400).json({ error: 'Invalid LeetCode username.' })
  }

  const cached = readCache(username)
  if (cached) return res.json({ submissions: cached })

  try {
    const response = await axios.post(
      'https://leetcode.com/graphql',
      { query: QUERY, variables: { username } },
      {
        timeout: REQUEST_TIMEOUT_MS,
        headers: {
          'Content-Type': 'application/json',
          Referer: 'https://leetcode.com',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
      }
    )

    const submissions = response.data?.data?.recentAcSubmissionList
    if (!Array.isArray(submissions)) {
      return res.status(404).json({
        error:
          'Could not fetch submissions. Make sure the username is correct and the profile is public.',
      })
    }

    const normalized = submissions.map(submission => ({
      ...submission,
      status: submission.status === STATUS_ACCEPTED ? 'Accepted' : submission.status,
    }))
    writeCache(username, normalized)
    return res.json({ submissions: normalized })
  } catch (error) {
    console.error('LeetCode request failed:', error.message)
    if (error.response?.status === 403) {
      return res.status(403).json({ error: 'This LeetCode profile is private.' })
    }
    if (error.code === 'ECONNABORTED') {
      return res.status(504).json({ error: 'LeetCode took too long to respond.' })
    }
    return res.status(502).json({ error: 'LeetCode is not responding right now.' })
  }
}

module.exports = { getRecentSubmissions }
