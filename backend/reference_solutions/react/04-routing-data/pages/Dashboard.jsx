// The dashboard page.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useApi, useAuth } from '../context/providers.jsx'
import { useUIStore } from '../store/uiStore.js'

export function Dashboard() {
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
