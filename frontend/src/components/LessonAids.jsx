// Reading aids for long lessons: an "On this page" list of the lesson's headings that follows your scroll, a
// floating bar with Previous / Next and the time left, J / K to move between lessons, and remembering where you
// stopped reading.
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowRight, ListTree } from 'lucide-react'

const slug = (text) => text.toLowerCase().replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'section'
const isTyping = (el) => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || !!el.closest?.('.cm-editor'))

/** The lesson's h2/h3 headings (ids added where missing) and which one you're reading. */
export function useHeadings(articleRef, key) {
  const [items, setItems] = useState([])
  const [active, setActive] = useState(null)
  useEffect(() => {
    const collect = () => {
      const root = articleRef.current
      if (!root) return
      const used = new Set()
      const found = [...root.querySelectorAll('.lesson-md h2, .lesson-md h3')]
        .filter((h) => { const box = h.closest('.card, .callout, details'); return !box || box === root })   // skip headings inside widgets and callouts
        .map((h) => {
          let id = h.id || slug(h.textContent)
          while (used.has(id) || (document.getElementById(id) && document.getElementById(id) !== h)) id += '-x'
          used.add(id)
          h.id = id
          return { id, text: h.textContent.trim(), level: h.tagName === 'H3' ? 3 : 2 }
        })
      setItems(found)
    }
    const t1 = setTimeout(collect, 50)
    const t2 = setTimeout(collect, 900)            // after lazy widgets render
    return () => { clearTimeout(t1); clearTimeout(t2) }
  }, [articleRef, key])
  useEffect(() => {
    if (!items.length) return undefined
    const onScroll = () => {
      let current = items[0].id
      for (const it of items) {
        const el = document.getElementById(it.id)
        if (el && el.getBoundingClientRect().top < 140) current = it.id
      }
      setActive(current)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [items])
  return { items, active }
}

export function OnThisPage({ items, active }) {
  if (items.length < 2) return null
  const go = (e, id) => {
    e.preventDefault()
    const el = document.getElementById(id)
    if (!el) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top - 96, behavior: reduce ? 'auto' : 'smooth' })
    el.setAttribute('tabindex', '-1')
    el.focus({ preventScroll: true })          // keyboard and screen-reader users continue from the heading
    history.replaceState(null, '', `#${id}`)
  }
  return (
    <nav className="on-this-page" aria-label="On this page">
      <div className="otp-head"><ListTree size={14} /> On this page</div>
      <ol>
        {items.map((it) => (
          <li key={it.id} className={`lvl-${it.level}`}>
            <a href={`#${it.id}`} className={it.id === active ? 'on' : ''} aria-current={it.id === active ? 'location' : undefined} onClick={(e) => go(e, it.id)}>{it.text}</a>
          </li>
        ))}
      </ol>
    </nav>
  )
}

/** Floating bar: Previous · progress & minutes left · Next. Also J (next) / K (previous) from the keyboard. */
export function LessonDock({ read, minutes, prev, next, color }) {
  const navigate = useNavigate()
  const left = Math.max(0, Math.ceil(minutes * (1 - read / 100)))
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target) || document.querySelector('.dlg-overlay')) return
      if (e.key === 'j' && next) { e.preventDefault(); navigate(next) }
      if (e.key === 'k' && prev) { e.preventDefault(); navigate(prev) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [prev, next, navigate])
  return (
    <div className="lesson-dock" role="navigation" aria-label="Lesson">
      {prev ? <Link to={prev} className="dock-btn" title="Previous lesson (K)"><ArrowLeft size={15} /> <span>Previous</span></Link> : <span className="dock-btn disabled" aria-hidden="true"><ArrowLeft size={15} /></span>}
      <div className="dock-progress" title={`${read}% read`}>
        <span className="dock-bar"><span style={{ width: `${read}%`, background: color }} /></span>
        <span className="dock-text">{read >= 98 ? 'Finished reading' : `${read}% · ~${left} min left`}</span>
      </div>
      {next ? <Link to={next} className="dock-btn" title="Next lesson (J)"><span>Next</span> <ArrowRight size={15} /></Link> : <span className="dock-btn disabled" aria-hidden="true"><ArrowRight size={15} /></span>}
    </div>
  )
}

/** Remember how far down a lesson you were, and take you back there next time. */
export function useScrollMemory(key, ready, skip) {
  const restored = useRef('')
  useEffect(() => {
    if (!ready) return undefined
    const storeKey = `skillforge.scroll.${key}`
    const timers = []
    if (restored.current !== key) {
      restored.current = key
      let y = 0
      try { y = Number(localStorage.getItem(storeKey)) || 0 } catch { /* private mode */ }
      if (y > 400 && !skip && !window.location.hash) {
        const jump = () => window.scrollTo({ top: Math.min(y, document.documentElement.scrollHeight - window.innerHeight) })
        timers.push(setTimeout(jump, 120))
        timers.push(setTimeout(() => { if (window.scrollY < 200) jump() }, 900))   // content grew after widgets rendered
      }
    }
    let saveTimer = null
    const onScroll = () => {
      clearTimeout(saveTimer)
      saveTimer = setTimeout(() => { try { localStorage.setItem(storeKey, String(Math.round(window.scrollY))) } catch { /* not remembered */ } }, 400)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => { timers.forEach(clearTimeout); clearTimeout(saveTimer); window.removeEventListener('scroll', onScroll) }
  }, [key, ready, skip])
}
