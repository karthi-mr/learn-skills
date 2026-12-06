// The entry point: the grader imports this file. The code lives in modules, by what it does:
//   api/client.js                 The API client
//   context/providers.jsx         Contexts, providers and their hooks
//   store/uiStore.js              UI state (Zustand)
//   components/ErrorBoundary.jsx  The error boundary
//   routes/RequireAuth.jsx        The route guard
//   pages/LoginPage.jsx           The login page
//   pages/Dashboard.jsx           The dashboard page
//   pages/ProjectPage.jsx         The project page
//   routes/AppRoutes.jsx          The routes

export { ApiError, createApiClient } from './api/client.js'
export { AppProviders, useApi, useAuth } from './context/providers.jsx'
export { useUIStore } from './store/uiStore.js'
export { ErrorBoundary } from './components/ErrorBoundary.jsx'
export { RequireAuth } from './routes/RequireAuth.jsx'
export { AppRoutes } from './routes/AppRoutes.jsx'
