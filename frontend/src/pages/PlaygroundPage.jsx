import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import CodeEditor from '../components/CodeEditor'
import { Globe, Atom, Clock, Columns2, FileSpreadsheet, FolderOpen, FolderTree, GitBranch, ChevronDown, ChevronRight, Code2, Database, DatabaseZap, FileCode2, Footprints, Keyboard, Leaf, Loader2, NotebookPen, Play, RotateCcw, Rows2, SquareTerminal, Terminal } from 'lucide-react'
import { api } from '../api'
import { Page } from '../components/ui'
import PracticeFiles from '../playground/PracticeFiles'
import { HandoffBanner, useHandoff } from '../playground/HandoffBanner'
import { putHandoff } from '../playground/handoff'
import ShareControls from '../playground/ShareControls'
import EditorSettingsButton from '../components/EditorSettings'
// each of these playgrounds loads only when its tab is opened (you use one at a time)
const SqlPlayground = lazy(() => import('./SqlPlaygroundPage'))
const ScratchNotebook = lazy(() => import('../playground/ScratchNotebook'))
const ReactPlayground = lazy(() => import('../playground/ReactPlayground'))
const SpreadsheetPlayground = lazy(() => import('../playground/SpreadsheetPlayground'))
const GitPlayground = lazy(() => import('../playground/GitPlayground'))
const WebPlayground = lazy(() => import('../playground/WebPlayground'))
import FocusView, { FocusButton, useFocusShortcut } from '../playground/FocusView'
import ShortcutsButton from '../playground/PlaygroundShortcuts'
import { runProblems } from '../lib/problems'
import SplitPane from '../components/SplitPane'
import { confirmDialog } from '../components/Dialog'
import { FileTabs, HistoryModal, OutputPanel, SnippetsModal } from '../playground/CodeProject'
import FileExplorer from '../playground/FileExplorer'
import { LiveAppPanel, OpenAppButton, buildsWebApp, useLiveApp } from '../components/LiveApp'
import { baseName, deleteFolder, dirName, fileLang, historyEntry, loadHistory, normaliseFiles, pushHistory, renameFolder, saveHistory, starterContent } from '../playground/projectFiles'
import { addImport, importLineFor, insertImportLine, jsSpecifier, pythonModuleOf } from '../lib/autoImport'

const Visualizer = lazy(() => import('../components/widgets/Visualizer'))

