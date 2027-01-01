# SkillForge release notes

What each version added or fixed, newest first. Versions that were built and shipped together share one entry
(for example **1.0.160–1.0.165**). The git history starts at 1.0.17; everything before that is summed up at the end.

To update a copy to the newest version: `docker compose pull`, then `docker compose up -d`. Database changes
(migrations) run by themselves when the backend starts.

---

## 1.0.199 — 1 Jan 2027

- **Clearer projects in the other Python courses.** All 85 projects in DSA, FastAPI, Flask, Django, Celery, Redis, MongoDB,
  System Design, Git & CI/CD, Interview Prep, Machine Learning and Statistics were read against their hidden checks.
- **More examples to follow:** six FastAPI and System Design projects now show real requests with their answers, and a few
  briefs spell out rules that only the checks knew, such as what an empty list or an invalid day gives.
- **Fairer code checks:** they accept more correct ways of writing the same thing, such as a `Dockerfile` with long lines
  split by `\`, `@fixture` instead of `@pytest.fixture`, or `setex` in Redis.
- **Untouched starters no longer pass a code check:** five projects gave 5 to 15 points for names that were already in the given
  files. Saved scores stay as they are.
- The starter of FastAPI's **Book Catalog API** now works from the first line you write.

## 1.0.198 — 1 Jan 2027

- **Clearer projects in the Python course.** Eight of the 11 projects were improved, as listed below.
- **Worked examples** for the two projects that had none: Expense Tracker I/O and Log Analyzer.
- **Better starter files** for Library System and Typed & Tested Inventory: every class and function is there with its
  rules, so **Check my code** is useful from the first function you finish. The inventory project also starts you off
  with a test file.
- **Rules that were tested but not written down** are now in the instructions, for example that `capitalize_words`
  turns `mIXed CASE` into `Mixed Case`.
- **Code checks accept more correct spellings**, such as `@functools.wraps(...)` and `typing.Protocol`.
- The speed check in Concurrency Toolkit counts only the time your code is working, not pauses of a busy computer.

## 1.0.197 — 1 Jan 2027

- **Fix: the "time your code" tip** is back in the guides of projects with speed checks. Version 1.0.196 had removed it by mistake.

## 1.0.196 — 1 Jan 2027

- **Fix: speed checks are fair on a busy computer.** Projects in Data Structures & Algorithms and Interview Prep now measure only the time your code is working, so a correct solution no longer loses points because the computer paused.

## 1.0.195 — 1 Jan 2027

- **8 new lessons in six courses**, each with worked examples, exercises and a 10-question quiz:
  - **Git & CI/CD:** passing data, conditions and debugging workflows; composite actions and reusable workflows; issues, Projects and the `gh` command.
  - **Data Structures & Algorithms:** Euler paths, A* and network flow.
  - **System Design:** designing a ChatGPT-style service.
  - **AI & LLM Engineering:** hosted tools, tool search and Skills.
  - **Linux & Shell Scripting:** configuring the network with Netplan, NetworkManager and `resolvectl`.
  - **Interview Prep:** the machine coding round.
- **Fix: HTML and React tags in code examples** no longer appear in small boxes.

## 1.0.194 — 31 Dec 2026

- **14 new lessons in the seven data and maths courses**, each with worked examples, an exercise and a 10-question quiz:
  - **Excel & Google Sheets:** everyday sheet skills; ranking and basic statistics; newer Excel functions and their Sheets versions; Power Query, step by step.
  - **Machine Learning:** support vector machines; forecasting with lag features and ranges; other ways to group and to find oddities.
  - **SQL & PostgreSQL:** classic patterns and interview questions; partitioning very large tables.
  - **Statistics for Data Analysis:** reading a regression table; how likely it is that B is better.
  - **Maths for AI/ML & DSA:** matrix gradients, Taylor approximations and Newton's method.
  - **MongoDB:** more tools for pipelines.
  - **Redis:** bitmaps, HyperLogLog, locations and other types.
- **Seven more functions in live sheets:** `RANK.EQ`, `RANK`, `PERCENTILE.INC`, `QUARTILE.INC`, `STDEV.S`, `STDEV.P` and `CORREL`.
- **Fix: live sheets** now divide by 1,000 for formats such as `0,"k"`, accept negative columns in `CHOOSECOLS`, and return several values from `LARGE` and `SMALL` when you give them a list.
- **Fix: formula cells** in neighbouring columns no longer stack on top of each other in lesson sheets and the spreadsheet playground.
- **Fix: spreadsheet challenges** no longer show an error before you've typed anything.
- **Fix: SQL challenges** with a longer task no longer start with a stray `|`.
- **Fix: the SQL editor** no longer shows a false syntax error for `GENERATED ALWAYS AS` columns.

## 1.0.193 — 31 Dec 2026

- **13 new lessons in six courses**, each with examples to run, an exercise and a 10-question quiz:
  - **Python:** bits, bytes and text encoding; type hints, part 2; more of the standard library; async in real programs.
  - **Django:** nested, fast and tested APIs; more kinds of fields, keys and models.
  - **Flask:** logging in to an API with JWT; background jobs, caching and signals.
  - **FastAPI:** HTML pages, static files and sub-apps.
  - **HTML & CSS:** popovers, dialogs and anchor positioning; scroll-driven animations and view transitions.
  - **JavaScript:** browser APIs you'll actually use; files and binary data.
- **Fix: Visualize works with Flask code** that imports `request`, `g`, `session` or `current_app`. It used to stop with an error.
- **Fix: step-by-step lists that showed no steps** now appear, in 12 places in the Git & CI/CD, HTML & CSS and React courses.
- **Fix: dialogs in HTML & CSS previews close** when you click their Close button.
- **Fix: flashcards** no longer cut off long code names, and cards that start with `#` or `*` show them as text.
- **Update** to KaTeX, which draws the maths formulas.

