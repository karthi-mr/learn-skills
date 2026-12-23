import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { CornerDownLeft, Lock, Search, X, Zap } from 'lucide-react'
import { api } from '../api'
import { Highlight, searchTerms } from './Highlight'
import { useFocus } from '../focus'
import { useTheme } from '../theme'

const PAGES = [['/', 'Dashboard'], ['/topics', 'Topics'], ['/planner', 'Study planner'], ['/notebook', 'Notebook (bookmarks & notes)'], ['/playground', 'Playground'], ['/insights', 'Insights'], ['/summary', 'Progress summary'], ['/account', 'Account settings']]
const PLAYGROUNDS = [['python', 'Python'], ['javascript', 'JavaScript'], ['typescript', 'TypeScript'], ['bash', 'Bash'], ['web', 'HTML & CSS'], ['react', 'React'], ['notebook', 'Python notebook'], ['spreadsheet', 'Spreadsheet'], ['postgresql', 'PostgreSQL'], ['redis', 'Redis'], ['mongodb', 'MongoDB'], ['git', 'Git']]
const QUICK = ['continue', 'page:/', 'page:/topics', 'pg:web', 'pg:python', 'focus', 'theme']

export const lessonUrl = (hit, q) =>
  hit.unlocked
    ? `/learn/${hit.topic.slug}/${hit.module.slug}/${hit.section.slug}?q=${encodeURIComponent(q)}`
    : `/learn/${hit.topic.slug}/${hit.module.slug}`

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)

