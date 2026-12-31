/**
 * The steps of a ```steps block, as [{ title, body }]. A step starts with "## Title", or, in a block without such
 * headings, with a numbered line ("1. Do this"); that line is the body, since it's usually a whole sentence.
 */
export function parseSteps(source) {
  const lines = source.split('\n')
  const numbered = !lines.some((line) => line.startsWith('## '))
  const parts = []
  for (const line of lines) {
    const item = numbered && /^\d+\.\s+(.*)$/.exec(line)
    if (item) parts.push({ title: '', body: item[1] + '\n' })
    else if (!numbered && line.startsWith('## ')) parts.push({ title: line.slice(3), body: '' })
    else if (parts.length) parts.at(-1).body += (numbered ? line.replace(/^ {1,3}/, '') : line) + '\n'
  }
  return parts
}