## 1.0.192 — 31 Dec 2026

- **Fix: JavaScript, TypeScript and React projects, and Visualize, on Intel and AMD computers.** The new Node.js in 1.0.191 reserves more memory when it starts, so grading and the visualizer went over their limit there.

## 1.0.191 — 31 Dec 2026

- **Node.js 26 for JavaScript, TypeScript and React:** learners' code now runs on the current long-term version, supported until April 2029. The old version, Node 20, stopped getting security fixes in April 2026.
- **More examples you can run:** Temporal dates, `using`, set operations, iterator helpers and the newer promise helpers used to be for reading only. Now they have a Run button.
- **Updates** to the code editor, SQL playground, formulas and icons.

## 1.0.190 — 31 Dec 2026

- **Security update for a development tool:** `js-yaml`, which the code checker uses, moves to a version without a newly reported flaw. It was never part of the app itself.

## 1.0.189 — 30 Dec 2026

- **All 27 courses checked against their official sources**, lesson by lesson, and corrected: wrong explanations and quiz answers, examples that didn't behave as described, out-of-date versions and commands, and small missing topics.
- **29 new lessons** (1,155 in all) for the most important topics that were missing, each with examples, an exercise and a 10-question quiz:
  - *Programming & web:* what's new in Python 3.14 and 3.15, Temporal in JavaScript, upgrading to TypeScript 6 and 7, React effects in depth, streaming with FastAPI.
  - *Databases & queues:* importing data into PostgreSQL, how MongoDB's server works, taking Celery to a real project.
  - *Data & AI:* pandas window calculations and MultiIndex, three maths lessons, multi-class models and trustworthy probabilities, a guided AI policy assistant.
  - *Cloud & systems:* Kubernetes Jobs and the Gateway API, AWS services and migration, terminal editors and booting Linux, single sign-on, post-quantum encryption, the OWASP Top 10, batch and stream processing.
  - *Interviews:* AI in interviews, the other technical rounds, reading an Indian offer letter.
- **New lessons never lock what you've already reached.** They show up as something left to do. A certificate you don't have yet needs them too; certificates you've earned stay valid.
- **Brought up to date** for, among others, Django 6.1, React 19 and Vite 8, TypeScript 7, pandas 3, PostgreSQL 19, Redis 8, MongoDB 8, Celery 5.7, Kubernetes, AWS and Claude's current API.
- **Safer examples:** Redis's rate limiter no longer lets extra requests through when many arrive at once, and React, Git & CI/CD and Networking cover the latest security problems.
- **Projects:** several briefs and worked examples now match exactly what's graded. Where a project now teaches a newer way, solutions written the older way still pass.
- **Charts course:** all lesson pictures are redrawn from the current code.
- **SQL playground:** timestamps show exactly what the database holds, without a time-zone shift. A script that creates a temporary table can be run again. **Spreadsheets:** the formula engine handles more cases the way Excel and Google Sheets do.

## 1.0.188 — 28 Dec 2026

- **Public profile:** learners can turn on one page to share with employers, with their certificates, finished projects, badges, a short bio and a link. It's off until they switch it on in Account → Profile, and they choose its address (`/u/your-name`).
- It never shows an email address, XP, streak or code. Results brought in with "Import a data file" are left out.
- **Admin:** a learner's profile can be hidden and allowed again.
- The Terms and Privacy pages describe public profiles.

## 1.0.187 — 24 Dec 2026

