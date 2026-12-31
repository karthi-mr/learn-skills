// ```sheet-challenge lesson widget: write one formula; it's checked on the data shown and on hidden variations
// (see src/playground/sheetChallenge.js). Your formula and whether you solved it are kept in this browser.
import { useEffect, useMemo, useState } from 'react'
import { useLocation } from 'react-router'
import { CheckCircle2, Eye, Lightbulb, Target, XCircle } from 'lucide-react'
import { GridSheet, colName, display } from '../../lib/formula'
import { cellPos, gradeChallenge, gridFor, parseChallenge, preview } from '../../playground/sheetChallenge'
import Markdown from '../Markdown'
import { OpenInPlayground } from '../../playground/HandoffBanner'

export default function SheetChallenge({ source }) {
  const ch = useMemo(() => parseChallenge(source), [source])
  const { pathname } = useLocation()
  const key = `skillforge.challenge.${pathname}.${ch.title}`
  const saved = useMemo(() => { try { return JSON.parse(localStorage.getItem(key) || 'null') } catch { return null } }, [key])
  const [formula, setFormula] = useState(saved?.formula || '=')
  const [result, setResult] = useState(null)
  const [solved, setSolved] = useState(!!saved?.solved)
  const [tries, setTries] = useState(0)
  const [showHint, setShowHint] = useState(false)
  const [showSolution, setShowSolution] = useState(false)
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify({ formula, solved })) } catch { /* not remembered */ } }, [key, formula, solved])

  const target = cellPos(ch.cell)
  const sheet = useMemo(() => new GridSheet(gridFor(ch)).computeAll(), [ch])
  // Nothing typed yet (only the =) isn't a mistake: the cell shows ? instead of an error.
  const live = useMemo(() => { if (!formula.trim().replace(/^=/, '').trim()) return null; try { return preview(ch, formula) } catch { return null } }, [ch, formula])
  const rows = sheet.raw.length
  const cols = sheet.raw[0]?.length || 1

  const check = () => {
    const r = gradeChallenge(ch, formula)
    setResult(r)
    setTries((t) => t + 1)
    if (r.ok) setSolved(true)
  }
  const liveText = !live ? '' : live.kind === 'array' ? `${live.rows[0]?.[0]?.text ?? ''} …` : live.text

  return (
    <div className={`card sheet-challenge ${solved ? 'done' : ''}`}>
      <div className="sc-head">
        <span className="sc-badge"><Target size={14} /> Spreadsheet challenge</span>
        <strong className="grow">{ch.title}</strong>
        {solved && <span className="sc-solved"><CheckCircle2 size={14} /> Solved</span>}
        <OpenInPlayground tab="spreadsheet" payload={{ rows: gridFor(ch).map((r, i) => (i === target.r ? r.map((v, j) => (j === target.c ? formula : v)) : r)) }} label="Open in Playground" />
      </div>
      <div className="sc-task"><Markdown className="inline-md">{ch.task}</Markdown></div>

      <div className="sc-grid-wrap">
        <table className="sc-grid">
          <thead><tr><th />{Array.from({ length: cols }, (_, c) => <th key={c}>{colName(c)}</th>)}</tr></thead>
          <tbody>
            {Array.from({ length: rows }, (_, r) => (
              <tr key={r}>
                <th>{r + 1}</th>
                {Array.from({ length: cols }, (_, c) => {
                  const isTarget = r === target.r && c === target.c
                  const v = sheet.cell(r, c)
                  return (
                    <td key={c} className={`${isTarget ? 'target' : ''} ${typeof v === 'number' ? 'num' : ''} ${isTarget && live?.kind === 'error' ? 'err' : ''}`}>
                      {isTarget ? (liveText || <span className="muted">?</span>) : display(v)}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="sc-bar">
        <span className="sc-cell">{ch.cell}</span>
        <span className="sc-fx">fx</span>
        <input value={formula} onChange={(e) => { setFormula(e.target.value); setResult(null) }} onKeyDown={(e) => { if (e.key === 'Enter') check() }}
          spellCheck={false} autoComplete="off" aria-label={`Formula for ${ch.cell}`} placeholder="=…" />
        <button type="button" className="btn btn-primary btn-sm" onClick={check}>Check</button>
      </div>
      {live?.kind === 'array' && <div className="muted small sc-spill">Spills {live.rows.length}×{live.rows[0]?.length}: {live.rows.slice(0, 4).map((r) => r.map((c) => c.text).join(' · ')).join('  |  ')}{live.rows.length > 4 ? ' …' : ''}</div>}
      {live?.kind === 'error' && live.hint && <div className="sc-error small">{live.text} — {live.hint}</div>}

      {result && (
        <ul className="sc-results">
          {result.results.map((r, i) => (
            <li key={i} className={r.ok ? 'ok' : 'bad'}>
              {r.ok ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
              <span className="grow">{r.label}</span>
              {!r.ok && <span className="sc-diff">expected <code>{r.expected.replace(/\n/g, ' | ')}</code>, got <code>{r.got.replace(/\n/g, ' | ') || '(empty)'}</code></span>}
            </li>
          ))}
        </ul>
      )}
      {result?.ok && <div className="sc-done">🎉 Correct — it works on the data shown and on {result.results.length - 1} hidden variation{result.results.length === 2 ? '' : 's'}.</div>}
      <div className="sc-help">
        {ch.hint && <button type="button" className="btn btn-ghost btn-xs" onClick={() => setShowHint((v) => !v)}><Lightbulb size={13} /> Hint</button>}
        {(tries > 0 || solved) && <button type="button" className="btn btn-ghost btn-xs" onClick={() => setShowSolution((v) => !v)}><Eye size={13} /> {showSolution ? 'Hide' : 'Show'} a solution</button>}
        <span className="muted small">Checked on the data shown and on hidden variations — a typed-in answer won't pass.</span>
      </div>
      {showHint && <p className="sc-hint small"><Lightbulb size={13} /> {ch.hint}</p>}
      {showSolution && <p className="sc-solution small">One solution: <code>{ch.solution}</code> <button type="button" className="link-btn small" onClick={() => setFormula(ch.solution)}>use it</button></p>}
    </div>
  )
}
