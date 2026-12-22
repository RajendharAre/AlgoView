import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const fire = vi.hoisted(() => ({ docs: {}, setDoc: vi.fn(async () => {}), batch: null }))
const account = vi.hoisted(() => ({
  user: { uid: 'u1', email: 'asha@example.com', metadata: { creationTime: '2026-02-03' } },
}))

vi.mock('../../../src/lib/firebase', () => ({ auth: {}, db: {} }))
vi.mock('../../../src/hooks/useAuth', () => ({
  useAuth: () => ({ user: account.user, loading: false }),
}))
vi.mock('firebase/firestore', () => {
  const path = parts => parts.map(part => part?.path ?? part).filter(p => typeof p === 'string')
  const ref = (...parts) => ({ path: path(parts).join('/'), id: 'new-id' })
  return {
    doc: ref,
    collection: ref,
    query: source => source,
    orderBy: vi.fn(),
    increment: value => ({ increment: value }),
    deleteField: () => 'DELETE',
    serverTimestamp: () => 'NOW',
    setDoc: fire.setDoc,
    writeBatch: () => fire.batch,
    onSnapshot: (source, next) => {
      const value = fire.docs[source.path]
      const wrap = (id, data) => ({ id, exists: () => Boolean(data), data: () => data })
      next(
        Array.isArray(value)
          ? { docs: value.map(item => wrap(item.id, item)) }
          : { ...wrap(source.path.split('/').at(-1), value), docs: [] }
      )
      return () => {}
    },
  }
})

import ErrorBoundary from '../../../src/components/Common/ErrorBoundary'
import { SchemaMarkup } from '../../../src/components/Common/SchemaMarkup'
import { usePageMeta } from '../../../src/hooks/usePageMeta'
import Discussion from '../../../src/pages/DSA/Discussions/Discussion'
import VerificationPopup from '../../../src/pages/DSA/Practice/components/VerificationPopup'
import AlgorithmVisualization from '../../../src/pages/DSA/Visualization/AlgorithmVisualization'
import UserProfile from '../../../src/pages/Profile/User'
import { saveCompletedProblem, saveFavorite } from '../../../src/services/practiceService'

const renderAt = (path, pattern, element) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={pattern} element={element} />
      </Routes>
    </MemoryRouter>
  )

beforeEach(() => {
  fire.docs = {}
  fire.setDoc.mockClear()
  fire.batch = { set: vi.fn(), update: vi.fn(), commit: vi.fn(async () => {}) }
})

describe('profile page', () => {
  it('never writes sample details into a real account', async () => {
    fire.docs['users/u1'] = { name: 'Asha' }
    renderAt('/profile/u1', '/profile/:userId', <UserProfile />)

    await userEvent.click(await screen.findByRole('button', { name: /edit/i }))
    await userEvent.click(screen.getByRole('button', { name: /save/i }))

    const saved = JSON.stringify(fire.setDoc.mock.calls[0][1])
    expect(saved).toContain('Asha')
    expect(saved).not.toMatch(/john ?doe|San Francisco|2023-01-15|Passionate/i)
  })

  it('hides sample details saved by the earlier version', () => {
    fire.docs['users/u1'] = { name: 'Asha', location: 'San Francisco, CA', bio: 'My own bio' }
    renderAt('/profile/u1', '/profile/:userId', <UserProfile />)
    expect(screen.queryByText('San Francisco, CA')).not.toBeInTheDocument()
    expect(screen.getByDisplayValue('My own bio')).toBeInTheDocument()
  })

  it('does not invent a profile for other users', () => {
    renderAt('/profile/u2', '/profile/:userId', <UserProfile />)
    expect(screen.getByText('This profile is private')).toBeInTheDocument()
  })
})

describe('discussion page', () => {
  const open = () => renderAt('/d/42', '/d/:discussionId', <Discussion />)

  it('shows the stored discussion and replies', () => {
    fire.docs['discussions/42'] = { title: 'Why heaps?', content: 'Body', authorName: 'Ravi' }
    fire.docs['discussions/42/replies'] = [{ id: 'r', content: 'Priority', authorName: 'Mei' }]
    open()
    expect(screen.getByRole('heading', { name: 'Why heaps?' })).toBeInTheDocument()
    expect(screen.getByText('Priority')).toBeInTheDocument()
    expect(screen.getByText('1 Reply')).toBeInTheDocument()
  })

  it('saves a reply together with the counter', async () => {
    fire.docs['discussions/42'] = { title: 'Why heaps?', content: 'Body' }
    open()
    await userEvent.type(screen.getByLabelText('Your reply'), 'Because')
    await userEvent.click(screen.getByRole('button', { name: /post reply/i }))
    expect(fire.batch.set.mock.calls[0][1]).toMatchObject({ content: 'Because', authorId: 'u1' })
    expect(fire.batch.update.mock.calls[0][1]).toMatchObject({ lastReplyId: 'new-id' })
    expect(fire.batch.commit).toHaveBeenCalledOnce()
    await waitFor(() => expect(screen.getByLabelText('Your reply')).toHaveValue(''))
  })

  it('says when a discussion does not exist', () => {
    open()
    expect(screen.getByText('Discussion not found')).toBeInTheDocument()
  })
})

describe('visualization route', () => {
  it.each(['doesNotExist', 'constructor'])('reports unknown id %s', id => {
    renderAt(`/v/${id}`, '/v/:algorithmId', <AlgorithmVisualization />)
    expect(screen.getByText('Algorithm Not Found')).toBeInTheDocument()
  })
})

describe('practice progress writes', () => {
  it('touches only the named problem', async () => {
    await saveFavorite('u1', 'two-sum', false)
    await saveCompletedProblem('u1', 'two-sum')
    expect(fire.setDoc.mock.calls.map(call => call.slice(1))).toEqual([
      [{ favorites: { 'two-sum': 'DELETE' } }, { merge: true }],
      [
        { completedProblems: { 'two-sum': true }, sessions: { 'two-sum': 'DELETE' } },
        { merge: true },
      ],
    ])
  })
})

describe('shared components', () => {
  it('accepts page details as an object', () => {
    renderHook(() => usePageMeta({ title: 'Blog', description: 'Posts', keywords: ['a', 'b'] }))
    expect(document.title).toBe('Blog')
    expect(document.querySelector('meta[name="keywords"]').content).toBe('a, b')
  })

  it('publishes no rating that users did not give', () => {
    const { container } = render(<SchemaMarkup />)
    expect(container.innerHTML).not.toContain('aggregateRating')
  })

  it('contains a crash and recovers after navigation', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const Broken = () => {
      throw new Error('boom')
    }
    const { rerender } = render(
      <ErrorBoundary resetKey="/a">
        <Broken />
      </ErrorBoundary>
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong')
    rerender(
      <ErrorBoundary resetKey="/b">
        <p>Next page</p>
      </ErrorBoundary>
    )
    expect(screen.getByText('Next page')).toBeInTheDocument()
  })

  it('closes the verification dialog with Escape and keeps focus inside', async () => {
    const onClose = vi.fn()
    render(<VerificationPopup isOpen onClose={onClose} title="Checked" message="Done" />)
    expect(screen.getByRole('dialog', { name: 'Checked' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Got it' })).toHaveFocus()
    await userEvent.tab()
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus()
    await userEvent.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledOnce()
  })
})