export const LANGS = {
  python: {
    label: 'Python', icon: SquareTerminal, prism: 'python', tab: 4, file: 'main.py',
    note: 'Python 3.13 on the server, in an isolated sandbox · 10 s limit · standard library plus numpy, pandas and more',
    run: (code, stdin, files) => api.runPython(code, stdin, files),
    examples: [
      ['Hello & input', `name = input("What's your name? ")\nprint(f"Hello, {name}! 👋")\n\nfor i in range(1, 4):\n    print(i, "×", i, "=", i * i)\n`],
      ['Lists & dicts', `orders = [\n    {"id": 1, "city": "Mumbai", "total": 1199.0},\n    {"id": 2, "city": "London", "total": 93.0},\n    {"id": 3, "city": "Mumbai", "total": 59.99},\n]\n\nby_city = {}\nfor o in orders:\n    by_city[o["city"]] = by_city.get(o["city"], 0) + o["total"]\n\nfor city, total in sorted(by_city.items(), key=lambda kv: -kv[1]):\n    print(f"{city:<8} {total:>9.2f}")\n`],
      ['Classes', `from dataclasses import dataclass\n\n@dataclass\nclass Account:\n    owner: str\n    balance: float = 0.0\n\n    def deposit(self, amount: float) -> None:\n        if amount <= 0:\n            raise ValueError("amount must be positive")\n        self.balance += amount\n\nacc = Account("Asha")\nacc.deposit(50)\nprint(acc)\n`],
      ['pandas', `import pandas as pd\n\ndf = pd.DataFrame({\n    "product": ["Kettle", "Hub", "Kettle", "Lamp"],\n    "qty": [2, 1, 1, 3],\n    "price": [59.99, 45.0, 59.99, 35.0],\n})\ndf["revenue"] = df.qty * df.price\nprint(df.groupby("product")["revenue"].sum().sort_values(ascending=False))\n`],
      ['FastAPI app', `from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

app = FastAPI(title="Todo API")
todos: dict[int, dict] = {}


class TodoIn(BaseModel):
    title: str = Field(min_length=1, max_length=100)
    done: bool = False


@app.get("/")
def home():
    return {"message": "Press Run, then Open app and try the routes in the API reference"}


@app.post("/todos", status_code=201)
def add_todo(todo: TodoIn):
    todo_id = len(todos) + 1
    todos[todo_id] = {"id": todo_id, **todo.model_dump()}
    return todos[todo_id]


@app.get("/todos/{todo_id}")
def get_todo(todo_id: int):
    if todo_id not in todos:
        raise HTTPException(status_code=404, detail="Todo not found")
    return todos[todo_id]
`],
      ['Flask app', `from flask import Flask, abort, jsonify, request

# Press Run to start this Flask app as a live server, then Open app to use it in a new tab

app = Flask(__name__)
notes: dict[int, dict] = {1: {"id": 1, "text": "Try GET /notes and POST /notes", "done": False}}


@app.get("/")
def home():
    return {"message": "Notes API", "routes": ["GET /notes", "GET /notes/<id>", "POST /notes", "PATCH /notes/<id>", "DELETE /notes/<id>"]}


@app.get("/notes")
def list_notes():
    done = request.args.get("done")            # /notes?done=true filters
    items = list(notes.values())
    if done is not None:
        items = [n for n in items if n["done"] == (done == "true")]
    return jsonify(items)


@app.get("/notes/<int:note_id>")
def get_note(note_id: int):
    if note_id not in notes:
        abort(404, description="Note not found")
    return notes[note_id]


@app.post("/notes")
def add_note():
    data = request.get_json(silent=True) or {}
    text = str(data.get("text", "")).strip()
    if not text:
        return {"error": "text is required"}, 400
    note_id = max(notes, default=0) + 1
    notes[note_id] = {"id": note_id, "text": text, "done": False}
    return notes[note_id], 201


@app.patch("/notes/<int:note_id>")
def update_note(note_id: int):
    note = notes.get(note_id) or abort(404, description="Note not found")
    data = request.get_json(silent=True) or {}
    if "done" in data:
        note["done"] = bool(data["done"])
    return note


@app.delete("/notes/<int:note_id>")
def delete_note(note_id: int):
    notes.pop(note_id, None) or abort(404, description="Note not found")
    return "", 204


@app.errorhandler(404)
def not_found(err):
    return {"error": err.description}, 404
`],
      ['Django app', `from django.conf import settings
from django.core.wsgi import get_wsgi_application
from django.http import HttpResponse, JsonResponse
from django.urls import path

# Press Run to start this one-file Django site as a live server, then Open app to use it in a new tab

settings.configure(DEBUG=True, SECRET_KEY="only-for-learning", ROOT_URLCONF=__name__, ALLOWED_HOSTS=["*"])

BOOKS = {1: "Dune", 2: "Emma"}


def home(request):
    return HttpResponse("<h1>Books</h1><p>Try <a href='books/'>/books/</a> or <a href='books/2/'>/books/2/</a></p>")


def book_list(request):
    q = request.GET.get("q", "").lower()            # /books/?q=du filters
    return JsonResponse({"books": [title for title in BOOKS.values() if q in title.lower()]})


def book_detail(request, pk):
    if pk not in BOOKS:
        return JsonResponse({"error": "no such book"}, status=404)
    return JsonResponse({"id": pk, "title": BOOKS[pk]})


urlpatterns = [
    path("", home),
    path("books/", book_list),
    path("books/<int:pk>/", book_detail),
]

app = get_wsgi_application()
`],
      ['Redis (Python)', `import fakeredis                                # Redis in memory — on a real server: redis.Redis(decode_responses=True)

r = fakeredis.FakeRedis(decode_responses=True)

r.set("visits", 0)
for _ in range(3):
    r.incr("visits")
print("visits:", r.get("visits"))

r.hset("user:1", mapping={"name": "Asha", "city": "Pune"})
print("user:", r.hgetall("user:1"))

r.set("otp:asha", "482913", ex=60)               # expires in a minute
print("otp ttl:", r.ttl("otp:asha"), "s")

r.zadd("leaderboard", {"asha": 120, "ben": 95, "chen": 150})
print("top 2:", r.zrevrange("leaderboard", 0, 1, withscores=True))
`],
    ],
  },
  javascript: {
    label: 'JavaScript', icon: Code2, prism: 'javascript', tab: 2, file: 'main.mjs',
    note: 'Node.js on the server, in an isolated sandbox · ES modules and top-level await · 10 s limit',
    run: (code, stdin, files) => api.runJavaScript(code, stdin, null, files),
    examples: [
      ['Hello & arrays', `const scores = [72, 95, 58, 88, 64]\n\nconst passed = scores.filter((s) => s >= 70)\nconst average = scores.reduce((a, b) => a + b, 0) / scores.length\n\nconsole.log('Passed:', passed)\nconsole.log('Average:', average.toFixed(1))\nconsole.log('Sorted:', scores.toSorted((a, b) => b - a))\n`],
      ['Objects & classes', `class Cart {\n  #items = new Map()\n\n  add(name, price, qty = 1) {\n    const item = this.#items.get(name) ?? { price, qty: 0 }\n    item.qty += qty\n    this.#items.set(name, item)\n    return this\n  }\n\n  get total() {\n    return [...this.#items.values()].reduce((sum, i) => sum + i.price * i.qty, 0)\n  }\n}\n\nconst cart = new Cart().add('Kettle', 59.99).add('Lamp', 35, 2)\nconsole.log(\`Total: \${cart.total.toFixed(2)}\`)\n`],
      ['Async / await', `const wait = (ms, value) => new Promise((resolve) => setTimeout(() => resolve(value), ms))\n\nconsole.time('parallel')\nconst [a, b, c] = await Promise.all([wait(300, 'users'), wait(200, 'orders'), wait(100, 'stock')])\nconsole.timeEnd('parallel')\nconsole.log(a, b, c)\n`],
      ['Read input', `import { readFileSync } from 'node:fs'\n\nconst lines = readFileSync(0, 'utf8').trim().split('\\n')\nconst numbers = lines.map(Number)\nconsole.log('Sum of input:', numbers.reduce((a, b) => a + b, 0))\n`],
    ],
    stdinExample: '10\n20\n12',
  },
  typescript: {
    label: 'TypeScript', icon: FileCode2, prism: 'typescript', tab: 2, file: 'main.ts',
    note: 'Type-checked with tsc --strict, then run with Node.js in the sandbox · type errors are shown but the code still runs',
    run: (code, stdin, files) => api.runTypeScript(code, stdin, files),
    examples: [
      ['Types & functions', `type Order = { id: number; city: string; total: number }\n\nconst orders: Order[] = [\n  { id: 1, city: 'Mumbai', total: 1199 },\n  { id: 2, city: 'London', total: 93 },\n]\n\nfunction totalFor(city: string, list: Order[]): number {\n  return list.filter((o) => o.city === city).reduce((sum, o) => sum + o.total, 0)\n}\n\nconsole.log(totalFor('Mumbai', orders))\n`],
      ['Catch a type error', `interface User {\n  name: string\n  email?: string\n}\n\nfunction domain(user: User): string {\n  // ❌ email might be undefined — tsc --strict will flag this line\n  return user.email.split('@')[1]\n}\n\nconsole.log(domain({ name: 'Asha', email: 'asha@example.com' }))\n`],
      ['Generics', `function groupBy<T, K extends string>(items: T[], key: (item: T) => K): Record<K, T[]> {\n  const out = {} as Record<K, T[]>\n  for (const item of items) (out[key(item)] ??= []).push(item)\n  return out\n}\n\nconst people = [{ name: 'Asha', team: 'web' }, { name: 'Ben', team: 'data' }, { name: 'Chloé', team: 'web' }]\nconsole.log(groupBy(people, (p) => p.team))\n`],
      ['Discriminated unions', `type Shape =\n  | { kind: 'circle'; radius: number }\n  | { kind: 'rect'; width: number; height: number }\n\nfunction area(s: Shape): number {\n  switch (s.kind) {\n    case 'circle': return Math.PI * s.radius ** 2\n    case 'rect': return s.width * s.height\n  }\n}\n\nconsole.log(area({ kind: 'circle', radius: 2 }).toFixed(2), area({ kind: 'rect', width: 3, height: 4 }))\n`],
    ],
  },
  web: { label: 'HTML & CSS', icon: Globe },
  react: { label: 'React', icon: Atom },
  notebook: { label: 'Python notebook', icon: NotebookPen },
  spreadsheet: { label: 'Spreadsheet', icon: FileSpreadsheet },
  git: { label: 'Git', icon: GitBranch },
  bash: {
    label: 'Bash', icon: Terminal, prism: 'bash', tab: 2, file: 'script.sh', files: true,
    note: 'GNU bash with coreutils, grep, sed, awk, find, jq and friends, in an isolated sandbox · no network · 10 s limit',
    run: (code, stdin, files) => api.runShell(code, stdin, true, files),
    examples: [
      ['Look around', `pwd\nls -la\necho\necho "Every file, with its line count:"\nfind . -type f | sort | xargs wc -l\n`],
      ['grep & pipes', `# The first few errors\ngrep ERROR logs/app.log | head -n 5\n\necho\necho "Errors per service:"\ngrep ERROR logs/app.log | awk '{print $4}' | sort | uniq -c | sort -rn\n\necho\necho "Warnings and errors per hour:"\ngrep -E 'WARN|ERROR' logs/app.log | cut -c12-13 | sort | uniq -c\n`],
      ['Access-log report', `log=logs/access.log\n\necho "Requests: $(wc -l < "$log" | tr -d ' ')"\necho\necho "Status codes:"\nawk '{print $9}' "$log" | sort | uniq -c | sort -rn\n\necho\necho "Top 3 IP addresses:"\nawk '{print $1}' "$log" | sort | uniq -c | sort -rn | head -n 3\n\necho\necho "Paths that failed (4xx/5xx):"\nawk '$9 >= 400 {print $9, $7}' "$log" | sort | uniq -c | sort -rn\n`],
      ['CSV with awk', `# Revenue per city from data/sales.csv (qty × unit_price × (1 − discount))\nawk -F, 'NR > 1 { rev[$3] += $6 * $7 * (1 - $8) }\n  END { for (c in rev) printf "%-8s %9.2f\\n", c, rev[c] }' data/sales.csv | sort -k2 -rn\n\necho\necho "Orders per category:"\ntail -n +2 data/sales.csv | cut -d, -f5 | sort | uniq -c\n`],
      ['Loops & functions', `#!/usr/bin/env bash\nset -euo pipefail\n\n# A function with a local variable and a return value via echo\ncount_lines() {\n  local file=$1\n  wc -l < "$file" | tr -d ' '\n}\n\nfor f in logs/*.log notes/*; do\n  n=$(count_lines "$f")\n  if (( n > 100 )); then size="big"; else size="small"; fi\n  printf "%-20s %5s lines  (%s)\\n" "$f" "$n" "$size"\ndone\n`],
      ['sed, find & jq', `# Edit a copy of the config in place (the next run starts fresh again)\nsed -i 's/debug = false/debug = true/; s/port = 8080/port = 9000/' project/config.ini\ngrep -E 'debug|port' project/config.ini\n\necho\necho "TODOs left in the project:"\ngrep -rn TODO project notes\n\necho\necho "Busy servers (CPU > 70%):"\njq -r '.[] | select(.cpu > 70) | "\\(.name)\\t\\(.cpu)%"' data/servers.json\n\necho\necho "Python files and their sizes:"\nfind . -name '*.py' -exec wc -c {} +\n`],
      ['Run a script', `cat scripts/backup.sh\necho "-----"\n./scripts/backup.sh\nls -R backup\n`],
    ],
  },
  // mongosh commands on a real MongoDB server (backend/app/mongo_cli.py). Each Run starts an empty server of its own.
  mongodb: {
    label: 'MongoDB', icon: Leaf, prism: 'javascript', tab: 2, file: 'commands.mongodb', plain: true,
    note: 'mongosh commands on a real MongoDB server · each Run starts from an empty one · // starts a comment',
    run: (code) => api.runMongo(code),
    examples: [
      ['Insert & find', `use shop

// Collections appear when you add the first document
db.books.insertMany([
  { title: "Dune", author: "Frank Herbert", year: 1965, price: 12.5, tags: ["sci-fi", "classic"] },
  { title: "Emma", author: "Jane Austen", year: 1815, price: 8, tags: ["classic"] },
  { title: "Circe", author: "Madeline Miller", year: 2018, price: 11, tags: ["myth"] }
])

// A filter, the fields to show, a sort order
db.books.find({ year: { $gt: 1900 } }, { _id: 0, title: 1, year: 1 })
  .sort({ year: -1 })

db.books.find({ tags: "classic" }, { _id: 0, title: 1 })
db.books.findOne({ title: "Emma" })
db.books.countDocuments({ price: { $lt: 12 } })
show collections
`],
      ['Update & delete', `use shop
db.items.insertMany([
  { _id: "pen", stock: 40, price: 2 },
  { _id: "mug", stock: 3, price: 9 },
  { _id: "bag", stock: 0, price: 25 }
])

db.items.updateOne({ _id: "pen" }, { $inc: { stock: -5 }, $set: { sale: true } })
db.items.updateMany({ stock: { $lt: 5 } }, { $set: { reorder: true } })
db.items.updateOne({ _id: "pen" }, { $push: { reviews: { stars: 5, by: "Asha" } } })

// Upsert: change it, or add it if it isn't there
db.items.updateOne({ _id: "cap" }, { $inc: { stock: 10 } }, { upsert: true })

db.items.deleteOne({ stock: 0 })
db.items.find()
`],
      ['Aggregation', `use shop
db.orders.insertMany([
  { city: "Pune", customer: "asha", items: [{ sku: "pen", qty: 3, price: 2 }, { sku: "mug", qty: 1, price: 9 }] },
  { city: "Pune", customer: "ben", items: [{ sku: "bag", qty: 1, price: 25 }] },
  { city: "Delhi", customer: "chen", items: [{ sku: "mug", qty: 2, price: 9 }] }
])

// Revenue per city: one row per item, then add up
db.orders.aggregate([
  { $unwind: "$items" },
  { $group: {
      _id: "$city",
      revenue: { $sum: { $multiply: ["$items.qty", "$items.price"] } },
      customers: { $addToSet: "$customer" }
  } },
  { $project: { _id: 0, city: "$_id", revenue: 1, customers: { $size: "$customers" } } },
  { $sort: { revenue: -1 } }
])
`],
      ['Joins', `use school
db.courses.insertMany([
  { _id: "py", name: "Python", teacher: 1 },
  { _id: "db", name: "Databases", teacher: 2 }
])
db.teachers.insertMany([{ _id: 1, name: "Meera" }, { _id: 2, name: "Tom" }])

db.courses.aggregate([
  { $lookup: { from: "teachers", localField: "teacher", foreignField: "_id", as: "teacher" } },
  { $set: { teacher: { $first: "$teacher.name" } } }
])
`],
      ['Indexes & explain', `use shop
db.users.insertMany(Array.from({ length: 5000 }, (_, i) => ({ email: "user" + i + "@example.com", age: i % 80 }))).acknowledged

// Without an index MongoDB reads every document
const before = db.users.find({ email: "user42@example.com" }).explain("executionStats").executionStats
print("documents read:", before.totalDocsExamined)

db.users.createIndex({ email: 1 }, { unique: true })
const after = db.users.find({ email: "user42@example.com" }).explain("executionStats").executionStats
print("documents read:", after.totalDocsExamined)

// The unique index also refuses a second one
db.users.insertOne({ email: "user42@example.com" })
`],
      ['Transactions', `use bank
db.accounts.insertMany([{ _id: "asha", balance: 100 }, { _id: "ben", balance: 20 }])

const session = db.getMongo().startSession()
const accounts = session.getDatabase("bank").accounts
session.startTransaction()
accounts.updateOne({ _id: "asha" }, { $inc: { balance: -30 } })
accounts.updateOne({ _id: "ben" }, { $inc: { balance: 30 } })
db.accounts.find()              // outside the transaction nothing has changed yet
session.commitTransaction()
db.accounts.find()
`],
    ],
  },
  // Redis commands, one per line, as you'd type them in redis-cli — replies printed the same way. Each Run starts
  // from an empty in-memory server (fakeredis); `plain`: one file, no program input.
  redis: {
    label: 'Redis', icon: DatabaseZap, prism: 'text', tab: 2, file: 'commands.redis', plain: true,
    note: 'Redis commands, one per line, like redis-cli · each Run starts from an empty in-memory server · # starts a comment',
    run: (code) => api.runRedis(code),
    examples: [
      ['Strings & keys', `# Strings: the simplest value
SET greeting "hello world"
GET greeting
APPEND greeting "!"
GET greeting
STRLEN greeting

# Counters are atomic
INCR page:views
INCR page:views
INCRBY page:views 10

# Several keys at once, and what exists
MSET city Pune country India
MGET city country missing
EXISTS city missing
DEL city
KEYS *
`],
      ['Expiry (TTL)', `# Keys that disappear on their own
SET session:abc user-42 EX 30
TTL session:abc
PTTL session:abc

SET otp:asha 482913
EXPIRE otp:asha 60
TTL otp:asha
PERSIST otp:asha
TTL otp:asha

# -2 = no such key, -1 = no expiry
TTL nothing
SET forever 1
TTL forever

# SET only if missing (NX) — the basis of locks
SET lock:report me NX EX 10
SET lock:report you NX EX 10
GET lock:report
`],
      ['Hashes & lists', `# Hash: an object with fields
HSET user:1 name Asha city Pune points 10
HGET user:1 name
HINCRBY user:1 points 5
HGETALL user:1
HEXISTS user:1 email

# List: a queue (push right, pop left)
RPUSH jobs email resize report
LLEN jobs
LPOP jobs
LRANGE jobs 0 -1

# Keep only the 3 newest items
LPUSH recent a b c d e
LTRIM recent 0 2
LRANGE recent 0 -1
`],
      ['Sets & leaderboards', `# Set: unique members
SADD tags:post:1 redis python cache
SADD tags:post:2 python flask
SISMEMBER tags:post:1 redis
SINTER tags:post:1 tags:post:2
SCARD tags:post:1

# Sorted set: members ranked by score
ZADD leaderboard 120 asha 95 ben 150 chen 80 dev
ZINCRBY leaderboard 40 ben
ZREVRANGE leaderboard 0 2 WITHSCORES
ZREVRANK leaderboard ben
ZSCORE leaderboard asha
ZRANGEBYSCORE leaderboard 90 130
`],
      ['Transactions', `# MULTI queues commands; EXEC runs them all at once, in order
SET stock:tv 2
MULTI
DECR stock:tv
RPUSH orders asha
EXEC
GET stock:tv
LRANGE orders 0 -1

# DISCARD throws the queue away
MULTI
DECR stock:tv
DISCARD
GET stock:tv

# A wrong command inside MULTI fails only itself
MULTI
INCR stock:tv
LPUSH stock:tv oops
EXEC
`],
      ['Streams', `# A stream is an append-only log
XADD orders * user asha total 499
XADD orders * user ben total 120
XLEN orders
XRANGE orders - +

# A consumer group shares the work between workers
XGROUP CREATE orders workers 0
XREADGROUP GROUP workers worker-a COUNT 1 STREAMS orders >
XPENDING orders workers
`],
    ],
  },
  postgresql: { label: 'PostgreSQL', icon: Database },
}

