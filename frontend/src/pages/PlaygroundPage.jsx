import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import CodeEditor from '../components/CodeEditor'
import { motion } from 'framer-motion'
import { Globe, Atom, CheckCircle2, FileSpreadsheet, FolderTree, GitBranch, ChevronDown, ChevronRight, Code2, Database, FileCode2, Keyboard, Loader2, NotebookPen, Play, RotateCcw, SquareTerminal, Terminal, XCircle } from 'lucide-react'
import { api } from '../api'
import { Page } from '../components/ui'
import SqlPlayground from './SqlPlaygroundPage'
import PracticeFiles from '../playground/PracticeFiles'
import { HandoffBanner, useHandoff } from '../playground/HandoffBanner'
import { putHandoff } from '../playground/handoff'
import ShareControls from '../playground/ShareControls'
import EditorSettingsButton from '../components/EditorSettings'
import ScratchNotebook from '../playground/ScratchNotebook'
import ReactPlayground from '../playground/ReactPlayground'
import SpreadsheetPlayground from '../playground/SpreadsheetPlayground'
import GitPlayground from '../playground/GitPlayground'
import WebPlayground from '../playground/WebPlayground'
import FocusView, { FocusButton, useFocusShortcut } from '../playground/FocusView'
import ShortcutsButton from '../playground/PlaygroundShortcuts'
import { runProblems } from '../lib/problems'

