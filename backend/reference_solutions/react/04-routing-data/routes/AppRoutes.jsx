// The routes.
import { Routes, Route, Navigate } from 'react-router-dom'
import { Dashboard } from '../pages/Dashboard.jsx'
import { LoginPage } from '../pages/LoginPage.jsx'
import { ProjectPage } from '../pages/ProjectPage.jsx'
import { RequireAuth } from './RequireAuth.jsx'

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
