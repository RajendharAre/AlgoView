import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import ForgotPassword from './ForgotPassword'

const jsonResponse = (data, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => data,
})

function typeCode(code) {
  code.split('').forEach((digit, index) => {
    const input = document.querySelector(`input[data-reset-code-index="${index}"]`)
    fireEvent.change(input, { target: { value: digit } })
  })
}

describe('ForgotPassword Component', () => {
  let fetchMock

  beforeEach(() => {
    fetchMock = vi.fn()
    global.fetch = fetchMock
  })

  afterEach(() => {
    delete global.fetch
  })

  it('renders the email step', () => {
    render(<ForgotPassword onBackToLogin={vi.fn()} />)

    expect(screen.getByText('Reset Password')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('you@example.com')).toBeInTheDocument()
    expect(screen.getByText('Send Reset Code')).toBeInTheDocument()
  })

  it('blocks an invalid email before calling the server', async () => {
    render(<ForgotPassword onBackToLogin={vi.fn()} />)

    fireEvent.change(screen.getByPlaceholderText('you@example.com'), {
      target: { value: 'not-an-email' },
    })
    fireEvent.submit(screen.getByText('Send Reset Code').closest('form'))

    expect(await screen.findByText('Please enter a valid email address')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sends the reset code to the server and advances to the code step', async () => {
    fetchMock.mockImplementation(async url => {
      if (url === '/cf/sendPasswordResetCode') return jsonResponse({ success: true })
      return jsonResponse({ success: false, error: 'not found' }, 404)
    })

    render(<ForgotPassword onBackToLogin={vi.fn()} />)

    fireEvent.change(screen.getByPlaceholderText('you@example.com'), {
      target: { value: 'student@example.com' },
    })
    fireEvent.click(screen.getByText('Send Reset Code'))

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/cf/sendPasswordResetCode',
        expect.objectContaining({ body: JSON.stringify({ email: 'student@example.com' }) })
      )
    )

    expect(await screen.findByText('Reset code sent! Check your email inbox.')).toBeInTheDocument()
    expect(screen.getByText('Verify Code')).toBeInTheDocument()
  })

  it('shows an error when no account exists for the email', async () => {
    fetchMock.mockImplementation(async () =>
      jsonResponse({ success: false, error: 'No account found with this email address.' }, 404)
    )

    render(<ForgotPassword onBackToLogin={vi.fn()} />)

    fireEvent.change(screen.getByPlaceholderText('you@example.com'), {
      target: { value: 'nobody@example.com' },
    })
    fireEvent.click(screen.getByText('Send Reset Code'))

    expect(await screen.findByText('No account found with this email address.')).toBeInTheDocument()
    expect(screen.queryByText('Verify Code')).not.toBeInTheDocument()
  })

  it('skips to the code step when a code is already active', async () => {
    fetchMock.mockImplementation(async () => jsonResponse({ success: true, alreadyActive: true }))

    render(<ForgotPassword onBackToLogin={vi.fn()} />)

    fireEvent.change(screen.getByPlaceholderText('you@example.com'), {
      target: { value: 'student@example.com' },
    })
    fireEvent.click(screen.getByText('Send Reset Code'))

    expect(
      await screen.findByText(/A reset code was already sent to your email/i)
    ).toBeInTheDocument()
    expect(screen.getByText('Verify Code')).toBeInTheDocument()
  })

  it('verifies the code against the server and advances to the new password step', async () => {
    fetchMock.mockImplementation(async (url, _options) => {
      if (url === '/cf/sendPasswordResetCode') return jsonResponse({ success: true })
      if (url === '/cf/verifyPasswordResetCode') return jsonResponse({ success: true })
      return jsonResponse({ success: false, error: 'not found' }, 404)
    })

    render(<ForgotPassword onBackToLogin={vi.fn()} />)

    fireEvent.change(screen.getByPlaceholderText('you@example.com'), {
      target: { value: 'student@example.com' },
    })
    fireEvent.click(screen.getByText('Send Reset Code'))
    await screen.findByText('Reset code sent! Check your email inbox.')

    typeCode('123456')
    fireEvent.click(screen.getByText('Verify Code'))

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/cf/verifyPasswordResetCode',
        expect.objectContaining({
          body: JSON.stringify({ email: 'student@example.com', code: '123456' }),
        })
      )
    )

    expect(
      await screen.findByText('Code verified! Please enter your new password.')
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reset Password' })).toBeInTheDocument()
  })

  it('completes the full flow: send → verify → reset', async () => {
    fetchMock.mockImplementation(async (url, _options) => {
      if (url === '/cf/sendPasswordResetCode') return jsonResponse({ success: true })
      if (url === '/cf/verifyPasswordResetCode') return jsonResponse({ success: true })
      if (url === '/cf/resetUserPassword') return jsonResponse({ success: true })
      return jsonResponse({ success: false, error: 'not found' }, 404)
    })

    render(<ForgotPassword onBackToLogin={vi.fn()} />)

    fireEvent.change(screen.getByPlaceholderText('you@example.com'), {
      target: { value: 'student@example.com' },
    })
    fireEvent.click(screen.getByText('Send Reset Code'))
    await screen.findByText('Reset code sent! Check your email inbox.')

    typeCode('123456')
    fireEvent.click(screen.getByText('Verify Code'))
    await screen.findByText('Code verified! Please enter your new password.')

    fireEvent.change(screen.getByPlaceholderText('Min. 6 characters'), {
      target: { value: 'newpass123' },
    })
    fireEvent.change(screen.getByPlaceholderText('Confirm your new password'), {
      target: { value: 'newpass123' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Reset Password' }))

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/cf/resetUserPassword',
        expect.objectContaining({
          body: JSON.stringify({
            email: 'student@example.com',
            code: '123456',
            newPassword: 'newpass123',
          }),
        })
      )
    )

    expect(
      await screen.findByText(
        'Password reset successfully! You can now sign in with your new password.'
      )
    ).toBeInTheDocument()
    expect(screen.getByText('Go to Sign In')).toBeInTheDocument()
  })

  it('does not call the reset when the passwords do not match', async () => {
    fetchMock.mockImplementation(async (url, _options) => {
      if (url === '/cf/sendPasswordResetCode') return jsonResponse({ success: true })
      if (url === '/cf/verifyPasswordResetCode') return jsonResponse({ success: true })
      return jsonResponse({ success: false, error: 'not found' }, 404)
    })

    render(<ForgotPassword onBackToLogin={vi.fn()} />)

    fireEvent.change(screen.getByPlaceholderText('you@example.com'), {
      target: { value: 'student@example.com' },
    })
    fireEvent.click(screen.getByText('Send Reset Code'))
    await screen.findByText('Reset code sent! Check your email inbox.')

    typeCode('123456')
    fireEvent.click(screen.getByText('Verify Code'))
    await screen.findByText('Code verified! Please enter your new password.')

    fireEvent.change(screen.getByPlaceholderText('Min. 6 characters'), {
      target: { value: 'newpass123' },
    })
    fireEvent.change(screen.getByPlaceholderText('Confirm your new password'), {
      target: { value: 'different123' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Reset Password' }))

    expect(await screen.findByText('Passwords do not match.')).toBeInTheDocument()
    const resetCalls = fetchMock.mock.calls.filter(([url]) => url === '/cf/resetUserPassword')
    expect(resetCalls).toHaveLength(0)
  })

  it('shows the server error when the reset code is rejected', async () => {
    fetchMock.mockImplementation(async (url, _options) => {
      if (url === '/cf/sendPasswordResetCode') return jsonResponse({ success: true })
      if (url === '/cf/verifyPasswordResetCode') return jsonResponse({ success: true })
      if (url === '/cf/resetUserPassword')
        return jsonResponse({ success: false, error: 'Invalid code. 4 attempts remaining.' }, 400)
      return jsonResponse({ success: false, error: 'not found' }, 404)
    })

    render(<ForgotPassword onBackToLogin={vi.fn()} />)

    fireEvent.change(screen.getByPlaceholderText('you@example.com'), {
      target: { value: 'student@example.com' },
    })
    fireEvent.click(screen.getByText('Send Reset Code'))
    await screen.findByText('Reset code sent! Check your email inbox.')

    typeCode('000000')
    fireEvent.click(screen.getByText('Verify Code'))
    await screen.findByText('Code verified! Please enter your new password.')

    fireEvent.change(screen.getByPlaceholderText('Min. 6 characters'), {
      target: { value: 'newpass123' },
    })
    fireEvent.change(screen.getByPlaceholderText('Confirm your new password'), {
      target: { value: 'newpass123' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Reset Password' }))

    expect(await screen.findByText('Invalid code. 4 attempts remaining.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reset Password' })).toBeInTheDocument()
  })
})