/** Lesson search in the top bar: type to see the best matches, Enter for the full results page. */
export default function SearchBox() {
  const [q, setQ] = useState('')
  const [hits, setHits] = useState([])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [loading, setLoading] = useState(false)
  const inputRef = useRef(null)
  const boxRef = useRef(null)
  const navigate = useNavigate()
  const location = useLocation()
  const listId = useId()
  const focus = useFocus()
  const theme = useTheme()
  const [topics, setTopics] = useState(null)
  const [next, setNext] = useState(null)

  // Command palette: actions you can run from the same box (pages, playground tabs, focus timer, theme, topics)
  const actions = useMemo(() => {
    const list = []
    if (next) list.push({ id: 'continue', label: `Continue: ${next.label}`, hint: 'Your next step', run: () => navigate(next.to) })
    for (const [to, label] of PAGES) list.push({ id: `page:${to}`, label: `Go to ${label}`, hint: 'Page', run: () => navigate(to) })
    for (const [id, label] of PLAYGROUNDS) list.push({ id: `pg:${id}`, label: `Open the ${label} playground`, hint: 'Playground', run: () => navigate(`/playground?lang=${id}`) })
    if (focus) {
      const running = focus.state?.status === 'running'
      list.push({ id: 'focus', label: running ? 'Pause the focus timer' : 'Start a focus session', hint: 'Focus timer', run: () => { if (running) focus.pause(); else { focus.start(); focus.setOpen?.(true) } } })
    }
    list.push({ id: 'editor-settings', label: 'Editor settings (font, size, ligatures, word wrap)', hint: 'Playground', run: () => {
      const onPg = window.location.pathname.startsWith('/playground') || document.querySelector('.side-pg')
      if (!onPg) navigate('/playground')
      setTimeout(() => window.dispatchEvent(new Event('skillforge:editor-settings')), onPg ? 0 : 400)
    } })
    if (theme) {
      const nextTheme = theme.theme === 'dark' ? 'light' : 'dark'
      list.push({ id: 'theme', label: `Switch to the ${nextTheme} theme`, hint: 'Theme', run: () => theme.setTheme(nextTheme) })
      list.push({ id: 'theme-system', label: 'Use the system theme', hint: 'Theme', run: () => theme.setTheme('system') })
    }
    for (const t of topics || []) list.push({ id: `topic:${t.slug}`, label: `Open topic: ${t.title}`, hint: `${t.percent ?? 0}% done`, run: () => navigate(`/learn/${t.slug}`) })
    return list
  }, [next, focus, theme, topics, navigate])

  // load what the palette needs the first time the box opens
  useEffect(() => {
    if (!open || topics) return
    api.topics().then(setTopics).catch(() => setTopics([]))
    api.insights?.().then((r) => {
      const s = r.next_steps?.find((x) => x.kind !== 'deferred_project')
      if (!s) return
      const m = `/learn/${s.topic.slug}/${s.module.slug}`
      const to = s.kind === 'test' ? `${m}/test` : s.kind === 'project' ? `${m}/project` : s.kind === 'quiz' ? `${m}/${s.section.slug}/quiz` : `${m}/${s.section.slug}`
      setNext({ to, label: s.section ? s.section.title : `${s.topic.title} — module ${s.module.index}` })
    }).catch(() => {})
  }, [open, topics])

  // Close and reset when the page changes.
  useEffect(() => { setOpen(false); setActive(-1) }, [location.pathname])

  // Ctrl/⌘ + K focuses the search from anywhere.
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); inputRef.current?.focus(); inputRef.current?.select() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Debounced fetch; ignores responses for queries that are no longer current.
  useEffect(() => {
    const query = q.trim()
    if (searchTerms(query).length === 0) { setHits([]); setLoading(false); return undefined }
    let current = true
    setLoading(true)
    const t = setTimeout(() => {
      api.search(query).then((r) => { if (current) { setHits(r.results.slice(0, 8)); setActive(0) } })
        .catch(() => { if (current) setHits([]) })
        .finally(() => { if (current) setLoading(false) })
    }, 180)
    return () => { current = false; clearTimeout(t) }
  }, [q])

  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => { if (!boxRef.current?.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const terms = searchTerms(q)
  const showAll = () => { if (terms.length) { navigate(`/search?q=${encodeURIComponent(q.trim())}`); setOpen(false); inputRef.current?.blur() } }
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const shownActions = words.length
    ? actions.filter((a) => words.every((w) => a.label.toLowerCase().includes(w) || a.hint.toLowerCase().includes(w))).slice(0, 6)
    : QUICK.map((id) => actions.find((a) => a.id === id)).filter(Boolean)
  const items = [...shownActions.map((a) => ({ kind: 'action', a })), ...(terms.length ? hits.map((h) => ({ kind: 'hit', h })) : [])]
  // the first item is highlighted as you type, so Enter runs what you see
  useEffect(() => { setActive(open ? 0 : -1) }, [q, open])
  const runItem = (it) => {
    if (it.kind === 'action') it.a.run()
    else navigate(lessonUrl(it.h, q.trim()))
    setOpen(false); setQ(''); inputRef.current?.blur()
  }

  const onKeyDown = (e) => {
    if (e.key === 'Escape') { setOpen(false); inputRef.current?.blur(); return }
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, items.length - 1)); return }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, -1)); return }
    if (e.key === 'Enter') {
      e.preventDefault()
      if (active >= 0 && items[active]) runItem(items[active])
      else showAll()
    }
  }

  return (
    <div className="lesson-search" ref={boxRef}>
      <label className="lesson-search-field">
        <Search size={15} />
        <input
          ref={inputRef}
          type="search"
          value={q}
          placeholder="Search lessons…" title="Search lessons, or type a command (Ctrl/⌘ K)"
          aria-label="Search lessons or run a command"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          autoComplete="off"
          onChange={(e) => { setQ(e.target.value); setOpen(true) }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
        />
        {q ? (
          <button type="button" className="ls-clear" onClick={() => { setQ(''); inputRef.current?.focus() }} aria-label="Clear search"><X size={14} /></button>
        ) : <span className="kbd ls-kbd">{isMac ? '⌘K' : 'Ctrl K'}</span>}
      </label>
      {open && (
        <div className="ls-pop card" id={listId} role="listbox" aria-label="Commands and lesson results">
          {shownActions.length > 0 && <div className="ls-group">{words.length ? 'Actions' : 'Quick actions'}</div>}
          {shownActions.map((a, i) => (
            <button key={a.id} type="button" id={`${listId}-${i}`} role="option" aria-selected={i === active}
              className={`ls-hit ls-action ${i === active ? 'on' : ''}`} onMouseEnter={() => setActive(i)} onClick={() => runItem({ kind: 'action', a })}>
              <Zap size={14} className="ls-action-icon" />
              <span className="grow">{a.label}</span>
              <span className="muted small">{a.hint}</span>
              {i === active && <CornerDownLeft size={13} className="muted" />}
            </button>
          ))}
          {terms.length > 0 && <div className="ls-group">Lessons</div>}
          {terms.length > 0 && loading && hits.length === 0 && <div className="ls-empty muted small">Searching…</div>}
          {terms.length > 0 && !loading && hits.length === 0 && <div className="ls-empty muted small">No lessons mention “{q.trim()}”.</div>}
          {terms.length > 0 && hits.map((h, j) => {
            const i = shownActions.length + j
            return (
              <Link
                key={`${h.topic.slug}/${h.module.slug}/${h.section.slug}`}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                className={`ls-hit ${i === active ? 'on' : ''}`}
                to={lessonUrl(h, q.trim())}
                onMouseEnter={() => setActive(i)}
                onClick={() => { setOpen(false); setQ('') }}
              >
                <div className="ls-hit-title">
                  {!h.unlocked && <Lock size={12} aria-label={h.enrolled === false ? 'not enrolled' : 'locked'} />} <Highlight text={h.section.title} terms={terms} />
                </div>
                <div className="ls-hit-where muted small">{h.topic.title} · Module {h.module.index}: {h.module.title}</div>
                {h.paywalled
                  ? <div className="ls-hit-snippet small muted">Part of the full course — unlock it to read this lesson.</div>
                  : <div className="ls-hit-snippet small"><Highlight text={h.snippet} terms={terms} /></div>}
              </Link>
            )
          })}
          {hits.length > 0 && terms.length > 0 && <button type="button" className="ls-all" onClick={showAll}>See all results for “{q.trim()}” ↵</button>}
          <div className="ls-foot muted small"><kbd>↑</kbd> <kbd>↓</kbd> choose · <kbd>Enter</kbd> run · <kbd>Esc</kbd> close</div>
        </div>
      )}
    </div>
  )
}
