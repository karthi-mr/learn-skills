import { useMemo, useState } from 'react'
import { Eye, EyeOff, Plus, RotateCcw, Sigma, Table2, X } from 'lucide-react'
import { Sheet, colName, display, run } from '../lib/formula'
import { OpenInPlayground } from '../playground/HandoffBanner'

// ```sheet-run fences:   [title: …]   rows of cells separated by |   ---   one formula per line
export function parseSheetSource(source) {
  const lines = source.replace(/\n$/, '').split('\n')
  let title = ''
  if (/^title:/i.test(lines[0] || '')) title = lines.shift().replace(/^title:\s*/i, '')
  const split = lines.findIndex((l) => l.trim() === '---')
  const gridLines = split < 0 ? [...lines] : lines.slice(0, split)
  while (gridLines.length && !gridLines[0].trim()) gridLines.shift()            // keep blank rows inside the grid,
  while (gridLines.length && !gridLines[gridLines.length - 1].trim()) gridLines.pop()   // drop them at the edges
  const formulas = split < 0 ? [] : lines.slice(split + 1).map((l) => l.trim()).filter(Boolean)
  const cells = gridLines.map((l) => l.split('|').map((c) => c.trim()))
  const width = Math.max(1, ...cells.map((r) => r.length))
  return { title, cells: cells.map((r) => [...r, ...Array(width - r.length).fill('')]), formulas }
}

function Cell({ raw, value, onChange, showFormulas, isFormula }) {
  const [editing, setEditing] = useState(false)
  const shown = editing || showFormulas ? raw : value
  return (
    <td className={`${isFormula ? 'fx' : ''} ${/^#/.test(value) && isFormula ? 'err' : ''}`}>
      <input
        value={shown}
        onFocus={() => setEditing(true)}
        onBlur={() => setEditing(false)}
        onChange={(e) => onChange(e.target.value)}
        spellCheck={false}
        title={isFormula ? raw : undefined}
        aria-label="cell"
      />
    </td>
  )
}

function Result({ res }) {
  if (res.kind === 'error') {
    return <div className="sr-result err"><strong>{res.text}</strong>{res.hint && <span className="muted small"> — {res.hint}</span>}</div>
  }
  if (res.kind === 'array') {
    return (
      <div className="sr-result arr">
        <span className="muted small">spills {res.size}</span>
        <table className="sr-spill"><tbody>{res.rows.map((row, i) => (
          <tr key={i}>{row.map((c, j) => <td key={j} className={c.error ? 'err' : ''}>{c.text}</td>)}</tr>
        ))}</tbody></table>
      </div>
    )
  }
  return <div className={`sr-result ${res.type}`}><strong>{res.text === '' ? '(empty)' : res.text}</strong></div>
}

export default function SheetRunner({ source }) {
  const initial = useMemo(() => parseSheetSource(source), [source])
  const [cells, setCells] = useState(initial.cells)
  const [formulas, setFormulas] = useState(initial.formulas.length ? initial.formulas : ['=SUM(B2:B3)'])
  const [showFormulas, setShowFormulas] = useState(false)

  const sheet = useMemo(() => new Sheet(cells), [cells])
  const results = useMemo(() => formulas.map((f) => (f.trim() ? run(f, sheet) : null)), [formulas, sheet])
  const width = cells[0]?.length || 1

  const setCell = (r, c, v) => setCells((rows) => rows.map((row, i) => (i === r ? row.map((x, j) => (j === c ? v : x)) : row)))
  const setFormula = (i, v) => setFormulas((fs) => fs.map((f, j) => (j === i ? v : f)))
  const reset = () => { setCells(initial.cells); setFormulas(initial.formulas.length ? initial.formulas : ['=SUM(B2:B3)']) }

  return (
    <div className="sheet-runner">
      <div className="sr-head">
        <span className="sr-title"><Table2 size={15} /> {initial.title || 'Live sheet'} <span className="muted small">— edit any cell or formula; results update instantly</span></span>
        <span className="sr-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowFormulas((s) => !s)}>{showFormulas ? <EyeOff size={14} /> : <Eye size={14} />} {showFormulas ? 'Show values' : 'Show formulas'}</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={reset}><RotateCcw size={14} /> Reset</button>
          <OpenInPlayground tab="spreadsheet" payload={{ rows: [...cells, [], ...formulas.filter((f) => f.trim()).map((f) => [`'${f}`, f])] }} />
        </span>
      </div>
      <div className="sr-grid-wrap">
        <table className="sr-grid">
          <thead><tr><th />{Array.from({ length: width }, (_, j) => <th key={j}>{colName(j)}</th>)}</tr></thead>
          <tbody>{cells.map((row, i) => (
            <tr key={i}>
              <th>{i + 1}</th>
              {row.map((raw, j) => {
                const isFormula = raw.trim().startsWith('=')
                return <Cell key={j} raw={raw} value={display(sheet.cell(i, j))} isFormula={isFormula} showFormulas={showFormulas} onChange={(v) => setCell(i, j, v)} />
              })}
            </tr>
          ))}</tbody>
        </table>
      </div>
      <div className="sr-formulas">
        {formulas.map((f, i) => (
          <div key={i} className="sr-formula">
            <span className="sr-fx"><Sigma size={14} /></span>
            <input value={f} onChange={(e) => setFormula(i, e.target.value)} spellCheck={false} aria-label={`Formula ${i + 1}`} placeholder="=SUM(B2:B5)" />
            {formulas.length > 1 && <button type="button" className="icon-btn" onClick={() => setFormulas((fs) => fs.filter((_, j) => j !== i))} aria-label="Remove formula"><X size={14} /></button>}
            {results[i] && <Result res={results[i]} />}
          </div>
        ))}
        {formulas.length < 8 && (
          <button type="button" className="btn btn-ghost btn-sm sr-add" onClick={() => setFormulas((fs) => [...fs, '='])}><Plus size={14} /> Add a formula</button>
        )}
      </div>
    </div>
  )
}
