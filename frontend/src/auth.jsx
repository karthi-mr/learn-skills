import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { adoptLegacyToken, api, tokenStore } from './api'

const legacy = adoptLegacyToken().catch(() => null)     // once per page load, before anything asks who's signed in

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    legacy.then((adopted) => {
      if (adopted) { setUser(adopted); setLoading(false); return }
      if (!tokenStore.get()) { setLoading(false); return }
      api.me().then(setUser).catch(() => tokenStore.clear()).finally(() => setLoading(false))
    })
  }, [])

  useEffect(() => {
    const onLogout = () => setUser(null)
    window.addEventListener('skillforge:logout', onLogout)
    return () => window.removeEventListener('skillforge:logout', onLogout)
  }, [])

  const handleToken = useCallback((res) => {
    tokenStore.set()                              // the token itself arrived as an HttpOnly cookie
    setUser(res.user)
    return res.user
  }, [])

  const value = {
    user,
    loading,
    login: async (email, password, code) => handleToken(await api.login(email, password, code)),
    register: async (name, email, password, adult, referral = "") => {
      const res = await api.register(name, email, password, adult, referral)
      return res.pending ? res : handleToken(res)            // PRIVATE_SIGNUP: confirm the email first
    },
    // the server cancels this login token too, so a copy of it (another tab, a stolen one) stops working
    logout: () => { api.logout().catch(() => {}); tokenStore.clear(); setUser(null) },
    acceptToken: handleToken,                     // after a password change/reset: the new session token
    setUser,
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = () => useContext(AuthContext)
