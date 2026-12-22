import { useEffect, useState } from 'react'

/**
 * Reads the `admin` custom claim granted by scripts/grant-admin.js. It only
 * decides what to show: Firestore rules and the API enforce the same claim.
 */
export const useIsAdmin = user => {
  const [isAdmin, setIsAdmin] = useState(false)

  useEffect(() => {
    let active = true
    if (!user) {
      setIsAdmin(false)
      return undefined
    }
    user
      .getIdTokenResult()
      .then(result => active && setIsAdmin(result.claims.admin === true))
      .catch(() => active && setIsAdmin(false))
    return () => {
      active = false
    }
  }, [user])

  return isAdmin
}
