// Contexts, providers and their hooks.
import { createContext, useCallback, useContext, useMemo, useState } from 'react'

const ApiContext = createContext(null);

const AuthContext = createContext(null);

export function AppProviders({ api, children }) {
  const [session, setSession] = useState({ user: null, token: null });
  const login = useCallback(async (email, password) => {
    const { token, user } = await api.post('/auth/login', { email, password });
    setSession({ user, token });
    return user;
  }, [api]);
  const logout = useCallback(() => setSession({ user: null, token: null }), []);
  const auth = useMemo(() => ({ ...session, login, logout }), [session, login, logout]);
  return (
    <ApiContext value={api}>
      <AuthContext value={auth}>{children}</AuthContext>
    </ApiContext>
  );
}

export function useApi() {
  const api = useContext(ApiContext);
  if (!api) throw new Error('useApi must be used within AppProviders');
  return api;
}

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuth must be used within AppProviders');
  return auth;
}
