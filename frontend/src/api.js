// The login lives in an HttpOnly cookie that page scripts can't read (so an injected script can't steal it). The
// page only remembers *that* it is signed in, to know whether to ask the server who the user is.
const LEGACY_TOKEN_KEY = 'skillforge_token'          // where versions before 1.0.126 kept the token itself
const SIGNED_IN_KEY = 'skillforge.signedIn'

export const tokenStore = {
  get: () => { try { return localStorage.getItem(SIGNED_IN_KEY) } catch { return null } },
  set: () => { try { localStorage.setItem(SIGNED_IN_KEY, '1') } catch { /* ignore */ } },
  clear: () => { try { localStorage.removeItem(SIGNED_IN_KEY); localStorage.removeItem(LEGACY_TOKEN_KEY) } catch { /* ignore */ } },
}

/** A token an older version stored in the page: swap it for the session cookie once, then forget it. */
export async function adoptLegacyToken() {
  let token = null
  try { token = localStorage.getItem(LEGACY_TOKEN_KEY); localStorage.removeItem(LEGACY_TOKEN_KEY) } catch { return null }
  if (!token) return null
  const res = await fetch('/api/auth/session', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'X-SkillForge': '1' } })
  if (!res.ok) return null
  tokenStore.set()
  return res.json()
}

export class ApiError extends Error {
  constructor(status, message, body) {
    super(message)
    this.status = status
    this.body = body
  }
}

async function request(path, { method = 'GET', body, form, keepalive = false } = {}) {
  const headers = { 'X-SkillForge': '1' }            // the CSRF check: other sites can't add this header
  const token = tokenStore.get()
  let payload
  if (form) payload = form
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    payload = JSON.stringify(body)
  }
  const res = await fetch(`/api${path}`, { method, headers, body: payload, credentials: 'same-origin', ...(keepalive ? { keepalive: true } : {}) })
  const text = await res.text()
  let data = null
  try { data = text ? JSON.parse(text) : null } catch { data = text }
  if (!res.ok) {
    if (res.status === 401 && token) {
      tokenStore.clear()
      window.dispatchEvent(new Event('skillforge:logout'))
    }
    const detail = data?.detail
    const msg = typeof detail === 'string' ? detail
      : Array.isArray(detail) ? detail.map((d) => d.msg).join(', ')
      : `Request failed (${res.status})`
    throw new ApiError(res.status, msg, data)
  }
  return data
}

const base = (t, m) => `/topics/${t}/modules/${m}`

