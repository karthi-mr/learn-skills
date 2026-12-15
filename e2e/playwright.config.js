// Browser tests for SkillForge: they drive the real app (docker compose up) the way a learner would — the
// playgrounds' file explorers, the notebook kernel, the Git terminal — and fail on any page error or console error.
//   BASE_URL=http://127.0.0.1:8080 npm test        (the default; not localhost, which may resolve to IPv6 ::1 while the app
//                                                  listens on 127.0.0.1 only)
import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  timeout: 90_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,                       // one notebook kernel per learner at a time; keep the server load small
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github'], ['html', { open: 'never' }]] : 'list',   // github: failures become annotations
  use: {
    baseURL: process.env.BASE_URL || 'http://127.0.0.1:8080',
    viewport: { width: 1440, height: 900 },      // SkillForge is made for laptops
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
})