export const LANGS = {
  python: {
    label: 'Python', icon: SquareTerminal, prism: 'python', tab: 4, file: 'main.py',
    note: 'Python 3.12 on the server, in an isolated sandbox · 10 s limit · standard library plus numpy, pandas and more',
    run: (code, stdin) => api.runPython(code, stdin),
    examples: [
      ['Hello & input', `name = input("What's your name? ")\nprint(f"Hello, {name}! 👋")\n\nfor i in range(1, 4):\n    print(i, "×", i, "=", i * i)\n`],
      ['Lists & dicts', `orders = [\n    {"id": 1, "city": "Mumbai", "total": 1199.0},\n    {"id": 2, "city": "London", "total": 93.0},\n    {"id": 3, "city": "Mumbai", "total": 59.99},\n]\n\nby_city = {}\nfor o in orders:\n    by_city[o["city"]] = by_city.get(o["city"], 0) + o["total"]\n\nfor city, total in sorted(by_city.items(), key=lambda kv: -kv[1]):\n    print(f"{city:<8} {total:>9.2f}")\n`],
      ['Classes', `from dataclasses import dataclass\n\n@dataclass\nclass Account:\n    owner: str\n    balance: float = 0.0\n\n    def deposit(self, amount: float) -> None:\n        if amount <= 0:\n            raise ValueError("amount must be positive")\n        self.balance += amount\n\nacc = Account("Asha")\nacc.deposit(50)\nprint(acc)\n`],
      ['pandas', `import pandas as pd\n\ndf = pd.DataFrame({\n    "product": ["Kettle", "Hub", "Kettle", "Lamp"],\n    "qty": [2, 1, 1, 3],\n    "price": [59.99, 45.0, 59.99, 35.0],\n})\ndf["revenue"] = df.qty * df.price\nprint(df.groupby("product")["revenue"].sum().sort_values(ascending=False))\n`],
    ],
  },
  javascript: {
    label: 'JavaScript', icon: Code2, prism: 'javascript', tab: 2, file: 'main.mjs',
    note: 'Node.js on the server, in an isolated sandbox · ES modules and top-level await · 10 s limit',
    run: (code, stdin) => api.runJavaScript(code, stdin),
    examples: [
      ['Hello & arrays', `const scores = [72, 95, 58, 88, 64]\n\nconst passed = scores.filter((s) => s >= 70)\nconst average = scores.reduce((a, b) => a + b, 0) / scores.length\n\nconsole.log('Passed:', passed)\nconsole.log('Average:', average.toFixed(1))\nconsole.log('Sorted:', scores.toSorted((a, b) => b - a))\n`],
      ['Objects & classes', `class Cart {\n  #items = new Map()\n\n  add(name, price, qty = 1) {\n    const item = this.#items.get(name) ?? { price, qty: 0 }\n    item.qty += qty\n    this.#items.set(name, item)\n    return this\n  }\n\n  get total() {\n    return [...this.#items.values()].reduce((sum, i) => sum + i.price * i.qty, 0)\n  }\n}\n\nconst cart = new Cart().add('Kettle', 59.99).add('Lamp', 35, 2)\nconsole.log(\`Total: \${cart.total.toFixed(2)}\`)\n`],
      ['Async / await', `const wait = (ms, value) => new Promise((resolve) => setTimeout(() => resolve(value), ms))\n\nconsole.time('parallel')\nconst [a, b, c] = await Promise.all([wait(300, 'users'), wait(200, 'orders'), wait(100, 'stock')])\nconsole.timeEnd('parallel')\nconsole.log(a, b, c)\n`],
      ['Read input', `import { readFileSync } from 'node:fs'\n\nconst lines = readFileSync(0, 'utf8').trim().split('\\n')\nconst numbers = lines.map(Number)\nconsole.log('Sum of input:', numbers.reduce((a, b) => a + b, 0))\n`],
    ],
    stdinExample: '10\n20\n12',
  },
  typescript: {
    label: 'TypeScript', icon: FileCode2, prism: 'typescript', tab: 2, file: 'main.ts',
    note: 'Type-checked with tsc --strict, then run with Node.js in the sandbox · type errors are shown but the code still runs',
    run: (code, stdin) => api.runTypeScript(code, stdin),
    examples: [
      ['Types & functions', `type Order = { id: number; city: string; total: number }\n\nconst orders: Order[] = [\n  { id: 1, city: 'Mumbai', total: 1199 },\n  { id: 2, city: 'London', total: 93 },\n]\n\nfunction totalFor(city: string, list: Order[]): number {\n  return list.filter((o) => o.city === city).reduce((sum, o) => sum + o.total, 0)\n}\n\nconsole.log(totalFor('Mumbai', orders))\n`],
      ['Catch a type error', `interface User {\n  name: string\n  email?: string\n}\n\nfunction domain(user: User): string {\n  // ❌ email might be undefined — tsc --strict will flag this line\n  return user.email.split('@')[1]\n}\n\nconsole.log(domain({ name: 'Asha', email: 'asha@example.com' }))\n`],
      ['Generics', `function groupBy<T, K extends string>(items: T[], key: (item: T) => K): Record<K, T[]> {\n  const out = {} as Record<K, T[]>\n  for (const item of items) (out[key(item)] ??= []).push(item)\n  return out\n}\n\nconst people = [{ name: 'Asha', team: 'web' }, { name: 'Ben', team: 'data' }, { name: 'Chloé', team: 'web' }]\nconsole.log(groupBy(people, (p) => p.team))\n`],
      ['Discriminated unions', `type Shape =\n  | { kind: 'circle'; radius: number }\n  | { kind: 'rect'; width: number; height: number }\n\nfunction area(s: Shape): number {\n  switch (s.kind) {\n    case 'circle': return Math.PI * s.radius ** 2\n    case 'rect': return s.width * s.height\n  }\n}\n\nconsole.log(area({ kind: 'circle', radius: 2 }).toFixed(2), area({ kind: 'rect', width: 3, height: 4 }))\n`],
    ],
  },
  web: { label: 'HTML & CSS', icon: Globe },
  react: { label: 'React', icon: Atom },
  notebook: { label: 'Python notebook', icon: NotebookPen },
  spreadsheet: { label: 'Spreadsheet', icon: FileSpreadsheet },
  git: { label: 'Git', icon: GitBranch },
  bash: {
    label: 'Bash', icon: Terminal, prism: 'bash', tab: 2, file: 'script.sh', files: true,
    note: 'GNU bash with coreutils, grep, sed, awk, find, jq and friends, in an isolated sandbox · no network · 10 s limit',
    run: (code, stdin) => api.runShell(code, stdin, true),
    examples: [
      ['Look around', `pwd\nls -la\necho\necho "Every file, with its line count:"\nfind . -type f | sort | xargs wc -l\n`],
      ['grep & pipes', `# The first few errors\ngrep ERROR logs/app.log | head -n 5\n\necho\necho "Errors per service:"\ngrep ERROR logs/app.log | awk '{print $4}' | sort | uniq -c | sort -rn\n\necho\necho "Warnings and errors per hour:"\ngrep -E 'WARN|ERROR' logs/app.log | cut -c12-13 | sort | uniq -c\n`],
      ['Access-log report', `log=logs/access.log\n\necho "Requests: $(wc -l < "$log" | tr -d ' ')"\necho\necho "Status codes:"\nawk '{print $9}' "$log" | sort | uniq -c | sort -rn\n\necho\necho "Top 3 IP addresses:"\nawk '{print $1}' "$log" | sort | uniq -c | sort -rn | head -n 3\n\necho\necho "Paths that failed (4xx/5xx):"\nawk '$9 >= 400 {print $9, $7}' "$log" | sort | uniq -c | sort -rn\n`],
      ['CSV with awk', `# Revenue per city from data/sales.csv (qty × unit_price × (1 − discount))\nawk -F, 'NR > 1 { rev[$3] += $6 * $7 * (1 - $8) }\n  END { for (c in rev) printf "%-8s %9.2f\\n", c, rev[c] }' data/sales.csv | sort -k2 -rn\n\necho\necho "Orders per category:"\ntail -n +2 data/sales.csv | cut -d, -f5 | sort | uniq -c\n`],
      ['Loops & functions', `#!/usr/bin/env bash\nset -euo pipefail\n\n# A function with a local variable and a return value via echo\ncount_lines() {\n  local file=$1\n  wc -l < "$file" | tr -d ' '\n}\n\nfor f in logs/*.log notes/*; do\n  n=$(count_lines "$f")\n  if (( n > 100 )); then size="big"; else size="small"; fi\n  printf "%-20s %5s lines  (%s)\\n" "$f" "$n" "$size"\ndone\n`],
      ['sed, find & jq', `# Edit a copy of the config in place (the next run starts fresh again)\nsed -i 's/debug = false/debug = true/; s/port = 8080/port = 9000/' project/config.ini\ngrep -E 'debug|port' project/config.ini\n\necho\necho "TODOs left in the project:"\ngrep -rn TODO project notes\n\necho\necho "Busy servers (CPU > 70%):"\njq -r '.[] | select(.cpu > 70) | "\\(.name)\\t\\(.cpu)%"' data/servers.json\n\necho\necho "Python files and their sizes:"\nfind . -name '*.py' -exec wc -c {} +\n`],
      ['Run a script', `cat scripts/backup.sh\necho "-----"\n./scripts/backup.sh\nls -R backup\n`],
    ],
  },
  postgresql: { label: 'PostgreSQL', icon: Database },
}

