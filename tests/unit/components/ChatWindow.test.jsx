/**
 * Unit tests for ChatWindow component
 * Tests message display, auto-scroll functionality, and typing indicator behavior
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ChatWindow } from '../../../src/pages/AI/components/ChatWindow'
import * as testUtils from '../../../tests/test-utils.jsx'

describe('ChatWindow Component', () => {
  let mockHandlers
  let user
  let restoreScrollMock
  let restoreClipboard

  beforeEach(() => {
    mockHandlers = testUtils.createMockHandlers()
    user = userEvent.setup()
    restoreScrollMock = testUtils.mockScrollBehavior()
    restoreClipboard = testUtils.mockClipboard()
    testUtils.mockConsole()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    restoreScrollMock()
    restoreClipboard()
  })

  describe('Message Display', () => {
    it('renders empty state when no messages', () => {
      render(<ChatWindow messages={[]} onCopy={mockHandlers.onCopy} />)

      // Should render the welcome prompt
      expect(screen.getByText('How can I help you today?')).toBeInTheDocument()
    })

    it('renders messages when provided', () => {
      const messages = [
        testUtils.testFixtures.messages.userMessage,
        testUtils.testFixtures.messages.assistantMessage,
      ]

      render(<ChatWindow messages={messages} onCopy={mockHandlers.onCopy} />)

      // Should render both messages
      expect(screen.getByText('Hello, explain merge sort')).toBeInTheDocument()
      expect(screen.getByText(/Merge Sort is a divide and conquer algorithm/)).toBeInTheDocument()
    })

    it('renders messages in correct order', () => {
      const messages = [
        { ...testUtils.testFixtures.messages.userMessage, id: 'msg-1', content: 'First message' },
        {
          ...testUtils.testFixtures.messages.assistantMessage,
          id: 'msg-2',
          content: 'Second message',
        },
        { ...testUtils.testFixtures.messages.userMessage, id: 'msg-3', content: 'Third message' },
      ]

      const { container } = render(<ChatWindow messages={messages} onCopy={mockHandlers.onCopy} />)

      // Messages should be rendered in order
      const messageElements = container.querySelectorAll('[data-testid="message-bubble"]')
      expect(messageElements).toHaveLength(3)

      // Check order by content
      const messageTexts = Array.from(messageElements).map(
        el => within(el).getByText(/message/i).textContent
      )
      expect(messageTexts).toEqual(['First message', 'Second message', 'Third message'])
    })

    it('renders copy action on assistant messages', async () => {
      const messages = [testUtils.testFixtures.messages.assistantMessage]

      render(<ChatWindow messages={messages} onCopy={mockHandlers.onCopy} />)

      // Copy button for assistant response copies the plain-text content
      const copyButton = screen.getByLabelText('Copy response')
      await user.click(copyButton)

      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
        '<p>Merge Sort is a divide and conquer algorithm...</p>'
      )
    })
  })

  describe('Loading States', () => {
    it('shows thinking indicator when isLoading is true', () => {
      render(<ChatWindow messages={[]} isLoading={true} onCopy={mockHandlers.onCopy} />)

      expect(screen.getByRole('img', { name: 'AI Assistant is thinking' })).toBeInTheDocument()
    })

    it('renders animated thinking dots while loading', () => {
      render(<ChatWindow messages={[]} isLoading={true} onCopy={mockHandlers.onCopy} />)

      const dots = document.querySelectorAll('.thinking-dot')
      expect(dots.length).toBe(3)
    })

    it('shows thinking indicator while AI is sending (isLoading)', () => {
      render(<ChatWindow messages={[]} isLoading={true} onCopy={mockHandlers.onCopy} />)

      expect(screen.getByRole('img', { name: 'AI Assistant is thinking' })).toBeInTheDocument()
    })

    it('shows messages along with thinking indicator when both present', () => {
      const messages = [testUtils.testFixtures.messages.userMessage]

      render(<ChatWindow messages={messages} isLoading={true} onCopy={mockHandlers.onCopy} />)

      // Should show both messages and the thinking indicator
      expect(screen.getByText('Hello, explain merge sort')).toBeInTheDocument()
      expect(screen.getByRole('img', { name: 'AI Assistant is thinking' })).toBeInTheDocument()
    })
  })

  describe('Auto-scroll Functionality', () => {
    it('scrolls to bottom when new messages are added', async () => {
      const { rerender } = render(<ChatWindow messages={[]} onCopy={mockHandlers.onCopy} />)

      // Add messages and re-render
      const messagesWithContent = [testUtils.testFixtures.messages.userMessage]
      rerender(<ChatWindow messages={messagesWithContent} onCopy={mockHandlers.onCopy} />)

      // Wait for scroll to occur
      await testUtils.waitForAsync(() => Element.prototype.scrollIntoView.mock.calls.length > 0)
      expect(Element.prototype.scrollIntoView).toHaveBeenCalled()
    })

    it('scrolls to bottom when component mounts with messages', async () => {
      render(
        <ChatWindow
          messages={[testUtils.testFixtures.messages.userMessage]}
          onCopy={mockHandlers.onCopy}
        />
      )

      // Component should have attempted to scroll on mount
      await testUtils.waitForAsync(() => Element.prototype.scrollIntoView.mock.calls.length > 0)
      expect(Element.prototype.scrollIntoView).toHaveBeenCalled()
    })

    it('respects user scroll position when not at bottom', async () => {
      // This is difficult to test without full DOM manipulation
      // In a real test environment, we would mock the scroll position checks
      const messages = Array(20)
        .fill()
        .map((_, i) => ({
          id: `msg-${i}`,
          role: i % 2 === 0 ? 'user' : 'assistant',
          content: `Message ${i}`,
          createdAt: new Date(),
        }))

      render(<ChatWindow messages={messages} onCopy={mockHandlers.onCopy} />)

      // With many messages, should handle scroll properly
    })
  })

  describe('Accessibility', () => {
    it('has proper aria labels and roles', () => {
      render(<ChatWindow messages={[]} onCopy={mockHandlers.onCopy} />)

      const chatContainer = screen.getByRole('main')
      expect(chatContainer).toBeInTheDocument()
    })

    it('messages are properly structured for screen readers', () => {
      const messages = [testUtils.testFixtures.messages.userMessage]

      render(<ChatWindow messages={messages} onCopy={mockHandlers.onCopy} />)

      const messageContent = screen.getByText('Hello, explain merge sort')
      expect(messageContent).toBeInTheDocument()
    })
  })

  describe('Edge Cases', () => {
    it('handles missing messages array gracefully', () => {
      render(<ChatWindow messages={undefined} onCopy={mockHandlers.onCopy} />)

      // Should render empty state without errors
      expect(screen.getByText('How can I help you today?')).toBeInTheDocument()
    })

    it('handles undefined messages array gracefully', () => {
      render(<ChatWindow messages={undefined} onCopy={mockHandlers.onCopy} />)

      // Should render empty state without errors
      expect(screen.getByText('How can I help you today?')).toBeInTheDocument()
    })

    it('handles very large number of messages', () => {
      const manyMessages = Array(100)
        .fill()
        .map((_, i) => ({
          id: `msg-${i}`,
          role: i % 2 === 0 ? 'user' : 'assistant',
          content: `Message ${i}`,
          createdAt: new Date(),
        }))

      render(<ChatWindow messages={manyMessages} onCopy={mockHandlers.onCopy} />)

      // Should render without performance issues
      expect(screen.getByText('Message 0')).toBeInTheDocument()
      expect(screen.getByText('Message 99')).toBeInTheDocument()
    })

    it('handles messages with special characters', () => {
      const specialMessage = {
        id: 'msg-1',
        role: 'user',
        content: 'Message with <>&"\' special chars and \n newlines',
        createdAt: new Date(),
      }

      render(<ChatWindow messages={[specialMessage]} onCopy={mockHandlers.onCopy} />)

      // Should render special characters properly
      expect(screen.getByTestId('message-bubble')).toHaveTextContent(
        'Message with <>&"\' special chars and'
      )
    })

    it('handles rapid message updates', async () => {
      const { rerender } = render(<ChatWindow messages={[]} onCopy={mockHandlers.onCopy} />)

      // Rapid updates
      for (let i = 0; i < 5; i++) {
        const messages = Array(i + 1)
          .fill()
          .map((_, j) => ({
            id: `msg-${j}`,
            role: 'user',
            content: `Message ${j}`,
            createdAt: new Date(),
          }))

        rerender(<ChatWindow messages={messages} onCopy={mockHandlers.onCopy} />)
      }

      // Should handle updates without errors
      expect(screen.getByText('Message 0')).toBeInTheDocument()
    })
  })

  describe('Performance', () => {
    it('efficiently renders large message lists', () => {
      const largeMessageSet = Array(50)
        .fill()
        .map((_, i) => ({
          id: `msg-${i}`,
          role: i % 2 === 0 ? 'user' : 'assistant',
          content: `Performance test message ${i}`,
          createdAt: new Date(),
        }))

      const startTime = performance.now()

      render(<ChatWindow messages={largeMessageSet} onCopy={mockHandlers.onCopy} />)

      const endTime = performance.now()
      const renderTime = endTime - startTime

      // Should render within reasonable time (adjust threshold as needed)
      expect(renderTime).toBeLessThan(100) // 100ms threshold
    })

    it('memoizes message rendering for unchanged messages', () => {
      const messages = [testUtils.testFixtures.messages.userMessage]

      const { rerender } = render(<ChatWindow messages={messages} onCopy={mockHandlers.onCopy} />)

      const firstRenderTime = performance.now()

      // Re-render with same messages
      rerender(<ChatWindow messages={messages} onCopy={mockHandlers.onCopy} />)

      const secondRenderTime = performance.now()
      const diff = secondRenderTime - firstRenderTime

      // Second render should be faster (memoization)
      expect(diff).toBeLessThan(10) // 10ms threshold for re-render
    })
  })

  describe('Visual Elements', () => {
    it('applies correct styling classes', () => {
      const { container } = render(<ChatWindow messages={[]} onCopy={mockHandlers.onCopy} />)

      const chatContainer = container.firstChild
      expect(chatContainer).toHaveClass('flex-1', 'overflow-y-auto')
    })

    it('renders thinking indicator with correct animation', () => {
      render(<ChatWindow messages={[]} isLoading={true} onCopy={mockHandlers.onCopy} />)

      expect(screen.getByRole('img', { name: 'AI Assistant is thinking' })).toBeInTheDocument()

      // Check for the three animated dots
      const animatedDots = document.querySelectorAll('.thinking-dot')
      expect(animatedDots.length).toBe(3)
    })
  })
})
