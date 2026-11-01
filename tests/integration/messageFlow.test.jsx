/**
 * Integration tests for the AI page message flow.
 * The Firebase-backed history hook is mocked; everything below AI (ChatInput,
 * ChatWindow, MessageBubble, FormattedResponse) runs for real.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AI from '../../src/pages/AI/AI'

const mocks = vi.hoisted(() => ({
  useChatHistoryFirebase: vi.fn(),
  generateResponse: vi.fn(),
}))

vi.mock('../../src/pages/AI/hooks/useChatHistoryFirebase', () => ({
  useChatHistoryFirebase: mocks.useChatHistoryFirebase,
}))

vi.mock('../../src/pages/AI/utils/responseGenerator', () => ({
  generateResponse: mocks.generateResponse,
}))

vi.mock('../../src/hooks/useAuth', () => ({
  useAuth: () => ({ user: { uid: 'test-user', email: 'test@example.com' } }),
}))

const createHookState = (overrides = {}) => ({
  chats: [{ id: 'chat-1', title: 'Test Chat' }],
  messages: [],
  activeChatId: 'chat-1',
  loading: false,
  isSending: false,
  error: null,
  sendMessage: vi.fn().mockResolvedValue('message-id'),
  createNewChat: vi.fn().mockResolvedValue('chat-1'),
  selectChat: vi.fn(),
  deleteChat: vi.fn(),
  clearError: vi.fn(),
  ...overrides,
})

describe('Message Flow Integration Tests', () => {
  let user
  let hookState

  beforeEach(() => {
    user = userEvent.setup()
    hookState = createHookState()
    mocks.useChatHistoryFirebase.mockReturnValue(hookState)
    mocks.generateResponse.mockResolvedValue('Mock AI response')
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('sends the user message, generates a response and sends it back', async () => {
    render(<AI />)

    const input = screen.getByPlaceholderText('Message AlgoView AI...')
    await user.type(input, 'Hello, explain merge sort')
    await user.click(screen.getByLabelText('Send message'))

    await waitFor(() => {
      expect(hookState.sendMessage).toHaveBeenNthCalledWith(1, 'user', 'Hello, explain merge sort')
    })
    expect(mocks.generateResponse).toHaveBeenCalledWith('Hello, explain merge sort')
    await waitFor(() => {
      expect(hookState.sendMessage).toHaveBeenNthCalledWith(2, 'assistant', 'Mock AI response')
    })
    expect(input).toHaveValue('')
  })

  it('shows the thinking indicator while a response is in flight', () => {
    mocks.useChatHistoryFirebase.mockReturnValue(createHookState({ isSending: true }))

    render(<AI />)

    expect(screen.getByRole('img', { name: 'AI Assistant is thinking' })).toBeInTheDocument()
  })

  it('renders user and assistant messages provided by the history hook', () => {
    mocks.useChatHistoryFirebase.mockReturnValue(
      createHookState({
        messages: [
          { id: 'm1', role: 'user', content: 'Hello there', createdAt: new Date() },
          {
            id: 'm2',
            role: 'assistant',
            content: 'This is a **bold** answer',
            createdAt: new Date(),
          },
        ],
      })
    )

    render(<AI />)

    expect(screen.getByText('Hello there')).toBeInTheDocument()
    expect(screen.getByText('bold').tagName).toBe('STRONG')
  })

  it('shows the empty state when the conversation has no messages', () => {
    render(<AI />)

    expect(screen.getByText('How can I help you today?')).toBeInTheDocument()
  })

  it('sends a fallback assistant message when response generation fails', async () => {
    mocks.generateResponse.mockRejectedValue(new Error('API Error'))

    render(<AI />)

    await user.type(screen.getByPlaceholderText('Message AlgoView AI...'), 'Broken request')
    await user.click(screen.getByLabelText('Send message'))

    await waitFor(() => {
      expect(hookState.sendMessage).toHaveBeenCalledTimes(2)
    })
    expect(hookState.sendMessage.mock.calls[1][0]).toBe('assistant')
    expect(hookState.sendMessage.mock.calls[1][1]).toContain(
      'I encountered an error while processing your request'
    )
  })

  it('shows and clears the error toast', async () => {
    const stateWithError = createHookState({ error: { message: 'Failed to load chats' } })
    mocks.useChatHistoryFirebase.mockReturnValue(stateWithError)

    render(<AI />)

    const closeButton = screen.getByRole('button', { name: 'Close error' })
    const toast = closeButton.closest('div')
    expect(within(toast).getByText('Failed to load chats')).toBeInTheDocument()

    await user.click(closeButton)

    expect(stateWithError.clearError).toHaveBeenCalled()
  })
})