const key = (lang) => `skillforge.playground.${lang}`
const load = (lang) => { try { return JSON.parse(localStorage.getItem(key(lang))) } catch { return null } }
const save = (lang, value) => { try { localStorage.setItem(key(lang), JSON.stringify(value)) } catch { /* not remembered */ } }

function CodePlayground({ lang, onShareData }) {
  const cfg = LANGS[lang]
  const { handoff, backup, close } = useHandoff(lang, load(lang))
  const saved = handoff ? { code: handoff.payload.code, stdin: handoff.payload.stdin || '' } : load(lang)
  const [code, setCode] = useState(saved?.code ?? cfg.examples[0][1])
  const [stdin, setStdin] = useState(saved?.stdin ?? '')
  const [showInput, setShowInput] = useState(Boolean(saved?.stdin))
  const [out, setOut] = useState(null)
  const [running, setRunning] = useState(false)
  const [focus, setFocus] = useState(false)
  const anchor = useRef(null)
  const [showFiles, setShowFiles] = useState(true)
  useFocusShortcut(anchor, focus, () => setFocus((f) => !f))

  useEffect(() => { save(lang, { code, stdin }) }, [lang, code, stdin])
  useEffect(() => { onShareData?.(() => ({ code, stdin })) })

  const run = async () => {
    setRunning(true)
    try {
      setOut(await cfg.run(code, stdin))
    } catch (e) {
      setOut({ stdout: '', stderr: e.message, exit_code: -1, duration_ms: 0 })
    } finally {
      setRunning(false)
    }
  }
  const loadExample = (src) => {
    setCode(src); setOut(null)
    if (src.includes('input(') || src.includes('readFileSync(0')) {
      setShowInput(true)
      if (!stdin) setStdin(cfg.stdinExample || 'Asha')
    }
  }

  const ok = out && out.exit_code === 0
  const typeErrors = out?.type_errors || []
  const problems = useMemo(() => runProblems(lang, out), [lang, out])
  const canRestore = backup?.code != null && backup.code !== handoff?.payload.code
  const reset = () => { setCode(cfg.examples[0][1]); setStdin(''); setOut(null) }
  const stdinPlaceholder = lang === 'python' ? 'Text your program reads with input(), one value per line' : lang === 'bash' ? 'Text your script reads with read or cat' : 'Text your program reads from standard input'
  const status = (
    <>
      {running && <span className="muted small">Running in the sandbox…</span>}
      {!running && out && (
        <span className={`status ${ok ? 's-good' : 's-bad'}`}>{ok ? '✓ finished' : `✗ exit code ${out.exit_code}`} · {out.duration_ms} ms</span>
      )}
      {!running && out && lang === 'typescript' && (
        <span className={`status ${typeErrors.length ? 's-bad' : 's-good'}`}>{typeErrors.length ? `${typeErrors.length} type error${typeErrors.length === 1 ? '' : 's'}` : 'tsc --strict ✓'}</span>
      )}
    </>
  )
  const output = out && (
    <>
      {lang === 'typescript' && typeErrors.length > 0 && (
        <div className="ts-check bad">
          <div className="ts-check-head"><XCircle size={15} /> Type checker found {typeErrors.length} error{typeErrors.length === 1 ? '' : 's'} <span className="muted small">(the code still ran — types are erased at runtime)</span></div>
          {typeErrors.map((e, i) => <div key={i} className="ts-error"><code>line {e.line}:{e.col}</code> <code className="ts-code">{e.code}</code> <span>{e.message}</span></div>)}
        </div>
      )}
      {lang === 'typescript' && typeErrors.length === 0 && <div className="ts-check ok"><div className="ts-check-head"><CheckCircle2 size={15} /> Type check passed (tsc --strict)</div></div>}
      {out.stdout && <pre className="out">{out.stdout}</pre>}
      {out.stderr && <pre className="err">{out.stderr}</pre>}
      {!out.stdout && !out.stderr && <pre className="out muted">(no output — try {lang === 'python' ? 'print()' : lang === 'bash' ? 'echo' : 'console.log()'})</pre>}
    </>
  )
  const runButton = <button className="btn btn-run" onClick={run} disabled={running}>{running ? <Loader2 size={16} className="spin" /> : <Play size={16} />} Run</button>

  if (focus) {
    return (
      <div className="pg-lang" ref={anchor}>
        <div className="pgf-placeholder card">
          <span className="muted">Focus view is on.</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFocus(false)}>Leave focus view</button>
        </div>
        <FocusView anchor={anchor} onClose={() => setFocus(false)} label={`${cfg.label} focus view`}
          head={(
            <>
              <span className="pg-badge"><cfg.icon size={14} /> {cfg.file}</span>
              {runButton}
              <span className="pgf-status">{status}</span>
              <span className="grow" />
              <span className="muted small pgf-hint">⌘/Ctrl + Enter runs · Esc leaves</span>
              {cfg.files && (
                <button type="button" className={`btn btn-ghost btn-xs ${showFiles ? 'on' : ''}`} onClick={() => setShowFiles((v) => !v)} aria-pressed={showFiles}
                  title="Show the practice files next to the editor"><FolderTree size={13} /> Files</button>
              )}
              <button type="button" className={`btn btn-ghost btn-xs ${showInput ? 'on' : ''}`} onClick={() => setShowInput((v) => !v)} aria-pressed={showInput}
                title="Show the program input (stdin) next to the output"><Keyboard size={13} /> Input{stdin ? ` · ${stdin.split('\n').length}` : ''}</button>
              <button className="icon-btn" onClick={reset} title="Reset to the first example" aria-label="Reset to the first example"><RotateCcw size={15} /></button>
              <EditorSettingsButton compact />
              <FocusButton on onToggle={() => setFocus(false)} />
            </>
          )}
          editor={<CodeEditor value={code} onChange={setCode} lang={lang === 'bash' ? 'bash' : lang} tabSize={cfg.tab} onRun={run} minHeight={120} label={`${cfg.label} code`} problems={problems} />}
          aside={cfg.files && showFiles ? <PracticeFiles onInsert={(cmd) => setCode((c) => `${c.replace(/\s*$/, '')}${c.trim() ? '\n' : ''}${cmd}\n`)} /> : null}
          dock={(
            <>
              <section className="pgf-pane pgf-out" aria-label="Output">
                <div className="pgf-label"><Terminal size={13} /> Output</div>
                <div className="pgf-scroll pyrun-out">
                  {output || <p className="muted small pgf-empty">{running ? 'Running…' : 'Run your code (⌘/Ctrl + Enter) to see the output here.'}</p>}
                </div>
              </section>
              {showInput && (
                <section className="pgf-pane pgf-in" aria-label="Program input">
                  <div className="pgf-label"><Keyboard size={13} /> Input (stdin)</div>
                  <textarea className="pg-stdin" value={stdin} onChange={(e) => setStdin(e.target.value)} spellCheck={false} placeholder={stdinPlaceholder} />
                </section>
              )}
            </>
          )} />
      </div>
    )
  }

  return (
    <div className="pg-lang" ref={anchor}>
      <HandoffBanner info={handoff} onClose={close} onRestore={canRestore ? () => { setCode(backup.code); setStdin(backup.stdin || ''); setOut(null) } : null} />
      <p className="muted small pg-note">{cfg.note}</p>
      <div className="pg-examples">
        <span className="muted small">Examples:</span>
        {cfg.examples.map(([label, src]) => <button key={label} type="button" className="chip-btn" onClick={() => loadExample(src)}>{label}</button>)}
      </div>
      {cfg.files && <PracticeFiles onInsert={(cmd) => setCode((c) => `${c.replace(/\s*$/, '')}${c.trim() ? '\n' : ''}${cmd}\n`)} />}
      <div className="playground pyrun pg-big">
        <div className="pg-head">
          <span className="pg-badge"><cfg.icon size={14} /> {cfg.file}</span>
          <span className="muted small">⌘/Ctrl + Enter to run · your code is saved in this browser</span>
          <button className="icon-btn" onClick={reset} title="Reset to the first example" aria-label="Reset to the first example"><RotateCcw size={16} /></button>
          <EditorSettingsButton compact />
          <FocusButton on={false} onToggle={() => setFocus(true)} />
        </div>
        <div className="pg-editor">
          <CodeEditor value={code} onChange={setCode} lang={lang === 'bash' ? 'bash' : lang} tabSize={cfg.tab} onRun={run} minHeight={260} label={`${cfg.label} code`} problems={problems} />
        </div>
        <button type="button" className="pg-stdin-toggle link-btn small" onClick={() => setShowInput((s) => !s)} aria-expanded={showInput}>
          {showInput ? <ChevronDown size={14} /> : <ChevronRight size={14} />} <Keyboard size={14} /> Program input (stdin){stdin ? ` · ${stdin.split('\n').length} line${stdin.split('\n').length === 1 ? '' : 's'}` : ''}
        </button>
        {showInput && (
          <textarea className="pg-stdin" value={stdin} onChange={(e) => setStdin(e.target.value)} rows={3} spellCheck={false} placeholder={stdinPlaceholder} />
        )}
        <div className="pyrun-bar">
          {runButton}
          {status}
        </div>
        {out && (
          <motion.div className="pyrun-out" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
            {output}
          </motion.div>
        )}
      </div>
    </div>
  )
}

