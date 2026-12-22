import { deleteField, doc, setDoc } from 'firebase/firestore'
import { db } from '../lib/firebase'

// Merge writes touch only the named entry, so progress saved from another tab
// or device is never overwritten.
const mergeUser = (uid, data) => setDoc(doc(db, 'users', uid), data, { merge: true })

export const saveFavorite = (uid, problemId, isFavorite) =>
  mergeUser(uid, { favorites: { [problemId]: isFavorite ? true : deleteField() } })

/** Marks a problem as completed and closes its open session in one write. */
export const saveCompletedProblem = (uid, problemId) =>
  mergeUser(uid, {
    completedProblems: { [problemId]: true },
    sessions: { [problemId]: deleteField() },
  })
