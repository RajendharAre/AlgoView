/**
 * End-to-end user journey tests.
 * The Firebase-backed chat history hook is replaced by a small in-memory store
 * with the same contract, so the real AI page, sidebar, chat window and input
 * handle complete journeys through the UI.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AI from '../../src/pages/AI/AI'

const mocks = vi.hoisted(() => ({
  store: null,
  responseFor: null,
  useAuth: vi.fn(),
}))

vi.mock('../../src/pages/AI/hooks/useChatHistoryFirebase', async () => {
  const { useSyncExternalStore } = await import('react')
  return {
    useChatHistoryFirebase: () => {
      const state = useSyncExternalStore(mocks.store.subscribe, mocks.store.getState)
      return {
        ...state,
        sendMessage: mocks.store.sendMessage,
        createNewChat: mocks.store.createNewChat,
        selectChat: mocks.store.selectChat,
        deleteChat: mocks.store.deleteChat,
        clearError: mocks.store.clearError,
      }
    },
  }
})

vi.mock('../../src/pages/AI/utils/responseGenerator', () => ({
  generateResponse: input => mocks.responseFor(input),
}))

vi.mock('../../src/hooks/useAuth', () => ({
  useAuth: mocks.useAuth,
}))

const authUser = { uid: 'journey-user', email: 'journey@example.com' }

const createChatStore = ({ chats = [], messagesByChat = {}, activeChatId = null } = {}) => {
  let sequence = 0
  const threads = { ...messagesByChat }
  const listeners = new Set()
  let state = {
    chats,
    messages: threads[activeChatId] ?? [],
    activeChatId,
    loading: false,
    isSending: false,
    error: null,
  }

  const update = patch => {
    state = { ...state, ...patch }
    listeners.forEach(listener => listener())
  }

  return {
    subscribe: listener => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    getState: () => state,
    sendMessage: vi.fn(async (role, content) => {
      const message = { id: `message-${++sequence}`, role, content, createdAt: new Date() }
      threads[state.activeChatId] = [...(threads[state.activeChatId] ?? []), message]
      update({ messages: threads[state.activeChatId] })
      return message.id
    }),
    createNewChat: vi.fn(async title => {
      const chat = {
        id: `chat-${++sequence}`,
        title: title || 'New Chat',
        lastMessage: '',
        updatedAt: new Date(),
      }
      threads[chat.id] = []
      update({ chats: [chat, ...state.chats], activeChatId: chat.id, messages: [] })
      return chat.id
    }),
    selectChat: vi.fn(id => {
      update({ activeChatId: id, messages: threads[id] ?? [] })
    }),
    deleteChat: vi.fn(async id => {
      const wasActive = state.activeChatId === id
      delete threads[id]
      update({
        chats: state.chats.filter(chat => chat.id !== id),
        activeChatId: wasActive ? null : state.activeChatId,
        messages: wasActive ? [] : state.messages,
      })
    }),
    clearError: vi.fn(() => update({ error: null })),
  }
}

describe('End-to-end user journeys', () => {
  let user

  beforeEach(() => {
    user = userEvent.setup()
    mocks.useAuth.mockReturnValue({ user: authUser, loading: false, logout: vi.fn() })
    mocks.responseFor = vi.fn().mockResolvedValue('Mock AI response')
    mocks.store = createChatStore()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('takes a new user from an empty account to their first answer', async () => {
    render(<AI />)

    expect(await screen.findByText('AlgoView AI Chat')).toBeInTheDocument()

    const input = screen.getByPlaceholderText('Message AlgoView AI...')
    await waitFor(() => expect(input).toBeEnabled())

    await user.type(input, 'Hello, I am a new user. Can you help?')
    await user.click(screen.getByLabelText('Send message'))

    expect(await screen.findByText('Mock AI response')).toBeInTheDocument()
    expect(screen.getByText('Hello, I am a new user. Can you help?')).toBeInTheDocument()
    expect(screen.getAllByTestId('message-bubble')).toHaveLength(2)
    expect(mocks.responseFor).toHaveBeenCalledWith('Hello, I am a new user. Can you help?')
    expect(input).toHaveValue('')
  })

  it('lets a returning user reopen a previous chat and keep talking', async () => {
    mocks.store = createChatStore({
      chats: [
        { id: 'chat-a', title: 'First Chat', lastMessage: 'Welcome back!', updatedAt: new Date() },
        { id: 'chat-b', title: 'Second Chat', lastMessage: 'Other thread', updatedAt: new Date() },
      ],
      messagesByChat: {
        'chat-a': [
          { id: 'old-1', role: 'assistant', content: 'Welcome back!', createdAt: new Date() },
        ],
        'chat-b': [],
      },
      activeChatId: null,
    })

    render(<AI />)

    expect(screen.getByText('First Chat')).toBeInTheDocument()
    expect(screen.getByText('Second Chat')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /First Chat/ }))
    expect(within(screen.getByRole('main')).getByText('Welcome back!')).toBeInTheDocument()

    const input = screen.getByPlaceholderText('Message AlgoView AI...')
    await user.type(input, 'Continuing from my last session')
    await user.click(screen.getByLabelText('Send message'))

    expect(await screen.findByText('Mock AI response')).toBeInTheDocument()
    expect(screen.getByText('Continuing from my last session')).toBeInTheDocument()
  })

  it('keeps every turn of a multi-turn conversation', async () => {
    mocks.responseFor.mockImplementation(input => Promise.resolve(`Answer about ${input}`))

    render(<AI />)

    expect(await screen.findByText('AlgoView AI Chat')).toBeInTheDocument()

    const input = screen.getByPlaceholderText('Message AlgoView AI...')
    const turns = ['Explain merge sort', 'What is its time complexity?', 'Show a code example']

    for (const turn of turns) {
      await user.type(input, turn)
      await user.click(screen.getByLabelText('Send message'))
      expect(await screen.findByText(`Answer about ${turn}`)).toBeInTheDocument()
    }

    for (const turn of turns) {
      expect(screen.getByText(turn)).toBeInTheDocument()
      expect(screen.getByText(`Answer about ${turn}`)).toBeInTheDocument()
    }
    expect(screen.getAllByTestId('message-bubble')).toHaveLength(turns.length * 2)
  })

  it('creates a second chat from the sidebar and uses it', async () => {
    mocks.store = createChatStore({
      chats: [
        { id: 'chat-a', title: 'First Chat', lastMessage: 'Old message', updatedAt: new Date() },
      ],
      messagesByChat: {
        'chat-a': [{ id: 'm1', role: 'user', content: 'Old message', createdAt: new Date() }],
      },
      activeChatId: 'chat-a',
    })

    render(<AI />)

    expect(within(screen.getByRole('main')).getByText('Old message')).toBeInTheDocument()

    await user.click(screen.getByLabelText('New chat'))

    expect(await screen.findByText('New Chat')).toBeInTheDocument()
    expect(screen.getByText('First Chat')).toBeInTheDocument()
    expect(screen.getByText('How can I help you today?')).toBeInTheDocument()

    const input = screen.getByPlaceholderText('Message AlgoView AI...')
    await user.type(input, 'Fresh topic')
    await user.click(screen.getByLabelText('Send message'))

    expect(await screen.findByText('Mock AI response')).toBeInTheDocument()
    expect(screen.getByText('Fresh topic')).toBeInTheDocument()
  })

  it('deletes a chat through the confirmation dialog', async () => {
    mocks.store = createChatStore({
      chats: [
        { id: 'chat-a', title: 'First Chat', updatedAt: new Date() },
        { id: 'chat-b', title: 'Second Chat', updatedAt: new Date() },
      ],
      messagesByChat: {
        'chat-a': [
          { id: 'm1', role: 'assistant', content: 'First chat answer', createdAt: new Date() },
        ],
      },
      activeChatId: 'chat-a',
    })

    render(<AI />)

    const firstChatRow = screen.getByRole('button', { name: /First Chat/ }).closest('.group')
    await user.click(within(firstChatRow).getByLabelText('Delete chat'))

    expect(screen.getByRole('heading', { name: 'Delete Chat?' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Delete' }))

    await waitFor(() => {
      expect(screen.queryByText('First Chat')).not.toBeInTheDocument()
    })
    expect(screen.getByText('Second Chat')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Delete Chat?' })).not.toBeInTheDocument()
    expect(screen.getByText('How can I help you today?')).toBeInTheDocument()
  })

  it('recovers when the AI response fails', async () => {
    mocks.responseFor.mockRejectedValue(new Error('Network error'))

    render(<AI />)

    expect(await screen.findByText('AlgoView AI Chat')).toBeInTheDocument()

    const input = screen.getByPlaceholderText('Message AlgoView AI...')
    await user.type(input, 'This will fail')
    await user.click(screen.getByLabelText('Send message'))

    expect(
      await screen.findByText(/I encountered an error while processing your request/)
    ).toBeInTheDocument()
    expect(screen.getByText('This will fail')).toBeInTheDocument()
    await waitFor(() => expect(input).toBeEnabled())
  })
})