const key = (lang) => `skillforge.playground.${lang}`
const load = (lang) => { try { return JSON.parse(localStorage.getItem(key(lang))) } catch { return null } }
const save = (lang, value) => { try { localStorage.setItem(key(lang), JSON.stringify(value)) } catch { /* not remembered */ } }

const LAYOUT_KEY = 'skillforge.playground.layout'
const EXPLORER_KEY = 'skillforge.playground.explorer'
const readExplorer = () => { try { return localStorage.getItem(EXPLORER_KEY) !== '0' } catch { return true } }
const readLayout = () => { try { return localStorage.getItem(LAYOUT_KEY) === 'side' ? 'side' : 'stack' } catch { return 'stack' } }

function CodePlayground({ lang, onShareData }) {
  const cfg = LANGS[lang]
  const { handoff, backup, close } = useHandoff(lang, load(lang))
  const saved = handoff ? { code: handoff.payload.code, stdin: handoff.payload.stdin || '', files: handoff.payload.files, folders: handoff.payload.folders } : load(lang)
  // files[0] is the file that runs (main.py…); the others are written next to it — `from utils import add` works
  const [files, setFiles] = useState(() => normaliseFiles(cfg.file, saved?.code ?? cfg.examples[0][1], saved?.files))
  const [active, setActive] = useState(() => (saved?.active && files.some((f) => f.name === saved.active) ? saved.active : cfg.file))
  // empty folders you made (folders with files in them come from the paths); the open editor tabs; the explorer
  const [folders, setFolders] = useState(() => (Array.isArray(saved?.folders) ? saved.folders.filter((d) => typeof d === 'string') : []))
  const [openTabs, setOpenTabs] = useState(() => {
    const names = files.map((f) => f.name)
    const list = Array.isArray(saved?.open) ? saved.open.filter((n) => names.includes(n)) : names
    return [...new Set([cfg.file, ...list, ...(names.includes(active) ? [active] : [])])]
  })
  const [showExplorer, setShowExplorer] = useState(readExplorer)
  const [stdin, setStdin] = useState(saved?.stdin ?? '')
  const [showInput, setShowInput] = useState(Boolean(saved?.stdin))
  const [out, setOut] = useState(null)
  const [running, setRunning] = useState(false)
  const [viz, setViz] = useState(0)                      // >0: the step-through visualizer is open (each click re-runs it)
  const [focus, setFocus] = useState(false)
  const [layout, setLayout] = useState(readLayout)
  const [history, setHistory] = useState(() => loadHistory(lang))
  const [modal, setModal] = useState(null)               // 'history' | 'snippets' | null
  const [snippet, setSnippet] = useState(handoff ? null : saved?.snippet || null)   // { id, title } — the saved snippet open in the editor
  const [note, setNote] = useState(null)                  // { text, tone } — "Saved to …" next to the file name
  const anchor = useRef(null)
  const ctrls = useRef({})                                // file name → editor handle (goto, format, focus)
  const [showFiles, setShowFiles] = useState(true)
  useFocusShortcut(anchor, focus, () => setFocus((f) => !f))

  const code = files[0].content
  const extra = files.slice(1)
  // Python code that builds a FastAPI app gets "Open app": it runs as a live server, opened in a new tab at its API reference (/scalar)
  const filesRef = useRef(files)
  filesRef.current = files
  const appApi = useMemo(() => ({
    start: () => api.startPlaygroundApp(filesRef.current[0].content, filesRef.current.slice(1).map(({ name, content }) => ({ name, content }))),
    status: () => api.playgroundAppStatus(),
    stop: () => api.stopPlaygroundApp(),
  }), [])
  const webApp = lang === 'python' && buildsWebApp(files.map((f) => f.content))
  const live = useLiveApp(appApi, webApp)
  const appButton = webApp && <OpenAppButton live={live} disabled={running} />
  const setCode = (v) => setFiles((fs) => [{ ...fs[0], content: v }, ...fs.slice(1)])
  const setFileContent = (name, v) => setFiles((fs) => fs.map((f) => (f.name === name ? { ...f, content: v } : f)))
  const ctrl = (name) => (ctrls.current[name] ||= { current: null })

  useEffect(() => { save(lang, { code, stdin, files: extra, folders, open: openTabs, active, snippet }) }, [lang, code, stdin, files, folders, openTabs, active, snippet]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onShareData?.(() => ({ code, stdin, ...(extra.length ? { files: extra } : {}), ...(folders.length ? { folders } : {}) })) })
  useEffect(() => { try { localStorage.setItem(EXPLORER_KEY, showExplorer ? '1' : '0') } catch { /* not remembered */ } }, [showExplorer])
  useEffect(() => { if (!note) return undefined; const t = setTimeout(() => setNote(null), note.tone === 'bad' ? 6000 : 2500); return () => clearTimeout(t) }, [note])
  useEffect(() => { try { localStorage.setItem(LAYOUT_KEY, layout) } catch { /* not remembered */ } }, [layout])

  const run = async () => {
    setRunning(true)
    const ran = files
    let result
    try {
      result = await cfg.run(ran[0].content, stdin, ran.slice(1))
    } catch (e) {
      result = { stdout: '', stderr: e.message, exit_code: -1, duration_ms: 0 }
    } finally {
      setRunning(false)
    }
    setOut(result)
    setHistory((h) => { const next = pushHistory(h, historyEntry(ran, stdin, result)); saveHistory(lang, next); return next })
  }
  // open a file in a tab (and show it)
  const openFile = (name) => { setOpenTabs((t) => (t.includes(name) ? t : [...t, name])); setActive(name) }
  const closeTab = (name) => {
    if (name === cfg.file) return
    setOpenTabs((t) => {
      const i = t.indexOf(name)
      const next = t.filter((n) => n !== name)
      if (active === name) setActive(next[Math.min(i, next.length - 1)] || cfg.file)
      return next
    })
  }
  const loadExample = (src) => {
    setCode(src); setOut(null); openFile(cfg.file)
    if (src.includes('input(') || src.includes('readFileSync(0')) {
      setShowInput(true)
      if (!stdin) setStdin(cfg.stdinExample || 'Asha')
    }
  }
  // jump from the output (or a type error) to a file's line
  const jumpTo = (file, line, col) => {
    const name = files.some((f) => f.name === file) ? file : cfg.file
    openFile(name)
    setTimeout(() => ctrl(name).current?.goto(line, col), 30)          // after the tab is shown
  }

  // ⌘/Ctrl + S: save to the open snippet (on your account); with none open, the snippets list opens to name it
  const payload = () => ({ files: files.map((f) => ({ name: f.name, content: f.content })), stdin })
  const saveNow = async () => {
    if (!snippet) { setModal('snippets'); return }
    try { const s = await api.saveSnippet(snippet.id, payload()); setSnippet({ id: s.id, title: s.title }); setNote({ text: `Saved to “${s.title}” ✓` }) }
    catch (e) { setNote({ text: e.message, tone: 'bad' }) }
  }
  const differs = (list, input = '') => JSON.stringify(list.map((f) => [f.name, f.content])) !== JSON.stringify(files.map((f) => [f.name, f.content])) || input !== stdin
  const replaceAll = async (list, input, what) => {
    if (differs(list, input) && files.some((f) => f.content.trim()) && !(await confirmDialog({ title: `Open ${what}?`, message: 'It replaces the code in the editor. Your current code is in the run history if you ran it.', confirmLabel: 'Open' }))) return false
    setFiles(normaliseFiles(cfg.file, list[0]?.content ?? '', list.slice(1)))
    setFolders([]); setOpenTabs([cfg.file])
    setActive(cfg.file)
    setStdin(input || '')
    if (input) setShowInput(true)
    return true
  }
  const openSnippet = async (s) => {
    const files0 = s.files.map((f, i) => (i === 0 ? { ...f, name: cfg.file } : f))
    if (!(await replaceAll(files0, s.stdin, `“${s.title}”`))) return false
    setSnippet({ id: s.id, title: s.title }); setOut(null)
    return true
  }
  const restoreRun = async (r) => {
    if (await replaceAll(r.files, r.stdin, 'the code of that run')) { setOut(r.out); setModal(null) }
  }

  // files and folders: add, rename / move, delete (the explorer)
  const keepFolder = (path) => { const d = dirName(path); if (d) setFolders((fs) => (fs.includes(d) ? fs : [...fs, d])) }
  const addFile = (name) => { setFiles((fs) => [...fs, { name, content: starterContent(lang, name) }]); openFile(name) }
  const addFolder = (path) => {
    setFolders((fs) => [...fs, path])
    // a Python folder is a package: __init__.py makes that plain (and `import mypackage` work on any Python)
    if (lang === 'python' && files.length <= 20) setFiles((fs) => [...fs, { name: `${path}/__init__.py`, content: starterContent(lang, `${path}/__init__.py`) }])
  }
  const renameFile = (from, to) => {
    setFiles((fs) => fs.map((f) => (f.name === from ? { ...f, name: to } : f)))
    setOpenTabs((t) => t.map((n) => (n === from ? to : n)))
    if (active === from) setActive(to)
    keepFolder(from)
    delete ctrls.current[from]
  }
  const moveFolder = (from, to) => {
    const next = renameFolder(files, folders, from, to)
    const move = (p) => (p === from ? to : p.startsWith(`${from}/`) ? to + p.slice(from.length) : p)
    setFiles(next.files); setFolders(next.folders)
    setOpenTabs((t) => t.map(move))
    setActive((a) => move(a))
    keepFolder(from)
    for (const k of Object.keys(ctrls.current)) if (k.startsWith(`${from}/`)) delete ctrls.current[k]
  }
  const deleteFile = async (name) => {
    const f = files.find((x) => x.name === name)
    if (f?.content.trim() && f.content !== starterContent(lang, name) && !(await confirmDialog({ title: `Delete ${name}?`, message: 'Its code is removed from this tab (a saved snippet keeps its own copy until you save again).', confirmLabel: 'Delete', danger: true }))) return
    setFiles((fs) => fs.filter((x) => x.name !== name)); closeTab(name); keepFolder(name); delete ctrls.current[name]
  }
  const removeFolder = async (path) => {
    const gone = files.filter((f) => f.name.startsWith(`${path}/`))
    if (gone.some((f) => f.content.trim() && f.content !== starterContent(lang, f.name))
      && !(await confirmDialog({ title: `Delete ${path}/?`, message: `The folder and its ${gone.length} file${gone.length === 1 ? '' : 's'} are removed from this tab.`, confirmLabel: 'Delete', danger: true }))) return
    const next = deleteFolder(files, folders, path)
    setFiles(next.files); setFolders(next.folders)
    setOpenTabs((t) => t.filter((n) => !next.removed.includes(n)))
    if (next.removed.includes(active)) setActive(cfg.file)
    keepFolder(path)
  }
  // the explorer's "Import into …": the import line goes into the file you're editing (or the main file)
  const importInto = (path, name) => {
    const codeFile = (n) => fileLang(lang, n) === (lang === 'bash' ? 'bash' : lang)
    const target = codeFile(active) ? active : cfg.file
    const src = files.find((f) => f.name === target)?.content ?? ''
    let change = null
    const line = importLineFor(lang, target, path, name)
    if (name && lang === 'python') change = addImport('python', src, { kind: 'from', module: pythonModuleOf(path), name })
    else if (name && lang !== 'bash') change = addImport(lang, src, { kind: 'from', module: jsSpecifier(lang, target, path), name })
    else if (line) change = insertImportLine(lang, src, line)
    if (!change) { setNote({ text: `${baseName(target)} already has it`, tone: 'good' }); openFile(target); return }
    setFileContent(target, src.slice(0, change.from) + change.insert + src.slice(change.to))
    openFile(target)
    setNote({ text: `Added to ${baseName(target)}: ${line}` })
    setTimeout(() => ctrl(target).current?.focus(), 30)
  }

  const problemsFor = useMemo(() => Object.fromEntries(files.map((f) => [f.name, runProblems(lang, out, f.name)])), [lang, out, files])
  const problemCount = useMemo(() => Object.fromEntries(Object.entries(problemsFor).map(([k, v]) => [k, v.length])), [problemsFor])
  const canRestore = backup?.code != null && backup.code !== handoff?.payload.code
  const reset = async () => {
    if ((files.length > 1 || folders.length) && !(await confirmDialog({ title: 'Reset this tab?', message: `The first example goes back in ${cfg.file} and the other files and folders are removed.`, confirmLabel: 'Reset', danger: true }))) return
    setFiles(normaliseFiles(cfg.file, cfg.examples[0][1], [])); setFolders([]); setOpenTabs([cfg.file]); setActive(cfg.file); setStdin(''); setOut(null); setSnippet(null)
  }
  const stdinPlaceholder = lang === 'python' ? 'Text your program reads with input(), one value per line' : lang === 'bash' ? 'Text your script reads with read or cat' : 'Text your program reads from standard input'
  const status = (
    <>
      {running && <span className="muted small">Running in the sandbox…</span>}
      {!running && out && (
        <span className={`status ${out.exit_code === 0 ? 's-good' : 's-bad'}`}>{out.exit_code === 0 ? '✓ finished' : `✗ exit code ${out.exit_code}`} · {out.duration_ms} ms</span>
      )}
    </>
  )
  const runButton = webApp ? null : <button className="btn btn-run" onClick={run} disabled={running}>{running ? <Loader2 size={16} className="spin" /> : <Play size={16} />} Run</button>
  const canViz = ['python', 'javascript', 'typescript', 'bash', 'redis', 'mongodb'].includes(lang) && !webApp
  const vizButton = canViz && (
    <button type="button" className="btn btn-ghost" onClick={() => setViz((n) => n + 1)}
      title={lang === 'redis' ? 'Run the commands one at a time and see every key after each' : lang === 'mongodb' ? 'Run the commands one at a time and see every document after each' : 'Run the code one line at a time and see the variables and objects'}>
      <Footprints size={16} /> Visualize
    </button>
  )
  const vizPanel = canViz && viz > 0 && (
    <Suspense fallback={<div className="viz-loading muted"><Loader2 size={16} className="spin" /> Loading…</div>}>
      <Visualizer key={viz} language={lang} practice={lang === 'bash'} code={files[0].content} stdin={stdin}
        files={files.slice(1).map((f) => ({ name: f.name, content: f.content }))} mainName={files[0].name} onClose={() => setViz(0)} />
    </Suspense>
  )
  const fileNames = files.map((f) => f.name)
  const openFiles = openTabs.map((n) => files.find((f) => f.name === n)).filter(Boolean)
  const editors = (minHeight) => (
    <div className={`pg-ide ${showExplorer && !cfg.plain ? 'with-fx' : ''}`}>
      {showExplorer && !cfg.plain && (
        <FileExplorer lang={lang} files={files} folders={folders} mainName={cfg.file} current={active} problemsByFile={problemCount}
          onOpen={openFile} onCreateFile={addFile} onCreateFolder={addFolder} onRenameFile={renameFile} onRenameFolder={moveFolder}
          onDeleteFile={deleteFile} onDeleteFolder={removeFolder} onImport={importInto} onHide={() => setShowExplorer(false)} />
      )}
      <div className="pg-ide-main">
        <FileTabs files={openFiles} mainName={cfg.file} active={active} onSelect={setActive} onClose={closeTab} problemsByFile={problemCount}
          explorerShown={showExplorer || cfg.plain} onShowExplorer={() => setShowExplorer(true)} />
        {files.map((f) => (
          <div key={f.name} className="pg-file-editor" hidden={f.name !== active}>
            <CodeEditor value={f.content} onChange={(v) => setFileContent(f.name, v)} lang={fileLang(lang === 'bash' ? 'bash' : lang, f.name)} tabSize={cfg.tab} onRun={webApp ? live.restart : run}
              minHeight={minHeight} label={`${f.name} — ${cfg.label} code`} problems={problemsFor[f.name]} files={files} fileName={f.name} controller={ctrl(f.name)} onSave={saveNow} />
          </div>
        ))}
      </div>
    </div>
  )
  const output = (
    <OutputPanel lang={lang} out={out} running={running} files={fileNames} onJump={jumpTo} onClear={() => setOut(null)}
      getFiles={() => files.map((f) => ({ name: f.name, content: f.content }))}
      emptyHint="Run your code (⌘/Ctrl + Enter) to see the output here." />
  )
  const tools = (small) => (
    <>
      <button type="button" className={`btn btn-ghost ${small ? 'btn-xs' : 'btn-sm'}`} onClick={() => setModal('snippets')} title="Save this code to your account, or open a saved snippet (⌘/Ctrl + S saves)">
        <FolderOpen size={small ? 13 : 14} /> Snippets
      </button>
      <button type="button" className={`btn btn-ghost ${small ? 'btn-xs' : 'btn-sm'}`} onClick={() => setModal('history')} title="Your last runs: their code, input and output">
        <Clock size={small ? 13 : 14} /> History{history.length ? ` · ${history.length}` : ''}
      </button>
    </>
  )
  const modals = (
    <>
      {modal === 'history' && <HistoryModal runs={history} onClose={() => setModal(null)} onShow={(r) => { setOut(r.out); setModal(null) }} onRestore={restoreRun}
        onClear={async () => { if (await confirmDialog({ title: 'Clear the run history?', message: `Every kept run of the ${cfg.label} tab is removed from this browser.`, confirmLabel: 'Clear', danger: true })) { setHistory([]); saveHistory(lang, []) } }} />}
      {modal === 'snippets' && <SnippetsModal lang={lang} label={cfg.label} current={snippet} getPayload={payload} onClose={() => setModal(null)} onOpen={openSnippet}
        onSaved={(s, opts) => { setSnippet(s ? { id: s.id, title: s.title } : null); if (s && !opts?.quiet) setNote({ text: `Saved to “${s.title}” ✓` }) }} />}
    </>
  )
  const where = (
    <>
      {snippet && <span className="pg-snip-name" title="The saved snippet open in the editor — ⌘/Ctrl + S saves to it">· {snippet.title}</span>}
      {note && <span className={`pg-save-note ${note.tone === 'bad' ? 'bad' : 'good'}`} role="status">{note.text}</span>}
    </>
  )

  const layoutButton = (size) => {
    const beside = layout === 'side'
    return (
      <button type="button" className="icon-btn" onClick={() => setLayout(beside ? 'stack' : 'side')} aria-pressed={beside}
        title={beside ? 'Output under the code' : 'Output beside the code'} aria-label={beside ? 'Show the output under the code' : 'Show the output beside the code'}>
        {beside ? <Rows2 size={size} /> : <Columns2 size={size} />}
      </button>
    )
  }

  if (focus) {
    return (
      <div className="pg-lang" ref={anchor}>
        <div className="pgf-placeholder card">
          <span className="muted">Focus view is on.</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFocus(false)}>Leave focus view</button>
        </div>
        <FocusView anchor={anchor} onClose={() => setFocus(false)} label={`${cfg.label} focus view`} beside={layout === 'side'}
          head={(
            <>
              <span className="pg-badge"><cfg.icon size={14} /> {cfg.label}</span>
              {where}
              {runButton}
              {vizButton}
              {appButton}
              <span className="pgf-status">{status}</span>
              <span className="grow" />
              <span className="muted small pgf-hint">⌘/Ctrl + Enter runs · ⌘/Ctrl + Shift + F leaves</span>
              {tools(true)}
              {cfg.files && (
                <button type="button" className={`btn btn-ghost btn-xs ${showFiles ? 'on' : ''}`} onClick={() => setShowFiles((v) => !v)} aria-pressed={showFiles}
                  title="Show the practice files next to the editor"><FolderTree size={13} /> Practice files</button>
              )}
              {!cfg.plain && (
                <button type="button" className={`btn btn-ghost btn-xs ${showInput ? 'on' : ''}`} onClick={() => setShowInput((v) => !v)} aria-pressed={showInput}
                  title="Show the program input (stdin) next to the output"><Keyboard size={13} /> Input{stdin ? ` · ${stdin.split('\n').length}` : ''}</button>
              )}
              {layoutButton(15)}
              <button className="icon-btn" onClick={reset} title="Reset to the first example" aria-label="Reset to the first example"><RotateCcw size={15} /></button>
              <EditorSettingsButton compact />
              <FocusButton on onToggle={() => setFocus(false)} />
            </>
          )}
          editor={<div className="pgf-code-files">{editors(120)}</div>}
          aside={cfg.files && showFiles ? <PracticeFiles onInsert={(cmd) => setCode((c) => `${c.replace(/\s*$/, '')}${c.trim() ? '\n' : ''}${cmd}\n`)} /> : null}
          dock={(
            <>
              <div className="pgf-pane pgf-out">{vizPanel || output}</div>
              {showInput && !cfg.plain && (
                <section className="pgf-pane pgf-in" aria-label="Program input">
                  <div className="pgf-label"><Keyboard size={13} /> Input (stdin)</div>
                  <textarea className="pg-stdin" value={stdin} onChange={(e) => setStdin(e.target.value)} spellCheck={false} placeholder={stdinPlaceholder} />
                </section>
              )}
            </>
          )} />
        {modals}
      </div>
    )
  }

  const side = layout === 'side'
  const editorBlock = (
    <div className="pg-code-col">
      <div className="pg-editor">{editors(side ? 420 : 260)}</div>
      {!cfg.plain && <button type="button" className="pg-stdin-toggle link-btn small" onClick={() => setShowInput((s) => !s)} aria-expanded={showInput}>
        {showInput ? <ChevronDown size={14} /> : <ChevronRight size={14} />} <Keyboard size={14} /> Program input (stdin){stdin ? ` · ${stdin.split('\n').length} line${stdin.split('\n').length === 1 ? '' : 's'}` : ''}
      </button>}
      {showInput && !cfg.plain && (
        <textarea className="pg-stdin" value={stdin} onChange={(e) => setStdin(e.target.value)} rows={3} spellCheck={false} placeholder={stdinPlaceholder} />
      )}
      <div className="pyrun-bar">
        {runButton}
        {vizButton}
        {appButton}
        {status}
      </div>
    </div>
  )
  return (
    <div className="pg-lang" ref={anchor}>
      <HandoffBanner info={handoff} onClose={close} onRestore={canRestore ? () => { setCode(backup.code); setStdin(backup.stdin || ''); setOut(null) } : null} />
      <p className="muted small pg-note">{cfg.note}</p>
      <div className="pg-examples">
        <span className="muted small">Examples:</span>
        {cfg.examples.map(([label, src]) => <button key={label} type="button" className="chip-btn" onClick={() => loadExample(src)}>{label}</button>)}
      </div>
      {cfg.files && <PracticeFiles onInsert={(cmd) => setCode((c) => `${c.replace(/\s*$/, '')}${c.trim() ? '\n' : ''}${cmd}\n`)} />}
      <div className={`playground pyrun pg-big ${side ? 'pg-side' : ''}`}>
        <div className="pg-head">
          <span className="pg-badge"><cfg.icon size={14} /> {cfg.label}</span>
          {where}
          <span className="muted small grow pg-head-hint">⌘/Ctrl + Enter runs · Shift + Alt + F formats · saved in this browser</span>
          {tools(false)}
          {layoutButton(16)}
          <button className="icon-btn" onClick={reset} title="Reset to the first example" aria-label="Reset to the first example"><RotateCcw size={16} /></button>
          <EditorSettingsButton compact />
          <FocusButton on={false} onToggle={() => setFocus(true)} />
        </div>
        {side ? (
          <SplitPane id="pg-code" initial={0.58} min={0.35} max={0.75} stackBelow={900} label="Resize the code and the output"
            left={editorBlock} right={<div className="pg-side-out">{output}</div>} />
        ) : (
          <>
            {editorBlock}
            {(out || running) && output}
          </>
        )}
      </div>
      {vizPanel}
      {webApp && live.error && <div className="form-error">{live.error}</div>}
      {webApp && <div className="pg-app"><LiveAppPanel live={live} /></div>}
      {modals}
    </div>
  )
}

