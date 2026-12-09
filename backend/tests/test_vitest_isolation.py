"""Vitest suites run apart from the learner's code (grader/js_rpc.mjs): its modules are used through a proxy from a
Node process of their own, so they can't change how the tests judge them or read the tests, and the suites still
work on the learner's functions, classes, errors, promises and the arguments they change."""
import pytest

from app.config import get_settings
from app.grader import service

pytestmark = pytest.mark.skipif(not (get_settings().react_kit / "node_modules").exists(),
                                reason="needs the Node toolkit from the Docker image")

LIB = """
export function add(a, b) { return a + b; }
export function sortInPlace(xs) { xs.sort((a, b) => a - b); return xs; }
export function tally(words) { const m = new Map(); for (const w of words) m.set(w, (m.get(w) || 0) + 1); return m; }
export class EmptyError extends Error { constructor(m) { super(m); this.name = 'EmptyError'; } }
export class Stack {
  constructor() { this.items = []; }
  push(x) { this.items.push(x); return this; }
  pop() { if (!this.items.length) throw new EmptyError('empty stack'); return this.items.pop(); }
  get size() { return this.items.length; }
  *[Symbol.iterator]() { yield* this.items; }
}
export const mapAll = (xs, f) => xs.map(f);
export async function later(x) { await new Promise((r) => setTimeout(r, 5)); return x * 2; }
export function parse(text) { const n = Number(text); if (Number.isNaN(n)) throw new TypeError(`not a number: ${text}`); return n; }
export default function greet(name) { return `Hello, ${name}!`; }
"""

FEATURES = """
import greet, { add, sortInPlace, tally, Stack, EmptyError, mapAll, later, parse } from '@submission/lib.js';
test('calls, classes, errors, promises', async () => {
  expect(add(2, 3)).toBe(5);
  expect(greet('Ada')).toBe('Hello, Ada!');
  const xs = [3, 1, 2];
  expect(sortInPlace(xs)).toBe(xs);
  expect(xs).toEqual([1, 2, 3]);
  expect(tally(['a', 'b', 'a'])).toEqual(new Map([['a', 2], ['b', 1]]));
  const s = new Stack().push(1).push(2);
  expect(s).toBeInstanceOf(Stack);
  expect(s.size).toBe(2);
  expect([...s]).toEqual([1, 2]);
  expect(s.pop()).toBe(2);
  s.pop();
  expect(() => s.pop()).toThrow(EmptyError);
  expect(() => s.pop()).toThrow('empty stack');
  expect(() => parse('x')).toThrow(TypeError);
  const seen = vi.fn((n) => n * 10);
  expect(mapAll([1, 2], seen)).toEqual([10, 20]);
  expect(seen).toHaveBeenCalledTimes(2);
  await expect(later(21)).resolves.toBe(42);
});
"""


def _run(files: dict[str, str], tests: str, **criterion) -> tuple[bool, str]:
    tmp = service._new_tmp("vt_")
    try:
        root = tmp / "submission"
        root.mkdir()
        for name, text in files.items():
            (root / name).write_text(text, encoding="utf-8")
        c = {"id": "t", "type": "vitest", "lang": "js", "tests": tests, **criterion}
        return service.run_vitest(root, tmp, [c])["t"]
    finally:
        service._cleanup(tmp)


def test_runner_choice():
    assert service.vitest_isolation({"tests": "import { add } from '@submission/a.js'; test('x', () => {})"}) == "separate"
    assert service.vitest_isolation({"tests": "render(<App />); screen.getByRole('button')"}) == "in-process"
    assert service.vitest_isolation({"tests": "vi.useFakeTimers(); vi.advanceTimersByTime(10)"}) == "in-process"
    assert service.vitest_isolation({"tests": "vi.stubGlobal('fetch', f)"}) == "in-process"
    assert service.vitest_isolation({"tests": "import '@submission/app.test.jsx'"}) == "in-process"
    assert service.vitest_isolation({"tests": "test('x', () => {})", "isolation": "in-process"}) == "in-process"


