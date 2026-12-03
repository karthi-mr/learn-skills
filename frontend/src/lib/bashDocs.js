// Bash docs for the editor: hover cards and suggestion details for commands, their options and shell keywords —
// plus your own functions (with the comment above them) and variables. Each command: [synopsis, what it does,
// { option: meaning }, example].

const C = {
  echo: ['echo [-neE] [text]...', 'Prints its arguments, separated by spaces, then a newline.', { '-n': 'no newline at the end', '-e': 'understand escapes like \\n and \\t' }, 'echo "Hello, $USER"\necho -n "no newline"'],
  printf: ['printf format [argument]...', 'Prints formatted text: `%s` text, `%d` whole number, `%.2f` decimal, `\\n` newline. No newline unless you write one.', {}, 'printf "%-10s %5.2f\\n" "apple" 1.5'],
  cd: ['cd [directory]', 'Changes the current directory (home with no argument, the previous one with `-`).', {}, 'cd project/src\ncd ..\ncd -'],
  pwd: ['pwd', 'Prints the current directory.', {}, 'pwd'],
  ls: ['ls [option]... [file]...', 'Lists the files in a directory.', { '-l': 'long format: permissions, owner, size, date', '-a': 'include hidden files (starting with .)', '-h': 'sizes like 1.5K, 20M (with -l)', '-R': 'list subdirectories too', '-t': 'newest first', '-r': 'reverse the order', '-S': 'largest first', '-1': 'one name per line' }, 'ls -la\nls -lh logs/'],
  cat: ['cat [option]... [file]...', 'Prints files one after another (concatenates them).', { '-n': 'number the lines', '-A': 'show tabs and line ends' }, 'cat notes.txt\ncat a.txt b.txt > both.txt'],
  head: ['head [option]... [file]...', 'Prints the first 10 lines.', { '-n': 'how many lines (`-n 3`, or `-n -2` for all but the last 2)', '-c': 'how many bytes' }, 'head -n 3 data.csv'],
  tail: ['tail [option]... [file]...', 'Prints the last 10 lines.', { '-n': 'how many lines (`-n +2` starts at line 2 — skips a header)', '-f': 'keep printing as the file grows', '-c': 'how many bytes' }, 'tail -n 5 log.txt\ntail -n +2 data.csv'],
  grep: ['grep [option]... pattern [file]...', 'Prints the lines that match a pattern (a regular expression).', { '-i': 'ignore upper/lower case', '-v': 'lines that do NOT match', '-n': 'show line numbers', '-c': 'count the matching lines', '-r': 'search directories recursively', '-l': 'only the names of matching files', '-E': 'extended regex: +, ?, |, () without backslashes', '-o': 'only the matching part', '-w': 'whole words only', '-F': 'the pattern is plain text, not a regex', '-q': 'print nothing — just the exit status' }, 'grep -in "error" log.txt\ngrep -c "^#" script.sh'],
  sed: ['sed [option]... script [file]...', 'Edits text line by line: `s/old/new/` replaces, `/pattern/d` deletes lines, `3p` prints line 3.', { '-n': 'print only what `p` asks for', '-i': 'edit the file in place', '-E': 'extended regular expressions' }, "sed 's/cat/dog/g' pets.txt\nsed -n '2,4p' file.txt"],
  awk: ['awk [-F sep] \'pattern { action }\' [file]...', 'Processes text as fields: `$1` is the first column, `$NF` the last, `NR` the line number.', { '-F': 'the field separator (`-F,` for CSV)', '-v': 'set a variable: `-v n=3`' }, "awk -F, '{ print $2 }' data.csv\nawk '$3 > 100 { sum += $3 } END { print sum }' sales.txt"],
  cut: ['cut option... [file]...', 'Prints selected columns of each line.', { '-d': 'the delimiter (`-d,`)', '-f': 'which fields (`-f1,3` or `-f2-`)', '-c': 'which characters (`-c1-5`)' }, 'cut -d, -f1,3 data.csv'],
  sort: ['sort [option]... [file]...', 'Sorts lines (alphabetically by default).', { '-n': 'numerically', '-r': 'reverse order', '-k': 'by a column: `-k2` (with -t for the separator)', '-t': 'the column separator', '-u': 'drop duplicate lines', '-h': 'human sizes (2K, 1G)' }, 'sort -t, -k3 -n data.csv\nsort -u names.txt'],
  uniq: ['uniq [option]... [file]', 'Collapses repeated neighbouring lines — `sort` first to catch them all.', { '-c': 'prefix each line with how often it occurs', '-d': 'only repeated lines', '-u': 'only lines that are not repeated' }, 'sort words.txt | uniq -c | sort -rn | head'],
  wc: ['wc [option]... [file]...', 'Counts lines, words and bytes.', { '-l': 'lines only', '-w': 'words only', '-c': 'bytes only', '-m': 'characters only' }, 'wc -l data.csv\nls | wc -l'],
  tr: ['tr [option]... set1 [set2]', 'Translates or deletes characters from standard input.', { '-d': 'delete the characters in set1', '-s': 'squeeze repeats into one', '-c': 'use the complement of set1' }, "echo hello | tr 'a-z' 'A-Z'\ntr -d '\\r' < win.txt > unix.txt"],
  find: ['find [path]... [expression]', 'Searches a directory tree for files that match.', { '-name': 'by name pattern: `-name "*.txt"` (`-iname` ignores case)', '-type': '`f` files, `d` directories', '-size': 'by size: `+1M`, `-10k`', '-mtime': 'modified days ago: `-7` within a week', '-maxdepth': 'how deep to go', '-exec': 'run a command on each: `-exec rm {} \\;`', '-delete': 'delete what it finds (careful!)' }, 'find . -name "*.log" -type f\nfind src -maxdepth 1 -type d'],
  xargs: ['xargs [option]... [command]', 'Builds command lines from standard input: runs `command` with the input lines as arguments.', { '-n': 'at most n arguments per command', '-I': 'a placeholder: `-I{} cp {} backup/`', '-0': 'input separated by NUL (with `find -print0`)' }, 'find . -name "*.tmp" | xargs rm\nls *.txt | xargs -I{} cp {} backup/'],
  mkdir: ['mkdir [option]... directory...', 'Makes directories.', { '-p': 'make parent directories too; no error if it exists', '-v': 'say what was made' }, 'mkdir -p project/src/utils'],
  rmdir: ['rmdir directory...', 'Removes empty directories.', { '-p': 'remove the empty parents too' }, 'rmdir old_dir'],
  rm: ['rm [option]... file...', 'Removes files (for good — there\'s no trash).', { '-r': 'remove directories and their contents', '-f': 'no questions, no error if missing', '-i': 'ask before each removal', '-v': 'say what was removed' }, 'rm notes.bak\nrm -r build/'],
  cp: ['cp [option]... source... destination', 'Copies files and directories.', { '-r': 'copy directories recursively', '-i': 'ask before overwriting', '-n': 'never overwrite', '-v': 'say what was copied', '-p': 'keep times and permissions' }, 'cp notes.txt notes.bak\ncp -r src/ backup/'],
  mv: ['mv [option]... source... destination', 'Moves or renames files and directories.', { '-i': 'ask before overwriting', '-n': 'never overwrite', '-v': 'say what was moved' }, 'mv draft.txt final.txt\nmv *.log logs/'],
  touch: ['touch [option]... file...', 'Creates empty files, or updates the modification time of existing ones.', { '-c': 'don\'t create missing files' }, 'touch notes.txt'],
  chmod: ['chmod [option]... mode file...', 'Changes permissions: `+x` makes a script executable; `755` is rwxr-xr-x.', { '-R': 'recursively' }, 'chmod +x deploy.sh\nchmod 644 notes.txt'],
  ln: ['ln [option]... target link_name', 'Makes links between files.', { '-s': 'a symbolic link (a shortcut)', '-f': 'replace an existing link' }, 'ln -s ../shared/config.yml config.yml'],
  tee: ['tee [option]... [file]...', 'Copies standard input to the files and to standard output.', { '-a': 'append instead of overwrite' }, 'echo "done" | tee -a log.txt'],
  diff: ['diff [option]... file1 file2', 'Shows how two files differ, line by line.', { '-u': 'unified format (like git diff)', '-q': 'only say whether they differ', '-r': 'compare directories recursively', '-i': 'ignore case' }, 'diff -u old.txt new.txt'],
  date: ['date [+format]', 'Prints the date and time — in your own format with `+`: `%Y-%m-%d`, `%H:%M`.', { '-u': 'in UTC', '-d': 'a given date: `-d "yesterday"` (GNU)' }, 'date +%Y-%m-%d\nstamp=$(date +%s)'],
  sleep: ['sleep number[suffix]', 'Waits: seconds by default, or `m` minutes, `h` hours.', {}, 'sleep 2'],
  seq: ['seq [first [step]] last', 'Prints a sequence of numbers.', { '-s': 'the separator (`-s,`)', '-w': 'pad with zeros to equal width' }, 'seq 5\nseq 0 5 20\nfor i in $(seq 1 3); do echo $i; done'],
  basename: ['basename path [suffix]', 'The file name without its directory (and without `suffix`).', {}, 'basename /home/ann/report.txt .txt   # report'],
  dirname: ['dirname path', 'The directory part of a path.', {}, 'dirname /home/ann/report.txt   # /home/ann'],
  read: ['read [option]... [name]...', 'Reads one line of input into variables (the words split between them).', { '-r': 'keep backslashes as they are (use it almost always)', '-p': 'show a prompt first', '-a': 'read the words into an array', '-s': 'don\'t echo what is typed', '-t': 'give up after n seconds' }, 'read -r -p "Your name: " name\nwhile IFS=, read -r a b; do echo "$a"; done < data.csv'],
  test: ['test expression   |   [ expression ]', 'Checks a condition; the exit status says yes (0) or no (1). Used by `if`.', { '-f': 'a regular file exists', '-d': 'a directory exists', '-e': 'anything exists at that path', '-z': 'the string is empty', '-n': 'the string is not empty', '-eq': 'numbers are equal (also -ne -lt -le -gt -ge)', '-r': 'readable', '-x': 'executable' }, 'if [ -f notes.txt ]; then echo "found"; fi\n[ "$n" -gt 10 ] && echo big'],
  export: ['export name[=value]...', 'Makes a variable visible to the commands this script runs.', {}, 'export PATH="$HOME/bin:$PATH"'],
  source: ['source file [arguments]', 'Runs a file\'s commands in the current shell (its variables and functions stay). Also written `.`.', {}, 'source ./config.sh'],
  local: ['local name[=value]...', 'A variable that exists only inside the function.', {}, 'greet() {\n  local name="$1"\n  echo "Hi $name"\n}'],
  return: ['return [n]', 'Leaves a function with exit status n (0 = success).', {}, 'is_even() { return $(( $1 % 2 )); }'],
  exit: ['exit [n]', 'Ends the script with exit status n (0 = success, anything else = failure).', {}, '[ -f "$1" ] || { echo "no file" >&2; exit 1; }'],
  set: ['set [-euxo pipefail] [arguments]', 'Turns shell options on (`-`) or off (`+`), or sets $1, $2…', { '-e': 'stop at the first failing command', '-u': 'unset variables are an error', '-x': 'print each command before running it', '-o': '`-o pipefail`: a pipeline fails if any part fails' }, 'set -euo pipefail'],
  shift: ['shift [n]', 'Drops the first n arguments: $2 becomes $1…', {}, 'while [ $# -gt 0 ]; do echo "$1"; shift; done'],
  unset: ['unset name...', 'Removes a variable or function.', { '-f': 'remove a function' }, 'unset tmp'],
  declare: ['declare [option]... name[=value]', 'Declares a variable with attributes.', { '-a': 'an indexed array', '-A': 'an associative array (a dictionary)', '-i': 'an integer', '-r': 'read-only', '-x': 'exported' }, 'declare -A ages=([ann]=31 [bob]=27)\necho "${ages[ann]}"'],
  readonly: ['readonly name[=value]...', 'A variable that can\'t be changed.', {}, 'readonly MAX=10'],
  alias: ['alias name=value', 'A shortcut for a command (interactive shells).', {}, "alias ll='ls -la'"],
  type: ['type name...', 'Says what a name is: a command file, a builtin, a function, an alias or a keyword.', {}, 'type cd ls'],
  which: ['which command...', 'The path of the program a command runs.', {}, 'which python3'],
  env: ['env [name=value]... [command]', 'Prints the environment, or runs a command with extra variables.', {}, 'env | sort\nenv DEBUG=1 ./run.sh'],
  true: ['true', 'Does nothing, successfully (exit status 0).', {}, 'while true; do sleep 1; done'],
  false: ['false', 'Does nothing, unsuccessfully (exit status 1).', {}, 'false || echo "failed"'],
  tar: ['tar [option]... [file]...', 'Packs files into an archive (.tar, .tar.gz) or unpacks one.', { '-c': 'create an archive', '-x': 'extract', '-t': 'list the contents', '-z': 'gzip (.tar.gz)', '-v': 'verbose', '-f': 'the archive file name (comes last of the options)' }, 'tar -czf backup.tar.gz project/\ntar -xzf backup.tar.gz'],
  stat: ['stat [option]... file...', 'Shows a file\'s size, permissions and times.', {}, 'stat notes.txt'],
  du: ['du [option]... [file]...', 'How much disk space files and directories use.', { '-h': 'human sizes', '-s': 'only the total for each argument' }, 'du -sh *'],
  df: ['df [option]... [file]...', 'Free space on the file systems.', { '-h': 'human sizes' }, 'df -h'],
  kill: ['kill [-signal] pid...', 'Sends a signal to a process (TERM by default; `-9` forces it).', {}, 'kill %1'],
  jobs: ['jobs', 'Lists the background jobs of this shell.', {}, 'sleep 10 &\njobs'],
  wait: ['wait [pid]', 'Waits for background jobs to finish.', {}, 'long_task & wait'],
  trap: ['trap \'command\' signal...', 'Runs a command when the script gets a signal or exits (EXIT, INT, ERR).', {}, "trap 'rm -f \"$tmp\"' EXIT"],
  eval: ['eval [argument]...', 'Joins the arguments and runs them as a command — avoid with untrusted input.', {}, 'eval "echo \\$$name"'],
  exec: ['exec [command]', 'Replaces the shell with the command (or, with only redirections, redirects the shell itself).', {}, 'exec > log.txt 2>&1'],
  mapfile: ['mapfile [-t] array < file', 'Reads lines into an array (also called `readarray`).', { '-t': 'drop the newline from each line' }, 'mapfile -t lines < names.txt\necho "${#lines[@]} lines"'],
  getopts: ['getopts optstring name', 'Parses -a -b value style options, one per loop.', {}, 'while getopts "vf:" opt; do\n  case $opt in v) verbose=1 ;; f) file=$OPTARG ;; esac\ndone'],
  let: ['let expression...', 'Arithmetic on variables (`(( … ))` does the same).', {}, 'let count+=1'],
  curl: ['curl [option]... url', 'Transfers data from or to a URL.', { '-s': 'silent', '-o': 'save to a file', '-L': 'follow redirects', '-X': 'the method (POST…)', '-d': 'data to send', '-H': 'a header' }, 'curl -sL https://example.com -o page.html'],
  jq: ['jq [option]... filter [file]', 'Reads, filters and reshapes JSON.', { '-r': 'raw strings (no quotes)', '-c': 'compact output' }, "echo '{\"a\": [1, 2]}' | jq '.a[0]'"],
  git: ['git command [argument]...', 'Version control: `status`, `add`, `commit`, `log`, `diff`, `branch`, `switch`, `merge`…', {}, 'git status\ngit add . && git commit -m "Save"'],
}

