// Phase 4 — Multi-page App with Login & Dashboard (reference solution)
import { Component, createContext, useCallback, useContext, useMemo, useState } from 'react';
import { Routes, Route, Navigate, useLocation, useNavigate, useParams, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { create } from 'zustand';

export class ApiError extends Error {
  constructor(status, message = `HTTP ${status}`, body = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

export function createApiClient({ baseUrl = '', getToken, onUnauthorized } = {}) {
  async function request(method, path, body) {
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const token = getToken?.();
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(baseUrl + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (!res.ok) {
      if (res.status === 401) onUnauthorized?.();
      throw new ApiError(res.status, data?.detail ?? res.statusText ?? `HTTP ${res.status}`, data);
    }
    return data;
  }
  return {
    get: (path) => request('GET', path),
    post: (path, body) => request('POST', path, body),
  };
}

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

export function RequireAuth({ children }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return children;
}

export const useUIStore = create((set) => ({
  sidebarOpen: true,
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
}));

export class ErrorBoundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) {
    return { error };
  }
  reset = () => this.setState({ error: null });
  render() {
    if (this.state.error) return this.props.fallback({ error: this.state.error, reset: this.reset });
    return this.props.children;
  }
}

function LoginPage() {
  const { login, user } = useAuth();
  const navigate = useNavigate();
  const from = useLocation().state?.from ?? '/dashboard';
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (user) return <Navigate to={from} replace />;

  async function handleSubmit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      await login(form.get('email'), form.get('password'));
      navigate(from, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError && err.status === 401 ? 'Invalid email or password' : 'Could not sign in, please try again');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <h1>Sign in</h1>
      <label htmlFor="login-email">Email</label>
      <input id="login-email" name="email" type="email" autoComplete="username" required />
      <label htmlFor="login-password">Password</label>
      <input id="login-password" name="password" type="password" autoComplete="current-password" required />
      <button type="submit" disabled={busy}>Sign in</button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

function Dashboard() {
  const api = useApi();
  const { logout } = useAuth();
  const queryClient = useQueryClient();
  const { sidebarOpen, toggleSidebar } = useUIStore();
  const [name, setName] = useState('');
  const stats = useQuery({ queryKey: ['stats'], queryFn: () => api.get('/stats') });
  const addProject = useMutation({
    mutationFn: (projectName) => api.post('/projects', { name: projectName }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['stats'] }),
  });

  return (
    <main>
      <h1>Dashboard</h1>
      <button onClick={toggleSidebar}>Toggle sidebar</button>
      {sidebarOpen && <aside><Link to="/projects/1">First project</Link></aside>}
      {stats.isPending && <p>Loading dashboard…</p>}
      {stats.isError && <p role="alert">Could not load the dashboard</p>}
      {stats.data && (
        <ul>
          <li>{stats.data.projects} projects</li>
          <li>{stats.data.tasks} tasks</li>
        </ul>
      )}
      <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) addProject.mutate(name.trim()); setName(''); }}>
        <label htmlFor="new-project">New project</label>
        <input id="new-project" value={name} onChange={(e) => setName(e.target.value)} />
        <button type="submit" disabled={addProject.isPending}>Add project</button>
      </form>
      <button onClick={() => { queryClient.clear(); logout(); }}>Log out</button>
    </main>
  );
}

function ProjectPage() {
  const api = useApi();
  const { projectId } = useParams();
  const project = useQuery({ queryKey: ['project', projectId], queryFn: () => api.get(`/projects/${projectId}`) });
  if (project.isPending) return <p>Loading project…</p>;
  if (project.isError) return <p role="alert">Project not found</p>;
  return (
    <main>
      <h1>{project.data.name}</h1>
      <Link to="/dashboard">Back to dashboard</Link>
    </main>
  );
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/dashboard" element={<RequireAuth><Dashboard /></RequireAuth>} />
      <Route path="/projects/:projectId" element={<RequireAuth><ProjectPage /></RequireAuth>} />
      <Route path="*" element={<p>Page not found</p>} />
    </Routes>
  );
}
