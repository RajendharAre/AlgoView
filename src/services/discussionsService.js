import {
  collection,
  doc,
  increment,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore'
import { db } from '../lib/firebase'

export const listenToDiscussion = (discussionId, onData, onError) =>
  onSnapshot(
    doc(db, 'discussions', discussionId),
    snapshot => onData(snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null),
    onError
  )

export const listenToReplies = (discussionId, onData, onError) =>
  onSnapshot(
    query(collection(db, 'discussions', discussionId, 'replies'), orderBy('createdAt', 'asc')),
    snapshot => onData(snapshot.docs.map(reply => ({ id: reply.id, ...reply.data() }))),
    onError
  )

/**
 * Saves a reply and moves the discussion's counter in the same write.
 * firestore.rules checks the pair through `lastReplyId`.
 */
export const addReply = (discussionId, user, content) => {
  const discussionRef = doc(db, 'discussions', discussionId)
  const replyRef = doc(collection(discussionRef, 'replies'))
  const batch = writeBatch(db)
  batch.set(replyRef, {
    content,
    authorId: user.uid,
    authorName: user.displayName || user.email?.split('@')[0] || 'Anonymous',
    createdAt: serverTimestamp(),
  })
  batch.update(discussionRef, {
    replies: increment(1),
    lastReplyId: replyRef.id,
    lastActivity: serverTimestamp(),
  })
  return batch.commit()
}