const KW = {
  if: ['if commands; then commands; [elif …; then …;] [else …;] fi', 'Runs the `then` part when the condition command succeeds (exit status 0).', 'if [ -f notes.txt ]; then\n  echo "found"\nelse\n  echo "missing"\nfi'],
  then: ['then', 'Starts the commands of an `if` / `elif` branch.', 'if [ "$n" -gt 0 ]; then echo positive; fi'],
  elif: ['elif commands; then commands', 'Another condition of an `if`.', 'if [ "$n" -gt 0 ]; then echo pos; elif [ "$n" -lt 0 ]; then echo neg; fi'],
  else: ['else commands', 'What an `if` runs when no condition succeeded.', 'if [ -d out ]; then echo yes; else echo no; fi'],
  fi: ['fi', 'Ends an `if`.', 'if true; then echo ok; fi'],
  for: ['for name in words; do commands; done', 'Runs the commands once for each word (file names, numbers…). Also `for (( i = 0; i < 3; i++ ))`.', 'for f in *.txt; do\n  echo "$f"\ndone'],
  while: ['while commands; do commands; done', 'Repeats while the condition command succeeds.', 'n=3\nwhile [ "$n" -gt 0 ]; do echo $n; n=$((n - 1)); done'],
  until: ['until commands; do commands; done', 'Repeats until the condition command succeeds.', 'until [ -f ready.txt ]; do sleep 1; done'],
  do: ['do commands; done', 'The body of a `for` / `while` / `until` loop.', 'for i in 1 2 3; do echo $i; done'],
  done: ['done', 'Ends a loop.', 'for i in 1 2; do echo $i; done'],
  case: ['case word in pattern) commands ;; … esac', 'Runs the commands of the first pattern that matches the word (`*` matches anything).', 'case "$1" in\n  start) echo "starting" ;;\n  stop)  echo "stopping" ;;\n  *)     echo "usage: $0 start|stop" ;;\nesac'],
  esac: ['esac', 'Ends a `case`.', 'case $x in *) echo any ;; esac'],
  in: ['for name in words / case word in', 'The list a `for` loops over, or the start of `case` patterns.', 'for c in red green blue; do echo $c; done'],
  function: ['function name { commands; }   |   name() { commands; }', 'Defines a function. Its arguments are $1, $2…; $# says how many.', 'greet() {\n  echo "Hello, $1"\n}\ngreet Ann'],
  break: ['break [n]', 'Leaves the loop (n levels of loops).', 'for i in 1 2 3; do [ $i = 2 ] && break; echo $i; done'],
  continue: ['continue [n]', 'Skips to the next round of the loop.', 'for i in 1 2 3; do [ $i = 2 ] && continue; echo $i; done'],
  select: ['select name in words; do commands; done', 'A numbered menu: runs the commands with the word the user picked.', 'select c in yes no; do echo "$c"; break; done'],
}

