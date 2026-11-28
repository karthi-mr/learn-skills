// Lays out a commit history (newest first, topological order — as `git log --all --topo-order` prints it) into lanes
// for the Git playground's diagram, the way `git log --graph` and GUI clients do:
// a commit sits in the lane that was waiting for it; its first parent continues that lane, other parents (merges)
// open or join lanes; lanes that converge on the same commit close.

export function layoutGraph(commits) {
  const row = new Map(commits.map((c, i) => [c.hash, i]))
  const lanes = []                         // lanes[k] = hash of the commit this lane is waiting for (or null)
  const placed = []
  const free = () => { const k = lanes.indexOf(null); if (k >= 0) return k; lanes.push(null); return lanes.length - 1 }
  for (const c of commits) {
    let lane = lanes.indexOf(c.hash)
    if (lane < 0) lane = free()
    for (let k = 0; k < lanes.length; k++) if (k !== lane && lanes[k] === c.hash) lanes[k] = null   // branches meeting here
    const [first, ...others] = c.parents
    lanes[lane] = first && row.has(first) ? first : null
    for (const p of others) {
      if (!row.has(p) || lanes.includes(p)) continue
      lanes[free()] = p
    }
    placed.push({ commit: c, lane })
  }
  const laneOf = new Map(placed.map((p) => [p.commit.hash, p.lane]))
  const edges = []
  placed.forEach((p, i) => {
    p.commit.parents.forEach((parent, n) => {
      if (row.has(parent)) edges.push({ from: { row: i, lane: p.lane }, to: { row: row.get(parent), lane: laneOf.get(parent) }, merge: n > 0 })
      else edges.push({ from: { row: i, lane: p.lane }, to: null, merge: n > 0 })   // parent older than what's shown
    })
  })
  const width = Math.max(1, ...placed.map((p) => p.lane + 1))
  return { rows: placed, edges, width }
}

// Branch/tag labels per commit hash, HEAD first.
export function labelsByCommit(graph) {
  const map = new Map()
  const add = (hash, label) => { if (!hash) return; if (!map.has(hash)) map.set(hash, []); map.get(hash).push(label) }
  for (const r of graph.refs || []) add(r.target, { name: r.name, type: r.type, current: r.type === 'branch' && r.name === graph.branch })
  if (graph.head && !graph.branch) add(graph.head, { name: 'HEAD', type: 'head', current: true })   // detached HEAD
  for (const list of map.values()) list.sort((a, b) => Number(b.current) - Number(a.current) || (a.type === 'branch' ? -1 : 1))
  return map
}

// What `git status --porcelain` codes mean, for the status panel.
export function describeStatus(code) {
  if (code === '??') return { label: 'untracked', tone: 'muted' }
  if (code.includes('U') || code === 'AA' || code === 'DD') return { label: 'conflict', tone: 'bad' }
  const [x, y] = code
  const words = { M: 'modified', A: 'new file', D: 'deleted', R: 'renamed', C: 'copied', T: 'type changed' }
  if (x !== ' ' && y !== ' ') return { label: `${words[x] || x} (staged) + ${words[y] || y}`, tone: 'warn' }
  if (x !== ' ') return { label: `${words[x] || x} · staged`, tone: 'ok' }
  return { label: `${words[y] || y} · not staged`, tone: 'warn' }
}
