import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  fetchRecentSubmissions,
  validateProblemSolved,
  LeetCodeUnavailableError,
} from '../../../src/services/leetcodeService'

const submissions = [{ titleSlug: 'two-sum', status: 'Accepted', timestamp: 2000 }]

const mockResponse = ({ ok = true, status = 200, body = {} } = {}) => ({
  ok,
  status,
  json: async () => body,
})

describe('leetcodeService', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('returns submissions from the proxy', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(mockResponse({ body: { submissions } })))

    await expect(fetchRecentSubmissions('alice')).resolves.toEqual(submissions)
  })

  it('throws instead of returning mock data when the proxy is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))

    await expect(fetchRecentSubmissions('alice')).rejects.toBeInstanceOf(LeetCodeUnavailableError)
  })

  it('throws instead of returning mock data when the user is not found', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(mockResponse({ ok: false, status: 404 })))

    await expect(fetchRecentSubmissions('missing')).rejects.toBeInstanceOf(LeetCodeUnavailableError)
  })

  it('ignores accepted submissions created before the session started', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        mockResponse({
          body: { submissions: [{ titleSlug: 'two-sum', status: 'Accepted', timestamp: 1000 }] },
        })
      )
    )

    await expect(validateProblemSolved('alice', 'two-sum', 1500 * 1000)).resolves.toBe(false)
  })

  it('accepts a submission created after the session started', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(mockResponse({ body: { submissions } })))

    await expect(validateProblemSolved('alice', 'two-sum', 1500 * 1000)).resolves.toBe(true)
  })
})