- **Git & CI/CD, history rewriting project:** the brief now warns about a `pipefail` trap that could make a script fail now and then. The finished solution had it too, and is fixed.

## 1.0.186 — 24 Dec 2026

- **New learning path: Python web developer** — Python, SQL, Flask, Django, Redis, Celery and MongoDB, with its own path certificate. The other paths are unchanged.
- **Admin:** an all-access pass can be taken back, for example after a refund. Each pass has its own button; if another pass is waiting behind it, that one moves forward and keeps all its days.
- **Dashboard:** the next lesson no longer shows twice. The big card has it, and **Also in progress** lists your other courses.

## 1.0.185 — 23 Dec 2026

- **Topics:** courses come first. Search and filters share one row, the courses you're taking lead the list, learning paths fold away (the one you follow stays visible), and Pinned only appears when you've pinned something.
- **Modules:** the next lesson is marked **Up next** and has the only bright button; Retake is quieter. A locked project has a **Go to the next quiz** button.
- **Dashboard:** new learners see one clear way to start; the other cards appear after the first quiz. Cards in My courses have more room.
- **Account** is split into tabs: Profile, Security, Emails, and Certificates & purchases. Old links still open the right place.
- **Insights and Summary** are one menu item with two tabs, and the activity calendar now shows a full year.
- **Fixes:** the playground's languages fit in one row, **Open in Playground** is the right size again, and dark symbols in lesson titles (➗ ➕ ✔️) can be seen in the dark theme.

## 1.0.184 — 23 Dec 2026
- Fixed: on the Topics page, switching from **Not enrolled** to **Enrolled** took over a second to show your courses. The
  filters and the search now show them right away.

## 1.0.183 — 23 Dec 2026
- Newer versions of the icon set (lucide-react 1), the passkey library (webauthn 3) and a code checker
  (eslint-plugin-react-hooks 7). Passkeys you already have keep working.

## 1.0.182 — 23 Dec 2026
- mypy 2.5, the type checker that some Python projects are graded with.
- Automatic update requests for backend packages now open only when a new version is outside the allowed range.

## 1.0.181 — 23 Dec 2026
- MongoDB stays on version 8, which the course and playground are written for: automatic update requests skip new major
  versions. Nothing changes in the app itself.

## 1.0.180 — 23 Dec 2026
- Fixed: on computers with an **Intel or AMD** processor, the MongoDB course, projects and playground didn't work. Every run said
  "The MongoDB server didn't start in time". Copies on ARM computers, such as Macs with Apple silicon, weren't affected.
- Fixed: a diagram in the Flask lesson on cookies and sessions showed an error instead of the picture.
- Dependency updates: framer-motion 15, Mermaid 13, Vite 8.4.4, React Router 7.18.8, Prettier 3.10.3 and Playwright 1.66.1, and
  newer minimum versions of five backend packages.

## 1.0.179 — 23 Dec 2026
- **README and sharing guides brought up to date:** a table of all 27 courses, the Redis playground, which price group each
  course is in, what CI checks, and current download, disk and memory sizes. Nothing changes in the app itself.

## 1.0.178 — 23 Dec 2026
- **Start a course over.** A course page you have progress in now has **Start over**, next to *Leave course*. After you
  confirm, it clears your quiz, test and exam results, projects, saved code, flashcards and study plan in that course,
  and you begin again at module 1. The XP those results earned goes too, so your level and badges can drop.
- You keep your enrollment, anything you paid for, certificates, notes, bookmarks and your day streak. Other courses aren't touched.
- Database update: migration `0032`.

## 1.0.177 — 23 Dec 2026
- **Clearer projects in every course.** All 191 graded projects were checked for a clear explanation, exact rules and correct
  examples.
- Fixed: starter files in 27 JavaScript, TypeScript, React and FastAPI projects mentioned names that were never explained.
  Each one now says what to write. In 16 of the JavaScript, TypeScript and React projects, a correct solution could lose
  points because of the ready-made entry file; that no longer happens.
- The TypeScript **Bank Accounts** project now has a full specification, and the comments in **Type-Level Challenges** sit next to
  the types they describe.
- New **worked examples** in 35 briefs: Python, FastAPI, Git & CI/CD, Linux, Flask, Redis and TypeScript. The Python, API, Git
  and Linux ones were made by running a finished solution.
- **Open in Playground** no longer shows on console sessions, which mix commands with their output and can't be run.

## 1.0.176 — 23 Dec 2026
- New course: **MongoDB**. 10 modules, 52 lessons, 520 quiz questions, 108 runnable examples and a graded project in
  every module: a contact book, a recipe finder, a shopping basket, a course platform, a sales report, a streaming
  dashboard, a slow shop to rescue, a city guide, money transfers, and a food delivery API with FastAPI as the capstone.
