// Enrolling, from any page: a course that's open to you (free, bought, or on a pass) is joined straight away; a paid
// one opens the payment dialog with its amount first, where module 1 can still be tried free.
import { useState } from 'react'
import { api } from '../api'
import UnlockDialog from './UnlockDialog'

/** { enroll, busy, error, dialog }: call `enroll()`, render `dialog`. `onDone` runs once the learner is enrolled. */
export function useEnroll(topic, onDone) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [asking, setAsking] = useState(false)
  const [bought, setBought] = useState(false)

  const join = async () => {
    await api.enroll(topic)
    window.dispatchEvent(new Event('skillforge:progress'))
    await onDone()
  }
  const run = async (fn) => {
    setBusy(true); setError('')
    try { await fn() } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  const enroll = () => run(async () => {
    const access = await api.courseAccess(topic)
    if (access.unlocked) await join()
    else { setBought(false); setAsking(true) }
  })
  const dialog = asking && (
    <UnlockDialog topic={topic} enrolling onUnlocked={() => setBought(true)}
      onClose={() => { setAsking(false); if (bought) run(join) }}
      onPreview={() => { setAsking(false); run(join) }} />
  )
  return { enroll, busy, error, dialog }
}
