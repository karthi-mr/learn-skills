// Tab completion for the Git terminal (playground and lesson labs): git subcommands, branches, tags and the
// repository's files and folders — what the history diagram and files panel already know, so no extra request.
const GIT_COMMANDS = ['add', 'bisect', 'blame', 'branch', 'checkout', 'cherry-pick', 'clean', 'commit', 'config', 'diff',
  'fetch', 'grep', 'init', 'log', 'ls-files', 'merge', 'mv', 'pull', 'push', 'rebase', 'reflog', 'remote', 'reset', 'restore',
  'revert', 'rm', 'shortlog', 'show', 'stash', 'status', 'switch', 'tag', 'worktree']
const SHELL_COMMANDS = ['git', 'cat', 'echo', 'ls', 'mkdir', 'touch', 'rm', 'mv', 'cp', 'head', 'tail', 'grep', 'printf', 'sed', 'clear', 'reset']
const BRANCH_FIRST = new Set(['switch', 'checkout', 'merge', 'rebase', 'branch', 'cherry-pick', 'log', 'show', 'diff', 'reset', 'revert', 'tag'])

/** Tab completion: { text, options } — the new input, and the choices when there's more than one. */
export function complete(input, graph) {
  const at = input.lastIndexOf(' ') + 1
  const word = input.slice(at)
  const words = input.slice(0, at).trim().split(/\s+/).filter(Boolean)
  const refs = [...new Set((graph.refs || []).map((r) => r.name)), 'HEAD']
  const files = (graph.files || []).map((f) => f.path)
  const dirs = [...new Set(files.flatMap((f) => f.split('/').slice(0, -1).map((_, i, a) => `${a.slice(0, i + 1).join('/')}/`)))]
  let pool
  if (words.length === 0) pool = SHELL_COMMANDS
  else if (words[0] === 'git' && words.length === 1) pool = GIT_COMMANDS
  else if (words[0] === 'git' && BRANCH_FIRST.has(words[1])) pool = [...refs, ...files, ...dirs]
  else pool = [...files, ...dirs, ...(words[0] === 'git' ? refs : [])]
  const options = [...new Set(pool)].filter((o) => o.startsWith(word)).sort()
  if (!options.length) return { text: input, options: [] }
  if (options.length === 1) {
    const one = options[0]
    return { text: input.slice(0, at) + one + (one.endsWith('/') ? '' : ' '), options: [] }
  }
  let common = options[0]
  for (const o of options) while (!o.startsWith(common)) common = common.slice(0, -1)
  return { text: input.slice(0, at) + common, options: common.length > word.length ? [] : options }
}
