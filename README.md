# ⚡ SkillForge — learn by doing

An interactive learning platform: lessons with live code playgrounds, a 10-question quiz after
every section, and an auto-graded project at the end of every module. Modules unlock only once the
previous one is mastered.

**Stack:** FastAPI · React (Vite) · PostgreSQL · Docker

[![CI](https://github.com/karthi-mr/learn-skills/actions/workflows/ci.yml/badge.svg)](https://github.com/karthi-mr/learn-skills/actions/workflows/ci.yml)

What changed in each version: [backend/RELEASE_NOTES.md](backend/RELEASE_NOTES.md), also shown in the app at
**What's new** (`/whats-new`, linked from the version in the footer and the account menu).

## 🚀 Run it

```bash
cp .env.example .env        # then set POSTGRES_PASSWORD (required) and JWT_SECRET
docker compose up -d --build
```

Port 8080 already in use? Set `APP_PORT` in `.env`.

Open **http://localhost:8080**, create an account and start learning.
Interactive API docs: **http://localhost:8080/api/docs**.

| Service | What it is |
|---|---|
| `frontend` | nginx serving the React build, proxies `/api` → backend (port 8080) |
| `backend` | FastAPI app + sandboxed project grader |
| `db` | PostgreSQL 16 (data in the `pgdata` volume) |
| `backup` | nightly `pg_dump` of the database into `./backups` (see [Backups](#-operations-backups-alerts-error-ids)) |

### Local development (without Docker for the app)

```bash
docker compose up -d db
cd backend && python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
DATABASE_URL=postgresql+psycopg://skillforge:skillforge@localhost:5432/skillforge uvicorn app.main:app --reload
# expose the db port first: add `ports: ["5432:5432"]` to the db service
cd ../frontend && npm install && npm run dev    # http://localhost:5173
```

## 📚 The courses

27 courses, 1,190 lessons, each with a 10-question quiz. A module ends with a graded project or, where marked, a module test.
Every course has a final exam and a certificate.

| Area | Course | Modules | Lessons | Each module ends with |
|---|---|---|---|---|
| **Programming** | Python | 11 | 52 | project |
| | JavaScript | 12 | 51 | project |
| | TypeScript | 12 | 63 | project |
| **Web** | HTML & CSS | 12 | 50 | hands-on skills test |
| | React | 11 | 69 | project |
| | FastAPI | 11 | 56 | project |
| | Flask | 11 | 49 | project |
| | Django | 8 | 48 | project |
| **Databases & queues** | SQL & PostgreSQL | 6 | 27 | module test |
| | MongoDB | 10 | 54 | project |
| | Redis | 8 | 33 | project |
| | Celery & Background Jobs | 8 | 33 | project |
| **Data & AI** | Excel & Google Sheets | 6 | 29 | module test |
| | NumPy & pandas | 6 | 26 | notebook project |
| | Matplotlib & Seaborn | 6 | 24 | notebook project |
| | Statistics for Data Analysis | 8 | 34 | project |
| | Maths for AI/ML & DSA | 8 | 44 | module test |
| | Machine Learning | 10 | 49 | project |
| | AI & LLM Engineering | 6 | 26 | module test |
| **Cloud & DevOps** | Linux & Shell Scripting | 10 | 59 | project |
| | Git, Version Control & CI/CD | 12 | 63 | project |
| | Docker & Kubernetes | 6 | 27 | module test |
| | Networking & Security | 6 | 28 | module test |
| | AWS Cloud Fundamentals | 6 | 26 | module test |
| **Interviews** | Data Structures & Algorithms | 9 | 64 | project |
| | System Design | 12 | 74 | project |
| | Interview Prep | 7 | 32 | 4 projects, 3 module tests |

**Learning paths** (each with its own certificate): Web developer, Backend developer, Python web developer, Data analyst, AI / ML engineer, Coding
interviews, and Cloud & DevOps. Admins can also [build new courses in the app](#admin--courses-build-a-new-course-in-the-app).

## 🔒 Security notes

- **Learner code is isolated per run.** Every run (playground, notebook kernel, live app, grading) gets its own
  unprivileged user (uids 2001–2999, `SANDBOX_UID_POOL`) and a folder only that user and the server can open (a POSIX
  ACL), so one learner's code can't read or stop another's. Learner code can't read the app or the course content
  (`/code` is closed to it), has no network, and can't call the API port. The start-up log line `code sandbox: …`
  says which protections are on.
- **Grading can't be faked by exiting early.** Hidden tests, your own tests, Vitest suites and notebook checks report
  their results with a one-time secret the server sends before your code runs; a run that ends early (`sys.exit`,
  `os._exit`) or writes its own results file scores nothing. The pytest runner also notices if learner code patches
  pytest's own reporting, and blocks the tools for reaching into it (`gc`, `ctypes`, tracing hooks).
- **HTTP checks run in two processes.** Your app runs sandboxed on its own; the server sends it one request at a time
  and judges the answers itself, so learner code never sees the checks or the expected answers. An app that hangs is
  stopped and the checks after it fail.
- **Sign-in uses a cookie, not localStorage.** The session lives in an `HttpOnly`, `SameSite=Strict` cookie
  (`skillforge_session`, `Secure` over HTTPS), so page scripts can't read it. Requests that change something with
  that cookie must also send the header `X-SkillForge: 1`, which other sites can't add (CSRF). `Authorization: Bearer`
  tokens still work for scripts. A token left in localStorage by an older version is swapped for the cookie once.
- **Log out** cancels that login token on the server too (`POST /api/auth/logout`); changing or resetting the
  password signs out every device. **Account settings → Signed-in devices** lists every login (browser, IP, last
  active) with *Sign out* per device and *Sign out everywhere else*. Expired logins are forgotten at start-up.
- **A sign-in from a new browser is emailed to the owner** ("New sign-in to your SkillForge account": browser,
  IP, time, and what to do if it wasn't them). The account remembers its last 20 browsers; the first one, at sign-up,
  sends nothing.
- **Accounts without two-step sign-in see a nudge** at the top of every page, linking to Account settings. Learners
  can hide it for 30 days; admins only until the tab closes, with firmer wording.
- **Rate limits survive restarts.** Limits with a window of 5 minutes or more (sign-up, sign-in, password reset,
  verification emails, project submissions) are kept in the database (`rate_limit_hits`), shared by every server
  process; per-minute run limits stay in memory. `RATE_LIMITS_IN_DATABASE=false` keeps them all in memory.
- **Wrong passwords lock the account for a while:** after `LOGIN_LOCKOUT_AFTER` (10) in a row, signing in is paused
  for `LOGIN_LOCKOUT_MINUTES` (15) and the owner gets an email. It's stored in the database, so a restart doesn't
  reset it, and a locked account answers like the rate limit does for any email.
- **Two-step sign-in (TOTP)** for any account: Account settings → Two-step sign-in, then scan the QR code with an
  authenticator app. Signing in then needs a 6-digit code (each code works once); a reset link changes the password
  but doesn't sign in past the code. `ADMIN_REQUIRE_2FA=true` opens the admin pages only to a login made with a code.
- **Recovery codes** come with two-step sign-in: 10 one-time codes, shown once when it's turned on (copy or download
  them). Each signs in once in place of an app code, and the owner is emailed when one is used. Account settings shows
  how many are left and makes a new set (password + app code); a recovery code can also turn two-step sign-in off
  after a lost phone. Only their hashes are stored.
- **Passkeys** (Account settings → Passkeys, needs the password): sign in with Touch ID, Windows Hello, a phone or a
  security key — "Sign in with a passkey" on the login page asks for no email or password. A passkey login counts as
  two-step (`ADMIN_REQUIRE_2FA` accepts it). Only the public key is stored; adding one emails the owner. Passkeys
  belong to the site's address (`PUBLIC_URL` / `CORS_ORIGINS`), so one made at `http://localhost:8080` works there only;
  browsers don't allow them at an IP address such as `http://127.0.0.1:8080`.
- **Sign-up doesn't reveal who has an account** when `PRIVATE_SIGNUP=true`: every sign-up gets the same "check your
  email" answer (202), and the account signs in once the email is verified. Leave it `false` (the default) to sign
  people in straight away.
- Error replies never echo what you sent (no passwords in 422 responses), and a login with an unknown email takes as
  long as one with a wrong password.
- Paid courses: the project brief and rubric stay readable as a preview, but starter files and sample tests open only
  once the module is unlocked.
- **Production:** set `API_DOCS=false` to switch off `/api/docs`, `/api/redoc` and `/api/openapi.json`. Behind HTTPS
  (directly or through a proxy that sets `X-Forwarded-Proto: https`) the frontend sends `Strict-Transport-Security`.
- **Legal pages:** set `LEGAL_NAME`, `CONTACT_EMAIL`, `CONTACT_ADDRESS` (and optionally `CONTACT_PHONE`, `GRIEVANCE_OFFICER`,
  `LEGAL_JURISDICTION`, `REFUND_DAYS`) so the public `/terms`, `/privacy`, `/refund` and `/contact` pages show your
  details. Razorpay asks for these pages, and India's DPDP Act needs a privacy notice and a grievance contact. Admin →
  Status warns while they're missing. The wording is a starting point, not legal advice: have it reviewed.
- **Behind an HTTPS proxy** (Caddy, Traefik, a load balancer), set `TRUSTED_PROXIES` to the proxy's address or range
  (e.g. `172.16.0.0/12` for a proxy in Docker, `127.0.0.1` on the same host; spaces or commas between several). nginx
  then takes each visitor's address from `X-Forwarded-For` — otherwise every visitor shares the proxy's IP and the
  per-IP sign-in and sign-up limits lock everyone out together. Only those addresses are trusted, so visitors can't
  choose their own. Set `PUBLIC_URL=https://…` too, so the sign-in cookie is HTTPS-only.
- **Learner code can't reach the backups, or leave files behind.** Backups are mounted at `/code/backups`, a folder
  learner code can't enter (a folder shared from a Mac or Windows host ignores file owners, so the old `/backups`
  mount was readable to it — Admin → Status warns if a copy still uses it). After every run, whatever the run left
  in `/tmp`, `/var/tmp` and `/dev/shm` is deleted, so runs can't fill the disk over time or read each other's files.
- **Imported results don't earn certificates.** *Import a data file* brings quiz, module-test and project results
  over as *imported*: they open the next lessons, but a certificate needs those passed on this site, and final exams
  are never imported (the file is plain JSON, so it could claim anything).
- **`==` in hidden tests is strict.** Before hidden unit tests and notebook checks run, every `assert a == b` is
  rewritten (`app/grader/strict_eq.py`) so a learner's object can't stand in for a plain value: an object whose
  `__eq__` says yes to everything no longer "equals" `42` or `[1, 2]`, at any depth. Two of the learner's own objects
  are still compared by their own `==`.
- **Hidden Python unit tests run apart from the learner's code** (`app/grader/unit_rpc.py`). The learner's code runs
  sandboxed in a process of its own and serves a proxy; the hidden tests run in a checker process, as a second sandbox
  user, that imports the proxy in place of `solution`. Plain values are copied (so `==` on them is decided by the
  checker, and strict `==` still applies to the learner's objects); calls, methods, attributes, iteration, exceptions
  (`pytest.raises`), printed output (`capsys`) and `monkeypatch` (`setattr`, `setenv`, `chdir`) carry over. The learner's
  code can't read the hidden tests, signal or trace the checker, or reach its memory, so it can't fake a pass through
  frames; a hang or a crash fails the remaining tests within the time limit. Tests that run the learner's scripts as
  programs (`subprocess`) already keep its code out of the test process; that test process is non-dumpable, and
  hidden test files leave the disk once collected.
- **Notebook checks run apart from the cells** (`app/grader/notebook_rpc.py`). The cells run in the learner's process
  as before; each hidden check runs in a checker process, as a second sandbox user, with the names it uses taken from
  the notebook: numbers, strings, lists, numpy arrays and pandas objects as copies (their raw data, never pickled),
  everything else (a matplotlib Axes, the learner's functions) through the same proxy. `type()` and `isinstance()`
  in a check see the learner's classes, so `isinstance(t, matplotlib.text.Annotation)` works. The checks never reach
  the learner's folder or process, so cells can't read them or make them pass.
- **Vitest suites run apart from the learner's code where they can** (`app/grader/js_rpc.mjs`). Vitest runs as a
  second sandbox user with its own home and temp folders. `@submission/<file>` there is a stub that uses the learner's
  module from a Node process of its own, bundled fresh for each test file. Plain values are copied. Functions,
  classes and objects with behaviour are used through a proxy. Errors keep their type (`toThrow(TheirError)`),
  promises settle and arguments a call changes come back changed. A test's own callbacks and mocks can only be called
  by the learner's code, and a learner's object never answers `asymmetricMatch`, so it can't "equal" everything.
- **What isn't sealed off completely:** Vitest suites that render React components into jsdom, use fake timers, stub
  globals or `fetch` for the learner's code, spy on or mock its modules, or import its own test files still run in
  one process with the learner's code. They are detected by `service.VITEST_ONE_PROCESS`, or marked
  `isolation: in-process` in the YAML: 83 of 185 suites. So do the few hidden unit tests that can't work through a
  proxy (22 of 393, each marked `isolation: in-process` with its reason in the course YAML: they hand the learner's code
  coroutines or code objects, check `type()` of its objects or subclass its classes, use `caplog`, or time tens of
  thousands of calls). Any notebook marked `isolation: in-process` runs its checks with the cells too; none is marked
  today. These are hardened rather than separated: determined code can still reach the grader's own memory (through
  frames in Python, or by patching Vitest's globals in JavaScript).
- **Dependencies are audited** on every push and every Monday (`.github/workflows/audit.yml`: `pip-audit` for the
  backend, `npm audit` for the frontend and the browser tests), and Dependabot opens weekly update PRs.

## 🧰 Operations: backups, alerts, error IDs

- **Backups.** The `backup` service writes `backups/skillforge-YYYYMMDD-HHMM.dump` (`pg_dump` custom format) every
  night at `BACKUP_HOUR` (UTC, default 3), and once at start-up if there's none for today. Dumps older than
  `BACKUP_KEEP_DAYS` (7) are deleted. `BACKUP_DIR` puts them elsewhere — ideally a disk or synced folder that isn't
  this computer's only copy. The files hold account emails and password hashes: keep them private.
  `docker compose logs backup` shows each run.
- **Restore from Admin → Status (v1.0.165).** "Restore a backup" lists every backup, newest first. Pick one, type
  `RESTORE`, and the `backup` service saves the current database as `skillforge-…-before-restore.dump`, then restores
  the chosen one with `pg_restore --single-transaction` (if anything fails, nothing changes). The site answers 503
  "being restored" for the few seconds it takes; afterwards the backend upgrades the restored schema to this version and
  writes `backup.restore` to the activity log. Anyone who signed in after that backup signs in again. To undo it,
  restore the newest *before restore* backup. How it works: the backend writes a request into `backups/restore/`
  (mounted at `/code/restore`, which learner code can't enter); the backup service, which has the matching
  PostgreSQL tools and can read the dumps on any host, picks it up within 5 seconds and writes `status.json`
  (`app/backup_restore.py`). It needs v1.0.165's `docker-compose.yml`; with an older one the page says so.
- **Restore by hand** (the same, from a terminal, after you type `RESTORE`):

  ```bash
  scripts/restore-backup.sh backups/skillforge-20261207-0300.dump
  ```

- **Alerts by email.** An unhandled server error or a code-sandbox failure emails `ALERT_EMAILS` (empty = the
  `ADMIN_EMAILS` addresses; needs SMTP). Each kind of problem sends at most one email an hour, and the next one says
  how many repeats were held back. Every alert is also logged at ERROR level.
- **Error IDs.** Every response carries an `X-Request-ID` header (one the proxy sends is kept), and every log line
  written while handling that request ends with `[req …]`. An unexpected error answers
  `{"detail": "Something went wrong on our side…", "error_id": "…"}` — search the log for that ID to find the traceback:

  ```bash
  docker compose logs backend | grep 3f2a9c1b7e04
  ```

- **Lint before you commit.** Turn on the repository's hook once per clone; it runs Ruff (backend, from the backend
  image) and ESLint (frontend) on what you're committing, like CI. `git commit --no-verify` skips it once.

  ```bash
  git config core.hooksPath scripts/git-hooks
  ```

- **Admin → Status** shows whether everything is working: the database (answer time, schema revision, size), the
  code sandbox's start-up check, the newest backup (the backend reads `BACKUP_DIR` read-only; older than 26 hours or a
  failed run is flagged), email, and the server errors (with their error IDs) and alerts since the last restart.
- **Metrics for Grafana / Prometheus / uptime checks.** `GET /api/metrics` answers in Prometheus text format:
  requests by method, route template and status with their times (histogram), requests in progress, crashed requests,
  the worker-thread queue (`skillforge_threadpool_waiting`), learner-code runs by kind and outcome with their times,
  runs in progress, open notebook kernels and live apps, "Explain this error" calls, accounts, and the version. A
  signed-in admin can open it; a scraper sends `Authorization: Bearer <METRICS_TOKEN>` (set a long random
  `METRICS_TOKEN`; empty = admins only). Counts are since the backend started. Prometheus example:

  ```yaml
  scrape_configs:
    - job_name: skillforge
      metrics_path: /api/metrics
      authorization: { credentials: "<METRICS_TOKEN>" }
      static_configs: [{ targets: ["skillforge.example.com"] }]
  ```

- **Grafana dashboard (optional).** Set `METRICS_TOKEN` (a long random string) and, if you like,
  `GRAFANA_ADMIN_PASSWORD` in `.env`, then `docker compose --profile monitoring up -d`. Prometheus reads
  `/api/metrics` every 15 s (kept 30 days) and Grafana opens on <http://localhost:3000> (this machine only; user
  `admin`, password `GRAFANA_ADMIN_PASSWORD`, `admin` if unset) with the **SkillForge** dashboard: version, accounts,
  requests per second, share of 5xx errors, p95 answer time, crashed requests, requests by status, p50/p95/p99, the
  slowest routes and routes with errors, worker threads, learner-code runs by kind and outcome with their times,
  notebook kernels and live apps, and "Explain this error" calls. The dashboard is
  `monitoring/grafana/dashboards/skillforge.json`; import it into any other Grafana (it asks which Prometheus to
  use). Stop it with `docker compose --profile monitoring stop prometheus grafana`.
- **"A new version is out."** `scripts/publish.sh` tags each version it pushes to Docker Hub as `v<version>` on GitHub.
  Every copy asks GitHub for those tags twice a day (`GET api.github.com/repos/<UPDATE_CHECK_REPO>/tags`, no account,
  no usage data; GitHub only sees the server's IP) and, when a newer one exists, shows a banner with the update
  command (`docker compose pull && docker compose up -d`). "Hide" keeps it away until the next version.
  `UPDATE_NOTICE_FOR=admins` shows it only to admins (on a shared server learners can't update);
  `UPDATE_CHECK=false` turns the check off. Admin → Status shows it too. Copies on v1.0.135 or older don't have the
  check, so tell those users once.
- **Announcements (Admin → Announcements).** A banner at the top of every page for everyone signed in — maintenance
  windows, a new course. Pick a tone (info, warning, success), an optional link (a page of this site such as
  `/learn/python` or an `https://` address), and when it starts and ends; **End now** takes it down, and learners can
  hide one for themselves. At most three show at once. Posting, ending and deleting are in Admin → Activity.
- **Accessibility.** `e2e/tests/a11y.spec.js` runs axe-core on the main pages (signed in and out, light and dark
  theme, 1440×900) and fails on serious or critical WCAG 2 A/AA problems.

## 🎓 Learning rules

| Rule | Where |
|---|---|
| Section N+1 unlocks when section N's quiz scores ≥ 7/10 | `backend/app/progress.py` |
| The module project unlocks when every section quiz is passed | same |
| A module is complete when all quizzes **and** the project (≥ 70/100) are passed | same |
| Module N+1 unlocks after module N is complete — **or** once all of module N's quizzes are passed and its project is **skipped for now** | same |
| A lesson **added later** to a module never closes what a learner had already reached (later modules, the project, the module test, the final exam). It shows as left to do, and a certificate not yet earned needs it | same |
| **Skip project for now**: available on every topic's project page once all section quizzes pass (`POST …/project/skip`). The project is marked *deferred* (roadmap badge, Insights reminder) and stays open; passing it later completes the module. Deferred projects don't count as completed, so the topic isn't mastered until they're done | `progress.py`, `project_skips` table |
| Quiz answers never reach the browser before you submit | `routers/learn.py` |
| **View mode (per topic):** a switch on the topic page and an 👁 button on each card in the Topics tab. While it's on, every lesson in every module of that topic can be read (even locked modules), and section quizzes, module tests, project submissions/skips and the final exam are **blocked by the server** (403). Project briefs stay readable. Turning it off returns to the normal path; progress is never changed | `topic_view_modes` table, `PUT /api/topics/{t}/view-mode` |
| **Fresh retakes:** every attempt shuffles the question order and each question's options. A module test draws **10 of its 15 scenario questions + 5 from the module's lesson quizzes** (spread across sections), so a retake is a different paper. What was served is signed into an `attempt` token sent back with the answers and graded server-side; stored answers are mapped back to the authored positions so Insights' "most missed" stays accurate | `backend/app/attempts.py` |
| **Final exam:** each topic ends with a 30-question exam drawn evenly from every module (lesson quizzes + module-test questions). It unlocks when every module is cleared; pass with 70% | `attempts.py`, `routers/learn.py` |
| **Timed final exam (optional):** 90 seconds per question (45 min for 30). The clock starts when the exam opens and the page submits itself at zero; the server checks the time too (30 s grace). A late submission is still graded but counts as untimed. Passing in timed mode puts a *“passed in timed mode”* badge on the certificate, and a better retake later updates the certificate | `attempts.py`, `routers/learn.py` |
| **Certificate:** pass the final exam with every module completed (deferred projects must be finished — the certificate is issued as soon as they are) to get a public, printable certificate at `/certificate/<id>`. It shows your name, never your email | `certificates` table |
| Locked modules open as a **read-only preview** (outline, outcomes, project brief & rubric); lessons, quizzes and submissions stay locked | `routers/learn.py` |
| A project check that fails **twice** shows a smaller next step (the functions / endpoints / commands it exercises + the most relevant lesson); after **three** failures the exact check (hidden test, patterns or HTTP steps) can be revealed | `backend/app/hints.py` |

**Lesson search** — the top bar searches every lesson's title, summary, text and code across all topics
(`GET /api/search?q=`; ⌘K / Ctrl K focuses it; `/search` shows all results with topic filters). Opening a
result highlights the matches in the lesson and scrolls to the first one; locked results open the module
preview. The index is built in memory from the content (`backend/app/search.py`) and refreshes on reload.

Pass marks are configurable via env vars `QUIZ_PASS_MARK` / `PROJECT_PASS_MARK` (or `pass_mark` per project YAML).

## 👤 Account (click your avatar)

- **Profile:** change your name (it's what certificates show).
- **Change password:** needs the current one; every other signed-in device is signed out (tokens carry a
  fingerprint of the password hash).
- **Forgot password** (on the login page): emails a single-use link valid for 30 minutes. The answer is the
  same whether or not the email has an account. Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`,
  `SMTP_FROM` and `PUBLIC_URL` in `.env` to send real email; **without SMTP the link is written to the
  server log** (`docker compose logs backend | grep reset-password`) so whoever runs the server can pass it on.
- **Your data:** *Download my data* gives one JSON file with everything stored about you; *Notes as Markdown*
  gives your lesson notes and bookmarks as a readable file; *Import a data file* merges a download from another
  SkillForge install into this account (`app/data_import.py`): history that's already here is skipped (importing
  twice changes nothing), and for notes, flashcards and plans the newer copy wins. Certificates and share links
  aren't imported (their codes are unique per server).
- **Delete account:** password + typing `DELETE`; removes the account, progress, notes and certificates.
- **Certificates:** links to every certificate you've earned.
- **Confirm your email:** signing up sends a link (valid 3 days). Until you open it, a banner under the top bar
  asks you to, with **Resend email** (3 emails an hour). Everything works meanwhile. Without SMTP the link is in
  the server log (`docker compose logs backend | grep verify-email`). Accounts made before v1.0.105 count as
  confirmed.

## 🛡️ Admin page (avatar menu → Admin)

How many learners there are, sign-ups this week and month, who was active in the last 7 days
(quizzes, projects, solved problems, focus time), how many confirmed their email, enrollments per course, the
latest certificates, and a searchable, sortable list of every learner with their courses, quizzes, projects,
certificates and last activity. **Reload course content** re-reads the course files after you edit them.
It also shows revenue, sets **course prices**, creates **coupons**, lists **payments**, and — via **Courses** on a
learner's row — gives a course to one learner or takes it back (see *Course prices* below).

### The admin account

Make the admin account on the server — the command asks for the password itself, so it never lands in your shell
history:

```bash
docker compose exec backend python -m app.create_admin admin@yourdomain.com --name "Site admin"
```

Then sign in with that email and password and open **Admin** from the avatar menu. Running it for an account that
already exists makes that account the admin and keeps its password (add `--reset-password` to set a new one).
`--list` shows the admin accounts and `--revoke` takes admin rights away.

Only the admin account sees the Admin page, its activity log and the course builder. Nothing in the app can make
someone an admin, and the API answers everyone else with 403. Confirmed accounts named in `ADMIN_EMAILS`
(comma-separated, in `.env`) still count as admins too; leave it empty if the admin account should be the only
one. After changing `ADMIN_EMAILS`, restart the backend with `docker compose up -d backend`.

### Admin → Insights

Pick a course to see two things:

- **Where learners drop off.** How many enrolled learners passed a lesson quiz, finished each module, passed the
  final exam and got the certificate. The step that loses the most learners is highlighted. The numbers use the
  same rules learners see on their own course page.
- **Quiz questions.** Every question answered in lesson quizzes, module tests and the final exam: how many times
  it was answered and the share of right answers, hardest first. You can show only questions under 50% right
  (possibly too hard, unclear, or with the wrong answer marked), or 95% and above (possibly too easy).

### Admin → Activity

This is a log of every change an admin makes: prices set or reset, coupons created, switched on or off, featured
or deleted, courses opened for or taken from a learner, content reloads, and courses created, edited, published,
unpublished or deleted. Changes to the admin account made on the command line are logged too. Each entry shows
when it happened, which admin made the change, what changed and what it affected. You can filter it by kind.

### Admin → Courses: build a new course in the app

**New course** opens the course builder:

- **Outline (left).** The course details, each module, its lessons and its module test. Add, reorder or delete
  modules and lessons here.
- **Course details.** Title, address (`/learn/<address>`, made from the title if left empty and fixed once
  saved), tagline, description, level, tags, card colours, position in the course list and icon.
- **Module.** Title, subtitle, description and "what learners can do after it" (one line each).
- **Lesson.** Title, one-line summary and minutes. The lesson itself is markdown (headings, code blocks, lists and
  tables, plus the same widgets as the course files), with a **Preview** tab. **Picture** adds an image (PNG,
  JPEG, GIF or WebP, up to 2 MB) where the cursor is; pasting an image into the text does the same. Each lesson
  needs a quiz of at
  least one question, because passing it unlocks the next lesson. A question has 2–6 options, a radio button
  marks the right one, and an optional explanation is shown after answering.
- **Module test.** Every module ends with one. It has a pass mark, an optional introduction and at least one
  question. These questions also feed the course's final exam and certificate.

**Preview** (in the builder's top bar) shows the course as learners will see it, including drafts and unsaved
edits. You get the course page with its outline, every lesson rendered from its markdown, and each quiz and module
test. Click an option to check it against the right answer and see the explanation. Locks are lifted in the preview
and nothing is saved or scored. **Open live** opens the real course page of a published course in a new tab.

If something is missing or wrong when you save or publish, a dialog in the middle of the screen lists every
problem. Each entry says where the problem is (for example *Module 2 › Lesson 1 › Question 3*) and what to do
about it, and **Go to it** opens that part of the course. The count under the outline opens the same list at any
time.

A course needs **at least 2 modules**. Module 1 is always the free preview, so a one-module course would give the
whole course away.

The builder keeps a copy of unsaved work on this computer as you type. If the tab closes or your sign-in expires
before you save, opening the course again offers **Restore them** or **Discard**.

The tools next to a module or lesson move it up or down, **duplicate** it (the copy goes right after it) or
delete it. In the course list, the icons on each row **duplicate** the whole course as a new draft and **export**
it as a `.course.yaml` file. **Import** turns such a file back into a draft, on this server or another one. Use it
for backups, or to move a course between servers. A taken address gets a free one, for example `intro-to-git-2`.

**Save draft** checks the course exactly as learners will get it. Learners don't see a draft. **Publish** adds it to
every learner's course list. Module 1 is the free preview, and the price follows the usual tiers (change it under
Overview → *Course prices*). Edits to a published course reach learners as soon as you save. Lesson and module
addresses stay the same when you rename them, so learners keep their progress. **Unpublish** hides a course again,
and learners' progress is kept. Only drafts nobody has enrolled in can be deleted.

Courses built here live in the database (the `custom_courses` table), not in the course files. Projects with
graded code uploads, notebooks and HTML & CSS labs still need a course file (see *Adding a new topic*). A course
file takes priority if a built course has the same address.

## 📚 Public course catalogue (`/courses`)

People who haven't signed up yet can browse every course at `/courses`. The sign-in page links to it. Each course
card shows the level, price (Module 1 is free), number of modules and lessons, and graded projects or module
tests. You can open the module list and search or filter by level. **Start free** creates an account and goes
straight to that course. Drafts never appear, and nothing about learners is shown.

## 🎯 Goals & streaks (Dashboard)

- **Daily goal** (activities per day) and **weekly goal** (lessons mastered per week — a lesson counts the first time
  you pass its quiz) are saved on your account (`PUT /api/me/goals`), so every device sees the same goals.
- **This week** card: progress ring, days left, active days, an 8-week history with the goal line, and your
  **goal streak** (weeks in a row the goal was met; this week doesn't break it until it's over).
- When you studied yesterday but not yet today, the dashboard warns that your **day streak** ends tonight.
- Achievements: *Unstoppable* (30-day streak), *Consistent* (weekly goal 4 weeks in a row), *Exam ready*,
  *Against the clock* (timed exam) and *Certified*.

## 🧪 Playground tab

A scratchpad for trying code outside the lessons (`/playground`, tab in the top menu), one tab per language:

| Tab | Runs where | Notes |
|---|---|---|
| **Python** | server sandbox (`POST /api/playground/python`) | Python 3.13 with the backend's libraries (numpy, pandas…), stdin box, 10 s limit |
| **JavaScript** | server sandbox, Node.js 26 (`POST /api/playground/javascript`) | ES modules, top-level `await`, `node:` built-ins, stdin, 10 s limit; optional `html` runs the code against that page with jsdom and returns `page` |
| **TypeScript** | server sandbox (`POST /api/playground/typescript`) | `tsc --strict` type check + run with Node.js; type errors shown, code still runs; stdin |
| **React** | compiled with esbuild in the server sandbox (`POST /api/playground/react`), rendered in an isolated iframe | editor and live preview side by side, auto-run as you type, JSX or TSX, console panel, open the preview in a new tab |
| **Spreadsheet** | the learner's browser (the course's formula engine, `src/lib/formula.js`) | Excel / Google Sheets-style grid: formulas in cells, dynamic arrays that spill, formula bar with function suggestions, paste from Excel, undo, CSV import/export |
| **Python notebook** | live kernel in the server sandbox (`POST /api/playground/kernel/run`) | Jupyter-style notebook: code + Markdown cells, variables kept in memory between runs, variable inspector, contents and folding, find & replace, Jupyter shortcuts, notebooks saved to your account, tables and Matplotlib/Seaborn charts inline, sample datasets, open/download `.ipynb`, 25 s per run |
| **HTML & CSS** | the learner's browser, in a sandboxed runner page (`GET /api/preview/web-runner`) | HTML and CSS editors with a live preview; Fit / Mobile 375 / Tablet 768 / Laptop 1280 widths; examples (profile card, flexbox navbar, responsive grid, sign-up form, animation); scripts don't run, links and forms report what they'd do; download as one `.html` file; share |
| **Git** | server sandbox (`POST /api/playground/git`); the repository travels with each request | a real throwaway repository: run git commands in a terminal, watch a live commit-history diagram, edit files, guided scenarios (merge, conflict, rebase, undo) |
| **Bash** | server sandbox (`POST /api/playground/shell` with `practice: true`) | bash + coreutils, grep, sed, awk, find, jq…, started in a fresh copy of a practice file tree each run; file browser; stdin, 10 s limit |
| **MongoDB** | server sandbox, on a private MongoDB server per run (`POST /api/playground/mongodb`) | `mongosh` commands with their replies in a transcript, six examples, suggestions, sharing; every run starts with an empty database |
| **Redis** | server sandbox, on **fakeredis** (`POST /api/playground/redis`) | commands with replies like `redis-cli`, examples, suggestions, **Visualize**; every run starts empty |
| **PostgreSQL** | the learner's browser (PGlite) | the former SQL Playground: ShopFlow dataset, schema browser, sample queries, history, reset (`/sql-playground` redirects here) |

Each tab has starter examples, ⌘/Ctrl + Enter to run, and remembers your code in the browser.

**Explain this error** (Python, JavaScript, TypeScript and Bash tabs): when a run fails, a button under the output asks
Claude to explain the error in plain words — what went wrong, where, and a hint for the fix (not a rewritten program).
It is **off unless `ANTHROPIC_API_KEY` is set** on the server (create one at console.anthropic.com → API keys), and
each use is a paid Claude API call (model `claude-opus-5-5` at low effort: typically a cent or two, at most about 12 cents with the size caps), so it is capped at
`EXPLAIN_PER_USER_PER_HOUR` (20) per learner and `EXPLAIN_PER_SITE_PER_DAY` (500) for the whole site. The learner's
code and error text are sent to Anthropic's API; nothing else about them is. `EXPLAIN_MODEL` picks another model.

**Focus view** (`frontend/src/playground/FocusView.jsx`, the expand icon in the Python, JavaScript, TypeScript,
Bash, PostgreSQL, React and HTML & CSS editors): the editor fills the whole window — or the whole side panel when
the playground is open beside a lesson — with a resizable dock at the bottom: output and program input, query
results, or the live preview (plus the console for React). The dock size is remembered per tab. Esc leaves.
Bash shows the practice files and PostgreSQL the tables beside the editor (Files / Tables toggle them). The Python
notebook and the spreadsheet move into focus view as they are — cells, outputs, the kernel and undo history are
kept; there the button leaves, since Esc belongs to the notebook (command mode) and the sheet (cancel an edit).
In the side panel the playgrounds are a dropdown (grouped Code / Web / Data / Tools) instead of tabs. The side panel closes by itself when you move to another lesson, module or topic. **⌘/Ctrl + Shift + F** toggles focus view (the
playground you're typing in, or the one on the page), and the keyboard icon by the Playground title (and in the side
panel) opens a cheat sheet of every playground shortcut (`frontend/src/playground/PlaygroundShortcuts.jsx`).

**Problems, like VS Code** (`frontend/src/lib/problems.js`, `backend/app/grader/lint.py`): every code editor
underlines errors (red), warnings (yellow) and notes (blue) with gutter markers and a hover card; a bar under the
code counts them and opens the Problems list (⌘/Ctrl + Shift + M; F8 jumps to the next one). Checked as you type —
Python by the compiler and Pyflakes (syntax, undefined names, unused imports and variables…), Bash by ShellCheck,
both in the sandbox (`POST /api/playground/lint`); JavaScript, TypeScript, JSX, HTML and CSS from the editor's own
parse tree — and after a run: Python tracebacks, Node.js and Bash errors, TypeScript type errors, React (esbuild)
compile errors and PostgreSQL errors land on their line until you edit it. Notebook cells check syntax only (a
name can come from another cell). "Show problems" in editor settings turns it off.

**Editor settings** (`frontend/src/components/EditorSettings.jsx`, the **Editor** button by Share, a sliders icon at the
top right of every code editor — playground tabs, lesson runners and challenges, module notebooks and project editors — and
the ⌘K palette): font family (JetBrains Mono, Fira Code, Source Code Pro, IBM Plex Mono, Roboto Mono, Ubuntu Mono,
Inconsolata, Space Mono, system monospace, Cascadia Code, or any font installed on your computer — Google Fonts load
only when chosen), font size (⌘/Ctrl + = / − / 0 in any editor), line height, font ligatures, tab size, word wrap,
line numbers, suggestions while typing, auto-closing brackets, current-line highlight, blinking cursor and visible
whitespace. They're saved in this browser (`frontend/src/lib/editorSettings.js`) and have two scopes:
the **Editor** button at the top of the Playground changes every editor (and drops any local change to the same
setting); the icon in an editor — and ⌘/Ctrl + = / − / 0 inside it — changes only its area: the playground beside a
lesson, the Playground page, or the code in lessons, notebooks and projects. "Use global" in an area's panel undoes
its local changes.

**Python notebook tab** (`frontend/src/playground/ScratchNotebook.jsx`, panels in `notebookParts.jsx`):

- **Live kernel** (`backend/app/grader/kernel.py`). Each open notebook gets one sandboxed Python process that keeps
  its variables, so running a cell runs only that cell, as in Jupyter. **Stop** (or `I, I`) interrupts a running
  cell and keeps the variables; a run past 25 s is interrupted the same way, and code that ignores the interrupt
  gets its kernel killed. **Restart** (or `0, 0`) forgets every variable; the Run menu also has *Run all above*,
  *Run the selected cell and all below* and *Restart & run all*. Kernels close after 10 idle minutes
  (`NOTEBOOK_KERNEL_IDLE_SECONDS`) and at most 8 run at once (`NOTEBOOK_KERNELS_MAX`, the least recently used idle
  one is closed first; two per learner). When a run lands on a new kernel, the browser sends the cells above as
  `setup` and they're replayed quietly first, so nothing breaks after a restart of the server. Endpoints:
  `POST /api/playground/kernel/{run,interrupt,restart,inspect}`.
- **Variables** panel: name, type, size (`500 × 7` for a DataFrame, shape and dtype for arrays) and a short value;
  click one for a closer look (a DataFrame's first rows and column types).
- **Contents** panel: the Markdown `#` headings, click to jump. Headings fold the cells under them (the arrow by
  the cell, or `←` / `→`).
- **Saved notebooks**: *New notebook*, the examples and *Open .ipynb* each create a notebook in your account
  (table `playground_notebooks`, `GET/POST /api/playground/notebooks`, `GET/PUT/DELETE …/{id}`, `POST …/{id}/duplicate`,
  30 per learner, autosaved a moment after you stop typing). The menu by the title switches, renames, duplicates
  and deletes; the *scratch notebook* stays in this browser and *Save to my account* keeps it. Only cells are saved
  — outputs come back when you run them.
- **Editing like Jupyter**: command mode (blue) / edit mode (green); `Shift+J/K` or Shift-click selects several
  cells to delete, copy, cut, merge (`Shift+M`), run or move (`⌘/Ctrl+Shift+↑/↓`); `Ctrl+Shift+−` splits a cell at
  the cursor; `F` finds and replaces in every cell; each run shows how long the cell took. `H` lists every shortcut.
- **Datasets** shows the sample CSVs in `data/` — `sales.csv` (500 orders), `weather.csv` (a year of daily weather
  in 3 cities), `bills.csv` (restaurant bills and tips) and `students.csv` (study hours vs scores) — with a one-click
  "load in a new cell". Examples: pandas basics, Matplotlib charts, Seaborn, NumPy regression
  (`playground/notebook-examples.json`, each one run by a backend test). **Download** saves a real `.ipynb` with
  outputs (opens in Jupyter, VS Code or Colab); **Open** loads one.

**React tab** (`frontend/src/playground/ReactPlayground.jsx`): write a component that `export default`s, and the
preview updates about a second after you stop typing (or press Run; auto-run can be switched off). Available libraries
are the React toolkit's: React 19, react-router-dom (use `MemoryRouter`), react-hook-form + zod, zustand and
@tanstack/react-query. A compile error keeps the last working preview on screen, faded. `console.log` output and
runtime errors appear in the console panel. The preview page has its own strict Content-Security-Policy: an opaque
origin (no access to SkillForge's storage or login), no network, and `form-action 'none'` (forms fire their submit
event but can't send data anywhere). TSX is compiled, not type-checked. Examples: state and events, a `useReducer`
todo list, sort and filter with `useMemo`, effects and custom hooks, a react-hook-form + zod form, shared state with
zustand, routing, and typed generic props (`playground/react-examples.json`, each compiled by a backend test in the
Docker image). Compiles are limited to 60 a minute per user.

**Spreadsheet tab** (`frontend/src/playground/SpreadsheetPlayground.jsx`, editing logic in `playground/sheetOps.js`):
a grid (A–L × 30 rows to start; up to 52 columns × 300 rows) that runs the same formula engine as the Excel & Google
Sheets course's live examples, with 105 functions.
- **Formulas live in cells** and recalculate as you edit. Dynamic arrays (FILTER, SORT, UNIQUE, SEQUENCE, a whole-row
  XLOOKUP…) **spill** into the cells below and to the right, shaded blue. If a value is in the way, the formula shows
  `#SPILL!`, and the status bar names the blocking cell.
- **Fill handle:** drag the square at the bottom-right of the selection, down, up, left or right.
  - Series continue: 1, 2 → 3, 4; 10%, 20% → 30%; a date → the next day (two dates keep their gap; same day of the
    month steps by months); Jan → Feb; Monday → Tuesday; "Item 1" → "Item 2".
  - Other text repeats, and a single number is copied, as in Excel.
  - Formulas move their relative references (`A1`) but not absolute ones (`$A$1`).
  - Double-click the handle to fill down as far as the column next to it has data. ⌘/Ctrl+D and ⌘/Ctrl+R fill down
    and right.
- **Copy, cut and paste** like Excel: pasted formulas have their references shifted, while cut-and-paste moves cells
  unchanged. A dashed outline marks the copied range. Ranges paste to and from Excel and Google Sheets (tab-separated
  text). Right-click → *Paste values only*.
- **Right-click menu** on a cell, row number or column letter:
  - insert rows above or below, columns left or right; delete rows or columns. Every formula in the sheet is updated:
    references move, ranges grow or shrink, and references to deleted cells become `#REF!`;
  - sort the selected rows A→Z or Z→A by the active column (a header row is detected and kept);
  - fill down / right, and clear contents or formatting.
- **Formatting:** bold and italic (⌘/Ctrl+B / I), left/centre/right alignment, and number formats: whole number, 2
  decimals, thousands, percent, ₹ / $ / €, three date styles.
- **Columns:** drag a column letter's right edge to resize; double-click it to fit the contents.
- **Like Excel:**
  - a name box and formula bar; typing on a cell starts editing; Enter/Tab/arrows move; F2 or double-click edits;
  - ⌘/Ctrl+arrow jumps to the edge of the data, ⌘/Ctrl+Home / End go to the first / last cell;
  - AutoSum (Alt+= or the toolbar) proposes `=SUM()` over the numbers above or to the left, or totals each selected
    column;
  - while typing a formula, clicking a cell inserts its address, and each referenced range gets a coloured outline;
  - function names autocomplete (Tab inserts the top one), and a syntax hint shows the arguments.
- **Selection:** Shift+click, Shift+arrows or drag. The status bar shows Count, Sum, Average, Min and Max.
- **Other tools:** undo/redo (formats, column widths and structure included), *Show formulas* (⌘/Ctrl+`), a list of
  every function, CSV import, CSV export (values), and Clear. A *Shortcuts & tips* panel lists everything.
- **Examples** (`playground/sheet-examples.js`): lookups, a SUMIFS report, FILTER/SORT/UNIQUE with MAP + LAMBDA, text
  and dates, and a loan calculator. `npm run test:formula` recalculates every example and tests the editing logic
  (reference shifting, insert/delete, fill series).

The sheet, its formats and its column widths are saved in this browser.

**Git tab** (`frontend/src/playground/GitPlayground.jsx`, server side in `backend/app/grader/gitbox.py`): a real git
repository you drive from a terminal-style prompt.
- **Commands:** every command (`git commit`, `branch`, `switch`, `merge`, `rebase`, `reset`, `revert`, `stash`,
  `cherry-pick`… plus shell commands like `echo`, `cat` and `ls`) runs in the same sandbox as the other playgrounds,
  with a 10-second limit and 60 commands a minute.
  - Editors and pagers are switched off (`GIT_EDITOR=true`, `GIT_PAGER=cat`), so nothing waits for vim or less. Use
    `commit -m`.
  - ↑/↓ recall earlier commands; `clear` and `reset` work as you'd expect.
- **Repository storage:** the repository travels with each request as a gzipped tar. The browser keeps it (it
  survives reloads) and sends it back with the next command, so nothing is stored on the server.
  - Unpacking and packing run inside the sandbox as the sandbox user, who also creates the folder (git refuses folders
    owned by someone else).
  - The server reads the packed result through a random file name with `O_NOFOLLOW`, and limits it to 2 MB.
- **History diagram:** a live diagram of every branch, laid out in lanes like `git log --graph` (`playground/gitGraph.js`,
  with tests).
  - Branch and tag labels, with `HEAD → branch` (or a detached HEAD) marked; merge commits are drawn hollow.
  - Click a commit to put its short hash into the command line.
  - A banner explains an in-progress merge, rebase, cherry-pick or revert, and the prompt shows `(main|MERGING)`.
- **Files panel:** every file with its git status (staged, not staged, untracked, conflict). Click a text file to edit
  it; saving writes it into the repository, where the sandbox user copies it in so links can't redirect the write.
  Conflict markers get a how-to-resolve tip.
- **Scenarios**, each with clickable steps:
  - Your first commits; Start from scratch;
  - Branch and merge (merge commit, fast-forward);
  - Fix a merge conflict;
  - Rebase a branch;
  - Undo mistakes (revert, restore, reset, reflog).

  `backend/tests/test_gitbox.py` builds every scenario and runs merges, a conflict resolved through the editor, a
  rebase, and the path and symlink guards.

**Playground beside lessons** (`frontend/src/playground/SidePlayground.jsx`): *Playground beside* on a lesson docks
the whole Playground on the right.
- The lesson reflows into the space on the left, and the module menu folds away (Previous / Next remain at the bottom).
- Drag the panel's left edge to resize it; double-click the edge to reset the width.
- It stays open, with your work, as you move between lessons and module pages, and it survives reloads.
- It's hidden on quiz, module test and exam pages.
- While you're on a lesson, *Open in Playground* loads the example into the panel instead of leaving the page.
- *Full page* opens the regular Playground, which also has sharing.

**Editor suggestions:** in every code editor, **Tab accepts the highlighted suggestion** (with no list open, Tab
indents). Python editors (Playground, notebooks, lesson runners) also suggest:
- module names after `import` / `from`;
- a module's functions, classes and constants with their signatures after `math.`, `np.`, `pd.`, `plt.`,
  `datetime.`… Aliases (`import numpy as np`) and `from x import y` are followed.
- methods of common objects: `df.` after `df = pd.read_csv(…)` or `.groupby(…)`, `df["col"].` (a Series), strings,
  lists, dicts, `Counter`, `Path`, `ax.` after `fig, ax = plt.subplots()`, and more.
- web-API objects: `app.` / `router.` (FastAPI, APIRouter), `request.`, `db.` (a SQLAlchemy `Session`, also through
  `Annotated[Session, Depends(…)]`), `client.get(…).` (TestClient → response), `monkeypatch.` in tests, and the
  pydantic methods (`model_dump`, `model_validate`…) on your own `BaseModel` classes.
- **keyword arguments** inside a call: `Field(` → `min_length=`, `max_length=`, `ge=`…; `Query(`, `app.get("/", `,
  `HTTPException(`, `FastAPI(` likewise, and your own functions and classes (`TaskCreate(` offers its fields).
  Type a letter or press Ctrl+Space to see them.
- **your own models** — pydantic `BaseModel` / `SQLModel` / `BaseSettings`, `@dataclass`, `TypedDict`, `NamedTuple`:
  `Task(` shows what calling it takes, as Pylance does — `Task(*, title: str, description: str | None = None, …)`, the
  fields it inherits first (`class Task(TaskCreate)`), defaults read from `Field(default=…)`, `Field(None)`,
  `default_factory=list`, aliases as their alias, `Field(init=False)` / `ClassVar` / `_private` left out. The same
  signature is in the parameter hint, the hover card (with the class's docstring, a parent's, or "A pydantic model —
  inherits from TaskCreate") and the keyword suggestions (each field with its type and default). The hint and hover
  card work for a model imported from another file of the project too (`from app.schemas import Task`, `from .models
  import Task as T`), and so do the suggestions: the keyword arguments of `Task(`, and after `task.` or
  `filter.` (a parameter typed `Annotated[FilterParams, Query()]`) the model's fields first — its own and inherited —
  then pydantic's `model_*` methods, and the deprecated v1 ones (`dict`, `json`, `copy`…) last. In a project and in the
  Playground alike. A class with an `__init__` shows that. In the **Python notebook** a cell knows the classes the
  other cells define — `def f(filter: FilterParams): filter.` works before anything has run (the kernel can't know a
  parameter's type).
- **the same in JavaScript and TypeScript** (`lib/jsComplete.js`, also in `.jsx` / `.tsx`): a parameter or variable
  typed with your `interface`, `type X = { }` or `class` — on one line or several, `filter?: T`, `Partial<T>`,
  `Readonly<T>`, `Required<T>`, `T | null | undefined` — gets its fields after `filter.` (inherited ones too, the type
  beside each); in plain JavaScript a JSDoc `@param {T} filter` / `@type {T}` with a `@typedef {Object} T` and its
  `@property` lines does the same. Types imported from your other files count (`import { T } from './schemas'`,
  `import type { T as U }`, `import Task from './task'`). Inside an object typed as one of them — `const p: T = { `,
  `load(1, { ` / `new Repo({ ` where that parameter is typed, `return { ` in a function returning it — the fields
  you haven't written yet are suggested (`completed: ` is inserted), like Python's keyword arguments. Hovering a field
  shows its declaration and its comment (`limit: number` · "page size" · from `FilterParams (from Base)`);
  `constructor(public page: number)` parameters are fields too.

Python's own keyword and word suggestions are left out after `import` and `x.`, so they don't crowd the list there.
The data covers 134 modules (the common standard library plus numpy, pandas, matplotlib, seaborn, scipy, scikit-learn,
requests, and FastAPI, pydantic, SQLAlchemy, httpx, pytest, redis… — everything the projects and lessons import) and
52 classes. `scripts/check_python_completions.py` (add `--lessons` for lesson examples too) checks that every module
and name a project imports has suggestions:

    docker compose run --rm --no-deps -v "$PWD:/repo:ro" -w /repo backend python scripts/check_python_completions.py

The data is generated from the sandbox's own Python by `scripts/make_python_completions.py`, then split by
`scripts/split_python_completions.py` so an editor downloads only what the code uses:
- `src/lib/pythonCompletions.json` — the core, bundled with the editor (~10 KB compressed): every module's name and
  doc line (for `import ` suggestions and auto-import) and the built-ins (`print`, `str`, `list`…) whole;
- `public/pycomplete/<package>.json` — one per top-level package (`numpy`, `pandas`, `fastapi`, `os`…: 88 of them,
  1–20 KB compressed each), fetched the first time the code imports that package (`import x`, `from x.y import`, a
  half-typed import line, `pd.`/`np.` in a notebook cell), plus the packages its return types come from
  (`TestClient().get()` → `httpx`), then kept for the page.

The full docstrings and long signatures are in `public/pydocs/<module or class>.json` (`scripts/make_python_docs.sh`),
fetched on the first hover. The big ones (`numpy`, `scipy.stats`, `pandas.DataFrame`… 39 files) are split by
`scripts/shard_python_docs.py` into a small index (long signatures, shard count) and shards picked by a hash of the
name, so a hover card downloads at most ~16 KB instead of up to 315 KB. Both are fetched with `?v=<version>` and
cached by the browser for good (`nginx.conf`), so a page downloads each file once per release. The logic is in
`src/lib/pythonComplete.js`
and `src/lib/pythonDocs.js`, with tests.

**Open in Playground** (`frontend/src/playground/handoff.js`, `HandoffBanner.jsx`): lesson code blocks and runnable
examples have an *Open in Playground* button that loads the code into the matching tab.
- Python, JavaScript, TypeScript, React (when the code has a component), PostgreSQL and Bash go to their tabs;
  shell blocks made only of `git` commands go to the Git tab as clickable commands; live spreadsheet examples go to
  the Spreadsheet tab with their formulas.
- The tab shows a banner with *Back to the lesson* and *Restore my previous work*, because the work you had in that
  tab is kept, not lost.

**Shareable links** (`backend/app/shares.py`, table `shared_playgrounds`, migration 0007): *Share* on the Playground
page saves a copy of the current tab behind an unguessable link (`/playground?share=…`).
- What's saved: the code, a whole sheet with formats, notebook cells, or a Git repository with its full history.
- Anyone signed in who opens the link gets their own copy, attributed to you, and can restore what they had before.
  Later edits on your side aren't included; share again for a newer version.
- *My links* lists your links with how often others opened them, and lets you copy or delete them.
- Limits: 50 links per person, 3 MB each, 30 new links an hour. Links are part of the data export and are deleted
  with the account.
- API: `POST /api/playground/shares`, `GET` and `DELETE /api/playground/shares/{id}`, `GET /api/me/shares`.

**Bash tab:** every run starts in a fresh copy of `backend/app/grader/practice_files/` — `logs/access.log` and
`logs/app.log`, `data/*.csv` and `servers.json`, a small `project/` with source, tests and a config file, `notes/`
and `scripts/backup.sh` — so `rm`, `mv` and `sed -i` are safe to try. A file browser shows each file, and **Use in
script** adds a command for it. Examples cover pipes and `grep`, an access-log report, CSV maths with `awk`, loops and
functions, `sed`/`find`/`jq`, and running a script. Lesson ```` ```bash-run ```` blocks still start in an empty folder.
The sample files are generated by `scripts/make_sample_data.py` (deterministic). Code blocks, runners and editors follow the light/dark theme (`--code-*` and `--tk-*` colour tokens in `styles.css`).

**Code editor (all editable code in the app — Playground, lesson runners, SQL blocks and challenges):** CodeMirror 6
(MIT, free, runs in the browser; loaded on demand as one ≈ 190 KB gzipped file). It auto-closes brackets and quotes,
auto-indents, matches brackets, and suggests completions as you type — Python keywords/built-ins/your own names,
JavaScript/TypeScript keywords, snippets, globals (`console`, `Math`, `JSON`…) and your own names, and for SQL the
**real table and column names** (the ShopFlow schema in lessons; the live schema in the Playground, updated as you
create tables). Ctrl+Space opens suggestions, Tab indents, ⌘/Ctrl+F searches. JavaScript runs on
the server because the app's Content-Security-Policy blocks evaluating code in the page; the sandbox is the same one
that grades projects (separate user, no capabilities, process/file limits, timeouts).

## 🧭 Finding your way

- **Learning paths** (`frontend/src/lib/paths.js`): suggested orders through the topics for a goal — Web developer,
  Backend developer, Data analyst, AI / ML engineer, Coding interviews, Cloud & DevOps. The getting-started card offers
  them first ("By goal", or "All topics"); the Topics page has them under "Learning paths" (folded; the path you follow always shows), with ✓ for finished topics and the next one
  highlighted, your chosen path first ("Your path"; "Follow this path" switches).
- **Top bar:** the avatar opens a menu with Account settings, Certificates, the colour theme and Log out; the level
  badge carries a thin progress bar (its tooltip says how much XP the next level needs).
- **Not found:** a mistyped or moved lesson, module or topic shows what's missing and where to go — a search for the
  words in the address, the module or topic it belongs to, the dashboard — and unknown addresses get the same page.
- **New learners** see the getting-started card and one line where the stats will appear, instead of rows of zeros.
- **Lessons:** the reading progress is the thin line under the top bar and the time left is in the lesson header (J /
  K still move between lessons); topic pages open compact, with the roadmap on the first screen.

## 🔗 Keep exploring (under every lesson)

- **Related lessons** (`backend/app/related.py`): for each lesson, up to four other lessons — in any topic — that talk
  about the same things, worked out from the lesson text (TF-IDF: rare, specific words like `JOIN` or `useEffect`
  count most; the title counts three times). Linux's "DNS & Name Resolution" links to the DNS lessons in Networking &
  Security and System Design, Python's inheritance lesson to TypeScript's. The previous/next lessons are left out
  (they're linked already), at most two come from the same module, and weak matches are dropped. Computed once per
  content load (~0.2 s for all lessons).
- **Further reading**: each topic's official documentation and trusted references, from `further_reading` in its
  `topic.yaml` (title + https url; checked when added). Shown under every lesson and at the bottom of the topic page.

## 🏠 Dashboard

The dashboard is a "today" view (the topic catalogue lives in the **Topics** tab):

Under the Continue card, **Pick up where you stopped** links to the last lesson you had open (it reopens at the
same scroll position — `frontend/src/lib/resume.js`, kept in this browser).

| Widget | Shows | Data |
|---|---|---|
| Level + tiles | XP, sections mastered, modules completed, day streak | `/api/me/stats`, `/api/me/insights` |
| Continue where you left off | next lesson / quiz / module test / project per started track (+ deferred projects) | insights `next_steps` |
| Daily review | one question a day from sections you've passed (a first-lesson taste for new learners); "Another question" for more — practice only, no XP. Questions you got wrong in a quiz (or here) come first while due: again after 1, 3 and 7 days, cleared after three right answers in a row (`app/mistakes.py`) | `GET/POST /api/me/review` (`backend/app/review.py`) |
| Worth another look | sections not passed yet or needing 3+ attempts | insights `weak_spots` |
| Today | daily goal ring (1/2/3/5 activities, remembered in the browser), streak, last 7 days | insights `heatmap` |
| Achievements | latest earned + the next ones to unlock | `/api/me/summary` |
| Recent activity, Browse all topics | last 6 attempts; link to the Topics tab | `/api/me/stats` |

## 📓 Notebook: bookmarks, notes & glossary

Every lesson has a **Bookmark** button and a private **My notes** box (autosaved; up to 10,000 characters;
`GET/PUT /api/topics/{t}/modules/{m}/sections/{s}/note`, table `lesson_notes`). The **Notebook** tab lists your
bookmarks and notes (`GET /api/me/notebook`) and a **glossary** of 400+ terms built automatically from every
lesson's ` ```definition ` boxes (`GET /api/glossary`, `backend/app/glossary.py`): a box whose first bold phrase
opens the definition ("A **container** is…") becomes an entry, and a box listing "- **Term** …" bullets becomes
one entry per bullet. Search, filter by topic and jump A–Z; every entry links back to its lesson.

## 🧮 Live spreadsheet examples (` ```sheet-run `)

The Excel & Google Sheets course has 20 editable mini-sheets. A fence holds an optional `title:` line, the grid
(cells separated by `|`, row 1 first; cells starting with `=` are formulas) and, after `---`, one formula per line:

````text
```sheet-run
title: Totals by customer
Customer | Qty
Acme | 10
Globex | 5
---
=SUMIFS(B2:B3, A2:A3, "Acme")
```
````

Formulas are evaluated in the browser by `frontend/src/lib/formula.js` — a small engine with Excel precedence,
ranges (incl. `B:B`), dates, dynamic arrays that spill, `LET`/`LAMBDA`/`MAP`, and ~100 functions (SUMIFS,
XLOOKUP, INDEX/MATCH, FILTER/SORT/UNIQUE, TEXT, EOMONTH, PMT…). Its tests reuse the course's module-test datasets
and answer keys: `cd frontend && npm run test:formula`.

## ⚡ Performance

Progress for **all** topics is computed from one load of the learner's activity (4 queries) instead of 3–4
queries per topic, and the dashboard fetches everything in one call (`GET /api/me/dashboard`). A dashboard load
went from 187 queries over 3 requests to 12 queries in 1; the topics list from 45 to 5. `tests/test_performance.py`
fails if query counts start growing with the number of topics again.

## 🧩 Learning extras (v1.0.28)

- **Error boundaries:** a page that fails to render shows "This page couldn't load" (navigation keeps working);
  a broken lesson block shows a small notice while the rest of the lesson renders (`components/ErrorBoundary.jsx`).
- **` ```explore ` blocks:** slider-driven maths visuals — `gradient-descent`, `softmax`, `normal`, `threshold`,
  `birthday` (`components/widgets/Explore.jsx`).
- **Spaced-repetition flashcards:** cards from lessons you've passed return on the dashboard on a Leitner schedule
  (1 → 3 → 7 → 16 → 35 → 90 days, ≤ 10 new a day); `GET/POST /api/me/flashcards`, table `flashcard_reviews`.
- **"Show the working":** quiz questions may have a `working:` (markdown steps) shown after answering, in quiz
  reviews and the daily review; lesson ` ```check ` blocks take `>>` lines for the same.

## 🎮 Interactive lessons: step through, exercises, animations and hints (v1.0.160)

- **Step-through visualizer:** every ` ```python-run ` block has a **Visualize** button that runs the code line by
  line and shows the call stack, each frame's variables and the lists, dicts, sets and objects they point to (numbered
  ①②③, the same object keeps its number), plus the output so far. Forward, back, play and ←/→ keys. A
  ` ```python-visualize ` block opens straight into it. The server runs the code under `sys.settrace` in the same
  sandbox as Run (`backend/app/grader/tracer_runtime.py`, `POST /api/playground/trace`): 400 steps and 10 seconds at
  most, 10,000 characters of code.
- **Visualize everywhere Python runs (v1.0.161):** besides lessons, the button is in the Python Playground, on every
  code cell of the Python notebook, on each task of a course notebook project, and in the course project editor.
  - **Several files:** the other `.py` files of the Playground or project are sent too, and the visualizer steps into
    them (`import shapes` → the code panel switches to `shapes.py`). Only the learner's own files are stepped; the
    standard library and installed packages run at full speed.
  - **Notebooks:** the cells above run first, not stepped (`setup`), so the cell has their variables; `%magic` and
    `!shell` lines become `pass` (`frontend/src/lib/notebookTrace.js`) and `display()` prints. The Playground
    notebook's `data/*.csv` files are there too (`sample_data`). If an earlier cell fails, that error is shown.
  - Not for FastAPI/Flask/Django web apps (they run as a server, not line by line).
- **Visualize in every language that runs step by step (v1.0.162):** the same panel, wherever that language has a Run
  button: the Playground tabs (and the side Playground beside lessons), lesson blocks and course project files.
  - **JavaScript / TypeScript** (`backend/app/grader/tracer_js.mjs`): the program runs on Node's main thread while a
    worker thread attaches the inspector (`Session.connectToMainThread`) and steps through it statement by statement,
    reading each frame's scopes; values are encoded on the main thread so arrays, objects, Maps and Sets keep their
    numbers. Only the learner's files are stepped (everything else is blackboxed); timers and promises run to the end.
    TypeScript is stripped by esbuild with a source map, so the steps point at the `.ts` lines and files.
  - **Bash** (`backend/app/grader/tracer_sh.sh`): a `DEBUG` trap before every command records the line, the function
    stack (`FUNCNAME`/`BASH_LINENO`) and `declare -p` of the script's variables, arrays and associative arrays.
  - **Redis** (`redis_cli.trace_commands`, `POST /api/playground/redis/trace`): one step per command, with the reply
    in the transcript and every key's value (strings, lists, sets, hashes, sorted sets, time to live) after it.
  - **MongoDB** (`mongo_cli.trace_commands`, `POST /api/playground/mongodb/trace`): one step per `mongosh` command, with
    the reply in the transcript and every collection's documents after it.
  - **SQL** (`sqlEngine.traceScript`, in the browser's PostgreSQL): one step per statement, on a fresh copy of the
    dataset in a database of its own: its result rows or rows changed, and the tables it names as they are now.
  - React, HTML & CSS, spreadsheets and Git have no Visualize: they aren't programs that run line by line (Git's
    playground already draws its commit graph live).
- **Git playground fixes (v1.0.163):** file names with spaces or accents, and renamed files, now get their U/M/A/R
  badge in the Files panel (the report reads `git status -z`, so names arrive exactly as they are); `git commit` without
  `-m` explains that editors are off and shows the `-m` form; switching files with unsaved edits asks before discarding
  them. `e2e/tests/git-playground.spec.js` walks through every scenario type: steps, terminal history, `clear`/`reset`,
  editing and committing, picking a hash from the diagram, resolving a conflict in the editor, rebase and detached HEAD,
  the files panel, a lesson lab, and the repository surviving a reload.
- **Git terminal without suggestions (v1.0.164):** the input has no grey `git status` ghost text, and the browser's
  own suggestions (earlier entries, autocorrect, password-manager pop-ups) are switched off, so it behaves like a terminal.
- **Git terminal buttons and Tab completion (v1.0.166):** **Clear** (empty the screen; also `clear` or Ctrl+L) and
  **Reset** (start the scenario or lab again, after a confirmation; also `reset`) are buttons in the terminal's header.
  **Tab** completes like a shell: the first word (git, cat, ls…), git subcommands, then branches, tags and the
  repository's files and folders — one match is filled in, several are listed under the prompt
  (`frontend/src/lib/gitComplete.js`, unit-tested).
- **Exercises in lessons** (`frontend/src/lib/exercises.js` has the formats): ` ```predict-output ` (type what the
  code prints), ` ```fill-blank ` (fill the `___` gaps), ` ```order-lines ` (drag scrambled lines into order) and
  ` ```spot-bug ` (click the buggy line). Each checks in the browser and shows its explanation once solved or
  revealed. `backend/tests/test_exercises.py` checks every block in the courses and **runs each Python
  predict-output block**, so a stated answer can't drift from what Python prints.
- **Algorithm animations** (` ```algo-animate `, `frontend/src/lib/algorithms.js`): bubble, insertion, selection,
  merge and quick sort, binary search, BFS, DFS, building a min-heap and the LCS table — play, step, back, four
  speeds and the learner's own input. Used in the DSA course (heap, sorting, binary search, graphs, DP).
- **Hints for a failing project check, bought with XP:** under a failing check, **Get a hint** gives a nudge (5 XP),
  then the idea to use (10 XP), then where in your code to look (20 XP). None gives the solution; each is kept, so
  seeing it again is free, and nothing is charged if writing it fails. With `ANTHROPIC_API_KEY` set, Claude writes
  them from the brief, the check and the code in the editor (the same model, limits and per-site cap as "Explain this
  error"); without it they come from the check itself, like the free hint ladder that opens after repeated failures.
  XP spent on hints comes off the same balance as course unlocks; the level is unchanged. Table `project_hints`
  (migration 0028), `GET /api/topics/{t}/modules/{m}/project/hints`, `POST …/project/hint`.

## 🧭 Tour, placement tests, weekly email, path certificates, lesson editing (v1.0.166)

- **First-visit tour:** a new account's first dashboard visit shows 9 short stops around the top bar (Dashboard,
  Topics and learning paths, Search, Planner, Notebook, Playground, Insights, XP, the account menu), each pointing at
  what it explains. ← → move, Esc skips; finishing or skipping is remembered on the server (`users.tour_seen_at`), and
  **Take the tour** in the account menu shows it again. Accounts that existed before v1.0.166 don't get it unasked.
- **Placement test** (`app/placement.py`): once enrolled, a course page offers **Take the placement test** — 3
  questions per module from its lesson quizzes (an "I don't know this yet" button too). Modules are skipped in order
  from module 1: 2 of 3 right skips a module, and the course goes on from the first module that isn't skipped. A
  skipped module counts as *cleared* (the next opens; marked **Skipped** on the roadmap) but not *completed*: its
  lessons stay open, and the certificate still needs it done. Paid modules stay paid. One try per course, before any
  module past the first is finished. Tables `placement_tests` and `module_placements`;
  `GET/POST /api/topics/{t}/placement`.
- **Weekly progress email** (`app/weekly_email.py`): on Mondays from `WEEKLY_EMAIL_HOUR_UTC` (default 3 = 08:30 in
  India) — lessons finished, quizzes, module tests, projects, problems, focus time, days studied, the streak and the
  next lesson to open, with a link. It goes to learners with a verified email who studied in the last 30 days and
  haven't turned it off, at most once every 6 days. Every email has a one-click **stop these emails** link
  (`/api/email/weekly-off`, no sign-in); **Account → Emails** has the switch and "See this week's email". Needs SMTP;
  `WEEKLY_EMAIL=false` turns it off for the whole site, `WEEKLY_EMAIL_WEEKDAY` (0 = Monday) moves the day.
- **Learning-path certificates** (`app/paths.py`): each path on the Topics page shows how many of its course
  certificates you hold; with all of them, **Get your path certificate** issues one, shown on a public page
  (`/path-certificate/<code>`, name only, links to each course certificate, print or save as PDF) and in Account →
  Certificates. The path list in `app/paths.py` must match `frontend/src/lib/paths.js` (a test checks).
- **Admin → Lessons** (`app/lesson_edits.py`): edit a built-in lesson's title, summary and text (Markdown, widgets
  included, with a preview) without touching the course files. Edits are kept in the database (`lesson_overrides`),
  applied at start-up, after **Reload course content** and on every save, so they survive updates; **Reset to the
  file** brings back the original, and saving text identical to the file drops the edit. Quizzes, projects and
  exercises stay file-only (they're graded). Each save or reset is in Admin → Activity.

All of it comes with migration 0029, which runs on start-up.

## 🌐 Public profiles (v1.0.188)

- **Account → Profile → Public profile**: off by default. The learner chooses the address (`/u/<name>`), a bio (200
  characters), one `https` link, and whether projects and badges show. **Preview** shows it before it's on.
- `/u/<name>` serves a title and description for link previews, then redirects to the page, `/profile/<name>`. Both ask
  search engines not to list them. Off, hidden and unknown addresses all answer "not found".
- Never shown: email, XP, level, streak, last activity, code, unfinished courses. Left out because nobody can check them:
  results from "Import a data file", and the badges for self-ticked problems and focus sessions.
- When the server can send email, a learner must confirm their address before turning it on.
- **Admin → Overview → a learner's courses → Hide** takes a page down; the learner can't turn it back on.

It comes with migration 0033, which runs on start-up. Code: `backend/app/public_profile.py`, `routers/profiles.py`.

## 💡 Lesson feedback, certificate nudges, all-access pass, referrals and sales (v1.0.168)

- **"Was this lesson helpful?"** — under every lesson, a 👍 / 👎 (click again to take it back) and an optional
  comment. **Admin → Insights → Lesson feedback** lists the chosen course's lessons with the most 👎 first, the
  share found helpful, and the latest comments.
- **Certificates within reach** — the dashboard (and the weekly email) says "You're 2 modules from your Python
  certificate" for enrolled courses that are half done or have three modules or fewer left, with the next step.
- **All-access pass** (`/pass`) — every course for 30 days (₹399) or 365 days (₹2,999), one Razorpay payment, no
  automatic renewal. Buying while a pass is active adds the days after it. Unlocked courses and certificates are
  kept when a pass ends. Admin → Sales edits the prices or takes a plan off sale;
  Admin → Overview → a learner's courses → **Give 30 days** / **Give 365 days** gives a pass for free. **Take back** next to a pass ends it at once (it refunds nothing); passes waiting behind it move forward.
- **Referral codes** — Account → **Invite friends** shows your code and `/login?ref=CODE` link. A friend who signs
  up with it gets `REFERRAL_PERCENT_OFF`% (default 10) off their first course or pass; a coupon replaces it. When
  they buy, the inviter gets `REFERRAL_XP` (default 500) spendable XP, once per friend. `REFERRALS=false` turns it off.
- **Admin → Sales** — revenue for 30 days / 90 days / 12 months vs the period before, a bar per day, orders,
  average order, % of learners who paid, what sells, enrolled → paid per course, coupons, referrals, active passes.

## 🍅 Focus timer (Pomodoro)

A **Focus** button in the top bar opens a Pomodoro timer: 25-minute focus sessions, 5-minute short breaks and a
15-minute long break every 4 sessions (all adjustable, with "Classic 25/5" and "Deep work 50/10" presets). It keeps
running while you move between pages, survives reloads, stays in sync across tabs, counts down in the browser tab
title, and can chime and show a desktop notification when a session ends (`frontend/src/focus.jsx`,
`components/FocusTimer.jsx`).

- **Linked to what you study:** a session started on a lesson page is linked to that lesson.
- **Break coach:** each break suggests a real rest (stretch, water, the 20-20-20 eye rule, no social feeds) and a
  **quick recall** prompt — write what you remember from memory and save it to that lesson's notes (retrieval practice).
- **Tracked:** each finished focus session is stored (`POST /api/me/focus`, table `focus_sessions`, migration 0005);
  `GET /api/me/focus` returns today, the last 7 days, the streak, totals and top topics. The dashboard's **Focus** card
  shows today's 🍅 against your daily target, minutes, streak and a 7-day chart. Achievements: *In the zone* (first
  session) and *Deep worker* (25 sessions). Skipped focus sessions aren't counted; sessions are included in the data
  export and removed with the account.

## 🗓️ Study planner

The **Planner** tab (`/planner`, or **Plan this topic** on a topic page) turns a goal like *"finish NumPy & pandas by
31 December, studying on weekdays"* into a daily to-do list (`backend/app/planner.py`, `pages/PlannerPage.jsx`).

- **Work left, in course order:** every lesson whose quiz isn't passed (reading time + ~8 min for the quiz), each
  module's test (25 min) or project (notebook 45 min, upload 90 min), then the final exam (45 min).
- **Live preview:** choose a topic, a finish date (or *2 weeks / 1 month / 2 months / 3 months*) and your study days to
  see the steps left, hours of work, minutes per study day and how many 🍅 that is at your focus length. More than
  3 hours a day is flagged as too heavy.
- **Schedule:** the work left is spread evenly over the study days left. Today's share is fixed at the start of the
  day, so finishing a lesson ticks it off instead of moving the goalposts. Rest days get nothing.
- **Pace:** progress since the plan was set is compared with an even pace: **on track**, **ahead / behind by N days**,
  **overdue** (target passed) or **completed**. Editing a plan restarts the pace from today.
- **Dashboard card:** each plan's pace, a progress bar and today's checklist. **Focus on "…"** (or the ⏱ button next to
  any lesson in a schedule) opens the lesson and starts a Pomodoro linked to it.
- **API:** `GET /api/me/plans`, `POST /api/me/plans/preview`, `PUT /api/me/plans/{topic}` (`target_date`,
  `study_days` with Monday = 0) and `DELETE /api/me/plans/{topic}`. Only the goal and its starting baseline are stored
  (table `study_plans`, migration 0006, up to 10 plans). The schedule is worked out from your progress on each request.
  Plans are included in the data export and removed with the account.

## 📚 Topics tab

`/topics` lists every learning track in two sections, three cards per row (two on tablets, one on phones):
**Pinned** (topics you pinned, oldest pin first) and **Topics** (everything else in course order). The pin
button on any card moves it between the sections instantly (saved via `PUT /api/topics/{slug}/pin`), and the
filter box (press `/`) searches topic names, tags, module and lesson titles. The Dashboard and the Topics tab
share the same card component (`frontend/src/components/TopicCard.jsx`).

## 📊 Insights & Summary tabs

The top bar lines up with the page column (1240 px). Its section tabs are icons with tooltips, and the current tab also shows its name. XP and level share one chip, and the version number sits in the footer. Among the tabs:

| Tab | What it shows | API |
|---|---|---|
| **Dashboard** | topics (pin/search), XP, recent activity | `GET /api/topics`, `/api/me/stats` |
| **Insights** | streaks, a one-year activity heatmap, weekly attempts and average score, when you study best, accuracy and first-try pass rate per topic, weak spots (retake links), most-missed quiz questions, project attempts, "pick up where you left off" | `GET /api/me/insights?tz_offset=<minutes>` |
| **Summary** | printable progress report: totals, per-topic progress table, completed modules with dates, 12 achievements | `GET /api/me/summary?tz_offset=<minutes>` |

Everything is computed from the learner's own quiz attempts, submissions and solved problems
(`backend/app/insights.py`); days and hours use the browser's time zone.

## 💬 Dialogs

Every yes/no question and alert is an in-app dialog (`frontend/src/components/Dialog.jsx`), centred over a dimmed
page and styled like the rest of the app. The browser's own `confirm()` / `alert()` boxes are not used anywhere.
- Code calls `await confirmDialog({ title, message, confirmLabel, danger })`, which resolves to true or false, or
  `await alertDialog({ title, message })`.
- Destructive actions get a red button and start with focus on *Cancel*.
- Esc or a click outside cancels, Tab stays inside the dialog, and focus returns to where you were afterwards.

## 🎨 Themes

A **System / Light / Dark** switch sits in the top bar (and on the login page). The default is
**System**, which follows the OS setting live; a manual choice is remembered in the browser. Colours
are CSS tokens in `frontend/src/styles.css`; code blocks and playgrounds stay dark in both themes.

## 🐍 The Python course

11 modules · 52 sections · 520 quiz questions · 11 graded projects · 251 runnable code snippets

| # | Module | Sections | Project (graded by hidden unit tests) |
|---|---|---|---|
| 1 | Python Basics | getting started, variables & types, operators, strings, bytes & text encoding | Text Toolkit |
| 2 | Control Flow | conditionals & truthiness, loops, match/case, problem-solving patterns | Control Flow Challenges |
| 3 | Data Structures | lists, tuples & unpacking, dictionaries, sets, comprehensions | Data Wrangler |
| 4 | Functions | parameters (*args, **kwargs, keyword-only), scope & closures, functional tools, recursion | Function Toolkit |
| 5 | Modules, Errors & Files | modules/packages/venv, exceptions, files & pathlib, JSON & CSV | Expense Tracker I/O |
| 6 | Object-Oriented Programming | classes, inheritance & composition, dunder methods, properties/classmethods, dataclasses & enums | Library System |
| 7 | Iterators, Generators & Decorators | iterators & generators, itertools, decorators, context managers | Pythonic Toolkit |
| 8 | Type Hints, Testing & Quality | type hints & mypy (two lessons), pytest, debugging & logging, code-quality tooling | Typed & Tested Inventory (`mypy --strict` + your own tests) |
| 9 | Standard Library Toolkit | collections, datetime & time zones, regular expressions, CLI & OS, secrets/SQLite/TOML & more | Log Analyzer |
| 10 | Concurrency & Performance | threads & the GIL, processes, asyncio (two lessons), profiling & optimisation | Concurrency Toolkit (timing-checked) |
| 11 | Python Internals & Advanced | memory model, attribute access & descriptors, metaprogramming, how Python runs, packaging, what's new in 3.14 & 3.15 | Internals Lab |

Python lessons use ` ```python-run ` blocks: an editable snippet with a **Run** button that executes
it on the server and shows stdout/stderr.

## 🌐 The HTML & CSS course

12 modules · 50 sections · 500 quiz questions · 43 lesson challenges · 12 hands-on skills tests (60 tasks) — every
lesson has editable ` ```web-run ` examples, and every module ends with an HTML & CSS skills test.

| # | Module | Sections | Skills test |
|---|---|---|---|
| 1 | How the Web Works & Your First Page | how the web works, tools & DevTools, the document skeleton, syntax details (whitespace, entities, global attributes) | Your First Web Page |
| 2 | Text Content & Semantic HTML | headings & block text, inline semantics, lists, page structure & landmarks | A Semantic Recipe Page |
| 3 | Links, Images & Media | links & URLs, images & alt text, responsive images (srcset/sizes/picture), audio/video/embeds/SVG/favicons | A Travel Blog Post |
| 4 | Tables & Forms | data tables, forms & input types, select/textarea/fieldset/buttons, validation & native widgets | Registration Form & Price Table |
| 5 | CSS Fundamentals | how CSS works, selectors & pseudo-classes, cascade/specificity/inheritance, units/colours/custom properties | Style a Blog Article |
| 6 | Box Model, Typography & Colour | box model, display/sizing/overflow, typography & web fonts, colour/backgrounds/borders/shadows | A Pricing Card |
| 7 | Positioning & Flexbox | positioning & stacking, floats, the flex container, flex items & patterns | Navbar & Feature Row |
| 8 | CSS Grid Layout | tracks & fr, placement & areas, responsive grids & alignment, grid vs flex layouts | A Dashboard Layout |
| 9 | Responsive Design | mobile-first, media queries & preferences, fluid type & logical properties, container queries | A Responsive Product Page |
| 10 | Transforms, Transitions & Animation | transforms, transitions, keyframes & reduced motion, scroll-driven animations & view transitions, filters/clip-path/scroll snap | Interactive Buttons & a Loader |
| 11 | Modern CSS & Architecture | :is/:where/:has & nesting, @layer/@supports/new functions, popovers/dialogs/anchor positioning, BEM/tokens/theming, Sass/PostCSS/Tailwind | A Themeable Component Library |
| 12 | Accessibility, SEO, Performance & Publishing | accessibility in practice, SEO & metadata, Core Web Vitals, debugging & deploying | Capstone: an accessible, responsive landing page |

**How pages are checked.** Learner HTML and CSS render in a sandboxed runner page served by the backend
(`backend/app/web_runner.py`, `GET /api/preview/web-runner`): its own Content-Security-Policy gives it an opaque
origin (`sandbox allow-scripts allow-forms`), no network access and only its own nonce'd script, so a learner's
`<script>` and `onclick` never run. Checks are JavaScript expressions evaluated in that page against the real layout
and computed styles, with helpers — `count`, `exists`, `text`, `attr`, `has`, `css(sel, prop, pseudo)`, `px`,
`rect`, `color`/`sameColor`, `matches`, `all`, `some`, `cssHas`, `htmlHas`, `vw`. A check prefixed with `@375`
(any width 280–1920) runs with the viewport at that width; the rest run at 1200 px. Checks run in a hidden,
invisible frame (`frontend/src/lib/webRunner.js`).

**Skills tests (` web: ` projects).** A module's `project:` can be `web:` with `intro` and five `tasks` (`id`,
`title`, `points`, `prompt`, starter `html`/`css`, `hint`, `checks`, `solution_html`/`solution_css`). The browser
runs every check and posts the answers with the per-check results to
`POST …/project/web/submit`; the server scores each task in proportion to its passing checks (a task left at its
starter earns nothing) and stores it as a normal project submission. Because layout needs a browser, grading runs
client-side — fine for self-paced learning, but the score could be faked by someone determined. Reference solutions
appear after the first submission. `tests/test_web_course.py` checks the course's shape, every challenge's syntax,
the grading and the runner's security headers; that each solution passes its checks and each starter fails one was
verified in the browser across all 101 challenges and tasks.

## 🐧 The Linux & Shell Scripting course

10 modules · 59 sections · 590 quiz questions · 10 graded scripting projects · 132 runnable bash examples

| # | Module | Sections | Project (bash, graded by hidden tests on Linux) |
|---|---|---|---|
| 1 | Linux Foundations | what Linux is, terminal & command anatomy, filesystem hierarchy, navigation, getting help | Shell Explorer (`explore.sh`) |
| 2 | Files & Directories | managing files, viewing files, inodes & links, find, archives & compression, nano, vim & tmux | File Wrangler (`files.sh`) |
| 3 | Users, Groups & Permissions | users & groups, rwx & chmod, ownership & umask, setuid/setgid/sticky & ACLs, sudo | Permission Auditor (`perms.sh`) |
| 4 | Text Processing & Pipelines | redirection & pipes, grep & regex, sed, awk, sort/uniq/cut/tr, xargs | Log Analyzer (`logs.sh`) |
| 5 | Processes, Services & System | processes, signals & jobs, CPU/memory/disk/load, systemd & journalctl, cron & timers, packages | System Inspector (`sysinfo.sh`) |
| 6 | Networking & Remote Access | IPs/ports/CIDR, DNS, network settings (Netplan, nmcli, resolvectl), curl & jq, SSH keys & config, scp/rsync, firewalls | Network Toolkit (`net.sh`) |
| 7 | Bash Scripting Fundamentals | first script, variables & quoting, arguments & exit codes, conditionals, loops, arithmetic | Bash CLI Toolkit (`toolkit.sh`, ShellCheck-clean) |
| 8 | Functions, Arrays & Robust Scripts | functions, indexed & associative arrays, parameter expansion, read & here-docs, strict mode & trap | Shell Utility Library (`lib.sh`) |
| 9 | Advanced Scripting & Automation | getopts CLIs, subshells & file descriptors, debugging & ShellCheck, robust patterns, automation, portability | Production Backup Tool (`backup.sh`) |
| 10 | Linux Administration Essentials | shell environment, disks & mounts, troubleshooting, performance (USE), hardening, containers under the hood, booting, kernel modules & time | Server Health Check (`healthcheck.sh`) |

Lessons use ` ```bash-run ` blocks: an editable bash snippet with a **Run in bash** button that executes
it in a throwaway directory inside the backend container (`POST /api/playground/shell`). The backend
image installs the tools the course uses (procps, shellcheck, jq, curl, rsync, gawk, openssh-client,
iproute2, bzip2/xz/zstd…). Linux projects are uploaded as a single `.sh` file and graded by running
it with bash. Their reference tests only run on Linux, so run the full suite in the container:

```bash
scripts/test-backend.sh            # the whole backend suite in the running container, in parallel
```

## 🎓 My courses, certificates you can share, sample tests

- **My courses** (dashboard): every enrolled course with progress and Start / Continue / Review. Topics has an
  **All / Enrolled / Not enrolled** filter; search marks lessons of courses you haven't enrolled in. Saving a study
  plan enrolls you in that course, and daily review and flashcards only use enrolled courses.
- **Certificates** download directly as **PDF** (A4 landscape) or **image** (`lib/certificateExport.js`, no print
  dialog), have **Add to LinkedIn** (LinkedIn's add-certification form, pre-filled), a **QR code** and a **Verified by
  SkillForge** badge. Shared links are `/c/<code>`: nginx proxies them to `GET /api/certificates/share/<code>`, which
  returns Open Graph / Twitter tags (preview image `GET /api/certificates/<code>/image.png`, drawn with Pillow in
  `app/cert_image.py`) and redirects people to `/certificate/<code>`.
- **Sample tests** (project page → *Download sample tests*, `GET …/project/sample-tests`, `app/content/sample_tests.py`):
  a zip with the set-up code and the first test of every hidden check (pytest or Vitest, with config and a README on
  how to run them), plus `API_CHECKS.md` listing the requests each HTTP check sends. Generated from the real
  criteria; every sample passes against the reference solutions.

## 🪟 No browser popups

Everything the app asks or tells you appears in its own UI, never in a browser box:
- confirmations and notices use the in-app dialog (`components/Dialog.jsx`: `confirmDialog`, `alertDialog`) — there
  is no `window.confirm`/`alert`/`prompt` anywhere;
- form checks keep the browser's rules (required, email, length…) but its "Please fill out this field" bubble is
  replaced app-wide by an in-app message under the field (`lib/formValidation.js`; `data-error` sets custom wording);
- the saved notebook no longer asks "Leave site?" — unsaved changes are saved the moment the tab is hidden or closed;
- certificates open in a modal over the page (`components/CertificateModal.jsx`, `openCertificate({ code })` or
  `openCertificate({ sample: topic })`) with Copy link, Print (prints only the certificate) and, for samples, Show my
  name. The public `/certificate/<code>` page remains for links people share.

## 🎓 Course enrollment

Learners **enroll** in a course before learning it: `POST /api/topics/<topic>/enroll` (and `DELETE` to leave — progress,
notes and certificates are kept). The topic page, course outline, module previews and the sample certificate are open
to everyone; lessons, quizzes, module tests, projects and the final exam return **403** ("Enroll in … to start
learning") until then, and the app shows an **Enroll** button right there. Topic cards show an **Enrolled** badge, the
getting-started card enrolls you in the course you pick, and migration `0009` enrolls existing learners in every topic
they had already started. Every topic page also shows a **certificate card** (a mini certificate and what it takes to
earn it) linking to the sample — or to your own certificate once earned.

**Start over** (v1.0.178, `POST /api/topics/<topic>/reset`, `app/course_reset.py`) clears a learner's progress in one
course: quiz, test and exam attempts, projects, deferred projects, the placement test, solved practice problems, flashcards, daily
review, study plan and view mode, plus the drafts this browser keeps for the course (`lib/courseReset.js`; drafts in another
browser stay there). XP is worked out from results, so the course's XP goes too. The enrollment, purchases, certificates, notes,
focus time and hints bought with XP stay. The days studied are kept in `users.kept_activity` (migration `0032`), so the day
streak survives.

## 💳 Course prices (India, ₹)

**Every course is free until an admin turns prices on:** Admin → Overview → **Paid courses** (off by default). While
it's off nothing can be bought and passes, offers and invite discounts are hidden; prices are kept. When it's on,
enrolling asks for the course price, with module 1 free to try. Turning it on lets everyone who enrolled while courses
were free keep those courses (`pricing.set_paid_courses`). Everything below applies while it's on.

Enrolling is free and **module 1 of every course is a free preview**. The rest of the course — its other modules,
projects, final exam and certificate — opens once the learner **unlocks** it, in one of three ways:

| | Short courses (6 modules) | Standard | Large (20+ hours) |
|---|---|---|---|
| **Pay once** (GST included) | ₹249 | ₹449 | ₹599 |
| **or spend XP** | 4,000 XP | 7,500 XP | 10,000 XP |

- Short: SQL & PostgreSQL, Docker & Kubernetes, AWS, AI & LLM Engineering, NumPy & pandas, Matplotlib & Seaborn,
  Networking & Security, Excel & Google Sheets. Standard: Python, JavaScript, HTML & CSS, Linux, Git & CI/CD, FastAPI,
  Flask, Django, Redis, MongoDB, Celery, Machine Learning, Statistics, Interview Prep, Maths for AI/ML & DSA. Large: DSA, React, System Design, TypeScript. Admins can change any price (₹0 = free).
- **XP** comes from best scores (quiz best × 10, module test or project, final exam), so finishing a standard course
  well (~5,500 XP) earns most of the next one. Spending XP lowers the *balance*, never the level. XP added by
  *Import a data file* counts for the level but can't be spent.
- **Coupons** (admin page): % or ₹ off, for one course or every course, optional use limit and last day (India time),
  once per learner. A 100% coupon unlocks without a payment. **% coupons count for XP too**: 80% off takes a
  7,500 XP course down to 1,500 XP, and 100% unlocks it without spending any. A ₹ amount only comes off the price.
- **Built-in coupon** — every install has `SAVE80` (80% off any one course: ₹449 / 7,500 XP becomes ₹90 or
  1,500 XP), switched on, once per learner, no limit. Migration `0017` adds it once, so it works on a fresh Docker
  install on any machine; switch it off, edit or delete it under **Admin → Coupons** (a restart won't bring it back).
  Migration `0017` also used to add `FREE100` (100% off); migration `0024` (v1.0.135) takes it away on every copy
  when it updates — deleted if nobody used it, switched off if someone did (courses it opened stay open). A
  `FREE100` an admin made themselves is left alone.
  Tick **Show as an offer on course cards** (or flip *On cards* in the list) to **feature** a coupon: learners
  then see it on course cards (struck-through price and the offer price), on the course page and as a one-click
  **Apply** in the unlock dialog — until it expires, runs out, is switched off, or they've used it.
- The **dashboard** shows the course a learner's XP is closest to unlocking ("1,200 XP more to unlock React for
  free"), enrolled courses first; once they have enough it offers **Unlock with XP** right there.
- **Payments** go through **Razorpay** (UPI, cards, netbanking, wallets). Put `RAZORPAY_KEY_ID`,
  `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` in `.env` (see `.env.example`), and in the Razorpay dashboard add
  a webhook to `https://<your-domain>/api/payments/razorpay/webhook` for `payment.captured` and `order.paid` — it
  unlocks the course even if the learner closes the browser mid-payment. Without keys, paying is switched off and
  XP and coupons still work. Use test keys (`rzp_test_…`) until you're ready to take real money.
- Locked lessons, quizzes, tests and the exam answer **402** with what it costs; the app offers **Unlock** right there.
  Account → **Purchases** lists every unlock with receipts (`SF-YYYYMM-00001`). Leaving a course keeps its unlock;
  refunds are done in the Razorpay dashboard, then the admin takes the course back.
- Migration `0014` adds featured coupons. Migration `0013` gives everyone who had enrolled or earned a certificate before prices their courses for free.

### Codes for other copies (signed unlock codes)

Each copy of SkillForge has its own database, so an ordinary coupon only works on the copy that made it. A **signed
code** works on another copy too — someone running the image you published, on their own server — with no connection
between the two:

- Your copy signs codes with a **private key** that only it has (`COUPON_SIGNING_KEY` in your `.env`). Every copy built
  from the image has the matching **public key** (`backend/app/coupon_public_key.txt`) and checks the signature, so a
  code can't be made up or changed by anyone else.
- A code unlocks **one course for free, once** (a chosen course, or any one course), until a last day (within a
  year), and is tied to either the other copy's **install ID** (shown in their Admin → Status and Admin → Overview) or one
  learner's **email** (that account, on any copy).
- On the other copy, the learner pastes it into the coupon box when unlocking. It becomes a one-use 100% coupon there
  (`P-…`, listed in their Admin → Overview → Coupons). Its admin can switch it off.

One-time setup, on the copy that makes codes:

```bash
scripts/coupon-keys.sh
```

```bash
docker compose up -d --build backend
```

```bash
git add backend/app/coupon_public_key.txt && git commit -m "Signed unlock codes: public key"
```

```bash
./scripts/publish.sh
```

The script puts the private key in `.env` (back it up somewhere private: a new pair makes every earlier code stop
working) and the public key in the image's source. Other copies can check codes once they run the newly published
image. Then make codes in **Admin → Overview → Codes for other copies**; copy each code when it's shown, because it isn't
kept.

What it can't do: the owner of a copy controls it, so they can always give courses away or change their copy; a sent
code only stops working on another copy once that copy updates (see below), so keep the last day short; and uses aren't counted across copies (each code works once per
copy, which is why it's tied to one install or one email). Only 100% codes are offered: a part-paid course would pay
into the other copy's own Razorpay account.

**Cancelling a code.** Press **Cancel** next to it in the list. This copy refuses it straight away. Other copies refuse
it once they run an image that lists it: `./scripts/publish.sh` first runs `./scripts/cancelled-codes.sh`, which adds
every code cancelled in your database to `backend/app/cancelled_codes.txt` (commit that file afterwards). The list
shows whether a cancelled code is already in the image you're running. A course the code already opened stays open,
and cancelling can't be undone (except by removing the line from that file before the next publish).

## 🏅 Sample certificates

`/certificate/sample/<topic>` (public, `GET /api/topics/<topic>/certificate/sample`) shows exactly what a track's
certificate looks like — the real design with the track's title, tagline, level, skills and stats (certificates don't
list module titles), with a made-up learner (Asha Rao), sample
scores, a **SAMPLE** watermark and no print or share buttons. Signed-in learners can press **Show my name** to see their
own name on it. Linked from every topic's final-exam card and from Account → Certificates while you have none yet.

## 🧭 Every project explains itself

Each project page shows the brief, then a generated **How to do this project / What is graded** guide
(`backend/app/content/project_guide.py`, returned as `guide` by `GET …/project`): the workflow for that kind of project
(single file, zip, notebook or HTML & CSS skills test — write code here or download the starter, **Run**, **Check my
code**, **Submit for grading**, best score counts), how to try it on your own machine for its language, and a table of
every graded check with how it's checked and its points, plus notes when checks time your code or read your source.
Briefs and starters state every rule the hidden checks test — exact names, formats, edge cases, time limits and what
code checks look for (`tests/test_project_guide.py`).

## 🟨 The JavaScript course

12 modules · 51 sections · 510 quiz questions · 12 graded projects (hidden Vitest tests; the DOM project runs on jsdom) · 158 runnable `js-run` examples (21 of them run against a page)

| # | Module | Sections | Project |
|---|---|---|---|
| 0 | Getting Started: Values & Variables | what JS is and where it runs, running code (console, Node, Playground), let/const and the primitive types, operators (=== vs ==, truthiness, `??`, `?.`) | Unit converter & value helpers (`convert.js`) |
| 1 | Control Flow, Strings & Numbers | if/switch/ternary and guard clauses, loops with break/continue, strings and template literals, floating point, parsing, rounding, BigInt | Text & number toolkit (`toolkit.js`) |
| 2 | Functions, Scope & Closures | declarations vs arrows, default/rest/spread and options objects, scope, hoisting and the TDZ, closures and higher-order functions | Function utilities — once, memoize, pipe, curry, debounce (`fnutils.js`) |
| 3 | Arrays & Array Methods | mutating vs non-mutating methods, map/filter/reduce, find/some/every/sort/flat, destructuring and immutable updates | Order analytics on frozen data (`orders.js`) |
| 4 | Objects, JSON, Map & Set | properties, Object.entries/fromEntries, destructuring/spread/copies, JSON limits and revivers, Map, Set and WeakMap | Data shaping — pick/omit, deepMerge, safe JSON, groupBy, uniqueBy (`shape.js`) |
| 5 | this, Prototypes & Classes | the rules for `this`, call/apply/bind, the prototype chain, classes with getters/setters/static/#private, extends/super and composition | Bank accounts with private balances (`bank.js`) |
| 6 | Errors, Debugging & Testing | try/catch/finally and error types, custom errors with codes and `cause`, debugging and stack traces, unit tests with Vitest | Sign-up validation (`validate.js`) |
| 7 | Asynchronous JavaScript | the event loop (tasks vs microtasks), promises, async/await, Promise.all/allSettled/race/any, fetch, AbortController, retries | Async toolkit — withTimeout, retry, mapLimit (`asynckit.js`) |
| 8 | Modules, npm & Node.js | ES modules and dynamic `import()`, CommonJS, package.json/semver/lockfiles, fs/path/process/EventEmitter, Vite/ESLint/Prettier | CLI & config utilities (`toolbox.js`) |
| 9 | The DOM & Events | selecting and traversing, changing the page and rendering safely (XSS), events, bubbling and delegation, forms and localStorage, everyday browser APIs, files and binary data | **Todo app** tested on a real DOM (`todo.js`) |
| 10 | Iterators, Regex, Dates & Intl | iterables and generators, regular expressions, Date pitfalls and time zones, Intl formatters, Symbols/Proxy/tagged templates, Temporal | Text & data tools (`texttools.js`) |
| 11 | Patterns, Performance & Interview Prep | design patterns and a Redux-style store, performance and memory leaks, front-end security, classic interview problems | **Capstone** — store, LRU cache, deepEqual, promiseAll, throttle (`capstone.js`) |

Lessons use ` ```js-run ` blocks: an editable snippet with a **Run JavaScript** button, run by Node.js in the sandbox
(ES modules, top-level `await`, `node:` built-ins). A block can carry a page for DOM lessons — `--- html` then
`--- js` — and the script then runs against it with jsdom (`document`, events, `localStorage`); the panel shows the
console output and a preview of **the page after the script ran**. Projects are graded by `vitest` criteria with
`lang: js` (jsdom environment) plus a few `static` checks (strict equality, ES module exports, no built-in
shortcuts); reference solutions live in `backend/reference_solutions/javascript/`.

## 🟦 The TypeScript course

12 modules · 63 sections · 630 quiz questions · 12 graded projects (Vitest tests + `tsc --strict` type-level tests)

| # | Module | Sections | Project |
|---|---|---|---|
| 0 | Getting Started: Why TypeScript? | what TS is (and type erasure), installing/running, tsconfig essentials, annotations vs inference, reading errors | Type a JS utility file (`basics.ts`) |
| 1 | Everyday Types | primitives/arrays/tuples, object types, unions & literals, null/any/unknown/never, enums vs `as const` | Inventory model (`inventory.ts`) |
| 2 | Functions | parameters & returns, callbacks, overloads, `this` & higher-order functions, async & Promise types | Typed function toolkit (`functions.ts`) |
| 3 | Objects, Interfaces & Type Aliases | interface vs type, extends & intersections, index signatures/Record/Map, structural typing, readonly | User directory model (`directory.ts`) |
| 4 | Narrowing & Discriminated Unions | control-flow narrowing, tagged unions, exhaustiveness with `never`, type predicates & assertions, state modelling | Payments + checkout state machine (`payments.ts`) |
| 5 | Classes & OOP | fields/parameter properties, private vs `#private`, inheritance/override/abstract, statics & custom errors, classes vs functions | Bank accounts (`bank.ts`) |
| 6 | Generics | why generics, constraints & `keyof`, generic types/classes, real APIs (event maps, repositories), pitfalls & NoInfer | Generic toolkit (`generics.ts`) |
| 7 | Type Manipulation | typeof/keyof/indexed access, utility types, mapped types, conditional types & infer, template literal types, `satisfies` | Type-level challenges (`types.ts`, exact `Equal<A,B>` tests) |
| 8 | Modules, Declaration Files & Tooling | ESM & `import type`, `.d.ts` & DefinitelyTyped, global/module augmentation, tsconfig for apps/libs/monorepos, build & lint, TS with React/Node, upgrading to TypeScript 6 & 7 | Type a legacy JS library (zip: `.d.ts`, `globals.d.ts`, `tsconfig.json`, `app.ts`) |
| 9 | Runtime Safety | Zod at the boundaries, validated env config, branded types, Result & typed errors, an honest typed API client | Safe data layer (`safety.ts`) |
| 10 | Advanced TypeScript | async generators & concurrency, TS 5 decorators, variance, type performance, typed builders | Advanced patterns lab (`advanced.ts`) |
| 11 | Capstone | type-safe SDK brief, JS→TS migration playbook, testing types, interview prep, keep learning | **Type-safe Task SDK** (`sdk.ts`: route-map typing, Zod validation, Result errors, events, pagination) |

Lessons use ` ```ts-run ` blocks: an editable snippet with a **Run TypeScript** button. The backend type-checks it
with `tsc --strict` and then runs it in Node (types stripped by esbuild) inside the sandbox; the panel shows every type
error (line, code, message) — the code still runs, demonstrating type erasure — plus the console output. Zod is
importable in snippets. TypeScript projects are graded by `vitest` criteria with `lang: ts` and `tsc` criteria whose
hidden type tests use `// @ts-expect-error` and exact `Equal<A, B>` checks.

## 🔀 The Git, Version Control & CI/CD course

12 modules · 63 sections · 630 quiz questions · 12 graded projects (Git scripts run against real repositories, plus GitHub Actions workflows) · 47 runnable `bash-run` Git examples

| # | Module | Sections | Project |
|---|---|---|---|
| 0 | Version Control Fundamentals | why VCS (centralized vs distributed, Git's 2005 origin), config levels & identity, the three areas, file life cycle & `status --porcelain`, keeping secrets/junk out | Repository Toolkit (`vc.sh`) |
| 1 | Everyday Git: History, Commits & Undo | log/show/diff/pickaxe, Conventional Commits, restore/amend/reset/revert, stash, `.gitignore` & `.gitattributes` | History & Undo Toolkit (`commits.sh`) |
| 2 | How Git Works Inside | blobs/trees/commits/tags, computing object ids by hand, the `.git` directory, refs/HEAD/detached HEAD & plumbing, packfiles/gc/fsck | Plumbing Explorer (`plumbing.sh`, builds a commit without `git commit`) |
| 3 | Branching & Merging | branches, fast-forward vs three-way merges, conflicts (zdiff3, `merge-tree`, rerere), `--no-ff`/`--squash`, branch hygiene & protection | Branch Manager (`branches.sh`) |
| 4 | Rebase, Rewriting History & Recovery | rebase & the golden rule, interactive rebase & autosquash, cherry-pick & backports, the reflog, `--force-with-lease` & filter-repo | History Surgeon (`rewrite.sh`) |
| 5 | Remotes, Collaboration & Pull Requests | fetch vs pull, upstreams & pruning, forks, PRs/CODEOWNERS/code review, issues, Projects & the gh CLI, SSH keys & signed commits | Collaboration Toolkit (`collab.sh`, graded with bare "server" repos) |
| 6 | Team Workflows, Versioning & Releases | GitFlow vs GitHub Flow vs trunk-based, feature flags, tags & SemVer, automated versions/changelogs, release branches & merge queues | Release Bot (`semver.sh`: next version, changelog, tag, commit-msg lint) |
| 7 | Power Tools | bisect, worktrees, hooks & pre-commit, blame/`log -L`, LFS/submodules/sparse checkout | Power Tools (`advanced.sh`, incl. a secret-blocking pre-commit hook) |
| 8 | Continuous Integration with GitHub Actions | CI & DORA, workflow anatomy, matrix/cache/artifacts/needs, passing data, conditions & debugging, quality gates & flaky tests, composite actions & reusable workflows, GitLab CI/Jenkins | Production-grade `ci.yml` |
| 9 | Continuous Delivery & Deployment | delivery vs deployment, immutable images & registries, blue-green/canary & rollbacks, expand/contract migrations, environments/OIDC/GitOps | Tag-driven `deploy.yml` (GHCR → staging → gated production) |
| 10 | DevSecOps & Supply-Chain Security | SolarWinds/Codecov/xz/tj-actions lessons, hardening Actions (SHA pinning, pwn requests, script injection), secrets, scanning, signing & SLSA | Workflow Security Auditor (`wfaudit.py`) |
| 11 | Capstone | commit-to-production brief, Git emergency playbook, Git at monorepo scale, interview prep, platform engineering | **Automated Release Pipeline** (zip: `release.sh` + `.github/workflows/release.yml`) |

The backend image includes `git`, and the sandbox gives every snippet and grader run a default identity
(`Learner <learner@example.com>`, default branch `main`) via a generated `~/.gitconfig`. Git projects are
uploaded as a single `.sh`/`.py`/`.yml` file (`.yml`/`.yaml` are accepted as single-file uploads) or, for the
capstone, a zip. Like the Linux course, their reference tests run only on Linux — run them in the container.

**Git labs** (` ```git-lab ` blocks): ten hands-on exercises in real sandboxed repositories, in the Fundamentals,
Everyday Git, Branching & Merging and Rewriting History modules:
- commit only one file; fix the last commit message; revert a leaked secret safely; stash, hotfix and pop;
- merge with `--no-ff`; resolve a conflict; delete merged branches;
- rebase then fast-forward; cherry-pick a fix onto a release; rescue commits with the reflog.

How they work:
- Each lab has a `--- setup` script that builds the starting repository and `--- checks` (`description :: shell test`)
  that inspect your final repository — branches, commits, file contents — after every command. They show as a
  checklist (neutral until you run something).
- The lab uses the Git playground's terminal, history diagram and file editor (`playground/gitParts.jsx`).
- A `--- solution` section is hidden behind *Show a solution*. `backend/tests/test_gitbox.py` runs every lab and
  checks it isn't already solved at the start and that its solution passes every check.
- Progress is kept in your browser per lesson; labs don't affect course progress.

## 📊 The Excel & Google Sheets course

A short course: 6 modules · 29 sections · 290 quiz questions · **6 module tests** (90 scenario questions) — no projects.

| # | Module | Sections | Module test (15 questions on a dataset) |
|---|---|---|---|
| 1 | Spreadsheet Foundations | the grid & ranges, everyday skills (fill, paste special, freeze, print), data types & formats (dates are numbers), formulas & precedence, relative/absolute/mixed references | The Grocery Order Sheet |
| 2 | Essential Functions | SUM/AVERAGE/COUNT/ROUND, ranking & basic statistics, IF/AND/OR/IFS/IFERROR, text (TRIM, PROPER, LEFT/MID/FIND, TEXTJOIN, TEXT), dates (EOMONTH, NETWORKDAYS, DATEDIF) | March Sales Team Sheet |
| 3 | Lookups & Conditional Totals | SUMIFS/COUNTIFS/AVERAGEIFS, VLOOKUP and its traps, XLOOKUP & INDEX/MATCH (tiers, two-way), dropdowns & validation | Stationery Orders |
| 4 | Clean, Organise & Analyse | tables, sort/filter & SUBTOTAL, cleaning messy data, PivotTables, conditional formatting | Electronics Sales Log |
| 5 | Modern Formulas & Automation | FILTER/SORT/UNIQUE/SEQUENCE, LET & LAMBDA, newer functions (GROUPBY, TAKE, VSTACK), Sheets QUERY/IMPORTRANGE/ARRAYFORMULA, macros/Apps Script/AI, Power Query step by step | Class Scores Dashboard |
| 6 | Charts, Models, Collaboration & Best Practices | choosing charts & dashboards, PMT/NPV/Goal Seek/data tables, sharing & protection, modelling habits & famous errors (London Whale, Reinhart–Rogoff, UK COVID .xls), interview prep | Growth Report & Loan Model |

Lessons use ` ```excel ` code blocks (Excel-formula highlighting; aliases `formula`, `sheets`). Every formula
works in Excel 365 and Google Sheets, with differences called out.

**Spreadsheet challenges** (` ```sheet-challenge ` blocks): 13 exercises where you write one formula — tax with an
absolute reference, pass/fail with IF, build an email address, end-of-month due dates, a two-condition SUMIFS, a
lookup that never breaks, cleaning messy names, a sorted FILTER that spills, a word count, an EMI with PMT,
  a weighted grade, a rank with ties, and the top three of two months.
- Your formula and the reference solution both run on the data shown **and on hidden variations** (`--- variants`:
  cells changed, such as another SKU, a different rate, an empty cell). Typing the answer in, or a formula that only
  works for the visible numbers, fails. Any correct approach passes.
- Results show expected vs. what you got for each variation, with a hint, and a solution after your first try.
- Grading runs in the browser with the course's formula engine (`playground/sheetChallenge.js`);
  `npm run test:formula` checks every challenge: the solution passes, and typed answers and wrong formulas fail.

## 🐳 The Docker & Kubernetes course

A short course: 6 modules · 27 sections · 270 quiz questions · **6 module tests** (90 scenario questions) — no projects.

| # | Module | Sections | Module test (15 questions on a scenario) |
|---|---|---|---|
| 1 | Containers & Docker Fundamentals | why containers vs VMs, images/layers/tags/registries, run/ps/logs/exec & exit codes, namespaces/cgroups/OCI/containerd | The Web Container (a terminal session) |
| 2 | Building Images with Dockerfiles | instructions & CMD vs ENTRYPOINT, build cache & .dockerignore, multi-stage & small bases, secure images (non-root, build secrets, scanning) | Review This Dockerfile |
| 3 | Networking, Storage & Docker Compose | networks & DNS by name, volumes vs bind mounts, compose.yaml, healthchecks/depends_on/restart/env files | The Shop Stack (a compose.yaml) |
| 4 | Kubernetes Fundamentals | architecture & desired state, Pods & kubectl, Deployments & rolling updates, Services/DNS/Ingress, Jobs/CronJobs/DaemonSets & sidecars, Gateway API | The API Deployment |
| 5 | Configuration, Storage, Health & Scaling | ConfigMaps & Secrets, PVCs & StatefulSets, requests/limits & probes, HPA/cluster autoscaling/PDBs | Tuning the API for Production |
| 6 | Production Kubernetes | Helm/Kustomize/GitOps, RBAC/NetworkPolicies/Pod Security, troubleshooting & observability, managed K8s/cost/alternatives, interview prep | On-Call Night (kubectl output) |

Real-world stories include Docker's 2013 debut, Google Borg → Kubernetes, Pokémon GO on GKE, the dockershim
removal, the 2018 Tesla cryptojacking via an exposed dashboard and Reddit's 2023 Kubernetes-upgrade outage.

## 🛡️ The Networking & Security course

A short course: 6 modules · 28 sections · 280 quiz questions · **6 module tests** (90 scenario questions) — no projects.

| # | Module | Sections | Module test (15 questions on a scenario) |
|---|---|---|---|
| 1 | Networking Foundations | OSI/TCP-IP layers, IP addressing & CIDR subnetting (live calculator), ARP/switching/routing/VLANs, TCP vs UDP & ports | The Office Network |
| 2 | Internet Services & Troubleshooting | DNS, HTTP(S) status codes & cookies, DHCP/NAT/BGP, ping/traceroute/dig/curl/ss/tcpdump | Why Is the Shop Slow? (real tool output) |
| 3 | Security Fundamentals | CIA triad, risk & STRIDE, password hashing & MFA/passkeys (live cracking demo), least privilege & zero trust, phishing & ransomware, sessions, SSO, OAuth & OIDC | A Bad Month at Northwind Logistics |
| 4 | Cryptography & Secure Communication | symmetric/asymmetric, hashes/HMAC/signatures (live webhook check), TLS & PKI, VPNs & SSH, post-quantum cryptography | Inspecting the Shop's HTTPS (openssl output) |
| 5 | Network & Web Application Defence | firewalls & security groups, DDoS/IDS/IPS/WAF, SQL injection & XSS (live demo), IDOR/CSRF/SSRF, the OWASP Top 10 (2025) | Pen-Test Findings for the Shop |
| 6 | Security Operations, Response & Careers | logging/SIEM & ATT&CK (live brute-force detector), incident response, CVSS/KEV & testing, NIST CSF/ISO 27001/SOC 2/PCI DSS/GDPR, interview prep | Night Shift in the SOC (log excerpts) |

Real-world stories include the Facebook 2021 BGP outage, Dyn/Mirai, Equifax, Target, Colonial Pipeline, WannaCry,
NotPetya at Maersk, Heartbleed, DigiNotar, MOVEit, British Airways, Capital One, Log4Shell and more.

## 🐘 The SQL & PostgreSQL course

A course with a real database in the browser: 6 modules · 27 sections · 270 quiz questions · **6 module tests**
(90 scenario questions) · **131 runnable SQL blocks** · **44 graded query challenges** — no projects.

| # | Module | Sections | Module test (15 questions on a scenario) |
|---|---|---|---|
| 1 | SQL Foundations | relational model & ShopFlow, WHERE/AND/OR/LIKE/NULL, ORDER BY/LIMIT/DISTINCT ON & evaluation order, types/casting/COALESCE/CASE | The Monday Morning Questions |
| 2 | Aggregation & Joins | aggregates/GROUP BY/HAVING, INNER JOIN & the fan-out trap, LEFT/FULL/CROSS/self joins & anti-joins, UNION/INTERSECT/EXCEPT & FILTER pivots | The Quarterly Business Review |
| 3 | Subqueries, CTEs & Window Functions | EXISTS & the NOT IN NULL trap, LATERAL, CTEs & recursive org charts, ranking/running totals/LAG, dates/time zones/gap-free series/text, classic patterns (Nth highest, duplicates, streaks, unpivot) | The Analytics Deep Dive |
| 4 | Designing Tables & Changing Data | DDL & constraints, normalization & relationships, INSERT/UPDATE/DELETE/RETURNING/upserts, transactions, isolation & row locks, importing data (COPY, staging tables, MERGE) | The Checkout Incident Review |
| 5 | Indexes & Query Performance | heap pages & scans, B-tree/composite/partial/expression/covering/GIN, reading EXPLAIN ANALYZE, SARGable filters/keyset pagination/N+1, partitioning | The Slow Dashboard (a real plan) |
| 6 | PostgreSQL Power Features & Production | JSONB/arrays/full-text search, views/materialized views/functions/triggers, roles/RLS/SQL injection, MVCC/VACUUM/backups/replicas/pooling/migrations | Production Readiness Review |

**How the database runs.** Lessons use [PGlite](https://pglite.dev) — real PostgreSQL 19 compiled to WebAssembly —
inside a Web Worker in the learner's browser (`frontend/src/lib/sqlWorker.js`). Nothing reaches the server, so
learners can DROP, UPDATE and experiment freely; a query running longer than 10 s (15 s in the Playground) is
stopped by restarting the worker. The ~5 MB engine downloads only when a SQL block is first run. The CSP allows
`'wasm-unsafe-eval'` for this.

- **The dataset** (`frontend/src/lib/sqlDatasets.js`): ShopFlow — 14 customers, an 8-node category tree, 14 products
  (with tag arrays), 30 orders / 45 lines, 16 reviews, 14 JSONB events, wallets and a 12-person org chart.
- **` ```sql-run `** — an editable query; every Run starts from a fresh copy of the dataset and statements run one
  by one like `psql` (so `BEGIN … COMMIT` works). Leading `-- @db none` uses an empty database, `-- @title …` names
  the block, `-- @expect error` marks a block that fails on purpose.
- **` ```sql-challenge `** — a graded exercise: header lines `title:`, `task:` (markdown), optional `hint:`,
  `ordered: true` and `db: none`; then `---`, the starter SQL, `---`, the reference solution. The learner's last
  result table is compared with the solution's (column names ignored, numbers compared by value, row order only
  when `ordered`). Solved challenges are remembered in the browser.
- **SQL Playground** (`/sql-playground`, linked from the topic page via `playground:` in `topic.yaml`): a persistent
  scratch database with a schema browser, sample queries, history and reset.
- **Module tests** may give a question a `check_sql:` — the verifier runs it and checks the marked answer.

`cd frontend && npm run test:sql` runs every sql-run block, every challenge (the solution must return rows and the
starter must not already be correct) and every `check_sql` against real PostgreSQL. CI runs it on every push.

## ☁️ The AWS Cloud Fundamentals course

A short course: 6 modules · 26 sections · 260 quiz questions · **6 module tests** (90 architecture-scenario
questions) — no projects and no playground (nothing here needs an AWS account).

| # | Module | Sections | Module test (15 questions on a scenario) |
|---|---|---|---|
| 1 | Cloud & AWS Foundations | what cloud is (elasticity, CapEx→OpEx, IaaS/PaaS/SaaS), Regions/AZs/edge, shared responsibility, safe account setup (root, MFA, budgets, CLI, ARNs) | Moving FreshCart to the Cloud |
| 2 | Identity, Access & Security | IAM users/groups/roles, JSON policies & evaluation (explicit deny wins), STS/roles/Organizations/SCPs/Identity Center, KMS/Secrets Manager/CloudTrail/Config/GuardDuty/WAF/Shield | The Security Review at PayLane (real policies) |
| 3 | Compute | EC2 (AMIs, families, EBS, user data, IMDSv2), On-Demand/Savings Plans/Spot, ALB/NLB + Auto Scaling, Lambda/ECS/Fargate/EKS | Black Friday at TrendKart |
| 4 | Storage & Databases | S3 (classes, lifecycle, versioning, presigned URLs), EBS/EFS/FSx/AWS Backup, RDS/Aurora (Multi-AZ vs read replicas), DynamoDB/ElastiCache/Redshift/Athena | The Data Platform at MediSched |
| 5 | Networking & Content Delivery | VPC/subnets/route tables/IGW/NAT, security groups vs NACLs, endpoints/peering/Transit Gateway/VPN/Direct Connect, Route 53 policies & CloudFront | Network Review for StreamLearn (real route tables) |
| 6 | Architecture, Operations & Cost | SQS/SNS/EventBridge/API Gateway/Step Functions, CloudWatch/X-Ray/IaC, Well-Architected, RTO/RPO & DR strategies, pricing and cost optimization, certifications, services by need, migration strategies | Architecture Review Board (QuickBite) |

Real-world stories include the leaked-key crypto-mining bill, the 2017 S3 and October 2025 us-east-1 outages,
Capital One, public-bucket leaks, the surprise NAT Gateway bill and Netflix's Chaos Monkey. It covers the AWS Cloud
Practitioner exam and gives a head start on Solutions Architect – Associate. Prices change, so lessons give
relative comparisons ("up to ~90% off") rather than exact figures.

## 🤖 The AI & LLM Engineering course

A short course: 6 modules · 26 sections · 260 quiz questions · **6 module tests** (90 scenario questions) — no
projects and no playground (no API key needed to learn).

| # | Module | Sections | Module test (15 questions on a scenario) |
|---|---|---|---|
| 1 | How LLMs Work | next-token prediction, transformers & training (pre-training, instruction tuning, RLHF), tokens/context/cost, sampling & reasoning effort, hallucinations & choosing a model | Launching AskHR |
| 2 | Prompt Engineering & Structured Outputs | anatomy of a good prompt, few-shot/XML structure/chaining, structured JSON with schemas + Pydantic, managing prompts like code (versioning, caching-friendly order) | Fixing InvoiceBot |
| 3 | Building LLM Applications | Messages API & streaming, tool use and the agent loop, hosted tools, tool search & Skills, conversation state & memory, caching/batching/retries/rate limits/fallbacks | Scaling TravelMate |
| 4 | Retrieval-Augmented Generation | embeddings & semantic search, chunking/metadata/pgvector, hybrid search/reranking/query rewriting, grounding, citations & RAG evaluation | The DocsBot Rescue |
| 5 | Agents, MCP, Fine-Tuning & Open Models | agents vs workflows, workflow patterns & MCP, guardrails/budgets/human approval, fine-tuning vs RAG, LoRA, distillation, self-hosting & quantization | Designing OpsPilot |
| 6 | Evaluation, Safety & LLMOps | eval sets, code graders & LLM judges, prompt injection & the OWASP LLM Top 10, privacy/fairness/EU AI Act, tracing, cost, model upgrades, incidents, launch checklist, a guided policy-assistant project | Launch Review for ShopAssist |

Real-world stories include *Mata v. Avianca*'s invented court cases, the Air Canada chatbot ruling, the $1 SUV
chatbot, the Bing "Sydney" prompt leak, Samsung's leaked source code, the "glue on pizza" AI answer and a parcel
company's swearing support bot. Code examples use Python with the Anthropic SDK (`claude-opus-5-6`,
`messages.parse`, the tool runner, prompt caching, batches) plus `sentence-transformers` and pgvector for RAG; the
ideas apply to any provider or open model. Prices change, so cost comparisons are relative.

## ➗ The Maths for AI/ML & DSA course

8 modules · 44 sections · 440 quiz questions · **8 module tests** (160 scenario questions) — no projects; four
lessons have runnable Python examples. Each module test draws 10 of its 20 scenario questions plus one question from **every** lesson in the
module, so every attempt covers the whole module (and retakes get a fresh mix).

| # | Module | Sections | Module test (scenario) |
|---|---|---|---|
| 1 | Numbers, Notation, Functions & Logarithms | binary/hex, overflow & floating point (0.1 + 0.2), reading Σ/Π/argmax, function shapes & activations, exponents & logarithms, modular arithmetic & hashing | The ShopFlow Data Bug Hunt |
| 2 | Logic, Sets, Proofs, Counting & Graphs | Boolean algebra & bit tricks, sets/relations/functions, induction & loop invariants, permutations/combinations/pigeonhole/Catalan, graph theory (trees, DAGs, bipartite, Euler) | Building TravelMate |
| 3 | The Maths of Algorithm Analysis | formal O/Ω/Θ, arithmetic/geometric/harmonic series, recurrences & the Master theorem, amortised & expected cost and the sorting lower bound, number theory (sieve, GCD, fast power, modular inverse, RSA) | Speeding Up PhotoVault |
| 4 | Linear Algebra: Vectors, Matrices, PCA & SVD | vectors & embeddings, dot product/norms/cosine similarity, matrix multiplication as neural layers, transformations/determinants/inverses/least squares, eigenvectors, PageRank, PCA, SVD & LoRA, solving systems, span & rank, finding eigenvalues | The StreamBox Recommender |
| 5 | Calculus & Optimisation | derivatives & activation slopes, gradients, the chain rule & backpropagation by hand, gradient descent/momentum/Adam, convexity, saddle points & integrals, matrix gradients, Taylor & Newton's method | Training QuickBite's ETA Model |
| 6 | Probability | rules & the birthday paradox, conditional probability & Bayes, expectation/variance & linearity, distributions (binomial, Poisson, normal…), LLN, CLT & Monte Carlo, joint distributions & covariance matrices | Fraud Detection at PayLite |
| 7 | Statistics, Information Theory & ML Metrics | describing data & percentiles, A/B testing (p-values, power, peeking), maximum likelihood → MSE & cross-entropy, entropy/KL/perplexity/softmax, precision/recall/ROC-AUC & bias–variance | FitTrack's Onboarding Test & Churn Model |
| 8 | The Maths Inside ML Models | linear regression end to end, logistic regression & log-odds, a neural network by hand (XOR), attention softmax(QKᵀ/√d)V worked by hand, k-NN, k-means & vector search | Building HelpDesk AI |

Real-world stories include the Gangnam Style view counter, the Ariane 5 and Patriot missile number bugs, Euler's
bridges of Königsberg, HashDoS, PageRank, word2vec's king − man + woman ≈ queen, the Netflix Prize, ResNet, the
"41 shades of blue" A/B test and Minsky & Papert's XOR result. Worked numbers in lessons and tests were checked by
running them.

**Maths formulas in lessons:** write LaTeX between double dollars — `$$\sum_{i=1}^{n} x_i$$` inside a sentence, or
`$$` on its own lines around a display formula (a ` ```math ` block also works). They render with KaTeX (MIT,
loaded only on pages that contain maths). A single `$` is never maths, so prices and shell variables are safe.

## 🐼 The NumPy & pandas course

6 modules · 26 sections · 260 quiz questions · **6 module notebooks** (36 graded tasks) — no playground; each module
ends with an interactive Jupyter-style notebook instead of an upload project.

| # | Module | Sections | Notebook |
|---|---|---|---|
| 1 | NumPy Foundations: Arrays | why NumPy & dtypes, shape/reshape/axes, indexing & views vs copies, boolean & fancy indexing | Weather Station Readings |
| 2 | NumPy Computation | ufuncs & aggregations, broadcasting, random numbers & Monte Carlo, linear algebra, stats & performance | Pricing & Delivery Simulation |
| 3 | pandas Foundations | Series/DataFrame/Index, reading & writing data, inspecting & selecting (loc/iloc/query), new columns & pandas 3 copy-on-write | Food Delivery Orders |
| 4 | Cleaning Messy Data | missing data, types/strings/categories, dates & time zones, duplicates, outliers & validation | Cleaning Customer Sign-ups |
| 5 | Transforming & Combining | groupby (agg/transform/filter), pivot tables & melt, merge/concat with `validate`, np.select, map & method chaining, window calculations & as-of joins, MultiIndex | Retail Chain Sales Report |
| 6 | Time Series, Performance & Workflow | resample/rolling/shift, memory & speed, charts & reports, an end-to-end workflow and its pitfalls | Ride-Hailing Demand Analysis |

Lessons target **NumPy 2 and pandas 3** (copy-on-write, the `str` dtype, `"ME"`/`"h"` frequency aliases). Every
runnable lesson example and every notebook solution was executed to check it.

### Module notebooks (` notebook: ` projects)

A module's `project:` can be a notebook instead of an upload. Cells are markdown, read-only setup code, or **tasks**
the learner writes. Running a cell (Run / ⌘+Enter) re-executes every code cell above it in one fresh sandboxed
Python process with a shared namespace (`backend/app/grader/notebook.py`), so variables flow between cells like
Jupyter but each run starts clean. After a task cell runs, its hidden `check` (assertions) reports pass/fail with a
message. **Submit for grading** runs the whole notebook and stores a normal project submission (score = points of
passed tasks), so progress, unlocking and certificates work unchanged. Code is saved in the browser as you type;
reference solutions appear after the first submission. Endpoints: `POST …/project/notebook/run` (practice, rate
limited) and `…/project/notebook/submit`. `tests/test_notebooks.py` checks every notebook: all reference solutions
pass and untouched starter code scores 0.

A project can bring its own CSVs: put them in the topic's `data/` folder and list them under `data:`. The cells read them
as `data/<name>.csv`.

```yaml
project:
  title: "Notebook: …"
  pass_mark: 70
  notebook:
    data: [homes.csv]           # optional: files from backend/content/topics/<topic>/data/
    cells:
      - markdown: "### Setup"
      - code: |
          import pandas as pd
      - task: t1
        title: "…"
        points: 20            # task points must sum to 100
        prompt: "…"
        starter: "answer = ..."
        hint: "…"
        check: |
          assert answer == 42, "message shown to the learner"
        solution: "answer = 42"
```

## 📈 The Data Visualisation with Matplotlib & Seaborn course

6 modules · 24 sections · 240 quiz questions · 39 rendered lesson charts · **6 plotting notebooks** (36 graded tasks)
— no playground; each module ends with an interactive notebook whose cells show your plots.

| # | Module | Sections | Notebook |
|---|---|---|---|
| 1 | Visualisation Foundations & First Plots | why visualise (Anscombe) & choosing charts, Figure/Axes model, line & scatter, bars & histograms | Café Sales — Your First Charts |
| 2 | Customising Matplotlib Charts | labels, legends & annotations, colours/colormaps/styles, limits, log scales & ₹/%/date formatters, saving & house styles | Polishing a Start-up's Growth Charts |
| 3 | Layouts & Multi-Plot Figures | subplot grids & shared axes, mosaic/GridSpec dashboards, twin/secondary axes & insets, small multiples | Building an Operations Dashboard |
| 4 | Seaborn Fundamentals | tidy data & themes, distributions, categorical plots & error bars, relationships & regression | Food Delivery Insights with Seaborn |
| 5 | Facets, Heatmaps & Honest Charts | relplot/displot/catplot facets, heatmaps & correlations & pair plots, customising seaborn, misleading charts | HR Analytics — Why Do People Leave? |
| 6 | Visual Storytelling & Beyond | time-series stories, slope/waterfall/dumbbell/calendar charts, decluttering & accessibility, interactive tools & animation | The Monthly KPI Story |

**Charts in lessons:** a ` ```python ` block whose first line is `# figure: <name>` shows the code and, under it,
`frontend/public/figures/<name>.png`. Those PNGs are produced by running the exact code:
`python scripts/render_figures.py matplotlib` (needs matplotlib + seaborn; it runs each lesson's examples in order,
like a notebook). `tests/test_content_format.py` fails if a figure block has no rendered image.

**Plots in notebooks:** the notebook runner captures every open matplotlib figure after a cell (after its check, so
checks can inspect `ax.lines`, `ax.patches`, titles, legends…) and returns it as a PNG, like Jupyter's inline
backend. Plot images are shown while running but not stored with submissions. The Docker image pre-builds
matplotlib's font cache (`/opt/mplconfig`); each run gets a private copy so plotting starts fast.

## 🏗️ The System Design course

12 modules · 74 sections · 740 quiz questions · 12 graded projects · every lesson explains ideas through real companies

| # | Module | Sections | Project |
|---|---|---|---|
| 0 | Foundations: Thinking in Systems | what system design is, requirements & scoping, back-of-the-envelope estimation, latency numbers, availability & SLAs, a framework for any design | Capacity Estimator (`estimator.py`) |
| 1 | Networking, the Web & API Design | what happens when you type a URL, DNS & CDNs, TCP/UDP & HTTP/1.1→3, REST vs GraphQL vs gRPC, pagination/versioning/idempotency, real-time (polling, SSE, WebSockets, webhooks) | API Toolkit (`api_toolkit.py`) |
| 2 | Scaling & Load Balancing | vertical vs horizontal, LB algorithms, health checks & failover, autoscaling, gateways/proxies/service mesh, monolith vs microservices | Load Balancer Lab (`load_balancer.py`) |
| 3 | Caching | layers & hit ratio, cache-aside/write-through/write-behind, LRU/LFU/TTL, invalidation, stampedes & hot keys, Redis vs Memcached | Cache Engine (`cache.py`) |
| 4 | Databases, Replication & Sharding | SQL vs NoSQL, B-trees vs LSM-trees, ACID & isolation, replication & quorums, sharding & consistent hashing, object storage | Storage Internals Lab (`storage.py`) |
| 5 | Distributed Systems | CAP/PACELC, consistency models, clocks (Lamport, vector, TrueTime), Raft & fencing tokens, 2PC & sagas, idempotency | Distributed Primitives (`distributed.py`) |
| 6 | Messaging & Event-Driven Design | sync vs async, queues vs pub/sub, Kafka partitions & consumer groups, retries & DLQs, backpressure, event sourcing & CQRS, batch, streams & analytics | Message Broker Lab (`messaging.py`) |
| 7 | Reliability & Resilience | failure modes, timeouts/retries/jitter, circuit breakers & bulkheads, rate-limiting algorithms, redundancy & DR, chaos & postmortems | Resilience Toolkit (`resilience.py`) |
| 8 | Observability, Security & Operations | logs/metrics/traces & percentiles, SLO burn-rate alerting, authn/authz (OIDC, Zanzibar), defence in depth, deployments, cost | Operations Toolkit (`ops.py`) |
| 9 | Specialised Building Blocks | Snowflake/UUIDv7 IDs, Bloom filters/count-min/HyperLogLog, search & autocomplete, geohash/H3, notifications & scheduling, media pipelines | Building Blocks Lab (`building_blocks.py`) |
| 10 | Real-World Case Studies | URL shortener, news feed, WhatsApp-style chat, Uber, YouTube/Netflix, ticket booking, payments, a ChatGPT-style service | Case Study Cores (`case_studies.py`) |
| 11 | Capstone: Design, Build & Defend | the capstone brief, writing design docs, more designs (crawler, Google Docs, Dropbox, typeahead, metrics), interview playbook, papers & books | **Snip** — FastAPI URL shortener (API keys, aliases, expiry, cache, rate limit, stats) + `DESIGN.md` |

Lessons use two extra callouts — ` ```example ` (🌍 **Real-world example**: how Netflix, Uber, Amazon, Discord, Stripe… solved it)
and ` ```interview ` (🎤 **In the interview**) — plus Mermaid diagrams, charts and runnable Python simulations.

## ⚛️ The React course

11 modules · 69 sections · 690 quiz questions · 11 graded projects (Vitest + React Testing Library, `tsc`)

| # | Module | Sections | Project |
|---|---|---|---|
| 0 | Modern JavaScript for React | modern syntax, array methods & immutability, ES modules, promises/async/fetch, DOM & events, Flexbox & Grid, tooling (Node, npm, Git, Vite) | JavaScript Toolkit for React (`utils.js`) |
| 1 | React Fundamentals | what React is, Vite setup, JSX, components & composition, props & children, lists & keys, conditional rendering, events, styling (CSS Modules, Tailwind) | Profile Card & To-do UI (`components.jsx`) |
| 2 | State & Hooks | useState & immutable updates, controlled forms, lifting state, useEffect, data fetching with loading/error states, useRef, thinking in React | Movie Search App (`MovieSearch.jsx`) |
| 3 | Intermediate Hooks & Patterns | useReducer, useContext, useMemo/useCallback/memo, custom hooks, component patterns, React Hook Form + Zod | Expense Tracker (`expenses.jsx`) |
| 4 | Routing & the Data Layer | React Router, TanStack Query, Zustand & Redux Toolkit, API clients, error boundaries, auth flow | Multi-page App with Login & Dashboard (`app.jsx`) |
| 5 | Backend Integration | REST APIs, Firebase (Auth, Firestore, Storage), file uploads, pagination & infinite scroll, env vars & CORS, WebSockets/SSE/streaming | Full-Stack Chat & Upload Page (`chat.jsx`) |
| 6 | TypeScript with React | setup, typing props/state/events/refs, generic components & hooks, typed API responses & reducers, utility types | Typed Component Kit (`typed.tsx`, graded with `tsc --strict` + type tests) |
| 7 | Performance & Quality | rendering & reconciliation, DevTools & Profiler, lazy & Suspense, virtualization & images, testing, accessibility, ESLint/Prettier/structure | Fast, Accessible & Tested Components (zip incl. your own tests) |
| 8 | Advanced React | transitions & deferred values, React 19 (Actions, use, useOptimistic, useActionState, Compiler), Server Components & Actions, Next.js (SSR/SSG/ISR), render props/HOCs/portals/refs, design systems, data visualisation, effect timing, stale closures & the newer hooks | Advanced Component Lab (`advanced.jsx`) |
| 9 | Production React | bundle analysis, deployment (Vercel/Netlify/Firebase/nginx), GitHub Actions CI/CD, Sentry & analytics, SEO, XSS/token security, i18n | Production Readiness Kit (zip: security, i18n, monitoring, SEO, `ci.yml`, `vite.config.js`) |
| 10 | Capstone · Build, Ship & Show | planning (analytics dashboard / AI chat / roadmap tracker blueprints), feature-based architecture, study approach, portfolio & interviews | Analytics Dashboard (`dashboard.jsx`: URL filters, KPIs, chart, sortable table, race-safe fetching, auth guard) |

Lessons use ` ```jsx-run ` / ` ```tsx-run ` blocks: an editable component with a **Run React** button.
The backend compiles it with esbuild (React 19, development build) inside the sandbox and serves it from
`/api/preview/<id>` into an iframe with an opaque origin, a nonce-only CSP and no network access;
`console.*` output and errors appear under the preview. Projects are graded with **Vitest + jsdom +
React Testing Library** (and `tsc` for TypeScript) from a Node toolkit pinned in
`backend/react-kit/package.json` and installed in the image at `/opt/react-kit`. Like the Linux tests,
the React reference tests only run in the container (they're skipped locally when the kit is missing).

## 🧮 The DSA course

9 phases · 64 sections · 640 quiz questions · 9 graded projects · 579 LeetCode problem links (free problems only)

| # | Phase | Sections | Project (hidden tests incl. performance) |
|---|---|---|---|
| 0 | Foundations | complexity & amortised analysis, analysing loops & recursion, Python DSA toolkit, recursion & the call stack, math & bits, constraints → complexity | Foundations Lab |
| 1 | Arrays & Strings | array basics, two pointers, sliding window, prefix sums & difference arrays, Kadane, strings, hashing, matrices | Array & String Arsenal |
| 2 | Searching, Sorting & Core Structures | binary search (incl. answer space, rotated), sorting, linked lists, stacks & monotonic stacks, queues & deques, hash tables | Core Structures Toolkit |
| 3 | Recursion & Backtracking | recursion patterns, subsets/permutations/combinations, backtracking with pruning, divide & conquer | Backtracking Lab |
| 4 | Trees | DFS/BFS traversals, iterative & Morris, BSTs, height/diameter/LCA/path sums, construction & serialisation, heaps, tries, segment/Fenwick/AVL/Red-Black | Tree Workshop |
| 5 | Graphs | representations, BFS/DFS & grids, cycle detection, topological sort, Union-Find, shortest paths (BFS, 0-1 BFS, Dijkstra, Bellman-Ford, Floyd-Warshall), MST, bipartite/SCC/bridges, Euler paths, A* & network flow | Graph Navigator |
| 6 | Dynamic Programming | recursion→memo→table→space, 1D, 2D (grids, LCS, edit distance), knapsack, string DP, interval DP, trees & graphs, state machines, bitmask & digit DP, state design | DP Gauntlet |
| 7 | Greedy & Techniques | greedy, exchange-argument proofs, intervals, monotonic patterns, bit manipulation, sieve/mod-pow/combinatorics, KMP/Z/Rabin-Karp | Greedy & Techniques Arsenal |
| 8 | Advanced & Interview | LRU/LFU/min stack/iterators, sqrt decomposition & Mo's, sweep line & compression, randomised & reservoir sampling, P vs NP & approximation, pattern recognition | Interview Systems Capstone |

Every DSA section has a **definition**, a **"how to recognise it"** callout, a **shortcuts** callout,
diagrams/traces/charts where they help, a 10-question quiz and a **LeetCode checklist**: each problem
links to leetcode.com and has a checkbox whose state is saved per user (progress shows on the module,
topic and dashboard pages).

## 📚 The FastAPI course

11 modules · 56 sections · 560 quiz questions · 11 graded projects · 60 live code playgrounds

| # | Module | Sections | Project |
|---|---|---|---|
| 1 | Foundations | what FastAPI is, first API, path params, query params, request bodies, auto-docs & OpenAPI | Book Catalog API |
| 2 | Validation & Data Modelling | validating params, nested models & validators, Pydantic v2 in depth, response models & status codes, custom error handling | Task Manager API |
| 3 | Structure & Dependency Injection | DI basics, advanced dependencies, APIRouter, settings & config, a layout that scales | Modular Bookmarks Service (zip) |
| 4 | Databases | SQLAlchemy 2.0, sessions & CRUD, relationships, Alembic migrations, async DB access | Library Database API |
| 5 | Auth & Security | password hashing, OAuth2 explained, JWT, protecting routes, role-based access, security best practices | Secure Blog API (with admin role) |
| 6 | Async & Real-time | async/await properly, background tasks, middleware & CORS, uploads/forms, file handling, HTML pages & static files, WebSockets, streaming (SSE & JSON Lines) | Live Notes API (WebSocket + concurrency checks) |
| 7 | Testing | pytest fundamentals, TestClient, dependency overrides, test databases | Bulletproof the Todo API — your tests must catch 5 planted bugs |
| 8 | Performance & Scaling | lifespan events, pagination, caching with Redis, Celery task queues, rate limiting | High-Performance Catalog API |
| 9 | Serving ML & Data APIs | model-serving endpoints, batch inference, data-pipeline APIs, ML in production | Iris Prediction Service (scikit-learn) |
| 10 | Deployment & Production | Docker & Compose, Gunicorn/Uvicorn, CI/CD, structured logging, monitoring, cloud deploy | Ship It — Dockerfile, CI, metrics, logging (zip) |
| 11 | Capstone | designing a production API, production readiness review | **TaskFlow** — full production-grade API, 13 criteria, scored /100 |

## 🧪 The Flask course

11 modules · 49 sections · 490 quiz questions · 11 graded projects · 65 runnable examples (`python-run` and Flask playgrounds)

| # | Module | Sections | Project |
|---|---|---|---|
| 1 | Foundations | what Flask is, first app, routing & converters, the request object, building responses | Quote Board API |
| 2 | Templates with Jinja2 | render_template, logic & autoescaping, inheritance/includes/macros, url_for, static files, filters & context processors | Recipe Book Site |
| 3 | Forms & Validation | HTML forms & request.form, server-side validation, Post/Redirect/Get & flash, WTForms/Flask-WTF & CSRF, file uploads | Event Registration (with uploads) |
| 4 | Blueprints & the App Factory | create_app, blueprints, application & request contexts, configuration & the extension pattern | Modular Notes Service (zip) |
| 5 | Databases with Flask-SQLAlchemy | models, sessions & CRUD, relationships & queries, pagination, Flask-Migrate & CLI commands | Library Database API (zip) |
| 6 | Authentication & Sessions | cookies & the session, password hashing, login/logout & protecting routes, Flask-Login, auth security checklist | Members' Journal (admin role) |
| 7 | REST APIs & JSON | REST design, MethodView, validating JSON, filtering/sorting/pagination, API keys & CORS, JWT login | Task Tracker REST API |
| 8 | Error Handling & Logging | HTTP exceptions & error handlers, custom exceptions & safe 500s, request hooks, request IDs & timing, logging | Resilient Inventory API |
| 9 | Testing with pytest | pytest basics, the test client & fixtures, testing logins/errors/external services, coverage & mutation testing | Bulletproof the Shop — your tests must catch 5 planted bugs |
| 10 | Configuration & Deployment | config per environment, Gunicorn, Docker & health checks, ProxyFix & security headers | Ship It — config, Gunicorn, Dockerfile, ProxyFix (zip) |
| 11 | Capstone | planning a service, background jobs/caching/signals, production review | **Bookmarks Hub** — factory, blueprints, DB, auth, ownership, errors and your own tests, /100 |

Flask apps are WSGI apps: the grader drives them through `httpx.WSGITransport` (`backend/app/grader/runner.py`), so
HTTP checks, playgrounds and **Run / Open app** work the same way as for FastAPI. Reference solutions live in
`backend/reference_solutions/flask/`.

## 🎯 The Interview Prep course

`backend/content/topics/interview-prep/` takes a learner from application to signed offer in 7 modules:

| # | Module | Ends with |
|---|---|---|
| 1 | Hiring Process & Résumé | project: `resume_lint.py`, a résumé bullet linter (hidden unit tests) |
| 2 | Behavioural Interviews | 15-question scenario test |
| 3 | The Coding Interview Method | project: five classic problems with speed checks |
| 4 | Coding Patterns Review (LeetCode lists per section) | project: six problems, one per pattern |
| 5 | Take-Home Assignments | project: `settle/` expense splitter — hidden tests, the learner's own pytest suite (≥ 8 tests) and README checks |
| 6 | The System Design Interview | 15-question scenario test |
| 7 | Offers & Negotiation | 15-question scenario test |

Reference solutions live in `backend/reference_solutions/interview-prep/`. It's priced in the standard tier.

## 🤖 The Machine Learning course

10 modules · 49 sections · 490 quiz questions · 10 graded projects · 132 runnable examples (scikit-learn 1.10)

| # | Module | Sections cover | Project |
|---|---|---|---|
| 1 | Your First Model | what ML is, features & targets, fit & predict, train/test split | Flat Rents (notebook) |
| 2 | Regression | straight lines, MAE/RMSE/R², curves, overfitting, Ridge & Lasso | House Prices (notebook) |
| 3 | Classification | logistic regression, k-NN, confusion matrix, precision & recall, thresholds, several classes & ROC/PR curves | Loan Defaults (notebook) |
| 4 | Preparing Data | missing values, encoding, scaling, pipelines, leakage | Messy Sign-ups (notebook) |
| 5 | Trees & Ensembles | decision trees, random forests, boosting, feature importance | Customer Churn (notebook) |
| 6 | Testing & Tuning Models | cross-validation, grid & random search, learning curves, imbalanced data, trusting probabilities, support vector machines, comparing models, forecasting with ranges | Fraud Detection (notebook) |
| 7 | Finding Groups | k-means, choosing k, DBSCAN, PCA, odd rows, hierarchical clustering, Gaussian mixtures & t-SNE | Customer Groups (notebook) |
| 8 | Working with Text | bag of words, TF-IDF, Naive Bayes, reading mistakes | Support Tickets (notebook) |
| 9 | From Notebook to Production | saving models, checking inputs, explaining predictions, drift | Prediction Package (files) |
| 10 | Capstone | framing, planning, choosing a model, reporting | Delivery Times (files) |

The datasets are made up and live in `backend/content/topics/machine-learning/data/`. Hidden checks draw **new rows from
the same rules with another seed** and require a score on them, so any model that's good enough passes and memorised or
constant answers don't. Reference solutions of modules 9 and 10 are in `backend/reference_solutions/machine-learning/`;
those of the notebooks are in the course files.

## 📐 The Statistics for Data Analysis course

8 modules · 34 sections · 340 quiz questions · 8 graded projects · 83 runnable examples (SciPy 1.18)

| # | Module | Sections cover | Project |
|---|---|---|---|
| 1 | Describing Data | kinds of data, averages, spread, shape & outliers | Salary Survey (notebook) |
| 2 | Chance and Distributions | probability from data, normal, binomial/Poisson/log-normal, simulation | Call Centre Planning (notebook) |
| 3 | From Sample to Population | bias & weighting, standard error, confidence intervals, bootstrap | Customer Survey (notebook) |
| 4 | Testing Ideas | p-values, t-tests, power & sample size, multiple testing | Did the Training Work? (notebook) |
| 5 | A/B Testing | planning, comparing rates, peeking & broken splits, deciding, the Bayesian way | Did the New Checkout Work? (notebook) |
| 6 | Comparing Groups and Categories | ANOVA & pairs, chi-square, rank tests, effect sizes | Three Shops Compared (notebook) |
| 7 | Relationships and Causes | correlation, regression, reading a regression table, confounding & Simpson's paradox, causation | What Really Drives Sales? (notebook) |
| 8 | Capstone | question & plan, honest cleaning, choosing a method, reporting | The Discount Trial (files) |

It's part of the **Data analyst** path, between Matplotlib & Seaborn and SQL. The datasets are made up and live in
`backend/content/topics/statistics/data/`. Hidden checks call the learner's functions with other data. The capstone's
reference solution is in `backend/reference_solutions/statistics/`; those of the notebooks are in the course files.

## 🟩 The Django course

8 modules · 48 sections · 480 quiz questions · 8 graded projects · 92 runnable examples (Django 6.1, DRF 3.18)

| # | Module | Sections cover | Project |
|---|---|---|---|
| 1 | Your First Django Site | what Django does, projects & apps, URLs & views, requests & responses, own commands & error pages | Study Rooms |
| 2 | Templates | context, tags & filters, inheritance, links & static files, own tags & partials | Recipe Book |
| 3 | Models & the Database | models & migrations, queries, relationships, counting & N+1, richer models, field kinds, keys & inheritance, subqueries & windows, data migrations | Community Library |
| 4 | Forms & the Admin | forms, model forms, validation & CSRF, the admin, file uploads, formsets & admin actions | Event Sign-Up |
| 5 | Users & Permissions | passwords, login/logout, ownership checks, groups & custom users, email & password reset, sessions & middleware | Private Journal |
| 6 | REST APIs | class-based views, serializers, viewsets & routers, tokens & paging, nested data & API tests, search, OpenAPI & CORS | Task API (DRF) |
| 7 | Testing & Reliability | test client, database tests, transactions, caching & signals, background tasks, async & streaming | Ticket Office — your tests must catch 4 planted bugs |
| 8 | Capstone | settings & secrets, security checks & CSP, deploying, slow queries, languages & time zones, planning | **Help Desk** — pages, API, roles and tests |

Lesson examples are complete one-file Django sites with an in-memory SQLite database. Projects are normal Django projects
(`manage.py`, `config/`, one app) with `wsgi.py` as the entry point, which also creates the tables (`migrate
--run-syncdb`), so learners need no migrations folder here. Hidden tests set `DB_NAME=:memory:` and use Django's own test
client. Reference solutions are in `backend/reference_solutions/django/`.

## 🍃 The MongoDB course

10 modules · 54 sections · 540 quiz questions · 10 graded projects · 118 runnable examples (MongoDB 8, PyMongo 4)

| # | Module | Sections cover | Project |
|---|---|---|---|
| 1 | Your First Documents | documents vs. tables, databases & `_id`, insert & find, BSON types, mongosh, Compass & PyMongo | Contact Book |
| 2 | Asking Questions | comparing & combining, nested documents, lists & `$elemMatch`, projection & paging, patterns & `$expr` | Recipe Finder |
| 3 | Changing Data | update operators, lists, single elements, upserts & find-and-update, bulk writes & deleting | Shopping Basket |
| 4 | Data Modelling | embed or reference, one-to-many, many-to-many, patterns, trees & mixed types, validation & versions | Course Platform |
| 5 | Aggregation Basics | `$group`, calculated fields, `$unwind`, `$lookup`, dates & buckets | Sales Report |
| 6 | Advanced Aggregation | `$facet`, window functions, `$graphLookup`, `$merge` & views, `$unionWith`, `$topN`, medians & dates, fast pipelines | Streaming Dashboard |
| 7 | Indexes & Speed | how indexes work, ESR, multikey, unique/partial/TTL, `explain()`, covered queries & the profiler, inside the server (cache, journal, checkpoints) | Slow Shop Rescue |
| 8 | Text, Places & Time | text search, Atlas Search & vectors, GeoJSON, time series & GridFS | City Guide |
| 9 | Reliability & Scale | replica sets, write/read concerns, transactions, change streams, sharding | Money Transfer |
| 10 | Capstone: Real Apps | FastAPI, async & Beanie, testing, security, operations, moving from SQL | **Food Delivery API** (`main.py`) |

**A real server for every run.** `mongod` and `mongosh` are copied from the official `mongo:8` image into the backend image.
Code that imports `pymongo`, `beanie` or `gridfs`, or mentions `MONGODB_URI`, is started by `backend/app/grader/mongo_run.py`:
it starts a private `mongod` as the run's own sandbox user (about 0.8 s and 180 MB of memory), listening only on a Unix socket in the
run's folder, as a one-node replica set so that transactions and change streams work. Its address is in `MONGODB_URI`, and
the data goes away with the run. At most 4 of them run at once (`mongo_slot` in `service.py`); others wait. That covers lessons, the Playground,
Visualize, project checks and **Open app**; the Python notebook has no MongoDB server.

Atlas Search, vector search and sharding are explained, not run. MongoDB 5 and newer needs a processor with AVX on x86, and the
server is under the SSPL licence (its texts are in the image): read it before you offer MongoDB itself as a service.
Reference solutions are in `backend/reference_solutions/mongodb/`.

## 🥬 The Celery & Background Jobs course

8 modules · 33 sections · 330 quiz questions · 8 graded projects · 66 runnable examples (Celery 5.7)

| # | Module | Sections cover | Project |
|---|---|---|---|
| 1 | Your First Background Job | why queues, tasks & workers, messages, results & states | Order Desk |
| 2 | Calling Tasks | countdown/eta/expires, signatures, queues & routing, worker pools | Parcel Notifications |
| 3 | When Jobs Fail | retries, backoff & jitter, time limits, dead letters | Payment Collector |
| 4 | Safe to Run Twice | acknowledgements, idempotency, locks, queueing after the commit | Wallet Top-Ups |
| 5 | Workflows | chains, groups & chords, errors, big batches | Book Statistics |
| 6 | Scheduled Jobs | Beat, crontab, time zones, missed & doubled runs | Library Reminders |
| 7 | Into Production | brokers & settings, testing, deploying, monitoring, a real project with Redis | Worker Monitor |
| 8 | Capstone | job APIs, progress & cancelling, files & clean-up, checklist | Export Service (FastAPI) |

Examples and projects use Celery's `memory://` broker and start a real worker with `celery.contrib.testing`, so they need
no Redis or RabbitMQ. Each project gives the learner a `kit.py` with `run_worker` and `take_messages`; the hidden tests use
the same helpers. Reference solutions are in `backend/reference_solutions/celery/`.

## 🟥 The Redis course

`backend/content/topics/redis/` teaches Redis from first commands to production: 8 modules, 33 sections, each with a
lesson, flashcards and a 10-question quiz, and a graded project at the end of every module. Everything runs on
**fakeredis**, so learners need no Redis server; every project ships a `conn.py` whose `get_client()` the hidden tests
share, and its docstring shows how to switch to a real server.

| # | Module | Project |
|---|---|---|
| 1 | Fundamentals — keys, strings, counters, expiry | Short-Links Store (`links.py`) |
| 2 | Data Structures — lists, hashes, sets, sorted sets, bitmaps, HyperLogLog, locations | Multi-Board Game Leaderboard (`leaderboard.py`) |
| 3 | Caching — cache-aside, invalidation, stampedes, eviction | Product Catalogue Cache (`cache.py` + given `db.py`) |
| 4 | Atomicity — pipelines, MULTI/EXEC, WATCH, Lua | Concert Ticket Booking (`booking.py`, 30-thread no-oversell test) |
| 5 | Rate Limits & Locks | API Guard (`guard.py`: fixed window, sliding log, token bucket, locks) |
| 6 | Queues, Pub/Sub & Streams | Reliable Job Queue (`jobs.py`: consumer groups, retries, dead letters) |
| 7 | Persistence, Scaling & Operations | Redis Config & Health Auditor (`audit.py`, parses redis.conf and INFO) |
| 8 | Capstone | Flash-Sale API (FastAPI `main.py` + `store.py`, HTTP checks + 25-thread test) |

Reference solutions live in `backend/reference_solutions/redis/`; `tests/test_reference_solutions.py` checks that each
scores 100 and each starter fails. fakeredis has no Lua (`lupa` isn't installed) and no `INFO`, so the Lua lesson and
the INFO examples work on text instead of a live call.

## ➕ Adding a new topic

Topics are plain YAML — no code changes needed:

```text
backend/content/topics/<topic-slug>/
├── topic.yaml               # slug, title, tagline, description, icon, gradient, tags, order
└── modules/
    ├── 01-<name>.yaml       # modules are ordered by filename
    └── 02-<name>.yaml
```

With Docker the content folder is mounted read-only, so after editing YAML just call
`POST /api/admin/reload-content` with an admin's Bearer token — or **Reload course content** on the Admin page (or restart the backend). Copy an existing module file as a template.

### Lesson markdown widgets

Sections are Markdown with special fenced blocks:

| Fence | Renders |
|---|---|
| ` ```tip ` / `info` / `warning` / `note` | coloured callout (markdown inside) |
| ` ```check ` | inline knowledge check: `Q: …`, `- wrong`, `* correct`, `> explanation` |
| ` ```flashcards ` | flip cards, one per line: `front :: back` |
| ` ```steps ` | step-by-step reveal; each step starts with `## Title` |
| ` ```http ` | request/response diagram: request lines, `---`, response lines |
| ` ```playground ` | **live API runner**: `METHOD /path`, optional `Header: value` lines and JSON body, then `---`, then the Python code defining `app` |
| ` ```python-run ` | **live Python runner**: plain Python code; output shown below the editor |
| ` ```mongo-run ` | **live MongoDB runner**: `mongosh` commands on a private server that starts empty (`POST /api/playground/mongodb`) |
| ` ```bash-run ` | **live bash runner**: runs in an empty scratch directory; output shown below the editor |
| ` ```js-run ` | **live JavaScript runner** (Node.js): plain code, or `--- html` + `--- js` parts to run against a page (jsdom) and preview the page afterwards (`POST /api/playground/javascript` with `html`) |
| ` ```ts-run ` | **live TypeScript runner**: `tsc --strict` diagnostics + Node output (`POST /api/playground/typescript`) |
| ` ```jsx-run ` / ` ```tsx-run ` | **live React runner**: a module whose `export default` component is rendered in a sandboxed iframe; console output shown below |
| ` ```definition ` / `recognize` / `shortcut` | callouts for the formal definition, how to spot the pattern, and solving shortcuts |
| ` ```example ` / `interview` | callouts for a real-world example and interview tips |
| ` ```trace ` | step-through array trace: `title:`, `array: a b c`, then one frame per line like `L=0 R=3 window=0..3 found=1,2 set=2:x \| note` |
| ` ```chart ` | JSON `{type: line\|bar, title, x, xLabel, yLabel, series: [{name, data}], note}` |
| ` ```diagram ` | Mermaid diagram (flowchart, graph, state, sequence, gitGraph, gantt), theme-aware |
| ` ```web-run ` | **live HTML & CSS example**: optional `title:` / `height:` lines, then `--- html` and `--- css` parts; editable, with a live preview and *Open in Playground* |
| ` ```web-challenge ` | **HTML & CSS challenge** checked in the browser: `title:`, `task:`, `hint:`, then `--- html`, `--- css`, `--- checks` (one `[@width] expression :: message` per line), `--- solution-html` / `--- solution-css` |

Sections may also list `problems:` (`{slug, title, difficulty, hint}`) which render as a LeetCode checklist.

### Quizzes

```yaml
quiz:
  - q: "Question text (markdown)"
    code: |            # optional code snippet
      print("hi")
    options: ["A", "B", "C", "D"]
    answer: 1          # zero-based index
    explain: "Shown after submitting"
```

### Module tests (instead of a project)

A module can end with `test:` instead of `project:` (exactly one is required). The test is a longer scenario
quiz: an `intro` (markdown — usually the dataset every question uses, shown above the questions) and
`questions` in the quiz format (`code_lang:` sets highlighting for a question's `code`). It unlocks after every
section quiz is passed; reaching `pass_mark` (percent, default 70) completes the module. Attempts are stored as
quiz attempts (`section_slug = "__test__"`), served by `GET/POST /api/topics/{t}/modules/{m}/test`, and shown at
`/learn/{t}/{m}/test`. With more than 10 questions the test becomes a bank: each attempt shows 10 of them
plus 5 from the module's lesson quizzes (each tagged with the lesson it came from); with 10 or fewer, all are shown.

```yaml
test:
  title: "Module 1 test: The Grocery Order Sheet"
  summary: 15 scenario questions…
  pass_mark: 70
  intro: |
    | | A | B | C |
    |---|---|---|---|
    | **1** | Item | Qty | Price |
  questions:
    - q: "What does `=SUM(D2:D5)` return?"
      options: ["13.10", "11.10", "12.60", "6.95"]
      answer: 0
      explain: "…"
```

### Projects & grading criteria

**Writing projects in the browser.** Every upload project (Python, DSA, FastAPI, Linux, Git, React, TypeScript, System
Design) can also be done on its project page with **Write code here**. The page is a workspace: the **brief, grading rubric
and submissions on the left** (they scroll on their own and stay in view), **your code on the right**, with a divider you
drag to resize (remembered; double-click resets). **Side by side / Stacked** switches to the old one-column page.
**Full screen** (on every project page — upload projects, HTML & CSS skills tests and notebook labs, in every topic) leaves
only the brief and your work: the app's top bar, navigation and footer are covered, a slim bar shows the title, pass mark,
best score and **Exit full screen**, each side scrolls on its own, and the editor takes the height the window has left so
**Run / Check my code / Submit** stay in view. Switching keeps your code, its output and a running app as they are; the
page always opens in the normal view.
The editor has the Playground's **file explorer**: the starter code and starter files as a tree, **new file / new folder**
(here or inside a folder), rename (F2 or double-click), drag a file onto a folder to move it, delete, and a tab for each
open file. Any plain file name works — `tests/test_app.py`, `Dockerfile`, `.github/workflows/ci.yml` — up to 60 files;
the graded main file is marked **main** and can't be renamed or deleted. **Run** executes a single-file Python,
bash, JavaScript or TypeScript program and shows its output; **Check my code** runs the real grader and shows every
criterion without saving anything (`POST …/project/check`, practice); **Paste code** replaces a file with code from your
own editor, optionally submitting at once; **Submit for grading** saves a normal submission (`POST …/project/submit-code`).
The files are packed into the same `.zip` an upload would be and graded by the same code, so the score is identical either
way (`tests/test_project_editor.py`). Work in progress is kept in the browser; **Upload a file** still works as before.

**Opening a web-app project in the browser.** Web-app projects (the FastAPI, Flask and Django courses, the System Design capstone — any
Python project whose code creates `FastAPI(…)`, `Starlette(…)` or `Flask(…)`, or calls `get_wsgi_application()`) also get **Run** and **Open app**. It runs your files as a live
server and opens it in a new tab at its own URL, `/api/preview/app/<token>/` — straight to **`/scalar`**, a
[Scalar](https://github.com/scalar/scalar) API reference with a request client (**Send** in each endpoint), added by the
platform (`scalar-fastapi`, telemetry off, no request proxy; `/_docs/scalar` if your app has a `/scalar` of its own).
Swagger UI stays at `/docs`, and `/redoc`, `/openapi.json` and every route work too, as they would under
`uvicorn main:app --reload`. A Flask app has no OpenAPI spec, so it opens at `/` instead (as under
`flask --app main run`), and the page lists its GET routes from `app.url_map`. A Django project works the same way, with its static files served as
under `manage.py runserver`.
The project page shows the URL (**Copy URL** for curl, Postman or a frontend), links to the docs and your GET routes,
and what the app printed (`print()`, logging, tracebacks; **Refresh log**). Data kept in memory or in a SQLite file
lasts between requests. **Run** (or ⌘/Ctrl + Enter) starts the app right there, without a tab — the panel below the
editor shows its URL and log — and becomes **Restart** while it runs: your latest code, same URL (refresh an open tab).
The URL is the same every time for your project — even after the app stopped idle or the server restarted — so a tab
you left open works again after **Run**: just refresh it.
**Open app** opens the running app in a new tab as it is (it starts it only if it isn't running). In a web-app project
**Run** starts the server instead of running the file as a script.
An exception in a route shows its traceback, like a debug server.

How it works (`app/grader/live_apps.py`, `live_app_runtime.py`): the files go into a sandboxed Python process (same
user, limits and no-network firewall as every code run) that imports your app, runs its startup/lifespan, and answers
requests with Starlette's TestClient over stdin/stdout — no port is opened. `/api/preview/app/<token>/…` passes each
browser request to it (`root_path` is set, so `/docs` finds `openapi.json`). The token is unguessable and the same for
your project across restarts — an HMAC of (learner, project) keyed with `JWT_SECRET`, so a server restart or redeploy
keeps it too. Pages are served with a `sandbox` CSP (an opaque origin), so an app's scripts can't read
SkillForge's storage or act as you; cookies are kept under the app's path. One app per learner (opening another
project's app stops the previous one), `LIVE_APPS_MAX` (6) across the server, stopped after `LIVE_APP_IDLE_SECONDS`
(900) idle and always within `LIVE_APP_LIFETIME_SECONDS` (3600); a request taking over `LIVE_APP_REQUEST_SECONDS` (20)
restarts it. WebSockets aren't passed through. Endpoints: `POST`/`GET`/`DELETE …/project/app` (start, status + log,
stop). The panel lists every route from the app's OpenAPI schema, so routers added with `include_router` show too.

**Everything else you build opens in a browser tab too:**

| Where | Button | What opens |
|---|---|---|
| FastAPI projects, System Design capstone | **Run**, **Open app** | the app live, at `/scalar` (above) |
| Playground → **Python** tab (and the side panel), when the code creates `FastAPI(…)` | **Run**, **Open app** | the same live app — your other files import as usual; try the **FastAPI app** example (`POST`/`GET`/`DELETE /api/playground/app`) |
| React projects (`.jsx` / `.tsx`) | **Preview** | the files built with esbuild (`POST …/project/preview` → `/api/preview/<id>`): the main file's default export, or — when it only has named exports — every exported component, each with its name and own error boundary (one that needs props or a provider shows React's error). Components that use React Router are wrapped in a `MemoryRouter` |
| Playground → **React** tab, ```` ```jsx-run ```` lessons | **new tab** (already there) | the compiled preview |
| HTML & CSS projects, Playground → **HTML & CSS**, ```` ```web-run ```` / ```` ```web-challenge ```` lessons | **↗** on the preview | the page on its own (`POST /api/playground/web/page` → `/api/preview/page/<id>`, kept an hour): your CSS added to its `<head>`, and its own `<script>`s run as a browser would run them |

Every one of these pages is served with a `sandbox` CSP (an opaque origin: it can't read SkillForge's storage or act as
you); the React and HTML pages also get `connect-src 'none'` (no network). Tests: `tests/test_live_apps.py`.


Criteria must add up to **100 points**. Types:

```yaml
- id: some-id
  title: "Shown in the rubric"
  type: static            # regex checks on the submitted source
  points: 10
  patterns: ['FastAPI\s*\(']   # all must match
  any: ['bcrypt', 'pwdlib']    # at least one must match
  not_patterns: [...]          # none may match
  files: [app/main.py]         # must exist (zip projects)
  hint: "Shown when it fails"

- id: create
  type: http              # real requests against the learner's app (TestClient)
  points: 10
  steps:
    - method: POST
      path: /items
      json: {name: "x {{rand}}"}     # {{rand}} = per-run random suffix
      headers: {X-API-Key: secret}
      data: {...}                    # form fields
      files: {file: {filename: a.txt, content: hi}}
      expect: {status: 201, keys: [id], json: {name: "x"}, paths: {"items.0.id": 1},
               type: list, len: 2, min_len: 1, each_keys: [...], not_keys: [password],
               headers: [x-process-time], header_equals: {...}, contains: "text"}
      save: {item_id: id}            # reuse later as {{item_id}}

- id: tests
  type: pytest            # runs the learner's own test suite
  points: 15
  min_tests: 3

- id: unit-test
  type: unit              # hidden pytest code run against the learner's module
  points: 10
  tests: |
    from solution import word_count
    def test_basic(): assert word_count("a b") == 2

- id: typed
  type: mypy              # passes if `mypy <args>` exits 0
  points: 15
  args: ["--strict", "solution.py"]

- id: catches-bug
  type: pytest            # mutation test: plant a bug, the learner's tests must now FAIL
  points: 11
  mutation: {file: app/main.py, replace: "status_code=201", with: "status_code=200"}

- id: dockerfile
  type: static
  file: Dockerfile        # run static patterns against a non-Python file
  patterns: ['(?mi)^USER\s+\S+']

- id: component
  type: vitest            # hidden Vitest + React Testing Library tests (jsdom); all vitest criteria run in one batch
  points: 15
  lang: tsx               # optional: test file extension (default jsx)
  tests: |
    import { render, screen } from '@testing-library/react';
    import { Greeting } from '@submission/components.jsx';   // @submission = the learner's upload
    test('greets', () => { render(<Greeting name="Ada" />); expect(screen.getByText('Hello, Ada')).toBeInTheDocument(); });

- id: types
  type: tsc               # `tsc --noEmit` in strict mode over the submission
  points: 15
  files: [typed.tsx]      # optional
  tests: |                # optional hidden type tests (use // @ts-expect-error for must-fail lines)
    import { Select } from '@submission/typed';
```

Extra HTTP-step options: `follow_redirects: false` (assert a 301/302 and its `Location`), `repeat: N` (fire N times, check the last — rate limits),
`expand: {items: 101}` (repeat a JSON list to test size limits), `expect.max_seconds`
(response-time limit — concurrency checks), `files.<name>.repeat` (large uploads), and
WebSocket steps:

```yaml
- websocket: /ws/notes
  messages:
    - send_json: {title: hi}
    - receive_json: {event: created}
  save: {note_id: note.id}
```

Projects can ship multiple starter files with `starter_files: {path: content}`.

**Projects are multi-file, like real code.** Every project that is more than one short script is split by what each
part does, and its brief has a **🗂️ Project layout** table (file → what goes in it):

- **Python, DSA, System Design:** the entry file (`solution.py`, …) the grader imports, plus a module per concern
  (models, storage, services, …); the entry just imports and re-exports them.
- **JavaScript, TypeScript, React:** the entry re-exports from `lib/`, `components/`, `hooks/`, `pages/`, `routes/`, …
- **FastAPI:** `main.py` (app + `include_router`), `database.py`, `models.py`, `schemas.py`, `security.py`,
  `routers/*.py` (from Phase 4 on — the first two phases keep routes in `main.py` before `APIRouter` is taught).
- **Linux (Bash 06–09):** the entry script `source`s `lib/*.sh`; `shellcheck -x` follows them.
- **Git & CI/CD:** the security auditor is `wfaudit.py` + `checks.py`. The short Git exercises and the workflow files
  (`ci.yml`, `deploy.yml` — GitHub needs one file per workflow) stay single files on purpose.

Code checks with `file:` accept a glob (`"**/*.ts"`): the grader reads every matching file except your own tests.
**Download all (.zip)** on the project page (`GET …/project/starter`) gives the whole starter folder.
The project editor opens with every starter file in its explorer. If you saved code before a project was split, the new
files are added next to it (your code is untouched) and a notice offers **Use the new layout** — that resets to the new
starter and keeps your old entry file as `previous/<entry>.txt` — or **Keep my code**. The editor remembers which
starter files it has offered, so a file you delete or rename stays that way.

The grader runs the submission in a separate Python process with a timeout, inside a temp
directory, as a non-root user — see `backend/app/grader/`.

### Verify a course is passable

Every project ships with a reference solution in `backend/reference_solutions/<topic>/<module>/`
(kept out of the Docker image). The test suite proves each one scores 100 and the starter / an empty
app fails. Run it in the backend container (graders, sandbox and course tools are installed there); tests run in
parallel with pytest-xdist:

```bash
scripts/test-backend.sh                  # everything (about 8 minutes)
scripts/test-backend.sh -k fastapi       # some of it; -n 0 runs one test at a time
cd frontend && npm test                  # the frontend unit tests and the SQL course
```

## 🏷️ Versioning

The app version is shown in the footer of every page and links to **What's new**. It lives in
`frontend/package.json` (`"version"`), and `backend/app/main.py` (FastAPI `version=`) is kept in sync.
Every change bumps the **patch** number (1.0.0 → 1.0.1 → 1.0.2 …); minor/major bumps are decided
explicitly. Each version also gets an entry at the top of `backend/RELEASE_NOTES.md`; a test fails if it's missing.

## 🗄️ Database migrations (Alembic)

The schema is managed by Alembic migrations in `backend/migrations/`; the server applies them **automatically
at startup** (`backend/app/migrate.py`), so upgrading is just pulling/building the new image — existing data is kept.

- A new, empty database gets every migration.
- A database created by v1.0.17 or earlier (made by `create_all`, no migration history) is adopted: missing tables
  are created, it's stamped as the baseline `0001`, then newer migrations run.
- On Postgres an advisory lock makes sure only one server migrates at a time.

**After changing `backend/app/models.py`**, add a migration and commit it with the change:

```bash
cd backend && alembic revision --autogenerate -m "add streaks table"
```

Review the generated file in `backend/migrations/versions/`. CI runs `alembic check` and
`tests/test_migrations.py`, which fail if the models and migrations disagree.

## ✅ Continuous integration (GitHub Actions)

`.github/workflows/ci.yml` runs on every push to `main` and every pull request:

| Job | What it checks |
|---|---|
| Backend tests + migrations | Ruff; migrations apply to a real Postgres and match the models (`alembic check`); the migration tests |
| Docker image + full suite (3 parts) | Builds the backend image and runs **every** test inside it: API, graders, the code sandbox and every reference solution scoring 100 |
| Frontend | ESLint, unit tests, every SQL course query, and the production build |
| Frontend Docker image | The nginx image builds |
| Browser tests | Playwright against the whole app in Docker (`e2e/`) |

`.github/workflows/audit.yml` checks the backend, frontend and browser-test packages for known security problems. Failed
tests show as annotations on the run, readable without signing in to GitHub.

A red ❌ on the commit (or the badge at the top) means: don't run `./scripts/publish.sh` yet. Open the
failing job on GitHub's **Actions** tab to see which test broke.

## 🐳 Sharing with others (Docker Hub)

**Full step-by-step guide (your side and theirs, plus disk/memory numbers): [SHARING.md](SHARING.md).**

Both images go into **one** Docker Hub repository, `karthi222/skillforge` (currently **private**: people need
access and `docker login`), as tags
`backend-<version>`, `frontend-<version>` and `backend-latest`, `frontend-latest`.

```bash
docker login -u karthi222                      # once, with a Read & Write access token
./scripts/publish.sh                           # builds amd64 + arm64 and pushes the current version
```

The script reads the version from `frontend/package.json` (must match `backend/app/main.py`),
refuses to overwrite a version that's already published (`--force` to override), and builds for
`linux/amd64` + `linux/arm64`. `--dry-run` prints the commands; `--local` builds without pushing.

Send people `skillforge-share.zip` (made from the `share/` folder: `README.md`, `docker-compose.yml`,
`.env.example`). They set two secrets in `.env`, run `docker compose up -d`, and update with
`docker compose pull && docker compose up -d`. Upgrading an old install (tested from 1.0.4) migrates its
database automatically.

## 🛡️ Security model

- **Learner code is sandboxed.** In the Docker image the API server runs as user `skillforge`, and every
  run gets its own unprivileged user (uids 2001–2999) with no Linux capabilities.
  It cannot read the server's environment (JWT secret, database password), cannot modify the app (owned
  by root) and cannot signal the server. `prlimit` caps processes (256), file size (100 MB) and heap
  memory (1 GB per process), `timeout` kills the whole process group, and the compose files cap the backend
  at 2 GB RAM / 512 processes.
- **No network for learner code.** At start-up `backend/sandbox-firewall.sh` (run as root with the
  `NET_ADMIN` capability, which the server drops before serving) adds firewall rules for the sandbox user:
  only loopback is allowed, so learner code can't reach the database, other containers, the internet or
  DNS. The server checks the sandbox at startup — user, capabilities and network — and refuses to run code
  if isolation isn't working (`SANDBOX_REQUIRE_NO_NETWORK=true` in the compose files).
  Locally without Docker there is no sandbox — only run it like that for development.
- **Run limits:** Python, Bash, FastAPI, TypeScript and JavaScript runs share 60 per minute per learner;
  notebooks, React, Git, project checks and submissions have their own limits.
- **Passwords:** new passwords need 8+ characters and can't be a common password, one repeated character
  or the account's email name (existing shorter passwords still log in). The database password is required
  — `docker compose` won't start without `POSTGRES_PASSWORD` in `.env`.
- **Login protection:** 10 attempts per account and 30 per IP per 15 minutes, 20 registrations per IP per
  hour (429 with `Retry-After`). Reset emails: 10 per IP and 3 per address per hour. Reset links travel in
  the URL fragment (`#token=`), so they never reach server logs or `Referer` headers.
- **Secrets:** if `JWT_SECRET` is missing, short or one of the public example values, the server uses a
  random one (users must log in again after a restart) and logs a warning. Always set it in `.env`.
- **Network:** the app listens on `127.0.0.1` only unless you set `APP_BIND=0.0.0.0`.
- **Browser hardening:** CSP (no inline or third-party scripts), `X-Frame-Options: DENY`, `nosniff`,
  `Referrer-Policy`, `Permissions-Policy`; nginx version hidden.
- **Images:** built with all OS security updates (`apt-get upgrade` / `apk upgrade`) on
  `python:3.13-slim` and `nginx:stable-alpine-slim`. Re-run `./scripts/publish.sh` after a version bump
  to pick up new fixes, and check with `docker scout quickview <repo>:backend-latest`.

## 🔐 Notes

- Change `JWT_SECRET` and `POSTGRES_PASSWORD` in `.env` before exposing the app anywhere.
- The grader executes uploaded Python code. It is isolated by process, timeout and an unprivileged
  user, which is fine for personal use; for a public multi-user deployment, run grading in a
  separate locked-down container (no network, resource limits).

## 🧹 Code quality & dependencies

- **Lint:** `cd frontend && npm run lint` (ESLint — recommended rules, React, the Rules of Hooks; no warnings allowed)
  and `cd backend && ruff check .` (Ruff, configured in `backend/ruff.toml`). CI runs both on every push.
- **Pinned backend packages:** `backend/requirements.txt` lists the packages and their allowed ranges;
  `backend/requirements.lock` holds the exact versions the image installs, so every build is the same. To upgrade,
  run `./scripts/lock-backend.sh`, rebuild and run the tests, then commit the new lock.
- **Where the code lives:** API routers in `backend/app/routers/` — `learn.py` (topics, lessons, quizzes, module
  tests, the exam and certificates, plus shared helpers), `projects.py`, `playground.py`, `study.py` (stats, goals,
  notes, review, flashcards, focus timer, planner, search) and `auth.py`. Styles in `frontend/src/styles/`, one file
  per area, imported in cascade order by `frontend/src/styles.css`.
- **Rate limits** say what was limited ("You've run code 60 times in the last minute — please wait 23 seconds").
