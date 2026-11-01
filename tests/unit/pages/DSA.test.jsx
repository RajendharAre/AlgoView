import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { BrowserRouter, useLocation } from 'react-router-dom'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import DSA from '../../../src/pages/DSA'

// 🧩 Mock Sidebar (real module lives at src/components/Layout/Sidebar.jsx)
vi.mock('../../../src/components/Layout/Sidebar', () => ({
  __esModule: true,
  default: () => <div data-testid="sidebar">Sidebar Component</div>,
}))

// 🧩 Mock framer-motion
vi.mock('framer-motion', () => ({
  motion: {
    div: ({ children, ...props }) => <div {...props}>{children}</div>,
  },
  AnimatePresence: ({ children }) => <div>{children}</div>,
}))

// 🧩 Mock lucide-react icons (icons actually imported by the DSA page)
vi.mock('lucide-react', () => ({
  Menu: () => <div data-testid="menu-icon" />,
  X: () => <div data-testid="x-icon" />,
  Shuffle: () => <div data-testid="shuffle-icon" />,
  Search: () => <div data-testid="search-icon" />,
  GitBranch: () => <div data-testid="git-branch-icon" />,
  Binary: () => <div data-testid="binary-icon" />,
  BarChart: () => <div data-testid="bar-chart-icon" />,
  Database: () => <div data-testid="database-icon" />,
  Lock: () => <div data-testid="lock-icon" />,
}))

// 🧩 Mock react-router-dom once (and control useLocation dynamically)
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return {
    ...actual,
    useLocation: vi.fn(),
  }
})

const mockUseLocation = vi.mocked(useLocation)

// 🧩 Mock Redux store
const createMockStore = () =>
  configureStore({
    reducer: {
      user: (state = { currentUser: null, loading: false, error: null }) => state,
    },
  })

describe('DSA Page', () => {
  let store

  beforeEach(() => {
    store = createMockStore()
    vi.clearAllMocks()
  })

  it('renders DSA page with welcome message when no algorithm is selected', () => {
    mockUseLocation.mockReturnValue({ pathname: '/dsa' })

    render(
      <Provider store={store}>
        <BrowserRouter>
          <DSA />
        </BrowserRouter>
      </Provider>
    )

    expect(screen.getByText('Data Structures & Algorithms')).toBeInTheDocument()
    expect(screen.getByText('AlgoView')).toBeInTheDocument()
    expect(screen.getByText('Browse Algorithms')).toBeInTheDocument()
  })

  it('renders sidebar component', () => {
    mockUseLocation.mockReturnValue({ pathname: '/dsa' })

    render(
      <Provider store={store}>
        <BrowserRouter>
          <DSA />
        </BrowserRouter>
      </Provider>
    )

    // The page renders its own sidebar wrapper plus the imported Sidebar component
    const sidebars = screen.getAllByTestId('sidebar')
    expect(sidebars.length).toBeGreaterThan(0)

    // Confirms the mocked Sidebar import resolves to the real module location
    expect(screen.getByText('Sidebar Component')).toBeInTheDocument()
  })

  it('shows an icon-only sidebar when collapsed', () => {
    // Note: the sidebar is only rendered on the main /dsa and /dsa/algorithms
    // routes (not on visualization routes), so collapse it from the /dsa page.
    mockUseLocation.mockReturnValue({ pathname: '/dsa' })

    render(
      <Provider store={store}>
        <BrowserRouter>
          <DSA />
        </BrowserRouter>
      </Provider>
    )

    // Collapse the full sidebar via its close button
    fireEvent.click(screen.getByTestId('x-icon'))

    // The collapsed icon bar shows the menu toggle plus all category icons
    expect(screen.getAllByTestId('menu-icon').length).toBeGreaterThan(0)
    expect(screen.getByTestId('shuffle-icon')).toBeInTheDocument()
    expect(screen.getByTestId('search-icon')).toBeInTheDocument()
    expect(screen.getByTestId('git-branch-icon')).toBeInTheDocument()
    expect(screen.getByTestId('binary-icon')).toBeInTheDocument()
    expect(screen.getByTestId('bar-chart-icon')).toBeInTheDocument()
    expect(screen.getByTestId('database-icon')).toBeInTheDocument()
    expect(screen.getByTestId('lock-icon')).toBeInTheDocument()

    // The full sidebar is hidden while collapsed
    expect(screen.queryByTestId('sidebar')).not.toBeInTheDocument()
  })
})
