import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { MotionConfig } from 'framer-motion'
import App from './App'
import { AuthProvider } from './auth'
import { FocusProvider } from './focus'
import { SidePlaygroundProvider } from './playground/SidePlayground'
import { DialogHost } from './components/Dialog'
import { ThemeProvider } from './theme'
import './styles.css'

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
            </SidePlaygroundProvider>
          </FocusProvider>
        </AuthProvider>
      </BrowserRouter>
      </MotionConfig>
    </ThemeProvider>
  </React.StrictMode>,
)
