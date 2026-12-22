/**
 * Unit tests for useChatHistoryFirebase hook.
 * Firebase is replaced with a small in-memory Firestore fake so the hook's
 * snapshot listeners, writes and cleanup run against real code paths.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useChatHistoryFirebase } from '../../../src/pages/AI/hooks/useChatHistoryFirebase'

const firestoreMock = vi.hoisted(() => {
  const collections = new Map()
  const listeners = new Set()
  const state = { failAdd: false }
  let sequence = 0

  const snapshotFor = path => {
    const docs = collections.get(path) || new Map()
    return {
      docs: [...docs.entries()].map(([id, data]) => ({ id, data: () => data })),
    }
  }

  const notify = path => {
    for (const listener of listeners) {
      if (listener.path === path) listener.callback(snapshotFor(path))
    }
  }

  return {
    state,
    reset() {
      collections.clear()
      listeners.clear()
      state.failAdd = false
      sequence = 0
    },
    collection: (_db, ...segments) => ({ path: segments.join('/') }),
    doc: (_db, ...segments) => ({ path: segments.join('/') }),
    query: ref => ref,
    orderBy: () => ({}),
    serverTimestamp: () => new Date(),
    onSnapshot: (ref, callback) => {
      const listener = { path: ref.path, callback }
      listeners.add(listener)
      callback(snapshotFor(ref.path))
      return () => listeners.delete(listener)
    },
    addDoc: async (ref, data) => {
      if (state.failAdd) throw new Error('Firebase error')
      const id = `doc-${++sequence}`
      if (!collections.has(ref.path)) collections.set(ref.path, new Map())
      collections.get(ref.path).set(id, data)
      notify(ref.path)
      return { id }
    },
    updateDoc: async (ref, data) => {
      const segments = ref.path.split('/')
      const id = segments.pop()
      const path = segments.join('/')
      const docs = collections.get(path)
      if (docs?.has(id)) docs.set(id, { ...docs.get(id), ...data })
      notify(path)
    },
    deleteDoc: async ref => {
      const segments = ref.path.split('/')
      const id = segments.pop()
      const path = segments.join('/')
      collections.get(path)?.delete(id)
      notify(path)
    },
  }
})

const authState = vi.hoisted(() => ({ currentUser: { uid: 'test-user-123' } }))

vi.mock('firebase/firestore', () => firestoreMock)
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (_auth, callback) => {
    callback(authState.currentUser)
    return () => {}
  },
}))
vi.mock('../../../src/lib/firebase', () => ({ db: {}, auth: {} }))

const authenticatedUser = { uid: 'test-user-123', email: 'test@example.com' }

describe('useChatHistoryFirebase Hook', () => {
  let consoleError

  beforeEach(() => {
    firestoreMock.reset()
    authState.currentUser = { uid: 'test-user-123' }
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('initializes with empty chats, messages and no active chat', () => {
    const { result } = renderHook(() => useChatHistoryFirebase(authenticatedUser))

    expect(result.current.chats).toEqual([])
    expect(result.current.messages).toEqual([])
    expect(result.current.activeChatId).toBeNull()
    expect(result.current.isSending).toBe(false)
    expect(result.current.error).toBeNull()
  })

  it('rejects createNewChat when there is no signed-in user', async () => {
    const { result } = renderHook(() => useChatHistoryFirebase(null))

    await act(async () => {
      await expect(result.current.createNewChat('No user chat')).rejects.toThrow(
        'User must be logged in to create chat'
      )
    })

    expect(result.current.error?.message).toBe('User must be logged in to create chat')
  })

  it('creates a chat and selects it', async () => {
    const { result } = renderHook(() => useChatHistoryFirebase(authenticatedUser))

    let chatId
    await act(async () => {
      chatId = await result.current.createNewChat('Test Chat Title')
    })

    expect(result.current.chats).toHaveLength(1)
    expect(result.current.chats[0]).toMatchObject({ id: chatId, title: 'Test Chat Title' })
    expect(result.current.activeChatId).toBe(chatId)
  })

  it('selects an existing chat', async () => {
    const { result } = renderHook(() => useChatHistoryFirebase(authenticatedUser))

    let firstId
    let secondId
    await act(async () => {
      firstId = await result.current.createNewChat('Chat 1')
      secondId = await result.current.createNewChat('Chat 2')
    })

    expect(result.current.activeChatId).toBe(secondId)

    act(() => {
      result.current.selectChat(firstId)
    })

    expect(result.current.activeChatId).toBe(firstId)
  })

  it('deletes a chat', async () => {
    const { result } = renderHook(() => useChatHistoryFirebase(authenticatedUser))

    let chatId
    await act(async () => {
      chatId = await result.current.createNewChat('Chat to delete')
    })

    await act(async () => {
      await result.current.deleteChat(chatId)
    })

    expect(result.current.chats).toHaveLength(0)
  })

  it('sends a message to the active chat', async () => {
    const { result } = renderHook(() => useChatHistoryFirebase(authenticatedUser))

    await act(async () => {
      await result.current.createNewChat('Chat')
    })

    await act(async () => {
      await result.current.sendMessage('user', 'Hello, world!')
    })

    expect(result.current.messages).toHaveLength(1)
    expect(result.current.messages[0]).toMatchObject({ role: 'user', content: 'Hello, world!' })
    expect(result.current.isSending).toBe(false)
  })

  it('rejects sendMessage when no chat is active', async () => {
    const { result } = renderHook(() => useChatHistoryFirebase(authenticatedUser))

    await act(async () => {
      await expect(result.current.sendMessage('user', 'No chat')).rejects.toThrow(
        'Missing required parameters'
      )
    })
  })

  it('stores an error when the Firestore write fails and clears it on demand', async () => {
    const { result } = renderHook(() => useChatHistoryFirebase(authenticatedUser))
    firestoreMock.state.failAdd = true

    await act(async () => {
      await expect(result.current.createNewChat('Will fail')).rejects.toThrow(
        'Failed to create new chat: Firebase error'
      )
    })

    expect(result.current.error?.message).toBe('Failed to create new chat: Firebase error')
    expect(consoleError).toHaveBeenCalled()

    act(() => {
      result.current.clearError()
    })

    expect(result.current.error).toBeNull()
  })

  it('stops loading after the auth listener reports a user', () => {
    const { result } = renderHook(() => useChatHistoryFirebase(authenticatedUser))

    expect(result.current.loading).toBe(false)
  })
})
