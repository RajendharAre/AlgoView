import { describe, it, expect, vi, beforeEach } from 'vitest'
import { configureStore } from '@reduxjs/toolkit'
import userSlice, {
  setUser,
  setLoading,
  clearError,
  registerUser,
  loginUser,
  signOut,
} from '../../../../src/store/slices/userSlice'

// vi.hoisted keeps these visible to the hoisted vi.mock factory below.
const firebaseMocks = vi.hoisted(() => ({
  createUserWithEmailAndPassword: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  GoogleAuthProvider: vi.fn(),
  GithubAuthProvider: vi.fn(),
  signInWithPopup: vi.fn(),
  signOut: vi.fn(),
  onAuthStateChanged: vi.fn(),
}))

vi.mock('firebase/auth', () => firebaseMocks)
vi.mock('../../../../src/lib/firebase', () => ({ auth: {}, db: {} }))

describe('userSlice', () => {
  const initialState = {
    currentUser: null,
    loading: true,
    error: null,
  }

  it('should return the initial state', () => {
    expect(userSlice(undefined, { type: '' })).toEqual(initialState)
  })

  it('should handle setUser', () => {
    const user = { uid: '123', email: 'test@example.com' }
    const actual = userSlice(initialState, setUser(user))
    expect(actual.currentUser).toEqual(user)
  })

  it('should handle setLoading', () => {
    const actual = userSlice(initialState, setLoading(false))
    expect(actual.loading).toBe(false)
  })

  it('should handle clearError', () => {
    const stateWithError = { ...initialState, error: 'Some error' }
    const actual = userSlice(stateWithError, clearError())
    expect(actual.error).toBeNull()
  })

  describe('Async Thunks', () => {
    beforeEach(() => {
      vi.clearAllMocks()
    })

    it('should handle registerUser pending', () => {
      const action = { type: registerUser.pending.type }
      const actual = userSlice(initialState, action)
      expect(actual.loading).toBe(true)
      expect(actual.error).toBeNull()
    })

    it('should handle registerUser fulfilled', () => {
      const user = { uid: '123', email: 'test@example.com' }
      const action = { type: registerUser.fulfilled.type, payload: user }
      const actual = userSlice(initialState, action)
      expect(actual.loading).toBe(false)
      expect(actual.currentUser).toEqual(user)
    })

    it('should handle registerUser rejected', () => {
      const errorMessage = 'Registration failed'
      const action = { type: registerUser.rejected.type, payload: errorMessage }
      const actual = userSlice(initialState, action)
      expect(actual.loading).toBe(false)
      expect(actual.error).toBe(errorMessage)
    })

    it('should handle loginUser pending', () => {
      const action = { type: loginUser.pending.type }
      const actual = userSlice(initialState, action)
      expect(actual.loading).toBe(true)
      expect(actual.error).toBeNull()
    })

    it('should handle loginUser fulfilled', () => {
      const user = { uid: '123', email: 'test@example.com' }
      const action = { type: loginUser.fulfilled.type, payload: user }
      const actual = userSlice(initialState, action)
      expect(actual.loading).toBe(false)
      expect(actual.currentUser).toEqual(user)
    })

    it('should handle loginUser rejected', () => {
      const errorMessage = 'Login failed'
      const action = { type: loginUser.rejected.type, payload: errorMessage }
      const actual = userSlice(initialState, action)
      expect(actual.loading).toBe(false)
      expect(actual.error).toBe(errorMessage)
    })

    it('should handle signOut fulfilled', () => {
      const stateWithUser = { ...initialState, currentUser: { uid: '123' } }
      const action = { type: signOut.fulfilled.type }
      const actual = userSlice(stateWithUser, action)
      expect(actual.currentUser).toBeNull()
      expect(actual.loading).toBe(false)
    })
  })

  describe('loginUser thunk', () => {
    it('stores a serializable snapshot of the Firebase user', async () => {
      const firebaseUser = {
        uid: '123',
        email: 'test@example.com',
        displayName: 'Test User',
        photoURL: 'https://example.com/photo.jpg',
        emailVerified: true,
        isAnonymous: false,
        tenantId: null,
        providerData: [
          {
            providerId: 'google.com',
            uid: '456',
            displayName: 'Test User',
            email: 'test@example.com',
            phoneNumber: null,
            photoURL: 'https://example.com/photo.jpg',
          },
        ],
        metadata: {
          creationTime: '2023-01-01T00:00:00.000Z',
          lastSignInTime: '2023-01-02T00:00:00.000Z',
        },
      }
      firebaseMocks.signInWithEmailAndPassword.mockResolvedValue({ user: firebaseUser })

      const store = configureStore({ reducer: { user: userSlice } })
      await store.dispatch(loginUser({ email: 'test@example.com', password: 'secret123' }))

      expect(store.getState().user.currentUser).toEqual({
        uid: '123',
        email: 'test@example.com',
        displayName: 'Test User',
        photoURL: 'https://example.com/photo.jpg',
        emailVerified: true,
        isAnonymous: false,
        tenantId: null,
        providerData: [
          {
            providerId: 'google.com',
            uid: '456',
            displayName: 'Test User',
            email: 'test@example.com',
            phoneNumber: null,
            photoURL: 'https://example.com/photo.jpg',
          },
        ],
        metadata: {
          creationTime: '2023-01-01T00:00:00.000Z',
          lastSignInTime: '2023-01-02T00:00:00.000Z',
        },
      })
    })

    it('maps Firebase error codes to a friendly message', async () => {
      const error = Object.assign(new Error('Firebase: bad credential'), {
        code: 'auth/invalid-credential',
      })
      firebaseMocks.signInWithEmailAndPassword.mockRejectedValue(error)

      const store = configureStore({ reducer: { user: userSlice } })
      await store.dispatch(loginUser({ email: 'test@example.com', password: 'wrong' }))

      expect(store.getState().user.error).toBe(
        'Invalid email or password. Please check your credentials and try again.'
      )
    })
  })
})
