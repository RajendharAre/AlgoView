// Runs against the Firestore emulator only: `npm run test:rules`.
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing'
import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'

let env
const as = (uid, claims) => env.authenticatedContext(uid, claims).firestore()
const anon = () => env.unauthenticatedContext().firestore()
const seed = fn => env.withSecurityRulesDisabled(ctx => fn(ctx.firestore()))

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-algoview',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  })
})
beforeEach(() => env.clearFirestore())
afterAll(() => env?.cleanup())

describe('users', () => {
  it('lets owners read and write their own document only', async () => {
    await assertSucceeds(setDoc(doc(as('a'), 'users/a'), { name: 'A' }))
    await assertSucceeds(getDoc(doc(as('a'), 'users/a')))
    await assertFails(getDoc(doc(as('b'), 'users/a')))
    await assertFails(setDoc(doc(as('b'), 'users/a'), { name: 'x' }))
    await assertFails(getDoc(doc(anon(), 'users/a')))
  })

  it('keeps chats private to their owner', async () => {
    await assertSucceeds(setDoc(doc(as('a'), 'users/a/chats/c'), { title: 't' }))
    await assertFails(getDoc(doc(as('b'), 'users/a/chats/c')))
  })
})

describe('blogs', () => {
  const post = {
    title: 't',
    slug: 's',
    excerpt: 'e',
    content: 'c',
    category: 'DSA',
    authorId: 'a',
    views: 0,
  }

  it('rejects a slug lookup that is not limited to published posts', async () => {
    await assertFails(getDocs(query(collection(as('a'), 'blogs'), where('slug', '==', 's'))))
  })

  it('allows the slug lookup used when submitting a post', async () => {
    await assertSucceeds(
      getDocs(
        query(
          collection(as('a'), 'blogs'),
          where('slug', '==', 's'),
          where('status', '==', 'published')
        )
      )
    )
  })

  it('blocks self-publishing but accepts a post awaiting approval', async () => {
    const blogs = collection(as('a'), 'blogs')
    await assertSucceeds(addDoc(blogs, { ...post, status: 'pending-approval' }))
    await assertFails(addDoc(blogs, { ...post, status: 'published' }))
  })

  it('lets admins approve and nobody else', async () => {
    await seed(db => setDoc(doc(db, 'blogs/1'), { ...post, status: 'pending-approval' }))
    await assertFails(updateDoc(doc(as('a'), 'blogs/1'), { status: 'published' }))
    await assertSucceeds(
      updateDoc(doc(as('root', { admin: true }), 'blogs/1'), { status: 'published' })
    )
  })
})

describe('ideas', () => {
  beforeEach(() =>
    seed(db =>
      setDoc(doc(db, 'ideas/i'), { title: 't', authorId: 'a', likeCount: 0, commentCount: 0 })
    )
  )

  it('moves the like count only together with the like document', async () => {
    const db = as('b')
    await assertFails(updateDoc(doc(db, 'ideas/i'), { likeCount: increment(1) }))
    await assertSucceeds(setDoc(doc(db, 'ideas/i/likes/b'), { timestamp: serverTimestamp() }))
    await assertSucceeds(updateDoc(doc(db, 'ideas/i'), { likeCount: increment(1) }))
  })
})

