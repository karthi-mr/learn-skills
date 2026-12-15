// Step-by-step runs of classic algorithms for the ```algo-animate lesson block (components/widgets/AlgoAnimator.jsx).
// Each run returns frames — snapshots the widget draws one at a time — so the learner can play, pause and step back.
//
//   ```algo-animate
//   algorithm: binary-search      (see ALGORITHMS below)
//   input: 1 3 5 7 9 11           (numbers; for graphs: edges "A-B A-C B-D"; for lcs: two words "ABCBDAB BDCABA")
//   target: 7                     (binary-search)
//   start: A                      (bfs / dfs)
//   ```

const MAX_ITEMS = 16
const MAX_FRAMES = 2000

/** Numbers from "5 1, 4 2" (at most 16). */
export function parseNumbers(text) {
  return String(text || '').split(/[\s,]+/).filter(Boolean).map(Number).filter((n) => Number.isFinite(n)).slice(0, MAX_ITEMS)
}

/** Undirected edges from "A-B A-C B-D" (letters, digits; at most 24 edges). */
export function parseEdges(text) {
  return String(text || '').split(/[\s,]+/).map((e) => e.split('-')).filter((p) => p.length === 2 && p[0] && p[1]).slice(0, 24)
}

function arrayRun(input, body) {
  const a = [...input]
  const frames = []
  const done = new Set()
  const push = (f) => { if (frames.length < MAX_FRAMES) frames.push({ kind: 'array', array: [...a], done: [...done], ...f }) }
  push({ note: 'Start' })
  body(a, push, done)
  for (let i = 0; i < a.length; i++) done.add(i)
  push({ note: 'Sorted ✓' })
  return frames
}

function bubble(input) {
  return arrayRun(input, (a, push, done) => {
    for (let end = a.length - 1; end > 0; end--) {
      let swapped = false
      for (let i = 0; i < end; i++) {
        push({ compare: [i, i + 1], note: `Compare ${a[i]} and ${a[i + 1]}` })
        if (a[i] > a[i + 1]) {
          [a[i], a[i + 1]] = [a[i + 1], a[i]]
          swapped = true
          push({ swap: [i, i + 1], note: `${a[i + 1]} > ${a[i]}: swap` })
        }
      }
      done.add(end)
      push({ note: `${a[end]} has bubbled to its place` })
      if (!swapped) { push({ note: 'No swaps in a whole pass: already sorted, stop early' }); break }
    }
  })
}

function insertion(input) {
  return arrayRun(input, (a, push) => {
    for (let i = 1; i < a.length; i++) {
      const key = a[i]
      let j = i - 1
      push({ compare: [i], range: [0, i - 1], note: `Insert ${key} into the sorted part a[0..${i - 1}]` })
      while (j >= 0 && a[j] > key) {
        a[j + 1] = a[j]
        push({ swap: [j, j + 1], range: [0, i], note: `${a[j]} > ${key}: shift it right` })
        j--
      }
      a[j + 1] = key
      push({ compare: [j + 1], range: [0, i], note: `${key} goes at index ${j + 1}` })
    }
  })
}

function selection(input) {
  return arrayRun(input, (a, push, done) => {
    for (let i = 0; i < a.length - 1; i++) {
      let min = i
      for (let j = i + 1; j < a.length; j++) {
        push({ compare: [min, j], pointers: { min }, note: `Smallest so far ${a[min]}; look at ${a[j]}` })
        if (a[j] < a[min]) min = j
      }
      if (min !== i) {
        [a[i], a[min]] = [a[min], a[i]]
        push({ swap: [i, min], note: `Swap the smallest, ${a[i]}, into index ${i}` })
      }
      done.add(i)
    }
  })
}

function merge(input) {
  return arrayRun(input, (a, push) => {
    const sort = (lo, hi) => {
      if (hi - lo < 1) return
      const mid = (lo + hi) >> 1
      push({ range: [lo, hi], note: `Split a[${lo}..${hi}] at ${mid}` })
      sort(lo, mid)
      sort(mid + 1, hi)
      const left = a.slice(lo, mid + 1)
      const right = a.slice(mid + 1, hi + 1)
      let i = 0
      let j = 0
      let k = lo
      while (i < left.length || j < right.length) {
        const takeLeft = j >= right.length || (i < left.length && left[i] <= right[j])
        a[k] = takeLeft ? left[i++] : right[j++]
        push({ range: [lo, hi], compare: [k], note: `Merge: write ${a[k]} at index ${k}` })
        k++
      }
    }
    sort(0, a.length - 1)
  })
}

