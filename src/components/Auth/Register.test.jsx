import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import { BrowserRouter } from 'react-router-dom'
import Register from './Register'

const createMockStore = () =>
  configureStore({
    reducer: {
      user: (state = { currentUser: null, loading: false, error: null }) => state,
    },
  })

// Register renders AnimatePresence, so the mock must provide it.
vi.mock('framer-motion', () => ({
  motion: {
    div: ({ children, ...props }) => <div {...props}>{children}</div>,
  },
  AnimatePresence: ({ children }) => <div>{children}</div>,
}))

// Mock Firebase functions
vi.mock('../../lib/firebase', () => ({
  auth: {},
  db: {},
}))

// Mock Firebase auth functions
vi.mock('firebase/auth', () => ({
  createUserWithEmailAndPassword: vi.fn(),
  updateProfile: vi.fn(),
  GoogleAuthProvider: vi.fn(),
  GithubAuthProvider: vi.fn(),
  signInWithPopup: vi.fn(),
}))

// Mock Firestore functions
vi.mock('firebase/firestore', () => ({
  doc: vi.fn(),
  setDoc: vi.fn(),
}))

// Mock validation
vi.mock('../../utils/validation', () => ({
  validateRegister: vi.fn().mockReturnValue({ success: true }),
}))

describe('Register Component', () => {
  const mockSwitchToLogin = vi.fn()

  const renderRegister = () => {
    return render(
      <Provider store={createMockStore()}>
        <BrowserRouter>
          <Register onSwitchToLogin={mockSwitchToLogin} />
        </BrowserRouter>
      </Provider>
    )
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders the register form correctly', () => {
    renderRegister()

    expect(screen.getByRole('heading', { name: 'Create Account' })).toBeInTheDocument()
    expect(screen.getByPlaceholderText('John Doe')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('you@example.com')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Min. 6 characters')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Confirm your password')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create Account' })).toBeInTheDocument()
  })

  it('calls onSwitchToLogin when Sign in link is clicked', () => {
    renderRegister()

    const signInLink = screen.getByText('Sign in')
    fireEvent.click(signInLink)

    expect(mockSwitchToLogin).toHaveBeenCalledTimes(1)
  })
})
