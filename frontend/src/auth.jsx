import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { api, tokenStore } from './api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!tokenStore.get()) { setLoading(false); return }
    api.me().then(setUser).catch(() => tokenStore.clear()).finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    const onLogout = () => setUser(null)
    window.addEventListener('skillforge:logout', onLogout)
    return () => window.removeEventListener('skillforge:logout', onLogout)
  }, [])

  const handleToken = useCallback((res) => {
    tokenStore.set(res.access_token)
    setUser(res.user)
    return res.user
  }, [])

  const value = {
    user,
    loading,
    login: async (email, password) => handleToken(await api.login(email, password)),
    register: async (name, email, password) => handleToken(await api.register(name, email, password)),
    logout: () => { tokenStore.clear(); setUser(null) },
    acceptToken: handleToken,                     // after a password change/reset: the new session token
    setUser,
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = () => useContext(AuthContext)