const block = (code) => `\n\n\`\`\`bash\n${code}\n\`\`\``

/** A command's docs: { code, doc } — or null. */
export function bashCommandDoc(name) {
  const c = C[name]
  if (!c) return null
  const opts = Object.entries(c[2]).map(([o, d]) => `- \`${o}\` — ${d}`).join('\n')
  return { code: c[0], doc: `${c[1]}${opts ? `\n\nOptions:\n\n${opts}` : ''}${block(c[3])}` }
}
export function bashKeywordDoc(name) {
  const k = KW[name]
  return k ? { code: k[0], doc: `${k[1]}${block(k[2])}` } : null
}
export const bashCommandNames = () => Object.keys(C)

/** `ls -la`: the meaning of each letter, from the command's options. → { code, doc } or null. */
export function bashOptionDoc(command, option) {
  const c = C[command === '[' || command === '[[' ? 'test' : command]
  if (!c) return null
  const opts = c[2]
  if (opts[option]) return { code: `${command} ${option}`, doc: opts[option] }
  // grouped short flags (-la): each letter
  if (/^-[A-Za-z0-9]{2,}$/.test(option)) {
    const parts = [...option.slice(1)].map((ch) => [`-${ch}`, opts[`-${ch}`]])
    if (parts.every(([, d]) => d)) return { code: `${command} ${option}`, doc: parts.map(([o, d]) => `- \`${o}\` — ${d}`).join('\n') }
  }
  return null
}

