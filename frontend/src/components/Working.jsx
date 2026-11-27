// "Show the working": a step-by-step solution revealed on request after answering a question.
import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Calculator, ChevronDown } from 'lucide-react'
import Markdown from './Markdown'

export default function Working({ md, emphasise = false }) {
  const [open, setOpen] = useState(false)
  if (!md) return null
  return (
    <div className={`working ${open ? 'open' : ''}`}>
      <button type="button" className={`btn btn-sm ${emphasise ? 'btn-primary' : 'btn-ghost'} working-toggle`} aria-expanded={open}
        onClick={() => setOpen((o) => !o)}>
        <Calculator size={14} /> {open ? 'Hide the working' : 'Show the working'} <ChevronDown size={14} className="working-chev" />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div className="working-body" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
            <Markdown>{md}</Markdown>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
