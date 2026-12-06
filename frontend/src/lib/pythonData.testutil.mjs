// For the Node tests: the Python completion data whole again — the core (src/lib/pythonCompletions.json) with every
// package file (public/pycomplete/*.json) merged in, as an editor has it once the packages are loaded.
import { readFileSync, readdirSync } from 'node:fs'

const PACKS = new URL('../../public/pycomplete/', import.meta.url)
export const readPackage = (name) => {
  try { return JSON.parse(readFileSync(new URL(`${name}.json`, PACKS), 'utf8')) } catch { return null }
}
export function fullPythonData() {
  const data = JSON.parse(readFileSync(new URL('./pythonCompletions.json', import.meta.url), 'utf8'))
  for (const f of readdirSync(PACKS).filter((n) => n.endsWith('.json'))) {
    const part = readPackage(f.slice(0, -5))
    Object.assign(data.modules, part.modules)
    Object.assign(data.classes, part.classes)
  }
  return data
}
