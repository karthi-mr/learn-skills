// Study-time maths for the course page's "Time to finish" card (plain JS, so node --test can check it).

export const HOURS = { min: 5, max: 50, step: 1, default: 10 }     // the "study hours per week" slider

/** Clamp a stored or typed value to the slider's range (anything unusable → the default). */
export const clampHours = (value) => {
  const n = Number(value)
  if (!Number.isFinite(n) || value === null || value === '') return HOURS.default
  return Math.min(HOURS.max, Math.max(HOURS.min, Math.round(n)))
}

/** 95 → "1 h 35 min", 600 → "10 h", 45 → "45 min" */
export const fmtDuration = (minutes) => {
  const m = Math.max(0, Math.round(minutes))
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  const rest = m % 60
  return rest ? `${h} h ${rest} min` : `${h} h`
}

/** Calendar time for `minutes` of study at `hoursPerWeek`: days, a readable span and the finish date. */
export function finishAt(minutes, hoursPerWeek, from = new Date()) {
  const days = Math.max(1, Math.ceil((minutes / 60 / clampHours(hoursPerWeek)) * 7))
  const date = new Date(from)
  date.setDate(date.getDate() + days)
  const span = days < 14 ? `${days} day${days === 1 ? '' : 's'}`
    : days < 63 ? `${Math.round(days / 7)} weeks`
      : `${Math.round(days / 30.4)} months`
  return { days, span, date }
}
