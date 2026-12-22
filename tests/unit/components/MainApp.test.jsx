import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import MainApp from '../../../src/components/MainApp'

vi.mock('../../../src/components/Common/Navbar', () => ({
  default: () => <div data-testid="navbar">Navbar Component</div>,
}))

vi.mock('../../../src/components/Common/Footer', () => ({
  default: () => <div data-testid="footer">Footer Component</div>,
}))

vi.mock('../../../src/components/Common/NotificationBanner', () => ({
  default: () => null,
}))

vi.mock('../../../src/components/Analytics/PageTracker', () => ({
  PageTracker: () => null,
}))

vi.mock('../../../src/components/Common/SchemaMarkup', () => ({
  default: () => null,
}))

// Mock framer-motion
vi.mock('framer-motion', () => ({
  motion: {
    div: ({ children, ...props }) => <div {...props}>{children}</div>,
  },
  AnimatePresence: ({ children }) => <div>{children}</div>,
}))

const renderMainApp = () =>
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<MainApp />}>
          <Route index element={<div>Child route content</div>} />
        </Route>
      </Routes>
    </MemoryRouter>
  )

describe('MainApp Component', () => {
  it('renders MainApp with Navbar, child route and footer', () => {
    const { container } = renderMainApp()

    expect(screen.getByTestId('navbar')).toBeInTheDocument()
    expect(screen.getByText('Child route content')).toBeInTheDocument()
    expect(screen.getByTestId('footer')).toBeInTheDocument()
    expect(container.firstChild).toHaveClass('flex', 'flex-col', 'min-h-screen', 'bg-gray-50')
  })

  it('applies padding to main content area', () => {
    renderMainApp()

    expect(screen.getByRole('main')).toHaveClass('flex-1', 'pt-16')
  })
})
