import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import { BrowserRouter } from 'react-router-dom'
import Auth from './Auth'

// Mock Framer Motion to avoid infinite loops in tests
vi.mock('framer-motion', () => ({
  motion: {
    div: ({ children, ...props }) => <div {...props}>{children}</div>,
  },
  AnimatePresence: ({ children }) => <div>{children}</div>,
  layoutId: vi.fn(),
}))

const createMockStore = () =>
  configureStore({
    reducer: {
      user: (state = { currentUser: null, loading: false, error: null }) => state,
    },
  })

// Both forms stay mounted; the inactive one is toggled with the `hidden` class.
const panelFor = headingName =>
  screen.getByRole('heading', { name: headingName }).closest('.w-full').parentElement

describe('Auth Component', () => {
  const renderAuth = () => {
    return render(
      <Provider store={createMockStore()}>
        <BrowserRouter>
          <Auth />
        </BrowserRouter>
      </Provider>
    )
  }

  it('renders the Auth component with login form by default', () => {
    renderAuth()

    expect(panelFor('Welcome Back')).toHaveClass('block')
    expect(panelFor('Create Account')).toHaveClass('hidden')
    expect(screen.getByRole('button', { name: 'Sign Up' })).toBeInTheDocument()
  })

  it('switches to register form when Sign Up tab is clicked', () => {
    renderAuth()

    fireEvent.click(screen.getByRole('button', { name: 'Sign Up' }))

    expect(panelFor('Create Account')).toHaveClass('block')
    expect(panelFor('Welcome Back')).toHaveClass('hidden')
  })

  it('switches to register form from the login form link', () => {
    renderAuth()

    fireEvent.click(screen.getByRole('button', { name: 'Create one' }))

    expect(panelFor('Create Account')).toHaveClass('block')
  })

  it('switches back to login form from the register form link', () => {
    renderAuth()

    fireEvent.click(screen.getByRole('button', { name: 'Sign Up' }))
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(panelFor('Welcome Back')).toHaveClass('block')
    expect(panelFor('Create Account')).toHaveClass('hidden')
  })

  it('switches back to login form when Sign In tab is clicked', () => {
    renderAuth()

    fireEvent.click(screen.getByRole('button', { name: 'Sign Up' }))
    // The Sign In tab is rendered before the login form's submit button.
    fireEvent.click(screen.getAllByRole('button', { name: 'Sign In' })[0])

    expect(panelFor('Welcome Back')).toHaveClass('block')
  })
})