export default function PlaygroundPage() {
  const [params, setParams] = useSearchParams()
  const shareId = params.get('share')
  const [opening, setOpening] = useState(null)        // null | 'loading' | error message
  const shareData = useRef(null)
  const lang = LANGS[params.get('lang')] ? params.get('lang') : 'python'

  // /playground?share=<id>: fetch the shared copy, hand it to its tab, then show that tab
  useEffect(() => {
    if (!shareId) return
    setOpening('loading')
    api.openShare(shareId)
      .then((s) => { putHandoff(s.kind, s.payload, { kind: 'share', title: s.title, author: s.mine ? null : s.author }); setOpening(null); setParams({ lang: s.kind }, { replace: true }) })
      .catch((e) => setOpening(e.message))
  }, [shareId]) // eslint-disable-line react-hooks/exhaustive-deps

  const register = (fn) => { shareData.current = fn }
  if (shareId) {
    return (
      <Page className="playground-page">
        <h1 className="page-title">Playground</h1>
        {opening === 'loading' || opening === null
          ? <p className="muted"><Loader2 size={14} className="spin" /> Opening the shared playground…</p>
          : <div className="form-error">{opening} <button type="button" className="link-btn" onClick={() => setParams({ lang: 'python' }, { replace: true })}>Go to the Playground</button></div>}
      </Page>
    )
  }
  return (
    <Page className="playground-page">
      <p className="eyebrow"><SquareTerminal size={14} /> Write code, press Run</p>
      <div className="pg-title-row">
        <h1 className="page-title">Playground</h1>
        <EditorSettingsButton listen />
        <ShortcutsButton />
        <ShareControls kind={lang} getPayload={() => shareData.current?.()} />
      </div>
      <PlaygroundTabs lang={lang} onLang={(id) => setParams({ lang: id }, { replace: true })} register={register} />
    </Page>
  )
}

