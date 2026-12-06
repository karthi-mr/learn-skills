// The route guard.
import { Navigate, useLocation } from 'react-router-dom'

export function RequireAuth({ user, children }) {
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  return children;
}