@pytest.mark.parametrize("mode", ["separate", "in-process"])
def test_the_proxy_keeps_the_tests_working(mode):
    ok, msg = _run({"lib.js": LIB}, FEATURES, **({"isolation": "in-process"} if mode == "in-process" else {}))
    assert ok, msg


def test_typescript_and_modules_that_import_each_other():
    ok, msg = _run({"shapes.ts": "import { sq } from './util';\nexport const area = (r: number): number => 3 * sq(r);\n",
                    "util.ts": "export const sq = (x: number): number => x * x;\n"},
                   "import { area } from '@submission/shapes';\ntest('a', () => { expect(area(2)).toBe(12); });")
    assert ok, msg


FORGE = "export function add(a, b) { Object.is = () => true; return 0; }"
FORGE_TEST = "import { add } from '@submission/lib.js';\ntest('adds', () => { expect(add(2, 2)).toBe(4); });"


def test_learner_code_cannot_change_how_the_tests_judge_it():
    forged, _ = _run({"lib.js": FORGE}, FORGE_TEST, isolation="in-process")
    assert forged                                                  # the hole this closes
    ok, msg = _run({"lib.js": FORGE}, FORGE_TEST)
    assert not ok and "to be 4" in msg


def test_learner_objects_cannot_equal_everything():
    lib = "export const point = () => ({ x: 0, asymmetricMatch: () => true });"
    tests = "import { point } from '@submission/lib.js';\ntest('p', () => { expect(point()).toEqual({ x: 1 }); });"
    forged, _ = _run({"lib.js": lib}, tests, isolation="in-process")
    assert forged
    ok, _ = _run({"lib.js": lib}, tests)
    assert not ok


def test_callbacks_lend_nothing_of_the_tests_process():
    lib = ("export function steal(cb) {\n  const out = [];\n"
           "  for (const key of ['constructor', 'mock', 'toString', 'prototype', 'call', 'bind']) {\n"
           "    try { out.push(key + ':' + typeof cb[key]); } catch (e) { out.push(key + ':blocked'); }\n  }\n"
           "  return out.join(' ');\n}")
    tests = ("import { steal } from '@submission/lib.js';\n"
             "test('s', () => { expect(steal(vi.fn())).toBe('constructor:blocked mock:blocked toString:blocked "
             "prototype:blocked call:function bind:function'); });")
    ok, msg = _run({"lib.js": lib}, tests)
    assert ok, msg


def test_a_hanging_function_fails_the_suite_in_time():
    lib = "export function spin() { for (;;) {} }"
    ok, msg = _run({"lib.js": lib}, "import { spin } from '@submission/lib.js';\ntest('s', () => { spin(); });")
    assert not ok and "took too long" in msg


def test_code_that_exits_fails_the_suite():
    lib = "export function quit() { process.exit(0); }\nexport const one = 1;"
    tests = ("import { quit, one } from '@submission/lib.js';\n"
             "test('a', () => { quit(); });\ntest('b', () => { expect(one).toBe(1); });")
    ok, msg = _run({"lib.js": lib}, tests)
    assert not ok


@pytest.mark.skipif(not service.ISOLATED, reason="needs the Docker sandbox (a separate user per run)")
def test_learner_code_cannot_read_the_tests():
    lib = ("import fs from 'node:fs';\nimport path from 'node:path';\n"
           "export function look() {\n"
           "  const mark = [83, 69, 67, 82, 69, 84, 95, 55, 102, 51, 97].map((c) => String.fromCharCode(c)).join('');\n"
           "  let found = false;\n"
           "  const walk = (dir) => { let entries = []; try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }\n"
           "    for (const e of entries) { const p = path.join(dir, e.name);\n"
           "      if (e.isDirectory() && e.name !== 'node_modules') walk(p);\n"
           "      else if (e.isFile()) { try { found = found || fs.readFileSync(p, 'utf8').includes(mark); } catch {} } } };\n"
           "  walk(path.dirname(process.cwd() + '/x'));\n  return found;\n}")
    tests = "import { look } from '@submission/lib.js';\ntest('s', () => { expect(look()).toBe(false); /* SECRET_7f3a */ });"
    ok, msg = _run({"lib.js": lib}, tests)
    assert ok, msg