// The tab strip and the selected tab — used by this page and by the panel docked beside lessons.
// Tabs grouped by what they're for; ← → (and Home/End) move between tabs like any tab list.
const TAB_GROUPS = [
  ['Code', ['python', 'javascript', 'typescript', 'bash']],
  ['Web', ['web', 'react']],
  ['Data', ['notebook', 'spreadsheet', 'postgresql']],
  ['Tools', ['git']],
]
const TAB_ORDER = TAB_GROUPS.flatMap(([, ids]) => ids).filter((id) => LANGS[id])

/** A compact playground picker (the side panel): the current playground's icon and name on a button, with a real
 * <select> laid over it — native keyboard and screen-reader support, grouped like the tabs. */
export function PlaygroundPicker({ lang, onLang }) {
  const cur = LANGS[lang]
  return (
    <div className="pg-picker">
      <span className="pg-picker-face" aria-hidden="true">
        <cur.icon size={15} /> <span className="pg-picker-label">{cur.label}</span>
        <span className="pg-picker-group muted">{TAB_GROUPS.find(([, ids]) => ids.includes(lang))?.[0]}</span>
        <ChevronDown size={15} className="pg-picker-chev" />
      </span>
      <select value={lang} onChange={(e) => onLang(e.target.value)} aria-label="Playground" title="Choose a playground">
        {TAB_GROUPS.map(([group, ids]) => (
          <optgroup key={group} label={group}>
            {ids.filter((id) => LANGS[id]).map((id) => <option key={id} value={id}>{LANGS[id].label}</option>)}
          </optgroup>
        ))}
      </select>
    </div>
  )
}

