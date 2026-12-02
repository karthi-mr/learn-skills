// The browser's own "Please fill out this field" bubbles are replaced, app-wide, with an in-app message under the
// field. Forms keep their native rules (required, type="email", minLength, pattern…) — the browser still checks them
// and still blocks the submit — but its popup is cancelled and the message is shown in the app's style instead:
// the first invalid field is focused, gets data-invalid (red outline) and a message below it, and both go away as
// soon as the field becomes valid, loses focus or the page scrolls. A field can supply its own wording with
// data-error="…".
let tip = null
let current = null
let focusedThisRound = false

function clear() {
  if (current) current.removeAttribute('data-invalid')
  current = null
  tip?.remove()
  tip = null
}

function place(el) {
  const r = el.getBoundingClientRect()
  tip.style.left = `${Math.max(8, r.left + window.scrollX)}px`
  tip.style.top = `${r.bottom + window.scrollY + 6}px`
  tip.style.maxWidth = `${Math.max(220, Math.min(420, r.width))}px`
}

function show(el) {
  clear()
  current = el
  el.setAttribute('data-invalid', 'true')
  tip = document.createElement('div')
  tip.className = 'field-tip'
  tip.setAttribute('role', 'alert')
  tip.textContent = el.dataset.error || el.validationMessage || 'Please check this field.'
  document.body.appendChild(tip)
  place(el)
}

export function installFormValidation() {
  if (typeof document === 'undefined' || installFormValidation.done) return
  installFormValidation.done = true
  // `invalid` doesn't bubble, so listen in the capture phase; preventDefault() cancels the browser's bubble.
  document.addEventListener('invalid', (e) => {
    const el = e.target
    if (!(el instanceof HTMLElement) || el.closest('[data-native-validation]')) return
    e.preventDefault()
    if (focusedThisRound) return                       // one message at a time: the first invalid field
    focusedThisRound = true
    setTimeout(() => { focusedThisRound = false }, 0)
    el.focus({ preventScroll: false })
    show(el)
  }, true)
  const recheck = (e) => { if (current && e.target === current && current.validity?.valid) clear() }
  document.addEventListener('input', recheck, true)
  document.addEventListener('change', recheck, true)
  document.addEventListener('focusout', (e) => { if (e.target === current) clear() }, true)
  window.addEventListener('resize', () => { if (current && tip) place(current) })
  window.addEventListener('scroll', () => { if (current && tip) place(current) }, true)
}
