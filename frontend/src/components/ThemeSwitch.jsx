import { Monitor, Moon, Sun } from 'lucide-react'
import { useTheme } from '../theme'

const OPTIONS = [
  { value: 'system', icon: Monitor, label: 'System theme' },
  { value: 'light', icon: Sun, label: 'Light theme' },
  { value: 'dark', icon: Moon, label: 'Dark theme' },
]

export default function ThemeSwitch({ className = '' }) {
  const { pref, setTheme } = useTheme()
  return (
    <div className={`theme-switch ${className}`} role="radiogroup" aria-label="Colour theme">
      {OPTIONS.map(({ value, icon: I, label }) => (
        <button key={value} type="button" role="radio" aria-checked={pref === value} title={label} aria-label={label}
          className={pref === value ? 'on' : ''} onClick={() => setTheme(value)}>
          <I size={15} />
        </button>
      ))}
    </div>
  )
}