export function PlaygroundTabs({ lang, onLang, register, reload = 0, compact = false }) {
  const onKey = (e) => {
    const i = TAB_ORDER.indexOf(lang)
    const to = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? TAB_ORDER.length - 1 : null
    if (to == null) return
    e.preventDefault()
    const next = TAB_ORDER[(to + TAB_ORDER.length) % TAB_ORDER.length]
    onLang(next)
    setTimeout(() => document.getElementById(`pg-tab-${next}`)?.focus(), 0)
  }
  if (compact) {
    return (
      <>
        <PlaygroundPicker lang={lang} onLang={onLang} />
        <PlaygroundTab key={`${lang}-${reload}`} lang={lang} register={register} />
      </>
    )
  }
  return (
    <>
      <div className="pg-tabs grouped" role="tablist" aria-label="Playground" onKeyDown={onKey}>
        {TAB_GROUPS.map(([group, ids]) => (
          <div key={group} className="pg-tab-group" role="presentation">
            <span className="pg-tab-group-label" aria-hidden="true">{group}</span>
            <div className="pg-tab-group-tabs" role="presentation">
              {ids.filter((id) => LANGS[id]).map((id) => {
                const l = LANGS[id]
                return (
                  <button key={id} id={`pg-tab-${id}`} type="button" role="tab" aria-selected={lang === id} tabIndex={lang === id ? 0 : -1}
                    className={`pg-tab ${lang === id ? 'on' : ''}`} onClick={() => onLang(id)}>
                    <l.icon size={15} /> {l.label}
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </div>
      <PlaygroundTab key={`${lang}-${reload}`} lang={lang} register={register} />
    </>
  )
}

function PlaygroundTab({ lang, register }) {
  if (lang === 'postgresql') return <SqlPlayground onShareData={register} />
  if (lang === 'notebook') return <ScratchNotebook onShareData={register} />
  if (lang === 'react') return <ReactPlayground onShareData={register} />
  if (lang === 'spreadsheet') return <SpreadsheetPlayground onShareData={register} />
  if (lang === 'git') return <GitPlayground onShareData={register} />
  if (lang === 'web') return <WebPlayground onShareData={register} />
  return <CodePlayground lang={lang} onShareData={register} />
}
