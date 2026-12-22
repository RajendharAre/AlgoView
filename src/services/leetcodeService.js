/**
 * LeetCode integration. The browser never calls LeetCode directly; requests go
 * through the backend proxy because LeetCode's GraphQL endpoint is not CORS-enabled.
 */

import { apiUrl } from '../lib/api'

// Mock submissions fabricate "Accepted" results, so they must never be used
// implicitly. Opt in explicitly for local UI work.
const USE_MOCK_SUBMISSIONS =
  import.meta.env.DEV && import.meta.env.VITE_USE_LEETCODE_MOCK === 'true'

export class LeetCodeUnavailableError extends Error {
  constructor(message, { status } = {}) {
    super(message)
    this.name = 'LeetCodeUnavailableError'
    this.status = status
  }
}

/**
 * Fetch recent submissions for a given LeetCode username.
 * @param {string} username - LeetCode username
 * @returns {Promise<Array>} Recent submissions
 * @throws {LeetCodeUnavailableError} When the verification service cannot be reached
 */
export const fetchRecentSubmissions = async username => {
  if (USE_MOCK_SUBMISSIONS) return mockFetchRecentSubmissions(username)

  let response
  try {
    response = await fetch(
      apiUrl(`/api/leetcode/${encodeURIComponent(username)}/recent-submissions`)
    )
  } catch {
    throw new LeetCodeUnavailableError('Could not reach the verification service.')
  }

  if (response.status === 404) {
    throw new LeetCodeUnavailableError(
      'LeetCode user not found. Check your username in Profile settings.',
      { status: 404 }
    )
  }

  if (!response.ok) {
    throw new LeetCodeUnavailableError('The verification service is unavailable right now.', {
      status: response.status,
    })
  }

  const data = await response.json().catch(() => null)
  if (!data || !Array.isArray(data.submissions)) {
    throw new LeetCodeUnavailableError('The verification service returned an unexpected response.')
  }

  return data.submissions
}

/**
 * Check that the problem was accepted after the user started this session.
 * @param {string} username - LeetCode username
 * @param {string} problemSlug - Problem slug (e.g., 'two-sum')
 * @param {number} sessionTimestamp - Timestamp (ms) when the user started solving
 * @returns {Promise<boolean>}
 */
export const validateProblemSolved = async (username, problemSlug, sessionTimestamp) => {
  if (!problemSlug) return false

  const submissions = await fetchRecentSubmissions(username)

  return submissions.some(
    submission =>
      submission.titleSlug === problemSlug &&
      (submission.status === 'Accepted' || submission.status === 10) &&
      submission.timestamp * 1000 > sessionTimestamp
  )
}

/**
 * Development-only fixtures. Reachable only when VITE_USE_LEETCODE_MOCK=true.
 */
export const mockFetchRecentSubmissions = async _username => {
  await new Promise(resolve => setTimeout(resolve, 1000))

  return [
    {
      id: 1,
      title: 'Two Sum',
      titleSlug: 'two-sum',
      status: 'Accepted',
      lang: 'javascript',
      timestamp: Math.floor(Date.now() / 1000),
      url: `https://leetcode.com/submissions/detail/123456789/`,
    },
    {
      id: 2,
      title: 'Valid Anagram',
      titleSlug: 'valid-anagram',
      status: 'Accepted',
      lang: 'javascript',
      timestamp: Math.floor(Date.now() / 1000) - 1800,
      url: `https://leetcode.com/submissions/detail/123456788/`,
    },
    {
      id: 3,
      title: 'Add Two Numbers',
      titleSlug: 'add-two-numbers',
      status: 'Accepted',
      lang: 'javascript',
      timestamp: Math.floor(Date.now() / 1000) - 3600,
      url: `https://leetcode.com/submissions/detail/123456787/`,
    },
    {
      id: 4,
      title: 'Longest Substring Without Repeating Characters',
      titleSlug: 'longest-substring-without-repeating-characters',
      status: 'Wrong Answer',
      lang: 'python3',
      timestamp: Math.floor(Date.now() / 1000) - 7200,
      url: `https://leetcode.com/submissions/detail/123456786/`,
    },
  ]
}
