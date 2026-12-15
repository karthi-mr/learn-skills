// A notebook cell as plain Python for the step-through visualizer (which runs `python`, not IPython): `%magic` and
// `!shell` lines become `pass` (line numbers stay the same), and `display()` prints.

const NOTEBOOK_ONLY = /^(\s*)(%%?|!)(.*)$/

export function plainCell(source) {
  return String(source || '').split('\n').map((line) => {
    const m = NOTEBOOK_ONLY.exec(line)
    return m ? `${m[1]}pass  # ${m[2]}${m[3]}` : line
  }).join('\n')
}

const PRELUDE = 'def display(*objs, **kwargs):\n    print(*objs)\n'

/** The earlier cells, run first (untraced), so the cell has their variables. */
export function setupFrom(sources) {
  return [PRELUDE, ...sources.map(plainCell)].join('\n\n')
}