- New **MongoDB Playground**: type `mongosh` commands and see the answers, with six examples, suggestions while typing,
  sharing, and **Visualize**, which shows every collection after each command.
- It's a **real MongoDB server**, not an imitation: every run gets its own private one, which disappears afterwards.
  Transactions, change streams, text and map search, `explain()` and time series all work. Nothing has to be installed.
- The backend image is about 480 MB larger (before compression), because the MongoDB server is in it. On Intel and AMD
  computers, MongoDB needs a processor with AVX (nearly all since 2013); everything else works without it.

## 1.0.175 — 23 Dec 2026
- New course: **Django**. 8 modules, 46 lessons, 460 quiz questions, 81 runnable examples and a graded
  project in every module: study rooms, a recipe book, a community library, event sign-up, a private journal, a task
  API with Django REST Framework, a ticket office, and a help desk as the capstone. It goes beyond the basics: file
  uploads, email and password reset, subqueries, data migrations, background tasks, async views, CORS, a content
  security policy, slow queries, and several languages.
- Django apps now work everywhere Flask and FastAPI apps do: in project checks, the Playground, and **Run / Open app**,
  including forms with their CSRF token and static files. The Python Playground has a one-file Django sample.
- Fixed: in an opened app, forms and sign-ins could lose their cookies, because the browser treats the app's tab as
  another site. They now work in Django, Flask and FastAPI apps.
- Fixed: **Visualize** stopped with an error on code that uses lazy objects, such as Django's settings.

## 1.0.174 — 23 Dec 2026
- New course: **Celery & Background Jobs**. 8 modules, 32 lessons, 320 quiz questions, 63 runnable examples and a
  graded project in every module: an order desk, parcel notifications, a payment collector, wallet top-ups, book
  statistics, library reminders, a worker monitor, and an export service with FastAPI as the capstone.
- The examples run a **real Celery worker** inside the lesson, with an in-memory queue, so nothing has to be installed.

## 1.0.173 — 23 Dec 2026
- New course: **Statistics for Data Analysis**. 8 modules, 32 lessons, 320 quiz questions, 73 runnable examples and a
  graded project in every module: a salary survey, call centre planning, a customer survey, a training study, an A/B
  test, a comparison of three shops, what drives sales, and a discount trial as the capstone.
- Ideas are shown by **simulation** first (p-values, confidence intervals, peeking at A/B tests) and by formula second.
- The course joins the **Data analyst** path between Matplotlib & Seaborn and SQL. A new certificate for that path now
  needs it too; certificates already earned stay.
- Machine Learning lessons now show their title at the top of the page, as in every other course.

## 1.0.172 — 23 Dec 2026
- New course: **Machine Learning** with scikit-learn. 10 modules, 44 lessons, 440 quiz questions, 99 runnable
  examples and a graded project in every module: rents, house prices, loans, messy sign-ups, customer churn, fraud,
  customer groups, support tickets, a prediction package and a delivery-times capstone.
- Models are graded on **new data the learner never sees**, so memorised or constant answers don't pass.
- The course joins the **AI / ML engineer** path between NumPy & pandas and AI & LLM Engineering. A new certificate for
  that path now needs it too; certificates already earned stay.
- Notebook projects can read their own data files (`data/…csv`), also in **Visualize**.

## 1.0.171 — 23 Dec 2026
- Security audit: skips one Pillow advisory (CVE-2026-137940) that has no fix yet and is in a feature the app doesn't
  use. Every other advisory still fails the audit. Nothing changes in the app itself.

## 1.0.170 — 22 Dec 2026
- **Paid courses switch** in Admin → Overview, for admins only. It is **off by default: every course is free** for
  everyone, and nothing can be bought.
- Turn it on and prices apply: **enrolling asks for the course price** (card, UPI, XP or a coupon), with a link to try
  module 1 free first.
- People who enrolled while courses were free keep those courses when you turn prices on. Prices, coupons and past
  purchases are kept when you turn them off.
- While courses are free, the pass page, offers and invite discounts are hidden. Database update 0031.

## 1.0.169 — 22 Dec 2026
- **Give a learner an all-access pass** from Admin → Overview: open a learner's courses and pick **Give 30 days** or
  **Give 365 days**. It's free for them, and the days are added after any pass they already have. The panel also
  shows when their pass ends, and each gift is recorded in Admin → Activity.
- Fixed: a confirmation asked from inside a panel, such as **Take away** in a learner's courses, opened behind the
  panel, so nothing seemed to happen. Esc now closes only the confirmation.