describe('tutorial ratings', () => {
  const summary = (sum, total) => ({
    sumRatings: sum,
    totalRatings: total,
    averageRating: Math.round((sum / total) * 10) / 10,
  })
  const rate = (db, uid, stars, totals) => {
    const batch = writeBatch(db)
    batch.set(doc(db, 'tutorialRatings/t'), totals, { merge: true })
    batch.set(doc(db, `tutorialRatings/t/userRatings/${uid}`), { rating: stars, userId: uid })
    return batch.commit()
  }
  beforeEach(() => seed(db => setDoc(doc(db, 'tutorialRatings/t'), summary(9, 2))))

  it('accepts a new rating and a changed rating', async () => {
    await assertSucceeds(rate(as('a'), 'a', 3, summary(12, 3)))
    await assertSucceeds(rate(as('a'), 'a', 5, summary(14, 3)))
  })

  it('accepts the first rating of a tutorial', async () => {
    await env.clearFirestore()
    await assertSucceeds(rate(as('a'), 'a', 4, summary(4, 1)))
  })

  it('accepts the transaction the tutorial page runs', async () => {
    const db = as('a')
    await assertSucceeds(
      runTransaction(db, async transaction => {
        const ref = doc(db, 'tutorialRatings/t')
        const mine = doc(db, 'tutorialRatings/t/userRatings/a')
        const totals = (await transaction.get(ref)).data()
        await transaction.get(mine)
        transaction.set(ref, summary(totals.sumRatings + 5, totals.totalRatings + 1), {
          merge: true,
        })
        transaction.set(mine, { rating: 5, userId: 'a', updatedAt: serverTimestamp() })
      })
    )
  })

  it('rejects forged totals, repeat votes and out-of-range ratings', async () => {
    const db = as('a')
    await assertFails(setDoc(doc(db, 'tutorialRatings/t'), summary(5000, 1000)))
    await assertFails(deleteDoc(doc(db, 'tutorialRatings/t')))
    await assertFails(rate(db, 'a', 1, summary(500, 100)))
    await assertFails(rate(db, 'a', 500, summary(509, 3)))
    await assertSucceeds(rate(db, 'a', 1, summary(10, 3)))
    await assertFails(rate(db, 'a', 1, summary(11, 4)))
  })
})

describe('discussions', () => {
  beforeEach(() =>
    seed(db => setDoc(doc(db, 'discussions/d'), { title: 't', authorId: 'a', replies: 0 }))
  )
  const reply = (db, uid, change = {}) => {
    const batch = writeBatch(db)
    batch.set(doc(db, 'discussions/d/replies/r'), { content: 'hi', authorId: uid })
    batch.update(doc(db, 'discussions/d'), {
      replies: increment(1),
      lastReplyId: 'r',
      lastActivity: serverTimestamp(),
      ...change,
    })
    return batch.commit()
  }

  it('lets another user reply and moves the counter once', async () => {
    await assertSucceeds(reply(as('b'), 'b'))
    // The same reply cannot be counted again.
    await assertFails(reply(as('b'), 'b'))
  })

  it('rejects counter changes without a reply and edits by others', async () => {
    const db = as('b')
    await assertFails(updateDoc(doc(db, 'discussions/d'), { replies: increment(1) }))
    await assertFails(reply(db, 'b', { title: 'defaced' }))
    await assertFails(reply(db, 'a'))
    await assertFails(reply(anon(), 'b'))
  })

  it('still lets the author edit', async () => {
    await assertSucceeds(updateDoc(doc(as('a'), 'discussions/d'), { title: 'new' }))
  })
})

describe('server-only and admin collections', () => {
  it('denies every client access to codes and interview sessions', async () => {
    for (const path of [
      'pendingVerifications/x',
      'pendingPasswordResets/x',
      'interviewSessions/x',
    ]) {
      await assertFails(getDoc(doc(as('a'), path)))
      await assertFails(setDoc(doc(as('a'), path), { a: 1 }))
    }
  })

  it('limits announcements to admins', async () => {
    const data = { active: true, type: 'update' }
    await assertFails(setDoc(doc(as('a'), 'notifications/n'), data))
    await assertSucceeds(setDoc(doc(as('root', { admin: true }), 'notifications/n'), data))
  })
})

describe('progress writes', () => {
  it('removes one favourite without touching the others', async () => {
    const db = as('a')
    const ref = doc(db, 'users/a')
    await setDoc(ref, { favorites: { x: true, y: true }, completedProblems: { x: true } })
    await setDoc(ref, { favorites: { x: deleteField() } }, { merge: true })
    const { favorites, completedProblems } = (await getDoc(ref)).data()
    expect(favorites).toEqual({ y: true })
    expect(completedProblems).toEqual({ x: true })
  })
})
