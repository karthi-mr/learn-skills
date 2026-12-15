// Which version's notes this browser has seen, for the "new" dot next to What's new (UserMenu, footer).
import { APP_VERSION } from '../version.js'

const KEY = 'sf-whats-new-seen'

export function whatsNewUnseen() {
  try { return localStorage.getItem(KEY) !== APP_VERSION } catch { return false }
}

export function markWhatsNewSeen() {
  try { localStorage.setItem(KEY, APP_VERSION) } catch { /* private mode: no dot to clear */ }
  window.dispatchEvent(new Event('sf-whats-new-seen'))
}
