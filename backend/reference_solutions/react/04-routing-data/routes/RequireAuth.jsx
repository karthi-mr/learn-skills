// The route guard.
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/providers.jsx'

export function RequireAuth({ children }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return children;
}
