import { createContext, useContext, useState, useEffect, useRef } from 'react'
import pb from '../lib/pb'
import { DEMO_SHOP_ID } from '../lib/planAccess'

const AuthContext = createContext(null)

// AUTOLOCK — determines whether a shop is read-only because its
// trial or subscription has expired.
//
// Demo shop always bypasses locking.
// Trial shops lock immediately at trial_ends_at.
// Previously paid shops receive a fixed 2-day renewal grace period.
export function computeIsLocked(shop) {
  if (!shop) return false
  if (shop.id === DEMO_SHOP_ID) return false
  if (typeof shop.locked === 'boolean') return shop.locked

  const now = new Date()

  if (shop.subscription_ends_at) {
    const subEnd = new Date(shop.subscription_ends_at)

    if (Number.isNaN(subEnd.getTime())) return true

    const graceEnd = new Date(subEnd.getTime() + 2 * 86400000)
    return now > graceEnd
  }

  if (shop.trial_ends_at) {
    const trialEnd = new Date(shop.trial_ends_at)

    if (Number.isNaN(trialEnd.getTime())) return true

    return now > trialEnd
  }

  return false
}

export function AuthProvider({ children }) {
  const [admin, setAdmin] = useState(pb.authStore.model)
  const [shop, setShop] = useState(null)
  const [role, setRole] = useState(null)
  const [permissions, setPermissions] = useState(null)
  const [needsShop, setNeedsShop] = useState(false)
  const [loading, setLoading] = useState(true)
  const [shopLoadError, setShopLoadError] = useState(null)

  // Prevent duplicate requests when login() and the auth-store listener
  // both attempt to load the same admin's shop.
  const requestRef = useRef(null)
  const requestSequence = useRef(0)

  const loadShop = async (adminId) => {
    if (!adminId) return null

    // Do not load a shop for an admin who is no longer authenticated.
    if (pb.authStore.model?.id !== adminId) return null

    // Reuse an active request for the same admin.
    if (requestRef.current?.adminId === adminId) {
      return requestRef.current.promise
    }

    const sequence = ++requestSequence.current

    const promise = (async () => {
      setLoading(true)
      setShopLoadError(null)

      try {
        const response = await fetch('/api/shops/current', {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${pb.authStore.token}`,
          },
          cache: 'no-store',
        })

        let data = {}

        try {
          data = await response.json()
        } catch {
          throw new Error('The server returned an invalid response.')
        }

        if (!response.ok || !data?.ok) {
          throw new Error(
            data?.error || `Could not verify your shop (${response.status}).`
          )
        }

        // Ignore results from an old session or an outdated request.
        if (
          requestSequence.current !== sequence ||
          pb.authStore.model?.id !== adminId
        ) {
          return null
        }

        if (data.status === 'found' && data.shop?.id) {
          setShop(data.shop)
          setRole(data.role || 'owner')
          setPermissions(null)
          setNeedsShop(false)
          setShopLoadError(null)
          return data.shop
        }

        if (data.status === 'no_shop') {
          setShop(null)
          setRole(null)
          setPermissions(null)
          setNeedsShop(true)
          setShopLoadError(null)
          return null
        }

        throw new Error('The server returned an unrecognised shop status.')

      } catch (error) {
        // A failed lookup is NOT proof that the admin has no shop.
        if (
          requestSequence.current === sequence &&
          pb.authStore.model?.id === adminId
        ) {
          setShop(null)
          setRole(null)
          setPermissions(null)
          setNeedsShop(false)
          setShopLoadError(
            error?.message || 'Unable to verify your shop. Please try again.'
          )
        }

        return null

      } finally {
        if (requestSequence.current === sequence) {
          setLoading(false)
        }
      }
    })()

    requestRef.current = { adminId, promise }

    try {
      return await promise
    } finally {
      if (requestRef.current?.promise === promise) {
        requestRef.current = null
      }
    }
  }

  useEffect(() => {
    const handleAuthChange = (token, model) => {
      setAdmin(model)

      if (model?.id) {
        // Clear any previous account's shop before loading this account.
        setShop(null)
        setRole(null)
        setPermissions(null)
        setNeedsShop(false)
        setShopLoadError(null)

        loadShop(model.id)
      } else {
        requestSequence.current += 1
        requestRef.current = null

        setShop(null)
        setRole(null)
        setPermissions(null)
        setNeedsShop(false)
        setShopLoadError(null)
        setLoading(false)
      }
    }

    const unsub = pb.authStore.onChange(handleAuthChange)

    if (pb.authStore.isValid && pb.authStore.model?.id) {
      const currentAdmin = pb.authStore.model
      setAdmin(currentAdmin)
      loadShop(currentAdmin.id)
    } else {
      setLoading(false)
    }

    return unsub
  }, [])

  const login = async (email, password) => {
    const auth = await pb.collection('bs_admins').authWithPassword(
      email,
      password
    )

    setAdmin(auth.record)
    await loadShop(auth.record.id)

    return auth
  }

  const logout = () => {
    requestSequence.current += 1
    requestRef.current = null

    pb.authStore.clear()

    setAdmin(null)
    setShop(null)
    setRole(null)
    setPermissions(null)
    setNeedsShop(false)
    setShopLoadError(null)
    setLoading(false)
  }

  const canAccess = (allowedRoles) => {
    return Array.isArray(allowedRoles) && allowedRoles.includes(role)
  }

  const switchShop = (newShop) => {
    setShop(newShop)
  }

  const completeShopSetup = (newShop) => {
    setShop(newShop)
    setRole('owner')
    setPermissions(null)
    setNeedsShop(false)
    setShopLoadError(null)
  }

  const isLocked = computeIsLocked(shop)

  return (
    <AuthContext.Provider
      value={{
        admin,
        shop,
        role,
        permissions,
        needsShop,
        loading,
        shopLoadError,
        login,
        logout,
        switchShop,
        completeShopSetup,
        loadShop,
        canAccess,
        isLocked,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
