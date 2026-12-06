// The project page.
import { useParams, Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useApi } from '../context/providers.jsx'

export function ProjectPage() {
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
