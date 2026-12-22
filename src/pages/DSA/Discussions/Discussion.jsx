import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, MessageCircle, User } from 'lucide-react'
import { motion } from 'framer-motion'
import { useAuth } from '../../../hooks/useAuth'
import Loader from '../../../components/Common/Loader'
import { addReply, listenToDiscussion, listenToReplies } from '../../../services/discussionsService'

// A just-written server timestamp is null until Firestore confirms it.
const formatDate = value => (value?.toDate ? value.toDate() : new Date()).toLocaleDateString()

const DSADiscussionDetail = () => {
  const { discussionId } = useParams()
  const { user } = useAuth()
  const [discussion, setDiscussion] = useState(undefined)
  const [replies, setReplies] = useState([])
  const [loadError, setLoadError] = useState(false)
  const [reply, setReply] = useState('')
  const [posting, setPosting] = useState(false)
  const [postError, setPostError] = useState('')

  useEffect(() => {
    setDiscussion(undefined)
    setReplies([])
    setLoadError(false)
    const handleError = error => {
      console.error('Error loading discussion:', error)
      setLoadError(true)
    }
    const stopDiscussion = listenToDiscussion(discussionId, setDiscussion, handleError)
    const stopReplies = listenToReplies(discussionId, setReplies, handleError)
    return () => {
      stopDiscussion()
      stopReplies()
    }
  }, [discussionId])

  const handleReply = async event => {
    event.preventDefault()
    const content = reply.trim()
    if (!content || !user || posting) return

    setPosting(true)
    setPostError('')
    try {
      await addReply(discussionId, user, content)
      setReply('')
    } catch (error) {
      console.error('Error posting reply:', error)
      setPostError('Your reply could not be posted. Please try again.')
    } finally {
      setPosting(false)
    }
  }

  if (!loadError && discussion === undefined) return <Loader />

  if (loadError || !discussion) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6 text-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            {loadError ? 'Discussion could not be loaded' : 'Discussion not found'}
          </h1>
          <Link to="/dsa/discussions" className="mt-4 inline-block text-blue-600 hover:underline">
            Back to discussions
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-4xl mx-auto">
        <Link
          to="/dsa/discussions"
          className="mb-4 inline-flex items-center gap-2 text-sm text-gray-600 hover:text-gray-900"
        >
          <ArrowLeft size={16} />
          All discussions
        </Link>
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden"
        >
          <div className="p-6 border-b border-gray-200">
            <h1 className="text-2xl font-bold text-gray-900 break-words">{discussion.title}</h1>
            <div className="flex flex-wrap items-center gap-4 mt-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center">
                  <User size={16} className="text-blue-600" />
                </div>
                <span className="text-sm font-medium text-gray-900">
                  {discussion.authorName || 'Anonymous'}
                </span>
              </div>
              <span className="text-sm text-gray-500">{formatDate(discussion.createdAt)}</span>
              {(discussion.tags || []).map(tag => (
                <span
                  key={tag}
                  className="px-2 py-1 bg-blue-100 text-blue-800 text-xs rounded-full"
                >
                  {tag}
                </span>
              ))}
            </div>
          </div>

          <p className="p-6 text-gray-700 leading-relaxed whitespace-pre-wrap break-words">
            {discussion.content}
          </p>

          <div className="border-t border-gray-200">
            <h2 className="p-6 border-b border-gray-200 text-lg font-semibold text-gray-900">
              {replies.length} {replies.length === 1 ? 'Reply' : 'Replies'}
            </h2>

            {replies.map(item => (
              <div key={item.id} className="p-6 border-b border-gray-100 flex items-start gap-4">
                <div className="w-10 h-10 shrink-0 rounded-full bg-green-100 flex items-center justify-center">
                  <User size={18} className="text-green-600" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-sm font-medium text-gray-900">
                      {item.authorName || 'Anonymous'}
                    </span>
                    <span className="text-xs text-gray-500">{formatDate(item.createdAt)}</span>
                  </div>
                  <p className="text-gray-700 whitespace-pre-wrap break-words">{item.content}</p>
                </div>
              </div>
            ))}

            <div className="p-6">
              {user ? (
                <form onSubmit={handleReply}>
                  <label htmlFor="reply" className="sr-only">
                    Your reply
                  </label>
                  <textarea
                    id="reply"
                    value={reply}
                    onChange={event => setReply(event.target.value)}
                    rows={3}
                    maxLength={5000}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder="Write a reply..."
                    required
                  />
                  {postError && (
                    <p role="alert" className="mt-2 text-sm text-red-600">
                      {postError}
                    </p>
                  )}
                  <div className="flex justify-end mt-3">
                    <button
                      type="submit"
                      disabled={posting || !reply.trim()}
                      className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <MessageCircle size={16} />
                      {posting ? 'Posting...' : 'Post Reply'}
                    </button>
                  </div>
                </form>
              ) : (
                <p className="text-sm text-gray-600">
                  <Link to="/login" className="text-blue-600 hover:underline">
                    Sign in
                  </Link>{' '}
                  to reply.
                </p>
              )}
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  )
}

export default DSADiscussionDetail