function quick(input) {
  return arrayRun(input, (a, push, done) => {
    const sort = (lo, hi) => {
      if (lo > hi) return
      if (lo === hi) { done.add(lo); return }
      const pivot = a[hi]
      let i = lo
      push({ range: [lo, hi], pointers: { pivot: hi }, note: `Partition a[${lo}..${hi}] around pivot ${pivot}` })
      for (let j = lo; j < hi; j++) {
        push({ range: [lo, hi], compare: [j, hi], pointers: { i, pivot: hi }, note: `${a[j]} < ${pivot}?` })
        if (a[j] < pivot) {
          [a[i], a[j]] = [a[j], a[i]]
          if (i !== j) push({ range: [lo, hi], swap: [i, j], pointers: { i, pivot: hi }, note: `Yes: move ${a[i]} to the left part` })
          i++
        }
      }
      [a[i], a[hi]] = [a[hi], a[i]]
      done.add(i)
      push({ range: [lo, hi], swap: [i, hi], note: `Pivot ${pivot} lands at index ${i}, its final place` })
      sort(lo, i - 1)
      sort(i + 1, hi)
    }
    sort(0, a.length - 1)
  })
}

function binarySearch(input, { target }) {
  const a = [...input].sort((x, y) => x - y)
  const t = Number(target)
  const frames = [{ kind: 'array', array: a, done: [], note: `Find ${t} in a sorted array` }]
  let lo = 0
  let hi = a.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    frames.push({ kind: 'array', array: a, done: [], range: [lo, hi], pointers: { lo, mid, hi }, compare: [mid], note: `mid = (${lo} + ${hi}) // 2 = ${mid}; a[mid] = ${a[mid]}` })
    if (a[mid] === t) {
      frames.push({ kind: 'array', array: a, done: [mid], pointers: { mid }, note: `Found ${t} at index ${mid}` })
      return frames
    }
    if (a[mid] < t) { lo = mid + 1; frames.push({ kind: 'array', array: a, done: [], range: [lo, hi], pointers: { lo, hi }, note: `${a[mid]} < ${t}: drop the left half, lo = ${lo}` }) }
    else { hi = mid - 1; frames.push({ kind: 'array', array: a, done: [], range: [lo, hi], pointers: { lo, hi }, note: `${a[mid]} > ${t}: drop the right half, hi = ${hi}` }) }
  }
  frames.push({ kind: 'array', array: a, done: [], note: `lo > hi: ${t} is not in the array (it would go at index ${lo})` })
  return frames
}

function graphOf(edges) {
  const nodes = []
  const adj = {}
  for (const [u, v] of edges) {
    for (const n of [u, v]) if (!adj[n]) { adj[n] = []; nodes.push(n) }
    if (!adj[u].includes(v)) adj[u].push(v)
    if (!adj[v].includes(u)) adj[v].push(u)
  }
  for (const n of nodes) adj[n].sort()
  return { nodes, adj }
}

function graphRun(input, { start }, kind) {
  const edges = parseEdges(input)
  const { nodes, adj } = graphOf(edges)
  const s = nodes.includes(start) ? start : nodes[0]
  const frames = []
  const visited = []
  const order = []
  const structure = kind === 'bfs' ? 'queue' : 'stack'
  const frame = (f) => frames.push({ kind: 'graph', structure, nodes, edges, visited: [...visited], order: [...order], ...f })
  if (!s) return [{ kind: 'graph', nodes, edges, visited: [], order: [], frontier: [], note: 'Add some edges, like A-B B-C' }]
  if (kind === 'bfs') {
    const queue = [s]
    visited.push(s)
    frame({ frontier: [...queue], note: `Start at ${s}: mark it seen and put it in the queue` })
    while (queue.length) {
      const u = queue.shift()
      order.push(u)
      frame({ current: u, frontier: [...queue], note: `Take ${u} from the front of the queue` })
      for (const v of adj[u]) {
        if (!visited.includes(v)) {
          visited.push(v)
          queue.push(v)
          frame({ current: u, edge: [u, v], frontier: [...queue], note: `${v} is new: mark it seen, add it to the back` })
        }
      }
    }
    frame({ frontier: [], note: `Done. Visit order: ${order.join(' → ')}` })
  } else {
    const stack = [s]
    frame({ frontier: [...stack], note: `Start: push ${s} on the stack` })
    while (stack.length) {
      const u = stack.pop()
      if (visited.includes(u)) { frame({ frontier: [...stack], note: `${u} was already visited: skip it` }); continue }
      visited.push(u)
      order.push(u)
      frame({ current: u, frontier: [...stack], note: `Pop ${u} and visit it` })
      for (const v of [...adj[u]].reverse()) {
        if (!visited.includes(v)) {
          stack.push(v)
          frame({ current: u, edge: [u, v], frontier: [...stack], note: `Push neighbour ${v}` })
        }
      }
    }
    frame({ frontier: [], note: `Done. Visit order: ${order.join(' → ')}` })
  }
  return frames
}

