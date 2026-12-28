import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router'
import { AnimatePresence } from 'framer-motion'
import { useAuth } from './auth'
import Layout from './components/Layout'
import ErrorBoundary from './components/ErrorBoundary'
import { FullPageLoader, Loader, NotFound } from './components/ui'
import AuthPage from './pages/AuthPage'
const Dashboard = lazy(() => import('./pages/Dashboard'))
const TopicPage = lazy(() => import('./pages/TopicPage'))
const ModulePage = lazy(() => import('./pages/ModulePage'))
const LessonPage = lazy(() => import('./pages/LessonPage'))
const QuizPage = lazy(() => import('./pages/QuizPage'))
const PlacementPage = lazy(() => import('./pages/PlacementPage'))
const PathCertificatePage = lazy(() => import('./pages/PathCertificatePage'))
const PublicProfilePage = lazy(() => import('./pages/PublicProfilePage'))
const ProjectPage = lazy(() => import('./pages/ProjectPage'))
const SearchPage = lazy(() => import('./pages/SearchPage'))
const TopicsPage = lazy(() => import('./pages/TopicsPage'))
const NotebookPage = lazy(() => import('./pages/NotebookPage'))
const InsightsPage = lazy(() => import('./pages/InsightsPage'))
const SummaryPage = lazy(() => import('./pages/SummaryPage'))
const AccountPage = lazy(() => import('./pages/AccountPage'))
const CertificatePage = lazy(() => import('./pages/CertificatePage'))
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'))
const PlaygroundPage = lazy(() => import('./pages/PlaygroundPage'))
const PlannerPage = lazy(() => import('./pages/PlannerPage'))
const AdminPage = lazy(() => import('./pages/AdminPage'))
const VerifyEmailPage = lazy(() => import('./pages/VerifyEmailPage'))
const CatalogPage = lazy(() => import('./pages/CatalogPage'))
const LegalPage = lazy(() => import('./pages/LegalPage'))
const WhatsNewPage = lazy(() => import('./pages/WhatsNewPage'))
const PassPage = lazy(() => import('./pages/PassPage'))

function Protected({ children }) {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <FullPageLoader />
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  // pages are loaded on demand (smaller first download); the layout stays up while one arrives
  return <Layout><Suspense fallback={<Loader />}>{children}</Suspense></Layout>
}

export default function App() {
  const location = useLocation()
  return (
    // Outer safety net for pages outside the layout (login, certificate); pages inside it have their own boundary.
    <ErrorBoundary variant="page" resetKey={location.pathname}>
    <Suspense fallback={<FullPageLoader />}>
    <AnimatePresence mode="wait">
      <Routes location={location} key={location.pathname}>
        <Route path="/login" element={<AuthPage />} />
        <Route path="/courses" element={<CatalogPage />} />
        <Route path="/terms" element={<LegalPage doc="terms" />} />
        <Route path="/privacy" element={<LegalPage doc="privacy" />} />
        <Route path="/refund" element={<LegalPage doc="refund" />} />
        <Route path="/contact" element={<LegalPage doc="contact" />} />
        <Route path="/whats-new" element={<WhatsNewPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/admin" element={<Protected><AdminPage /></Protected>} />
        <Route path="/certificate/sample/:topic" element={<CertificatePage sample />} />
        <Route path="/certificate/:code" element={<CertificatePage />} />
        <Route path="/path-certificate/:code" element={<PathCertificatePage />} />
        <Route path="/profile/:handle" element={<PublicProfilePage />} />
        <Route path="/account" element={<Protected><AccountPage /></Protected>} />
        <Route path="/pass" element={<Protected><PassPage /></Protected>} />
        <Route path="/planner" element={<Protected><PlannerPage /></Protected>} />
        <Route path="/playground" element={<Protected><PlaygroundPage /></Protected>} />
        <Route path="/sql-playground" element={<Navigate to="/playground?lang=postgresql" replace />} />
        <Route path="/learn/:topic/exam" element={<Protected><QuizPage kind="exam" /></Protected>} />
        <Route path="/learn/:topic/placement" element={<Protected><PlacementPage /></Protected>} />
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
        <Route path="*" element={<Protected><NotFound /></Protected>} />
      </Routes>
    </AnimatePresence>
    </Suspense>
    </ErrorBoundary>
  )
}
