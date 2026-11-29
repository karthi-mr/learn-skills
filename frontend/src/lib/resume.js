// "Pick up where you stopped" on the dashboard: the last lesson you had open (it reopens at the same scroll
// position — useScrollMemory remembers that) and the last Playground tab you used. Kept in this browser.
const LESSON = 'skillforge.resume.lesson'
const PLAYGROUND = 'skillforge.resume.playground'

const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify({ ...value, at: Date.now() })) } catch { /* not remembered */ } }
const read = (key) => { try { return JSON.parse(localStorage.getItem(key) || 'null') } catch { return null } }

/** lesson: { path, title, topicTitle, moduleTitle } */
export const rememberLesson = (lesson) => write(LESSON, lesson)
/** tab: { lang, label } */
export const rememberPlayground = (tab) => write(PLAYGROUND, tab)

/** { lesson, playground } — each null when there's nothing to resume (or it's more than 60 days old). */
export function readResume(now = Date.now()) {
  const fresh = (v) => (v && v.at && now - v.at < 60 * 24 * 3600 * 1000 ? v : null)
  const lesson = fresh(read(LESSON))
  const playground = fresh(read(PLAYGROUND))
  return {
    lesson: lesson && typeof lesson.path === 'string' && lesson.path.startsWith('/learn/') ? lesson : null,
    playground: playground && typeof playground.lang === 'string' && /^[a-z]+$/.test(playground.lang) ? playground : null,
  }
}

/** "just now", "5 min ago", "3 h ago", "yesterday", "4 days ago" */
export function ago(at, now = Date.now()) {
  const m = Math.round((now - at) / 60000)
  if (m < 2) return 'just now'
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} h ago`
  const d = Math.round(h / 24)
  return d === 1 ? 'yesterday' : `${d} days ago`
}