function heapPush(input) {
  const heap = []
  const frames = [{ kind: 'heap', array: [], note: 'An empty min-heap: every parent ≤ its children' }]
  for (const x of input) {
    heap.push(x)
    let i = heap.length - 1
    frames.push({ kind: 'heap', array: [...heap], compare: [i], note: `Push ${x} at the end (index ${i})` })
    while (i > 0) {
      const p = (i - 1) >> 1
      frames.push({ kind: 'heap', array: [...heap], compare: [i, p], note: `Compare ${heap[i]} with its parent ${heap[p]}` })
      if (heap[p] <= heap[i]) { frames.push({ kind: 'heap', array: [...heap], note: `${heap[p]} ≤ ${heap[i]}: in place` }); break }
      ;[heap[p], heap[i]] = [heap[i], heap[p]]
      frames.push({ kind: 'heap', array: [...heap], swap: [i, p], note: `Smaller than its parent: swap up` })
      i = p
    }
  }
  frames.push({ kind: 'heap', array: [...heap], note: `Done. The smallest, ${heap[0]}, is at the root` })
  return frames
}

function lcs(input) {
  const [a = '', b = ''] = String(input || '').trim().split(/\s+/).map((w) => w.slice(0, 10))
  const grid = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(null))
  const frames = []
  const snap = (f) => frames.push({ kind: 'table', rows: ['', ...a], cols: ['', ...b], grid: grid.map((r) => [...r]), ...f })
  for (let i = 0; i <= a.length; i++) grid[i][0] = 0
  for (let j = 0; j <= b.length; j++) grid[0][j] = 0
  snap({ note: `Longest common subsequence of ${a} and ${b}: row 0 and column 0 are 0 (an empty string)` })
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      if (a[i - 1] === b[j - 1]) {
        grid[i][j] = grid[i - 1][j - 1] + 1
        snap({ cur: [i, j], from: [[i - 1, j - 1]], note: `${a[i - 1]} = ${b[j - 1]}: diagonal + 1 = ${grid[i][j]}` })
      } else {
        grid[i][j] = Math.max(grid[i - 1][j], grid[i][j - 1])
        snap({ cur: [i, j], from: [[i - 1, j], [i, j - 1]], note: `${a[i - 1]} ≠ ${b[j - 1]}: max(above, left) = ${grid[i][j]}` })
      }
    }
  }
  snap({ cur: [a.length, b.length], note: `The answer is in the bottom-right cell: ${grid[a.length][b.length]}` })
  return frames
}

export const ALGORITHMS = {
  'bubble-sort': { title: 'Bubble sort', input: 'numbers', run: bubble },
  'insertion-sort': { title: 'Insertion sort', input: 'numbers', run: insertion },
  'selection-sort': { title: 'Selection sort', input: 'numbers', run: selection },
  'merge-sort': { title: 'Merge sort', input: 'numbers', run: merge },
  'quick-sort': { title: 'Quick sort (Lomuto partition)', input: 'numbers', run: quick },
  'binary-search': { title: 'Binary search', input: 'numbers', run: binarySearch },
  bfs: { title: 'Breadth-first search', input: 'edges', run: (i, o) => graphRun(i, o, 'bfs') },
  dfs: { title: 'Depth-first search', input: 'edges', run: (i, o) => graphRun(i, o, 'dfs') },
  'heap-push': { title: 'Building a min-heap', input: 'numbers', run: heapPush },
  lcs: { title: 'Longest common subsequence (DP table)', input: 'words', run: lcs },
}

/** {algorithm, input, target, start, …} from the block's `key: value` lines. */
export function parseAnimation(source) {
  const spec = {}
  for (const line of String(source || '').split('\n')) {
    const m = /^\s*([a-z]+)\s*:\s*(.*)$/.exec(line)
    if (m) spec[m[1]] = m[2].trim()
  }
  return spec
}

/** The frames for an algorithm and input text (numbers are parsed here). */
export function runAlgorithm(name, inputText, options = {}) {
  const algo = ALGORITHMS[name]
  if (!algo) return []
  const input = algo.input === 'numbers' ? parseNumbers(inputText) : inputText
  return algo.run(input, options)
}
