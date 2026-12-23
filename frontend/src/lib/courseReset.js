// "Start over" on a course page: is there anything to clear, and the work this browser keeps for the course
// (the server clears the rest: backend/app/course_reset.py).

/** Has the learner done anything in this course that starting over would clear? */
export function hasProgress(topic) {
  return topic.xp > 0 || topic.problems_solved > 0 || !!topic.view_mode || !!topic.placement?.taken || topic.exam?.attempts > 0
    || topic.modules.some((m) => m.project?.skipped || (m.project || m.test)?.attempts > 0 || m.sections.some((s) => s.attempts > 0))
}

/** The keys among `keys` that hold project code, notebook answers, exercises or reading positions of one course. */
export function courseKeys(keys, topic) {
  const starts = [`skillforge.projectcode.${topic}.`, `skillforge.notebook.${topic}.`, `skillforge.weblab.${topic}.`, `skillforge.scroll.${topic}/`]
  if (topic === 'sql-postgres') starts.push('skillforge.sqlChallenge.')          // solved queries; only this course has them
  return keys.filter((k) => starts.some((s) => k.startsWith(s))
    || (/^skillforge\.(lab|challenge|webchallenge)\./.test(k) && k.includes(`/learn/${topic}/`)))
}

export function clearCourseWork(topic) {
  try { for (const k of courseKeys(Object.keys(localStorage), topic)) localStorage.removeItem(k) } catch { /* storage blocked: nothing is kept */ }
}