## 1.0.168 — 21 Dec 2026
- **"Was this lesson helpful?"** under every lesson: a thumbs up or down (click again to take it back) and, after a
  thumbs down, a box for what could be better. **Admin → Insights → Lesson feedback** lists each course's lessons
  with the most 👎 first, with the share found helpful and learners' comments.
- **Certificates within reach:** the dashboard shows "You're 2 modules from your Python certificate" for enrolled
  courses that are well under way (half done, or three modules or fewer left), with a progress bar and the next
  step. The weekly progress email mentions them too.
- **All-access pass** (`/pass`): every course for 30 days (₹399) or 365 days (₹2,999), paid once with Razorpay. It
  never renews on its own; buying again adds the days after the current pass. Courses you unlocked stay yours and
  certificates are kept when a pass ends. The unlock dialog links to it, passes show in Account → Purchases, and
  admins can change the prices, take a plan off sale, or give a learner a pass.
- **Referral codes:** Account → **Invite friends** has your code and link. A friend who signs up with it gets 10% off
  their first course or pass (a coupon replaces it, they don't add up); when they buy, you get 500 XP to spend on
  unlocks (your level stays the same). Sign-up has an optional invite-code field, filled in from `?ref=` links.
  Settings: `REFERRALS`, `REFERRAL_PERCENT_OFF`, `REFERRAL_XP`.
- **Admin → Sales:** revenue for the last 30 days, 90 days or 12 months against the period before, a bar per day,
  orders and the average order, the share of learners who paid, what sells, enrolled → paid per course, coupons
  used, referrals, active passes, and the pass price editor.
- Database update: migration 0030 (lesson feedback, pass plans and passes, referral codes and rewards).

## 1.0.167 — 15 Dec 2026
- **What's new** page in the app (`/whats-new`): every release on a timeline grouped by month, newest first, with
  topic tags (Courses, Learning, Playgrounds, Admin, Security, Fixes, Tooling), topic filters, search and a
  jump-to-month sidebar. Open it from the version number in the footer or **What's new** in the account menu; a dot
  marks a version you haven't looked at yet.
- These release notes (`backend/RELEASE_NOTES.md`), served by `GET /api/release-notes`. A test checks that the
  newest entry matches the app's version, so every version bump comes with its notes.

## 1.0.166 — 15 Dec 2026
- **Placement test** for every course: 3 questions per module from its lesson quizzes. Modules you know are skipped
  in order from module 1 (2 of 3 right), so the course continues from the first one you don't. Skipped modules open
  the next one but still count toward the certificate; paid modules stay paid; one try per course.
- **Weekly progress email** on Mondays: lessons finished, quizzes, focus time, days studied, streak and the next
  lesson. Only to learners with a verified email who studied in the last 30 days. One-click unsubscribe link;
  **Account → Emails** has the switch and a preview. Settings: `WEEKLY_EMAIL`, `WEEKLY_EMAIL_WEEKDAY`,
  `WEEKLY_EMAIL_HOUR_UTC`.
- **First-visit tour** for new accounts: 9 stops around the top bar; **Take the tour** in the account menu replays it.
- **Admin → Lessons:** edit a built-in lesson's title, summary and text with a preview, without touching the course
  files; **Reset to the file** brings the original back.
- **Learning-path certificates:** with every course certificate on a path, claim a path certificate with its own
  public, printable page.
- **Git terminal:** **Clear** and **Reset** buttons, and **Tab** completion for commands, branches, tags and files.
- Migration 0029.

## 1.0.165 — 15 Dec 2026
- **Restore a backup from Admin → Status:** pick a backup, type `RESTORE`. The current database is saved first as a
  "before restore" backup, the restore runs in one transaction, and the site shows "being restored" meanwhile.
  Needs the newer `docker-compose.yml`.

## 1.0.164 — 15 Dec 2026
- Git terminal: no grey placeholder text and no browser suggestions (autofill, autocorrect).

## 1.0.163 — 15 Dec 2026
- Git playground fixes: status badges for file names with spaces, accents and renames; a clear hint for
  `git commit` without `-m`; asks before discarding unsaved file edits. New end-to-end Git playground tests.

## 1.0.162 — 15 Dec 2026
- **Visualize** for JavaScript, TypeScript, Bash, Redis and SQL: step through code line by line with the variables
  (or keys, or tables) after each step, in the playgrounds, lessons and project editor.

## 1.0.161 — 15 Dec 2026
- **Visualize** everywhere Python runs: the Playground (stepping into your other files), notebook cells, course
  notebook tasks and the project editor.

## 1.0.160 — 15 Dec 2026
- **Step-through visualizer** for Python lesson code.
- **Hints bought with XP** for a failing project check: a nudge, then the idea, then where to look (never the answer).
- **New exercise types in lessons:** predict the output, fill in the blank, put the lines in order, spot the bug.
- **Algorithm animations** for DSA: five sorts, binary search, BFS, DFS, building a heap, the LCS table.
- Migration 0028.

## 1.0.159 — 15 Dec 2026
- Vite 8 and `@vitejs/plugin-react` 6; fixed code highlighting load order; builds in under a second.

## 1.0.158 — 15 Dec 2026
- The DSA sweep-line speed check gets more room on slow machines; CI shows why a backend test failed.

## 1.0.157 — 15 Dec 2026
- Browser tests wait for a new notebook to open before typing (fixed random failures on slow machines).

## 1.0.156 — 15 Dec 2026
- React 19. CI posts failed backend tests as annotations, readable without signing in to GitHub.

## 1.0.155 — 15 Dec 2026
- Dependency updates: Node 26, Playwright 1.66, CodeMirror and pglite patches, higher backend minimum versions.

## 1.0.154 — 15 Dec 2026
- CI reports browser-test failures and backend errors as annotations.

## 1.0.153 — 11 Dec 2026
- **Redis course:** 8 modules, 32 sections, 320 quiz questions, a graded project per module (capstone: Flash-Sale API).
- **Redis playground tab:** redis-cli style commands on a fresh server each run.
- Flask notes-API and Redis examples in the Python playground.
- Notebook kernels log why they fail to start.

## 1.0.149–1.0.150 — 11 Dec 2026
- **Flask course:** 11 modules, 47 sections, a graded project per module (capstone: Bookmarks Hub); Flask apps run in
  the grader, live app and playground.
- **Interview Prep course:** 7 modules, 28 sections, 4 graded projects.
- Course pages show an **estimated time to finish** with an hours-per-week slider.
- 1.0.150: a test fix for CI.

## 1.0.146 — 11 Dec 2026
- Hidden tests pass large lists of tuples to the grader much faster (0.72 s → 0.16 s), so correct DSA solutions no
  longer fail speed checks on slower machines.
- Browser tests tick the new 18+ box at sign-up.

## 1.0.145 — 11 Dec 2026
- Dependency updates: bcrypt 5.1.0, SQLAlchemy 2.1.10, pglite 0.6.2, react-router 7.18.7.

## 1.0.143–1.0.144 — 10 Dec 2026
- Sign-up asks **"I'm 18 or older and agree to the Terms and Privacy Policy"**; consent time and policy version are
  recorded (migration 0027).
- Admins have every paid course open without paying.

## 1.0.142 — 10 Dec 2026
- **Terms, Privacy, Refund and Contact pages** with India-specific wording (DPDP Act, GST-inclusive prices, refunds);
  the site's details come from `.env`.

## 1.0.141 — 10 Dec 2026
- Fixed the "Docker image + full suite" CI jobs (test import path).

## 1.0.140 — 10 Dec 2026
- Backend on **Python 3.13**; framer-motion 14, react-markdown 10 and other dependency updates; newer GitHub Actions.

## 1.0.139 — 10 Dec 2026
- Search no longer shows text from paid lessons you haven't unlocked (titles still appear).
- Security updates for the grading toolkit and base images.

## 1.0.137–1.0.138 — 10 Dec 2026
- **Cancel signed codes** in Admin; other copies refuse them once they update (migration 0025).
- **Grafana dashboard** (optional): `docker compose --profile monitoring up -d`.
- Security fixes: backups moved where learner code can't read them; temporary files cleaned after every run;
  imported data no longer counts toward certificates (migration 0026); correct visitor addresses behind an HTTPS
  proxy (`TRUSTED_PROXIES`).

## 1.0.136 — 9 Dec 2026
- **"A new version is out" banner**, using GitHub version tags (`UPDATE_CHECK`, `UPDATE_NOTICE_FOR`).
- Notebook and Vitest graders run apart from the learner's code (merged from 1.0.132), plus a crash fix in the
  JavaScript grader.

## 1.0.134–1.0.135 — 9 Dec 2026
- **Signed unlock codes for other copies:** free-course codes made on your copy work on any copy, tied to one email
  or install, once, until a date (migration 0023).
- The built-in **FREE100** coupon is removed on every copy (migration 0024).

## 1.0.133 — 9 Dec 2026
- Two-step sign-in **recovery codes** and **passkey** sign-in.
- Wrong quiz answers come back in the daily review after 1, 3 and 7 days.
- **Admin → Status** (database, sandbox, backups, email, errors) and **announcements** banners.
- **"Explain this error"** in the Playground via the Claude API (needs `ANTHROPIC_API_KEY`).
- `/api/metrics` for Prometheus; a lighter first page load. Migrations 0021–0022.

## 1.0.132 — 9 Dec 2026
- Notebook checks and Vitest suites run in a separate process from the learner's code, so it can't fake a pass.

## 1.0.130–1.0.131 — 7 Dec 2026
- **Nightly backups** and a restore script; email on sign-in from a new browser; alert emails for server errors;
  error IDs on every response; rate limits kept in the database (migration 0020); accessibility checks.
- Hidden Python unit tests run apart from the learner's code.

## 1.0.128–1.0.129 — 6 Dec 2026
- The keyboard shortcuts sheet no longer hides under the top bar; a CI lint fix.

## 1.0.123–1.0.127 — 6 Dec 2026
- **Security hardening:** a separate sandbox user per run, sealed grading results, tamper checks.
- **Accounts:** login cookie with CSRF protection, **signed-in devices** list, lockout after wrong passwords,
  **two-step sign-in (TOTP)**, private sign-up option.
- Vite 7, Node 22, parallel backend tests, CI split across 3 machines, dependency audit and Dependabot.

## 1.0.120–1.0.122 — 6 Dec 2026
- Projects split into several files like real code (routers, models, components…), with a layout table per brief.
- JavaScript/TypeScript suggestions know your interfaces and classes; notebook cells know classes from other cells.

## 1.0.119 — 6 Dec 2026
- Live FastAPI apps open at a Scalar API reference; project **Full screen**; **Run / Restart / Open app** buttons;
  suggestions for your models across files.

## 1.0.118 — 6 Dec 2026
- FastAPI projects and the Python playground run as a **live app** you can open; React projects get a preview.

## 1.0.117 — 6 Dec 2026
- Python suggestions for FastAPI, pydantic, SQLAlchemy and 130+ modules, plus keyword arguments inside calls.

## 1.0.116 — 6 Dec 2026
- **Project workspace:** brief on the left, editor with a file explorer on the right.

## 1.0.115 — 6 Dec 2026
- Built-in FREE100 and SAVE80 coupons (FREE100 was removed again in 1.0.135); percentage coupons also cut the XP cost.

## 1.0.114 — 4 Dec 2026
- Public **course catalogue** at `/courses`; **Admin → Insights** (drop-off and question statistics); pictures in
  lessons; course builder export/import and autosave.

## 1.0.112–1.0.113 — 4 Dec 2026
- Admin account made on the server (`python -m app.create_admin`); **Admin → Activity** log; **Admin → Courses**:
  build a course in the app (migration 0015).

## 1.0.110–1.0.111 — 4 Dec 2026
- Browser tests reach the app on 127.0.0.1; the frontend image starts on a fresh build, with a real health check.

## 1.0.106–1.0.109 — 3 Dec 2026
- **Course prices in rupees:** module 1 free, the rest unlocked by paying (Razorpay), spending XP, or a coupon;
  admin price editor, coupons, payments and Account → Purchases (migrations 0013–0014).
- 1.0.109: previews allowed inside the app again.

## 1.0.105 — 3 Dec 2026
- **Email confirmation** at sign-up (migration 0012); a read-only **Admin page**; lighter editors.

## 1.0.92–1.0.104 — 3 Dec 2026
- VS Code-style help in every playground: wrong calls flagged as you type, hover docs, parameter hints, SQL checked
  against the database, CSS warnings, spreadsheet function signatures.

## 1.0.91 — 2 Dec 2026
- File systems for the React, Git and notebook playgrounds; a Jupyter-style notebook kernel with rich output,
  magics, Tab completion and Shift+Tab help (migration 0011).

## 1.0.89–1.0.90 — 2 Dec 2026
- Playground file explorer with folders and packages; imports across folders.

## 1.0.85–1.0.88 — 2 Dec 2026
- VS Code-style editor: auto-import, quick fixes, hover docs, formatting, folding, multi-cursor.
- Up to 8 extra files per playground tab, run history and **snippets** saved to the account (migration 0010).

## 1.0.78–1.0.84 — 2 Dec 2026
- **JavaScript course:** 12 modules, 48 lessons, 12 graded projects.
- **Course enrollment** (migration 0009) and **My courses**.
- Certificates: samples, PDF/PNG download, Add to LinkedIn, QR code, share links.
- Downloadable sample tests for every project; no browser pop-ups.

## 1.0.75–1.0.77 — 30 Nov 2026
- VS Code-style problems in editors (Pyflakes, ShellCheck), related lessons, **learning paths**, avatar menu, a
  lighter dashboard.

## 1.0.71–1.0.74 — 29 Nov 2026
- Editor settings with scopes; focus view shortcut; "Pick up where you stopped"; import a data file from another
  copy; notes as Markdown; ESLint and Ruff; locked backend dependencies.

## 1.0.65–1.0.70 — 29 Nov 2026
- **Sandbox hardening:** learner code has no network, memory caps, run limits; stronger password rules.
- **Focus view** in every playground.

## 1.0.61–1.0.64 — 29 Nov 2026
- **Editor settings** everywhere (font, size, wrap, tabs…); smarter suggestions after a dot.

## 1.0.60 — 29 Nov 2026
- Built-in types get their own colour; type-aware suggestions for Python, JavaScript and TypeScript.

## 1.0.59 — 29 Nov 2026
- Write, run, check and submit **projects in the browser**.

## 1.0.58 — 29 Nov 2026
- Fix for two HTML & CSS module outcomes.

## 1.0.57 — 28 Nov 2026
- UI/UX pass: labelled navigation, lesson headings list and Previous/Next bar, quiz review screen, resizable panes,
  first-visit welcome, **⌘K command palette**.

## 1.0.56 — 28 Nov 2026
- **HTML & CSS course:** 12 modules, 48 lessons, live examples, 41 challenges, skills tests; HTML & CSS playground tab.

## 1.0.55 — 28 Nov 2026
- Live notebook kernel with a variables panel; notebooks saved to the account (migration 0008).

## 1.0.53–1.0.54 — 28 Nov 2026
- Jupyter-style notebook shortcuts; running one cell updates only that cell.

## 1.0.44–1.0.52 — 28 Nov 2026
- **Open in Playground** from lessons; the playground docked beside lessons.
- **Git labs** (10) and **spreadsheet challenges** (10).
- Shareable playground links (migration 0007); better autocomplete; in-app dialogs.

## 1.0.40–1.0.43 — 28 Nov 2026
- Spreadsheet works like Excel / Google Sheets (fill handle, formatting, right-click menu).
- **Git playground:** a real repository driven from a terminal, with a live history diagram and scenarios.
- Dark-mode colour fix.

## 1.0.39 — 28 Nov 2026
- **Spreadsheet playground tab** (105 functions, dynamic arrays).

## 1.0.37–1.0.38 — 28 Nov 2026
- **React playground tab** with a live preview; top bar fits laptop widths.

## 1.0.35–1.0.36 — 27 Nov 2026
- CI fixes for notebook projects and a DSA speed check.

## 1.0.33–1.0.34 — 27 Nov 2026
- **Study planner** (migration 0006); **Python notebook** and **Bash** playground tabs.

## 1.0.28–1.0.32 — 27 Nov 2026
- Maths visuals, **flashcards** (migration 0004), "Show the working" for answers.
- **NumPy & pandas** and **Matplotlib & Seaborn** courses with graded notebooks.
- Code blocks follow the light/dark theme; **Pomodoro focus timer** (migration 0005).

## 1.0.24–1.0.27 — 27 Nov 2026
- **Playground tab** (Python, JavaScript, TypeScript, PostgreSQL); **CodeMirror editor** everywhere.
- **Maths for AI/ML & DSA course** with formulas (KaTeX).

## 1.0.22–1.0.23 — 27 Nov 2026
- **View mode** per course (read everything, take nothing; migration 0003).
- **AI & LLM Engineering course.**

## 1.0.21 — 27 Nov 2026
- **AWS Cloud Fundamentals course.**

## 1.0.20 — 27 Nov 2026
- **SQL & PostgreSQL course** with PostgreSQL running in the browser and a SQL playground.

## 1.0.18–1.0.19 — 26 Nov 2026
- Database migrations at start-up; GitHub Actions CI.
- Daily and weekly goals, goal streaks; optional **timed final exam**.

## 1.0.17 — 26 Nov 2026
- Freshly shuffled questions on every quiz attempt, graded on the server.
- Account self-service: change name or password, reset a forgotten password, export data, delete the account.
- A 30-question **final exam** per course and a printable **certificate**.

## 1.0.0–1.0.16 — before the git history
The first versions built the core of SkillForge: sign-up and login, the dashboard, interactive lessons with scored
quizzes (70% to pass), module tests, auto-graded projects run in a sandbox, XP and levels, and the first eleven
courses: Python, Data Structures & Algorithms, FastAPI, React, TypeScript, Linux & Shell Scripting, Git & CI/CD,
Docker & Kubernetes, Networking & Security, System Design, and Excel & Google Sheets. Docker images and the sharing
kit (`share/`) let others run their own copy.
