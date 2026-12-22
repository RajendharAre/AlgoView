/**
 * UI Test for AI Display Functionality
 * Verifies that user and assistant messages are rendered in the chat window.
 */

import { render, screen } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'

import AI from '../../src/pages/AI/AI'
import { useChatHistoryFirebase } from '../../src/pages/AI/hooks/useChatHistoryFirebase'

vi.mock('../../src/pages/AI/hooks/useChatHistoryFirebase', () => ({
  useChatHistoryFirebase: vi.fn(),
}))

vi.mock('../../src/hooks/useAuth', () => ({
  useAuth: () => ({ user: { uid: 'test-user-id', email: 'test@example.com' } }),
}))

const createHookState = (overrides = {}) => ({
  chats: [{ id: 'test-chat-id', title: 'Test Chat' }],
  messages: [],
  activeChatId: 'test-chat-id',
  loading: false,
  isSending: false,
  error: null,
  sendMessage: vi.fn().mockResolvedValue('message-id'),
  createNewChat: vi.fn().mockResolvedValue('new-chat-id'),
  selectChat: vi.fn(),
  deleteChat: vi.fn(),
  clearError: vi.fn(),
  ...overrides,
})

describe('AI Display Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useChatHistoryFirebase.mockReturnValue(createHookState())
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('displays a user message', () => {
    useChatHistoryFirebase.mockReturnValue(
      createHookState({
        messages: [{ id: '1', role: 'user', content: 'Hello', createdAt: new Date() }],
      })
    )

    render(<AI />)

    expect(screen.getByText('Hello')).toBeInTheDocument()
  })

  it('renders assistant markdown, including inline formatting', () => {
    useChatHistoryFirebase.mockReturnValue(
      createHookState({
        messages: [
          {
            id: '1',
            role: 'assistant',
            content: 'This is a **bold** statement',
            createdAt: new Date(),
          },
        ],
      })
    )

    render(<AI />)

    expect(screen.getByText('bold').tagName).toBe('STRONG')
  })

  it('shows the welcome prompt when there are no messages', () => {
    render(<AI />)

    expect(screen.getByText('How can I help you today?')).toBeInTheDocument()
  })
})