export default function PlaygroundPage() {
  const [params, setParams] = useSearchParams()
  const shareId = params.get('share')
  const [opening, setOpening] = useState(null)        // null | 'loading' | error message
  const shareData = useRef(null)
  const lang = LANGS[params.get('lang')] ? params.get('lang') : 'python'

  // /playground?share=<id>: fetch the shared copy, hand it to its tab, then show that tab
  useEffect(() => {
    if (!shareId) return
    setOpening('loading')
    api.openShare(shareId)
      .then((s) => { putHandoff(s.kind, s.payload, { kind: 'share', title: s.title, author: s.mine ? null : s.author }); setOpening(null); setParams({ lang: s.kind }, { replace: true }) })
      .catch((e) => setOpening(e.message))
  }, [shareId]) // eslint-disable-line react-hooks/exhaustive-deps

  const register = (fn) => { shareData.current = fn }
  if (shareId) {
    return (
      <Page className="playground-page">
        <h1 className="page-title">Playground</h1>
        {opening === 'loading' || opening === null
          ? <p className="muted"><Loader2 size={14} className="spin" /> Opening the shared playground…</p>
          : <div className="form-error">{opening} <button type="button" className="link-btn" onClick={() => setParams({ lang: 'python' }, { replace: true })}>Go to the Playground</button></div>}
      </Page>
    )
  }
  return (
    <Page className="playground-page">
      <p className="eyebrow"><SquareTerminal size={14} /> Write code, press Run</p>
      <div className="pg-title-row">
        <h1 className="page-title">Playground</h1>
        <EditorSettingsButton listen />
        <ShortcutsButton />
        <ShareControls kind={lang} getPayload={() => shareData.current?.()} />
      </div>
      <PlaygroundTabs lang={lang} onLang={(id) => setParams({ lang: id }, { replace: true })} register={register} />
    </Page>
  )
}

