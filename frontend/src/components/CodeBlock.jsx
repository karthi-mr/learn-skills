import { useState } from 'react'
import Prism from 'prismjs'
import 'prismjs/components/prism-python'
import 'prismjs/components/prism-bash'
import 'prismjs/components/prism-json'
import 'prismjs/components/prism-yaml'
import 'prismjs/components/prism-docker'
import 'prismjs/components/prism-jsx'
import 'prismjs/components/prism-typescript'
import 'prismjs/components/prism-tsx'
import 'prismjs/components/prism-excel-formula'
import 'prismjs/components/prism-sql'
import { installPrismTypeColors } from '../lib/codeColors'
import { Check, Copy } from 'lucide-react'
import { OpenInPlayground } from '../playground/HandoffBanner'

installPrismTypeColors(Prism)       // int, list, str, string, number, INTEGER… get the built-in type colour

const ALIASES = { sh: 'bash', shell: 'bash', py: 'python', dockerfile: 'docker', yml: 'yaml', js: 'javascript', ts: 'typescript', mjs: 'javascript', html: 'markup', xml: 'markup', excel: 'excel-formula', formula: 'excel-formula', sheets: 'excel-formula', xlsx: 'excel-formula', postgres: 'sql', postgresql: 'sql', psql: 'sql', plpgsql: 'sql', pgsql: 'sql' }

export function highlight(code, lang) {
  const l = ALIASES[lang] || lang
  const grammar = Prism.languages[l]
  if (!grammar) return escapeHtml(code)
  return Prism.highlight(code, grammar, l)
}

function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export default function CodeBlock({ code, lang = 'text', title, compact = false, playground = false }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch { /* clipboard blocked */ }
  }
  return (
    <div className={`codeblock ${compact ? 'compact' : ''}`}>
      <div className="codeblock-head">
        <span className="dots"><i /><i /><i /></span>
        <span className="codeblock-lang">{title || lang}</span>
        {playground && <OpenInPlayground lang={lang} code={code} />}
        <button className="copy-btn" onClick={copy} title="Copy code">
          {copied ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy</>}
        </button>
      </div>
      <pre className={`language-${lang}`}><code dangerouslySetInnerHTML={{ __html: highlight(code, lang) }} /></pre>
    </div>
  )
}