// where a command starts: line start, after | ; & && || ( $( ` { and after the keywords that take a command
const SEP = /(^|[|;&({`\n]|\$\(|\b(?:then|do|else|elif|if|while|until|time|sudo|exec|xargs|!)\s)\s*$/

/** The command a word belongs to: the first word of its simple command, skipping VAR=value. */
function commandOfSegment(code, pos) {
  let i = pos
  while (i > 0 && !'|;&\n(`{'.includes(code[i - 1])) i--
  const seg = code.slice(i, pos).replace(/^\s*(?:(?:then|do|else|elif|if|while|until|time|sudo|!)\s+)*/, '')
  const words = seg.trim().split(/\s+/).filter((w) => !/^[A-Za-z_]\w*=/.test(w))
  return words[0] || null
}

const wordAround = (code, pos) => {
  let a = pos
  let b = pos
  while (a > 0 && /[\w.\-[]/.test(code[a - 1])) a--
  while (b < code.length && /[\w.\-[\]]/.test(code[b])) b++
  return a < b ? { from: a, to: b, name: code.slice(a, b) } : null
}

/** Your function `name`: its header and the comment lines right above it. */
function ownFunction(code, name) {
  const lines = code.split('\n')
  const esc = name.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&')
  const at = lines.findIndex((l) => new RegExp(`^\\s*(?:function\\s+${esc}\\b|${esc}\\s*\\(\\s*\\))`).test(l))
  if (at < 0) return null
  const comment = []
  for (let j = at - 1; j >= 0 && /^\s*#/.test(lines[j]) && !/^#!/.test(lines[j]); j--) comment.unshift(lines[j].replace(/^\s*#\s?/, ''))
  // which positional parameters it reads: "$1 $2" → its arguments
  const body = []
  let depth = 0
  for (let j = at; j < lines.length; j++) {
    body.push(lines[j])
    depth += (lines[j].match(/{/g) || []).length - (lines[j].match(/}/g) || []).length
    if (depth <= 0 && j > at) break
    if (depth <= 0 && /}/.test(lines[j])) break
  }
  const args = [...new Set([...body.join('\n').matchAll(/\$\{?([1-9])\b/g)].map((m) => Number(m[1])))].sort()
  const usage = args.length ? ` ${args.map((n) => `$${n}`).join(' ')}` : ''
  return { code: `${name}()${usage ? `  # uses${usage}` : ''}`, doc: `${comment.join('\n') || 'Your function.'}${block(body.length > 10 ? [...body.slice(0, 9), '  …'].join('\n') : body.join('\n'))}`, line: at + 1 }
}

/** Your variable `name`: where it is first set. */
function ownVariable(code, name) {
  const lines = code.split('\n')
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`^\\s*(?:(?:local|export|readonly|declare(?:\\s+-\\w+)*)\\s+)?${esc}(\\[[^\\]]*\\])?\\+?=`)
  const at = lines.findIndex((l) => re.test(l))
  if (at >= 0) return { code: lines[at].trim(), doc: `Your variable, set on line ${at + 1}.` }
  const loop = lines.findIndex((l) => new RegExp(`\\b(?:for|select)\\s+${esc}\\s+in\\b|\\bread\\b[^#\\n]*\\s${esc}\\b`).test(l))
  if (loop >= 0) return { code: lines[loop].trim(), doc: `Your variable, set on line ${loop + 1}.` }
  return null
}

const SPECIAL = {
  0: 'The script\'s name.', '#': 'How many arguments the script (or function) got.', '@': 'All the arguments, each kept separate in "$@".',
  '*': 'All the arguments as one string.', '?': 'The exit status of the last command (0 = success).', $: 'This shell\'s process id.',
  '!': 'The process id of the last background job.', HOME: 'Your home directory.', PATH: 'Where the shell looks for commands (separated by :).',
  PWD: 'The current directory.', USER: 'Your user name.', IFS: 'The characters that split words (space, tab, newline by default).',
  RANDOM: 'A random number from 0 to 32767, new each time.', LINENO: 'The current line number.', SECONDS: 'Seconds since the shell started.',
}

/** Hover docs at `pos` in a Bash script → { code, doc, from, to } or null. */
export function bashHover(code, pos) {
  // $1, $#, $?, ${1}…
  for (const at of [pos, pos - 1, pos - 2]) {
    if (at < 0 || code[at] !== '$') continue
    const m = /^\$\{?([0-9#@*?$!])\}?/.exec(code.slice(at))
    if (!m || pos > at + m[0].length) continue
    const ch = m[1]
    const doc = /[1-9]/.test(ch) ? `Argument number ${ch} (of the script, or of the function it is in).` : SPECIAL[ch]
    if (doc) return { code: `$${ch}`, doc, from: at, to: at + m[0].length }
  }
  const w = wordAround(code, pos)
  if (!w) return null
  const name = w.name
  const prev = code.slice(Math.max(0, w.from - 2), w.from)
  if (/\$\{?$/.test(prev) || code[w.from - 1] === '$') {
    if (SPECIAL[name]) return { code: `$${name}`, doc: SPECIAL[name], from: w.from - 1, to: w.to }
    const v = ownVariable(code, name)
    return v ? { ...v, from: w.from - 1, to: w.to } : null
  }
  if (name.startsWith('-')) {
    const cmd = commandOfSegment(code, w.from)
    const d = cmd && bashOptionDoc(cmd, name.replace(/=.*$/, ''))
    return d ? { ...d, from: w.from, to: w.to } : null
  }
  const atCommand = SEP.test(code.slice(0, w.from))
  if (KW[name] && (atCommand || ['then', 'do', 'done', 'fi', 'esac', 'else', 'in'].includes(name))) return { ...bashKeywordDoc(name), from: w.from, to: w.to }
  if (atCommand) {
    const own = ownFunction(code, name)
    if (own) return { code: own.code, doc: own.doc, from: w.from, to: w.to }
    if (name === '[' || name === '[[') return { ...bashCommandDoc('test'), from: w.from, to: w.to }
    const c = bashCommandDoc(name)
    if (c) return { ...c, from: w.from, to: w.to }
  }
  // a function's own header: greet() {
  if (/^\s*\(\s*\)/.test(code.slice(w.to)) || /\bfunction\s+$/.test(code.slice(0, w.from))) {
    const own = ownFunction(code, name)
    if (own) return { code: own.code, doc: own.doc, from: w.from, to: w.to }
  }
  const v = /^\s*(?:\[[^\]]*\])?\+?=/.test(code.slice(w.to)) ? ownVariable(code, name) : null
  return v ? { ...v, from: w.from, to: w.to } : null
}

/** Your functions in the script (for suggestions): [{ name, doc }]. */
export function bashOwnFunctions(code) {
  const out = []
  for (const m of code.matchAll(/^\s*(?:function\s+([A-Za-z_][\w-]*)|([A-Za-z_][\w-]*)\s*\(\s*\))/gm)) {
    const name = m[1] || m[2]
    const f = ownFunction(code, name)
    if (f && !out.some((x) => x.name === name)) out.push({ name, ...f })
  }
  return out
}