// The tab strip and the selected tab — used by this page and by the panel docked beside lessons.
// Tabs grouped by what they're for; ← → (and Home/End) move between tabs like any tab list.
const TAB_GROUPS = [
  ['Code', ['python', 'javascript', 'typescript', 'bash']],
  ['Web', ['web', 'react']],
  ['Data', ['notebook', 'spreadsheet', 'postgresql', 'mongodb', 'redis']],
  ['Tools', ['git']],
]
const TAB_ORDER = TAB_GROUPS.flatMap(([, ids]) => ids).filter((id) => LANGS[id])

/** A compact playground picker (the side panel): the current playground's icon and name on a button, with a real
 * <select> laid over it — native keyboard and screen-reader support, grouped like the tabs. */
export function PlaygroundPicker({ lang, onLang }) {
  const cur = LANGS[lang]
  return (
    <div className="pg-picker">
      <span className="pg-picker-face" aria-hidden="true">
        <cur.icon size={15} /> <span className="pg-picker-label">{cur.label}</span>
        <span className="pg-picker-group muted">{TAB_GROUPS.find(([, ids]) => ids.includes(lang))?.[0]}</span>
        <ChevronDown size={15} className="pg-picker-chev" />
      </span>
      <select value={lang} onChange={(e) => onLang(e.target.value)} aria-label="Playground" title="Choose a playground">
        {TAB_GROUPS.map(([group, ids]) => (
          <optgroup key={group} label={group}>
            {ids.filter((id) => LANGS[id]).map((id) => <option key={id} value={id}>{LANGS[id].label}</option>)}
          </optgroup>
        ))}
      </select>
    </div>
  )
}

