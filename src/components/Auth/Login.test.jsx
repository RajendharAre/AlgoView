import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import { BrowserRouter } from 'react-router-dom'
import Login from './Login'

// A real store keeps getSnapshot stable; a hand-rolled mock re-renders forever.
const createMockStore = () =>
  configureStore({
    reducer: {
      user: (state = { currentUser: null, loading: false, error: null }) => state,
    },
  })

// Mock Firebase auth functions
vi.mock('../../lib/firebase', () => ({
  auth: {},
}))

// Mock Firebase auth functions
vi.mock('firebase/auth', () => ({
  GoogleAuthProvider: vi.fn(),
  GithubAuthProvider: vi.fn(),
}))

// Mock the userSlice actions
vi.mock('../../store/slices/userSlice', () => ({
  loginUser: vi.fn(),
  loginWithGoogle: vi.fn(),
  loginWithGitHub: vi.fn(),
}))

// Mock validation
vi.mock('../../utils/validation', () => ({
  validateLogin: vi.fn().mockReturnValue({ success: true }),
}))

describe('Login Component', () => {
  const mockSwitchToRegister = vi.fn()

  const renderLogin = () => {
    return render(
      <Provider store={createMockStore()}>
        <BrowserRouter>
          <Login onSwitchToRegister={mockSwitchToRegister} />
        </BrowserRouter>
      </Provider>
    )
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders the login form correctly', () => {
    renderLogin()

    expect(screen.getByRole('heading', { name: 'Welcome Back' })).toBeInTheDocument()
    expect(screen.getByPlaceholderText('you@example.com')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Enter your password')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign In' })).toBeInTheDocument()
  })

  it('calls onSwitchToRegister when the create-account button is clicked', () => {
    renderLogin()

    fireEvent.click(screen.getByRole('button', { name: 'Create one' }))

    expect(mockSwitchToRegister).toHaveBeenCalledTimes(1)
  })

  it('shows the forgot password form when the link is clicked', () => {
    renderLogin()

    fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }))

    expect(screen.getByRole('heading', { name: 'Reset Password' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Welcome Back' })).not.toBeInTheDocument()
  })
})
