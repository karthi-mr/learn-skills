import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { MotionConfig } from 'framer-motion'
import App from './App'
import { AuthProvider } from './auth'
import { FocusProvider } from './focus'
import { SidePlaygroundProvider } from './playground/SidePlayground'
import { DialogHost } from './components/Dialog'
import { CertificateHost } from './components/CertificateModal'
import { installFormValidation } from './lib/formValidation'
import { ThemeProvider } from './theme'
import './styles.css'

installFormValidation()

// After a new version is deployed, a tab opened earlier asks for page code that no longer exists. Reload once to get
// the new version instead of showing "This page couldn't load" (once per minute at most, so a real outage can't loop).
window.addEventListener('vite:preloadError', (event) => {
  const key = 'skillforge.reloadedForUpdate'
  const last = Number(sessionStorage.getItem(key) || 0)
  if (Date.now() - last < 60_000) return
  event.preventDefault()
  sessionStorage.setItem(key, String(Date.now()))
  window.location.reload()
})

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ThemeProvider>
      {/* reducedMotion="user": animations that move things are skipped for people who ask their system for less motion */}
      <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <AuthProvider>
          <FocusProvider>
            <SidePlaygroundProvider>
              <App />
              <DialogHost />
              <CertificateHost />
            </SidePlaygroundProvider>
          </FocusProvider>
        </AuthProvider>
      </BrowserRouter>
      </MotionConfig>
    </ThemeProvider>
  </React.StrictMode>,
)