export function PlaygroundTabs({ lang, onLang, register, reload = 0, compact = false }) {
  const onKey = (e) => {
    const i = TAB_ORDER.indexOf(lang)
    const to = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? TAB_ORDER.length - 1 : null
    if (to == null) return
    e.preventDefault()
    const next = TAB_ORDER[(to + TAB_ORDER.length) % TAB_ORDER.length]
    onLang(next)
    setTimeout(() => document.getElementById(`pg-tab-${next}`)?.focus(), 0)
  }
  if (compact) {
    return (
      <>
        <PlaygroundPicker lang={lang} onLang={onLang} />
        <PlaygroundTab key={`${lang}-${reload}`} lang={lang} register={register} />
      </>
    )
  }
  return (
    <>
      <div className="pg-tabs grouped" role="tablist" aria-label="Playground" onKeyDown={onKey}>
        {TAB_GROUPS.map(([group, ids]) => (
          <div key={group} className="pg-tab-group" role="presentation">
            <span className="pg-tab-group-label" aria-hidden="true">{group}</span>
            <div className="pg-tab-group-tabs" role="presentation">
              {ids.filter((id) => LANGS[id]).map((id) => {
                const l = LANGS[id]
                return (
                  <button key={id} id={`pg-tab-${id}`} type="button" role="tab" aria-selected={lang === id} tabIndex={lang === id ? 0 : -1}
                    className={`pg-tab ${lang === id ? 'on' : ''}`} onClick={() => onLang(id)}>
                    <l.icon size={15} /> {l.label}
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </div>
      <PlaygroundTab key={`${lang}-${reload}`} lang={lang} register={register} />
    </>
  )
}

function PlaygroundTab({ lang, register }) {
  return (
    <Suspense fallback={<div className="pg-loading muted small"><Loader2 size={15} className="spin" /> Loading the playground…</div>}>
      <PlaygroundFor lang={lang} register={register} />
    </Suspense>
  )
}

function PlaygroundFor({ lang, register }) {
  if (lang === 'postgresql') return <SqlPlayground onShareData={register} />
  if (lang === 'notebook') return <ScratchNotebook onShareData={register} />
  if (lang === 'react') return <ReactPlayground onShareData={register} />
  if (lang === 'spreadsheet') return <SpreadsheetPlayground onShareData={register} />
  if (lang === 'git') return <GitPlayground onShareData={register} />
  if (lang === 'web') return <WebPlayground onShareData={register} />
  return <CodePlayground lang={lang} onShareData={register} />
}
