import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AnimatePresence } from 'framer-motion'
import { useAuth } from './auth'
import Layout from './components/Layout'
import ErrorBoundary from './components/ErrorBoundary'
import { FullPageLoader } from './components/ui'
import AuthPage from './pages/AuthPage'
import Dashboard from './pages/Dashboard'
import TopicPage from './pages/TopicPage'
import ModulePage from './pages/ModulePage'
import LessonPage from './pages/LessonPage'
import QuizPage from './pages/QuizPage'
import ProjectPage from './pages/ProjectPage'
import SearchPage from './pages/SearchPage'
import TopicsPage from './pages/TopicsPage'
import NotebookPage from './pages/NotebookPage'
import InsightsPage from './pages/InsightsPage'
import SummaryPage from './pages/SummaryPage'
import AccountPage from './pages/AccountPage'
import CertificatePage from './pages/CertificatePage'
import ResetPasswordPage from './pages/ResetPasswordPage'
import PlaygroundPage from './pages/PlaygroundPage'
import PlannerPage from './pages/PlannerPage'

function Protected({ children }) {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <FullPageLoader />
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  return <Layout>{children}</Layout>
}

export default function App() {
  const location = useLocation()
  return (
    // Outer safety net for pages outside the layout (login, certificate); pages inside it have their own boundary.
    <ErrorBoundary variant="page" resetKey={location.pathname}>
    <AnimatePresence mode="wait">
      <Routes location={location} key={location.pathname}>
        <Route path="/login" element={<AuthPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/certificate/:code" element={<CertificatePage />} />
        <Route path="/account" element={<Protected><AccountPage /></Protected>} />
        <Route path="/planner" element={<Protected><PlannerPage /></Protected>} />
        <Route path="/playground" element={<Protected><PlaygroundPage /></Protected>} />
        <Route path="/sql-playground" element={<Navigate to="/playground?lang=postgresql" replace />} />
        <Route path="/learn/:topic/exam" element={<Protected><QuizPage kind="exam" /></Protected>} />
        <Route path="/" element={<Protected><Dashboard /></Protected>} />
        <Route path="/topics" element={<Protected><TopicsPage /></Protected>} />
        <Route path="/notebook" element={<Protected><NotebookPage /></Protected>} />
        <Route path="/insights" element={<Protected><InsightsPage /></Protected>} />
        <Route path="/summary" element={<Protected><SummaryPage /></Protected>} />
        <Route path="/search" element={<Protected><SearchPage /></Protected>} />
        <Route path="/learn/:topic" element={<Protected><TopicPage /></Protected>} />
        <Route path="/learn/:topic/:module" element={<Protected><ModulePage /></Protected>} />
        <Route path="/learn/:topic/:module/project" element={<Protected><ProjectPage /></Protected>} />
        <Route path="/learn/:topic/:module/test" element={<Protected><QuizPage kind="test" /></Protected>} />
        <Route path="/learn/:topic/:module/:section" element={<Protected><LessonPage /></Protected>} />
        <Route path="/learn/:topic/:module/:section/quiz" element={<Protected><QuizPage /></Protected>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AnimatePresence>
    </ErrorBoundary>
  )
}
