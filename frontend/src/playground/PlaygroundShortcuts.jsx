// The Playground's keyboard cheat sheet (the keyboard icon by the Playground title and in the side panel).
// Every key listed here is wired up in CodeMirrorEditor.jsx, FocusView.jsx or the notebook / spreadsheet.
import { useState } from 'react'
import { Keyboard } from 'lucide-react'
import ShortcutsDialog from '../components/ShortcutsDialog'

const GROUPS = [
  ['Run and view', [
    ['⌘/Ctrl + Enter', 'Run the code (Python, JavaScript, TypeScript, Bash, SQL, React)'],
    ['⌘/Ctrl + Shift + F', 'Focus view on / off — the editor fills the screen, or the side panel'],
    ['Esc', 'Leave focus view (code tabs; in the notebook and spreadsheet use the button)'],
    ['↑ · ↓', 'On the focus view divider: make the output area bigger / smaller'],
  ]],
  ['In any code editor', [
    ['Ctrl + Space', 'Show suggestions'],
    ['Tab · Enter', 'Accept the highlighted suggestion (Tab indents when no list is open)'],
    ['⌘/Ctrl + = · ⌘/Ctrl + − · ⌘/Ctrl + 0', 'Bigger, smaller, reset the font size — in this area only'],
    ['⌘/Ctrl + F', 'Find and replace'],
    ['⌘/Ctrl + D', 'Select the next match of the selection'],
    ['⌘/Ctrl + /', 'Comment / uncomment the line'],
    ['Alt + ↑ · Alt + ↓', 'Move the line up / down'],
    ['Shift + Alt + ↑ · Shift + Alt + ↓', 'Copy the line up / down'],
    ['Tab · Shift + Tab', 'Indent / outdent'],
    ['⌘/Ctrl + Z · ⌘/Ctrl + Shift + Z', 'Undo / redo'],
  ]],
  ['Like VS Code', [
    ['Shift + Alt + F', 'Format document (Python: ruff · Bash: shfmt · JS/TS/HTML/CSS: Prettier)'],
    ['⌘/Ctrl + S', 'Save — to your snippet if one is open (formats first when “Format on save” is on)'],
    ['F8 · Shift + F8', 'Go to the next / previous problem (its card shows the quick fixes)'],
    ['⌘/Ctrl + .', 'Quick fix the problem under the cursor'],
    ['Ctrl + G', 'Go to line (also: click “Ln, Col” in the status bar)'],
    ['⌘/Ctrl + Alt + [ · ⌘/Ctrl + Alt + ]', 'Fold / unfold the block (or click the ▾ arrows in the gutter)'],
    ['Alt + click', 'Add another cursor'],
    ['Shift + Alt + drag', 'Select a column'],
    ['⌘/Ctrl + Alt + ↑ · ⌘/Ctrl + Alt + ↓', 'Add a cursor on the line above / below'],
    ['⌘/Ctrl + Shift + L', 'Select every match of the selection'],
    ['Hover', 'A name’s signature and description · a problem’s message and fixes'],
    ['Type a name', 'Auto-import: picking Counter, Path, readFileSync… (or a name from your other files) adds the import'],
  ]],
  ['Playground files', [
    ['+', 'Add a file (utils.py, helpers.js…) — import it from main'],
    ['Double-click a tab', 'Rename the file'],
  ]],
  ['Python notebook', [
    ['Shift + Enter', 'Run the cell and go to the next one'],
    ['Alt + Enter', 'Run the cell and add one below'],
    ['Esc · Enter', 'Command mode · edit mode'],
    ['H', 'All notebook shortcuts (in command mode)'],
  ]],
  ['Spreadsheet', [
    ['Enter · F2', 'Edit the cell (Esc cancels)'],
    ['⌘/Ctrl + D · ⌘/Ctrl + R', 'Fill down · fill right'],
    ['Alt + =', 'AutoSum'],
    ['⌘/Ctrl + `', 'Show formulas'],
  ]],
]

export default function ShortcutsButton({ compact = true }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className={compact ? 'icon-btn' : 'btn btn-ghost btn-sm'} onClick={() => setOpen(true)}
        title="Keyboard shortcuts" aria-label="Keyboard shortcuts">
        <Keyboard size={15} />{!compact && ' Shortcuts'}
      </button>
      {open && <ShortcutsDialog groups={GROUPS} title="Playground keyboard shortcuts" onClose={() => setOpen(false)}
        note="⌘ on a Mac, Ctrl on Windows and Linux." />}
    </>
  )
}
