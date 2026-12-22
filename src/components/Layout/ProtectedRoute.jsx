import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useSelector } from 'react-redux'
import Loader from '../Common/Loader'

const ProtectedRoute = ({ children }) => {
  const { currentUser, loading } = useSelector(state => state.user)
  const navigate = useNavigate()

  useEffect(() => {
    // If not loading and no user, redirect to login
    if (!loading && !currentUser) {
      navigate('/login')
    }
  }, [currentUser, loading, navigate])

  // Show loading state while checking auth
  if (loading) {
    return <Loader />
  }

  // If user exists, render children
  return currentUser ? children : null
}

export default ProtectedRoute
