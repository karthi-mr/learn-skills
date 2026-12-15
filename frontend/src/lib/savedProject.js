// Where the project editor keeps a learner's work in this browser (ProjectEditor.jsx), and a reader for it.
export const storeKey = (t, m) => `skillforge.projectcode.${t}.${m}`

/** The project's files as last kept in this browser (hints are written from the learner's code). */
export function savedProjectFiles(t, m) {
  try { return JSON.parse(localStorage.getItem(storeKey(t, m)) || 'null') || {} } catch { return {} }
}
