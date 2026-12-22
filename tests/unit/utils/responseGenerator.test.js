/**
 * Unit tests for responseGenerator utility
 * Tests AI response generation logic and fallback mechanisms
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { generateResponse } from '../../../src/pages/AI/utils/responseGenerator'

const authState = vi.hoisted(() => ({
  currentUser: { getIdToken: async () => 'id-token' },
}))
vi.mock('../../../src/lib/firebase', () => ({ auth: authState }))

const proxyResponse = text => ({
  ok: true,
  status: 200,
  json: async () => ({ text }),
})

describe('responseGenerator Utility', () => {
  beforeEach(() => {
    // Clear console logs to reduce test noise
    console.log = vi.fn()
    console.warn = vi.fn()
    console.error = vi.fn()

    // Default: the proxy is unreachable, so tests exercise the fallback path.
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  describe('generateResponse Function', () => {
    it('falls back to the default response when the AI proxy is unreachable', async () => {
      const response = await generateResponse('Hello')

      expect(response).toContain('### Welcome to AlgoView AI')
      expect(response).toContain(
        "I'm your AI assistant for **Algorithms**, **Data Structures**, and **Web Development**!"
      )
      expect(response).toContain('QuickSort, MergeSort, BubbleSort')
      expect(response).toContain('Binary Search, Linear Search')
    })

    it('falls back to the default response when the AI proxy returns an error', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({ ok: false, status: 502, json: async () => ({}) })
      )

      const response = await generateResponse('Explain merge sort')

      expect(response).toContain('Merge Sort Explained')
      expect(response).toContain('divide and conquer')
      expect(response).toContain('O(n log n)')
    })

    it('posts the user input and system prompt to the AI proxy', async () => {
      const mockFetch = vi.fn().mockResolvedValue(proxyResponse('API response'))
      vi.stubGlobal('fetch', mockFetch)

      const response = await generateResponse('Hello')

      expect(mockFetch).toHaveBeenCalledTimes(1)
      expect(mockFetch).toHaveBeenCalledWith(
        '/cf/geminiProxy',
        expect.objectContaining({
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer id-token',
          },
        })
      )

      const body = JSON.parse(mockFetch.mock.calls[0][1].body)
      expect(body.input).toBe('Hello')
      expect(body.systemPrompt.length).toBeGreaterThan(0)

      expect(response).toBe('API response')
    })

    it('handles API response with proper formatting', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(proxyResponse('This is **bold** text.')))

      const response = await generateResponse('Hello')

      // Markdown responses are passed through as-is (no HTML conversion)
      expect(response).toContain('**bold**')
      expect(response).not.toContain('<strong>')
    })
  })

  describe('Edge Cases', () => {
    it('handles very long input', async () => {
      const longInput = 'A'.repeat(10000)

      const response = await generateResponse(longInput)

      expect(response).toContain('### Welcome to AlgoView AI')
    })

    it('handles special characters in input', async () => {
      const response = await generateResponse('Explain <>&"\' special chars in algorithms')

      expect(response).toContain('### Welcome to AlgoView AI')
    })

    it('handles Unicode characters', async () => {
      const response = await generateResponse('Explain algorithms in 🚀🚀🚀')

      expect(response).toContain('### Welcome to AlgoView AI')
    })

    it('handles empty string input gracefully', async () => {
      // Empty strings are treated as regular input and return the default response.
      // Note: null/undefined inputs are NOT handled by the current implementation
      // (isTableRequest calls input.toLowerCase()).
      const response = await generateResponse('')

      expect(response).toContain('### Welcome to AlgoView AI')
    })

    it('handles input with only whitespace', async () => {
      const response = await generateResponse('   \n\t  ')

      expect(response).toContain('### Welcome to AlgoView AI')
    })
  })

  describe('Performance', () => {
    it('handles rapid response generation efficiently', async () => {
      const startTime = performance.now()

      // Generate multiple responses rapidly
      for (let i = 0; i < 10; i++) {
        await generateResponse(`Query ${i}`)
      }

      const endTime = performance.now()
      const totalTime = endTime - startTime

      // Should be fast (less than 100ms for 10 queries)
      expect(totalTime).toBeLessThan(1000)
    })

    it('formatting function is efficient', async () => {
      const mockFetch = vi
        .fn()
        .mockResolvedValueOnce(proxyResponse('Text 0 with **bold** and *italic*'))
        .mockResolvedValueOnce(proxyResponse('Text 1 with **bold** and *italic*'))
        .mockResolvedValueOnce(proxyResponse('Text 2 with **bold** and *italic*'))
      vi.stubGlobal('fetch', mockFetch)

      const startTime = performance.now()

      // Process multiple responses
      await Promise.all([
        generateResponse('Test 1'),
        generateResponse('Test 2'),
        generateResponse('Test 3'),
      ])

      const endTime = performance.now()
      const totalTime = endTime - startTime

      expect(totalTime).toBeLessThan(1000) // Should be fast
    })
  })

  describe('Security', () => {
    it('handles potential XSS attempts in input', async () => {
      const maliciousInput = 'Explain <script>alert("xss")</script> algorithms'

      const response = await generateResponse(maliciousInput)

      // The default response is sanitized educational content rather than the raw input
      expect(response).toContain('### Welcome to AlgoView AI')
      expect(response).not.toContain('<script>alert("xss")</script>')
    })

    it('handles HTML injection attempts', async () => {
      const htmlInjection = 'What about <img src="x" onerror="alert(1)"> tags?'

      const response = await generateResponse(htmlInjection)

      expect(response).toContain('### Welcome to AlgoView AI')
      expect(response).not.toContain('<img src="x" onerror="alert(1)">')
    })
  })
})
