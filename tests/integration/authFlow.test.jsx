/**
 * Integration tests for the authentication flow around the AI page.
 * The Redux-backed ProtectedRoute runs for real; only useAuth, the Firebase
 * chat history hook and the response generator are mocked.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import ProtectedRoute from '../../src/components/Layout/ProtectedRoute'
import AI from '../../src/pages/AI/AI'

const mocks = vi.hoisted(() => ({
  useChatHistoryFirebase: vi.fn(),
  generateResponse: vi.fn(),
  useAuth: vi.fn(),
}))

vi.mock('../../src/pages/AI/hooks/useChatHistoryFirebase', () => ({
  useChatHistoryFirebase: mocks.useChatHistoryFirebase,
}))

vi.mock('../../src/pages/AI/utils/responseGenerator', () => ({
  generateResponse: mocks.generateResponse,
}))

vi.mock('../../src/hooks/useAuth', () => ({
  useAuth: mocks.useAuth,
}))

const authUser = { uid: 'test-user', email: 'test@example.com' }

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

const createStore = userState =>
  configureStore({
    reducer: { user: (state = userState) => state },
    preloadedState: { user: userState },
  })

const renderAiRoute = store =>
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/ai']}>
        <Routes>
          <Route path="/login" element={<div>Login page</div>} />
          <Route
            path="/ai"
            element={
              <ProtectedRoute>
                <AI />
              </ProtectedRoute>
            }
          />
        </Routes>
      </MemoryRouter>
    </Provider>
  )

describe('AI authentication flow', () => {
  beforeEach(() => {
    mocks.useAuth.mockReturnValue({ user: authUser, loading: false, logout: vi.fn() })
    mocks.generateResponse.mockResolvedValue('Mock AI response')
    mocks.useChatHistoryFirebase.mockReturnValue(createHookState())
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('Protected AI route', () => {
    it('shows the loader while the auth state is loading', () => {
      mocks.useAuth.mockReturnValue({ user: null, loading: true, logout: vi.fn() })

      renderAiRoute(createStore({ currentUser: null, loading: true }))

      expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
      expect(screen.queryByText('AlgoView AI')).not.toBeInTheDocument()
    })

    it('redirects unauthenticated visitors to the login page', async () => {
      mocks.useAuth.mockReturnValue({ user: null, loading: false, logout: vi.fn() })

      renderAiRoute(createStore({ currentUser: null, loading: false }))

      expect(await screen.findByText('Login page')).toBeInTheDocument()
      expect(screen.queryByText('AlgoView AI')).not.toBeInTheDocument()
    })

    it('renders the AI page for an authenticated user', () => {
      renderAiRoute(createStore({ currentUser: authUser, loading: false }))

      expect(screen.getByText('AlgoView AI')).toBeInTheDocument()
      expect(screen.getByText('Algorithm Assistant')).toBeInTheDocument()
      expect(screen.getByPlaceholderText('Message AlgoView AI...')).toBeInTheDocument()
      expect(screen.getByLabelText('Clear chat')).toBeInTheDocument()
    })
  })

  describe('Authenticated chat initialization', () => {
    it('passes the authenticated user to the chat history hook', () => {
      render(<AI />)

      expect(mocks.useChatHistoryFirebase).toHaveBeenCalledWith(authUser)
    })

    it('creates the first chat when an authenticated user has none', () => {
      const hookState = createHookState({ chats: [], messages: [], activeChatId: null })
      mocks.useChatHistoryFirebase.mockReturnValue(hookState)

      render(<AI />)

      expect(hookState.createNewChat).toHaveBeenCalledTimes(1)
      expect(hookState.createNewChat).toHaveBeenCalledWith('AlgoView AI Chat')
    })

    it('does not create a chat for an unauthenticated user', () => {
      mocks.useAuth.mockReturnValue({ user: null, loading: false, logout: vi.fn() })
      const hookState = createHookState({ chats: [], messages: [], activeChatId: null })
      mocks.useChatHistoryFirebase.mockReturnValue(hookState)

      render(<AI />)

      expect(hookState.createNewChat).not.toHaveBeenCalled()
    })

    it('does not create a chat while the chat list is still loading', () => {
      const hookState = createHookState({
        chats: [],
        messages: [],
        activeChatId: null,
        loading: true,
      })
      mocks.useChatHistoryFirebase.mockReturnValue(hookState)

      render(<AI />)

      expect(hookState.createNewChat).not.toHaveBeenCalled()
    })
  })
})