/** Download a file from the API (signed in by the session cookie) and save it under the server's file name. */
export async function downloadFile(path, fallbackName) {
  const res = await fetch(`/api${path}`, { headers: { 'X-SkillForge': '1' }, credentials: 'same-origin' })
  if (!res.ok) {
    let msg = `Download failed (${res.status})`
    try { msg = (await res.json()).detail || msg } catch { /* not JSON */ }
    throw new ApiError(res.status, msg)
  }
  const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') || '')?.[1] || fallbackName
  const url = URL.createObjectURL(await res.blob())
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const api = {
  register: (name, email, password, adult, referral = '') => request('/auth/register', { method: 'POST', body: { name, email, password, adult, referral } }),
  login: (email, password, code) => request('/auth/login', { method: 'POST', body: { email, password, ...(code ? { code } : {}) } }),
  sessions: () => request('/auth/sessions'),
  signOutSession: (id) => request(`/auth/sessions/${id}`, { method: 'DELETE' }),
  signOutOthers: () => request('/auth/sessions/sign-out-others', { method: 'POST' }),
  twoFactorSetup: (password) => request('/auth/2fa/setup', { method: 'POST', body: { password } }),
  twoFactorEnable: (code) => request('/auth/2fa/enable', { method: 'POST', body: { code } }),
  twoFactorDisable: (password, code) => request('/auth/2fa/disable', { method: 'POST', body: { password, code } }),
  twoFactorNewCodes: (password, code) => request('/auth/2fa/recovery-codes', { method: 'POST', body: { password, code } }),
  passkeys: () => request('/auth/passkeys'),
  passkeyRegisterOptions: (password) => request('/auth/passkeys/register/options', { method: 'POST', body: { password } }),
  passkeyRegister: (credential, name) => request('/auth/passkeys/register', { method: 'POST', body: { credential, name } }),
  renamePasskey: (id, name) => request(`/auth/passkeys/${id}`, { method: 'PATCH', body: { name } }),
  removePasskey: (id) => request(`/auth/passkeys/${id}`, { method: 'DELETE' }),
  passkeyLoginOptions: () => request('/auth/passkeys/login/options', { method: 'POST' }),
  passkeyLogin: (credential) => request('/auth/passkeys/login', { method: 'POST', body: { credential } }),
  me: () => request('/auth/me'),
  logout: () => request('/auth/logout', { method: 'POST', keepalive: true }),
  stats: () => request('/me/stats'),
  topics: () => request('/topics'),
  setTopicPin: (slug, pinned) => request(`/topics/${slug}/pin`, { method: 'PUT', body: { pinned } }),
  setViewMode: (slug, enabled) => request(`/topics/${slug}/view-mode`, { method: 'PUT', body: { enabled } }),
  topic: (t) => request(`/topics/${t}`),
  module: (t, m) => request(base(t, m)),
  section: (t, m, s) => request(`${base(t, m)}/sections/${s}`),
  quiz: (t, m, s) => request(`${base(t, m)}/sections/${s}/quiz`),
  submitQuiz: (t, m, s, answers, attempt) => request(`${base(t, m)}/sections/${s}/quiz?tz_offset=${-new Date().getTimezoneOffset()}`, { method: 'POST', body: { answers, attempt } }),
  project: (t, m) => request(`${base(t, m)}/project`),
  checkProjectCode: (t, m, files) => request(`${base(t, m)}/project/check`, { method: 'POST', body: { files } }),
  projectHints: (t, m) => request(`${base(t, m)}/project/hints`),
  buyProjectHint: (t, m, body) => request(`${base(t, m)}/project/hint`, { method: 'POST', body }),
  submitProjectCode: (t, m, files) => request(`${base(t, m)}/project/submit-code`, { method: 'POST', body: { files } }),
  // a FastAPI project running live, opened in a browser tab (/docs too)
  startProjectApp: (t, m, files) => request(`${base(t, m)}/project/app`, { method: 'POST', body: { files } }),
  projectAppStatus: (t, m) => request(`${base(t, m)}/project/app`),
  stopProjectApp: (t, m) => request(`${base(t, m)}/project/app`, { method: 'DELETE' }),
  previewReactProject: (t, m, files) => request(`${base(t, m)}/project/preview`, { method: 'POST', body: { files } }),
  // the Playground's Python tab as a live app, and an HTML & CSS page in a tab of its own
  startPlaygroundApp: (code, files = []) => request('/playground/app', { method: 'POST', body: { code, files } }),
  playgroundAppStatus: () => request('/playground/app'),
  stopPlaygroundApp: () => request('/playground/app', { method: 'DELETE' }),
  openWebPage: (html, css) => request('/playground/web/page', { method: 'POST', body: { html, css } }),
  submitProject: (t, m, file) => {
    const fd = new FormData()
    fd.append('file', file)
    return request(`${base(t, m)}/project/submit`, { method: 'POST', form: fd })
  },
  moduleTest: (t, m) => request(`${base(t, m)}/test`),
  submitModuleTest: (t, m, answers, attempt) => request(`${base(t, m)}/test`, { method: 'POST', body: { answers, attempt } }),
  exam: (t, timed = false) => request(`/topics/${t}/exam${timed ? '?timed=true' : ''}`),
  placement: (t) => request(`/topics/${t}/placement`),
  paths: () => request('/paths'),
  claimPathCertificate: (id) => request(`/paths/${id}/certificate`, { method: 'POST' }),
  pathCertificate: (code) => request(`/path-certificates/${code}`),
  submitPlacement: (t, answers, attempt) => request(`/topics/${t}/placement`, { method: 'POST', body: { answers, attempt } }),
  setGoals: (body) => request('/me/goals', { method: 'PUT', body }),
  submitExam: (t, answers, attempt) => request(`/topics/${t}/exam`, { method: 'POST', body: { answers, attempt } }),
  enroll: (t) => request(`/topics/${t}/enroll`, { method: 'POST' }),
  resetCourse: (t) => request(`/topics/${t}/reset`, { method: 'POST' }),
  leaveCourse: (t) => request(`/topics/${t}/enroll`, { method: 'DELETE' }),
  claimCertificate: (t) => request(`/topics/${t}/certificate`, { method: 'POST' }),
  certificates: () => request('/me/certificates'),
  publicCertificate: (code) => request(`/certificates/${encodeURIComponent(code)}`),
  sampleCertificate: (topic) => request(`/topics/${encodeURIComponent(topic)}/certificate/sample`),
  updateProfile: (name) => request('/auth/me', { method: 'PATCH', body: { name } }),
  setTour: (seen) => request('/auth/me/tour', { method: 'POST', body: { seen } }),
  myPublicProfile: () => request('/me/public-profile'),
  savePublicProfile: (body) => request('/me/public-profile', { method: 'PUT', body }),
  previewPublicProfile: () => request('/me/public-profile/preview'),
  publicProfile: (handle) => request(`/profiles/${encodeURIComponent(handle)}`),
  adminHideProfile: (id, hidden) => request(`/admin/users/${id}/profile`, { method: 'PUT', body: { hidden } }),
  setWeeklyEmail: (on) => request('/auth/me/weekly-email', { method: 'PUT', body: { on } }),
  weeklyEmailPreview: () => request('/auth/me/weekly-email/preview'),
  changePassword: (current_password, new_password) => request('/auth/password', { method: 'POST', body: { current_password, new_password } }),
  forgotPassword: (email) => request('/auth/forgot', { method: 'POST', body: { email } }),
  resetPassword: (token, new_password) => request('/auth/reset', { method: 'POST', body: { token, new_password } }),
  verifyEmail: (token) => request('/auth/verify', { method: 'POST', body: { token } }),
  resendVerification: () => request('/auth/verify/resend', { method: 'POST' }),
  adminOverview: () => request('/admin/overview'),
  adminStatus: () => request('/admin/status'),
  adminBackups: () => request('/admin/backups'),
  adminLessons: () => request('/admin/lessons'),
  adminLesson: (t, m, s) => request(`/admin/lessons/${t}/${m}/${s}`),
  adminSaveLesson: (t, m, s, body) => request(`/admin/lessons/${t}/${m}/${s}`, { method: 'PUT', body }),
  adminResetLesson: (t, m, s) => request(`/admin/lessons/${t}/${m}/${s}`, { method: 'DELETE' }),
  adminRestoreBackup: (name) => request('/admin/backups/restore', { method: 'POST', body: { name, confirm: 'RESTORE' } }),
  restoreStatus: () => request('/restore-status'),
  announcements: () => request('/announcements'),
  updates: () => request('/updates'),
  adminAnnouncements: () => request('/admin/announcements'),
  adminPostAnnouncement: (body) => request('/admin/announcements', { method: 'POST', body }),
  adminEndAnnouncement: (id) => request(`/admin/announcements/${id}/end`, { method: 'POST' }),
  adminDeleteAnnouncement: (id) => request(`/admin/announcements/${id}`, { method: 'DELETE' }),
  courseAccess: (t, coupon = '') => request(`/topics/${t}/access${coupon ? `?${new URLSearchParams({ coupon })}` : ''}`),
  unlockWithXp: (t, coupon = '') => request(`/topics/${t}/unlock/xp`, { method: 'POST', body: { coupon } }),
  checkout: (t, coupon = '') => request(`/topics/${t}/checkout`, { method: 'POST', body: { coupon } }),
  verifyPayment: (r) => request('/payments/verify', { method: 'POST', body: { razorpay_order_id: r.razorpay_order_id, razorpay_payment_id: r.razorpay_payment_id, razorpay_signature: r.razorpay_signature } }),
  myPurchases: () => request('/me/purchases'),
  myOffers: () => request('/me/offers'),
  passInfo: () => request('/pass'),
  passCheckout: (plan) => request('/pass/checkout', { method: 'POST', body: { plan } }),
  myReferrals: () => request('/me/referrals'),
  adminSetCouponFeatured: (id, featured) => request(`/admin/coupons/${id}`, { method: 'PATCH', body: { featured } }),
  adminPricing: () => request('/admin/pricing'),
  adminSetPrice: (slug, price_rupees, xp_cost) => request(`/admin/pricing/${slug}`, { method: 'PUT', body: { price_rupees, xp_cost } }),
  adminResetPrice: (slug) => request(`/admin/pricing/${slug}`, { method: 'DELETE' }),
  adminCoupons: () => request('/admin/coupons'),
  adminSignedCodes: () => request('/admin/signed-codes'),
  adminMakeSignedCode: (body) => request('/admin/signed-codes', { method: 'POST', body }),
  adminCancelSignedCode: (id) => request(`/admin/signed-codes/${id}/cancel`, { method: 'POST' }),
  adminCreateCoupon: (body) => request('/admin/coupons', { method: 'POST', body }),
  adminSetCouponActive: (id, active) => request(`/admin/coupons/${id}`, { method: 'PATCH', body: { active } }),
  adminDeleteCoupon: (id) => request(`/admin/coupons/${id}`, { method: 'DELETE' }),
  adminPayments: ({ offset = 0, limit = 50 } = {}) => request(`/admin/payments?${new URLSearchParams({ offset, limit })}`),
  adminUserAccess: (id) => request(`/admin/users/${id}/access`),
  adminSales: (days = 30) => request(`/admin/sales?days=${days}`),
  adminPaidCourses: () => request('/admin/paid-courses'),
  adminSetPaidCourses: (paid) => request('/admin/paid-courses', { method: 'PUT', body: { paid } }),
  adminPassPlans: () => request('/admin/pass-plans'),
  adminSetPassPlan: (slug, body) => request(`/admin/pass-plans/${slug}`, { method: 'PUT', body }),
  adminTakePass: (id, passId) => request(`/admin/users/${id}/pass/${passId}`, { method: 'DELETE' }),
  adminGivePass: (id, plan) => request(`/admin/users/${id}/pass`, { method: 'POST', body: { plan } }),
  adminFeedback: (topic = '') => request(`/admin/feedback?${new URLSearchParams({ topic })}`),
  adminGrantAccess: (id, slug) => request(`/admin/users/${id}/access/${slug}`, { method: 'POST' }),
  adminRevokeAccess: (id, slug) => request(`/admin/users/${id}/access/${slug}`, { method: 'DELETE' }),
  adminReloadContent: () => request('/admin/reload-content', { method: 'POST' }),
  adminActivity: ({ offset = 0, limit = 50, action = '' } = {}) => request(`/admin/activity?${new URLSearchParams({ offset, limit, action })}`),
  adminCourses: () => request('/admin/courses'),
  adminCourse: (slug) => request(`/admin/courses/${slug}`),
  adminCreateCourse: (body) => request('/admin/courses', { method: 'POST', body }),
  adminUpdateCourse: (slug, body) => request(`/admin/courses/${slug}`, { method: 'PUT', body }),
  adminPublishCourse: (slug, published) => request(`/admin/courses/${slug}/publish`, { method: 'POST', body: { published } }),
  adminDeleteCourse: (slug) => request(`/admin/courses/${slug}`, { method: 'DELETE' }),
  adminDuplicateCourse: (slug) => request(`/admin/courses/${slug}/duplicate`, { method: 'POST' }),
  adminImportCourse: (text) => request('/admin/courses/import', { method: 'POST', body: { text } }),
  adminUploadImage: (file) => { const form = new FormData(); form.append('file', file); return request('/admin/images', { method: 'POST', form }) },
  adminInsightCourses: () => request('/admin/insights/courses'),
  adminInsight: (slug) => request(`/admin/insights/${slug}`),
  catalog: () => request('/catalog'),
  legal: () => request('/legal'),
  releaseNotes: () => request('/release-notes'),
  adminUsers: ({ q = '', sort = 'newest', offset = 0, limit = 50 } = {}) => request(`/admin/users?${new URLSearchParams({ q, sort, offset, limit })}`),
  exportData: () => request('/auth/export'),
  importData: (data) => request('/auth/import', { method: 'POST', body: data }),
  lintCode: (lang, code, mode = 'full', context, modules) => request('/playground/lint', { method: 'POST', body: { lang, code, mode, ...(context?.length ? { context } : {}), ...(modules && Object.keys(modules).length ? { modules } : {}) } }),
  deleteAccount: (password) => request('/auth/me', { method: 'DELETE', body: { password, confirm: 'DELETE' } }),
  note: (t, m, s) => request(`${base(t, m)}/sections/${s}/note`),
  saveNote: (t, m, s, body) => request(`${base(t, m)}/sections/${s}/note`, { method: 'PUT', body }),
  lessonFeedback: (t, m, s) => request(`${base(t, m)}/sections/${s}/feedback`),
  saveLessonFeedback: (t, m, s, body) => request(`${base(t, m)}/sections/${s}/feedback`, { method: 'PUT', body }),
  notebook: () => request('/me/notebook'),
  glossary: () => request('/glossary'),
  skipProject: (t, m) => request(`${base(t, m)}/project/skip`, { method: 'POST' }),
  notebookRun: (t, m, body) => request(`${base(t, m)}/project/notebook/run`, { method: 'POST', body }),
  notebookSubmit: (t, m, body) => request(`${base(t, m)}/project/notebook/submit`, { method: 'POST', body }),
  webSubmit: (t, m, body) => request(`${base(t, m)}/project/web/submit`, { method: 'POST', body }),
  playground: (payload) => request('/playground/run', { method: 'POST', body: payload }),
  problemProgress: () => request('/problems/progress'),
  setProblem: (slug, done) => request(`/problems/${encodeURIComponent(slug)}`, { method: 'PUT', body: { done } }),
  // `files`: the Playground's other files ([{name, content}]), written next to the main file
  runPython: (code, stdin = '', files = []) => request('/playground/python', { method: 'POST', body: { code, stdin, files } }),
  tracePython: (code, stdin = '', files = [], setup = '', sampleData = false) => request('/playground/trace', { method: 'POST', body: { code, stdin, files, setup, sample_data: sampleData } }),
  /** The step-through visualizer for python | javascript | typescript | bash (same step format for all). */
  trace: (body) => request('/playground/trace', { method: 'POST', body }),
  traceRedis: (code) => request('/playground/redis/trace', { method: 'POST', body: { code } }),
  runTypeScript: (code, stdin = '', files = []) => request('/playground/typescript', { method: 'POST', body: { code, stdin, files } }),
  runJavaScript: (code, stdin = '', html = null, files = []) => request('/playground/javascript', { method: 'POST', body: { code, stdin, files, ...(html == null ? {} : { html }) } }),
  runMongo: (code) => request('/playground/mongodb', { method: 'POST', body: { code } }),
  traceMongo: (code) => request('/playground/mongodb/trace', { method: 'POST', body: { code } }),
  runRedis: (code) => request('/playground/redis', { method: 'POST', body: { code } }),
  runShell: (code, stdin = '', practice = false, files = []) => request('/playground/shell', { method: 'POST', body: { code, stdin, practice, files } }),
  explainStatus: () => request('/playground/explain'),
  explainError: (lang, files, error) => request('/playground/explain', { method: 'POST', body: { lang, files, error } }),
  formatCode: (lang, code, indent = 4) => request('/playground/format', { method: 'POST', body: { lang, code, indent } }),
  snippets: (lang) => request(`/playground/snippets${lang ? `?lang=${encodeURIComponent(lang)}` : ''}`),
  snippet: (id) => request(`/playground/snippets/${id}`),
  createSnippet: (body) => request('/playground/snippets', { method: 'POST', body }),
  saveSnippet: (id, body) => request(`/playground/snippets/${id}`, { method: 'PUT', body }),
  deleteSnippet: (id) => request(`/playground/snippets/${id}`, { method: 'DELETE' }),
  shellFiles: () => request('/playground/shell/files'),
  gitScenarios: () => request('/playground/git/scenarios'),
  createShare: (body) => request('/playground/shares', { method: 'POST', body }),
  openShare: (id) => request(`/playground/shares/${encodeURIComponent(id)}`),
  deleteShare: (id) => request(`/playground/shares/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  myShares: () => request('/me/shares'),
  gitRun: (body) => request('/playground/git', { method: 'POST', body }),
  runScratchNotebook: (cells, upto) => request('/playground/notebook', { method: 'POST', body: { cells, upto } }),
  notebookDatasets: () => request('/playground/notebook/datasets'),
  kernelRun: (body) => request('/playground/kernel/run', { method: 'POST', body }),
  kernelInterrupt: (nb) => request('/playground/kernel/interrupt', { method: 'POST', body: { nb } }),
  kernelRestart: (nb) => request('/playground/kernel/restart', { method: 'POST', body: { nb } }),
  kernelInspect: (nb, name) => request('/playground/kernel/inspect', { method: 'POST', body: { nb, name } }),
  kernelComplete: (nb, code, pos) => request('/playground/kernel/complete', { method: 'POST', body: { nb, code, pos } }),
  kernelDoc: (nb, code, pos) => request('/playground/kernel/doc', { method: 'POST', body: { nb, code, pos } }),
  kernelInput: (nb, value, cancel = false) => request('/playground/kernel/input', { method: 'POST', body: { nb, value, cancel } }),
  savedNotebooks: () => request('/playground/notebooks'),
  savedNotebook: (id) => request(`/playground/notebooks/${id}`),
  createNotebook: (body) => request('/playground/notebooks', { method: 'POST', body }),
  saveNotebook: (id, body, opts = {}) => request(`/playground/notebooks/${id}`, { method: 'PUT', body, ...opts }),
  duplicateNotebook: (id) => request(`/playground/notebooks/${id}/duplicate`, { method: 'POST' }),
  deleteNotebook: (id) => request(`/playground/notebooks/${id}`, { method: 'DELETE' }),
  runReact: (code, lang = 'jsx', files = []) => request('/playground/react', { method: 'POST', body: { code, lang, files } }),
  dashboard: () => request(`/me/dashboard?tz_offset=${-new Date().getTimezoneOffset()}`),
  insights: () => request(`/me/insights?tz_offset=${-new Date().getTimezoneOffset()}`),
  summary: () => request(`/me/summary?tz_offset=${-new Date().getTimezoneOffset()}`),
  dailyReview: (n = 0) => request(`/me/review?tz_offset=${-new Date().getTimezoneOffset()}&n=${n}`),
  answerReview: (body) => request(`/me/review?tz_offset=${-new Date().getTimezoneOffset()}`, { method: 'POST', body }),
  focusStats: () => request(`/me/focus?tz_offset=${-new Date().getTimezoneOffset()}`),
  logFocus: (body) => request(`/me/focus?tz_offset=${-new Date().getTimezoneOffset()}`, { method: 'POST', body }),
  plans: () => request(`/me/plans?tz_offset=${-new Date().getTimezoneOffset()}`),
  previewPlan: (body) => request(`/me/plans/preview?tz_offset=${-new Date().getTimezoneOffset()}`, { method: 'POST', body }),
  savePlan: (topic, body) => request(`/me/plans/${topic}?tz_offset=${-new Date().getTimezoneOffset()}`, { method: 'PUT', body }),
  deletePlan: (topic) => request(`/me/plans/${topic}`, { method: 'DELETE' }),
  flashcards: () => request(`/me/flashcards?tz_offset=${-new Date().getTimezoneOffset()}`),
  gradeFlashcard: (id, grade) => request(`/me/flashcards/${id}?tz_offset=${-new Date().getTimezoneOffset()}`, { method: 'POST', body: { grade } }),
  search: (q, topic) => request(`/search?${new URLSearchParams({ q, ...(topic ? { topic } : {}) })}`),
}
