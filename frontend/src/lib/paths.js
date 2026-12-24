// Learning paths: suggested orders through the topics for a goal ("Web developer: HTML & CSS → TypeScript → React…").
// Shown in the dashboard's getting-started card and on the Topics page, which marks where you are on each path.
// The chosen path is remembered in this browser.

export const PATHS = [
  { id: 'web', title: 'Web developer', blurb: 'Build and ship interactive websites', topics: ['html-css', 'javascript', 'typescript', 'react', 'git-cicd'] },
  { id: 'backend', title: 'Backend developer', blurb: 'APIs, databases and deployment', topics: ['python', 'sql-postgres', 'fastapi', 'docker-kubernetes', 'system-design'] },
  { id: 'python-web', title: 'Python web developer', blurb: 'Websites with Flask and Django', topics: ['python', 'sql-postgres', 'flask', 'django', 'redis', 'celery', 'mongodb'] },
  { id: 'data', title: 'Data analyst', blurb: 'Clean, analyse and chart data', topics: ['python', 'spreadsheets', 'numpy-pandas', 'matplotlib-seaborn', 'statistics', 'sql-postgres'] },
  { id: 'ai', title: 'AI / ML engineer', blurb: 'The maths, the data and LLM apps', topics: ['python', 'math-ai-dsa', 'numpy-pandas', 'machine-learning', 'ai-llm-engineering'] },
  { id: 'interviews', title: 'Coding interviews', blurb: 'Algorithms and system design rounds', topics: ['python', 'javascript', 'dsa', 'system-design'] },
  { id: 'devops', title: 'Cloud & DevOps', blurb: 'Linux, pipelines, containers and AWS', topics: ['linux', 'git-cicd', 'docker-kubernetes', 'networking-security', 'aws-cloud'] },
]

const KEY = 'skillforge.path'
export const chosenPath = () => { try { return localStorage.getItem(KEY) } catch { return null } }
export const choosePath = (id) => { try { if (id) localStorage.setItem(KEY, id); else localStorage.removeItem(KEY) } catch { /* not remembered */ } }

/**
 * A path with each step's topic (from the topics list) and where you are:
 * { ...path, steps: [{ slug, topic, done, current }], done, total, next } — `next` is the first unfinished step.
 * Steps whose topic isn't in the list (not installed here) are left out.
 */
export function pathProgress(path, topics) {
  const bySlug = Object.fromEntries((topics || []).map((t) => [t.slug, t]))
  const steps = path.topics.filter((s) => bySlug[s]).map((slug) => ({ slug, topic: bySlug[slug], done: !!bySlug[slug].completed }))
  const next = steps.find((s) => !s.done) || null
  for (const s of steps) s.current = s === next
  return { ...path, steps, done: steps.filter((s) => s.done).length, total: steps.length, next }
}
