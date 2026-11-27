# Sharing SkillForge with other people

Other people run SkillForge on **their own computer** with Docker. They download two ready-made images
from Docker Hub — no source code, no build, no programming knowledge. Every computer has its **own** database:
your accounts and progress are never shared, and theirs stay on their machine.

```text
YOU (Mac, source code)               DOCKER HUB  karthi222/skillforge         THEM (Windows / macOS / Linux + Docker)
./scripts/publish.sh  ──push──▶  backend-1.0.x  frontend-1.0.x   ──pull──▶  docker compose up -d
                                 backend-latest frontend-latest              → http://localhost:8080
```

---

## Part 1 — what YOU do

### ⚠️ Before sharing: publish the current version

Docker Hub currently has version **1.0.4** as `latest`; everything since then (new courses, accounts, exams and
certificates, View mode, …) only exists on your Mac. Publish it once:

```bash
cd /Users/karthi/dev/projects/learn-skills
```

```bash
./scripts/publish.sh
```

- Builds for Intel/AMD **and** ARM computers and pushes `backend-<version>`, `frontend-<version>` and moves the
  `*-latest` tags. Takes ≈ 15–25 minutes the first time (builds are cached afterwards).
- Needs Docker Desktop running, ≈ 10 GB free in Docker, and `docker login -u karthi222` done once with a Docker Hub
  access token (Read & Write).
- It refuses to overwrite a version that's already published — every change gets a new version number.
- Preview without doing anything: `./scripts/publish.sh --dry-run`.

**Check:** <https://hub.docker.com/r/karthi222/skillforge/tags> shows `backend-1.0.23` / `frontend-1.0.23`
(or newer) and `*-latest` with today's date.

### Decide: public or private images?

Your Docker Hub repository `karthi222/skillforge` is currently **public**.

| | Public (current) | Private |
|---|---|---|
| What they need | nothing — just Docker | a Docker Hub account you add as a collaborator (or a read-only token from you), then `docker login` |
| Who can download it | anyone who knows the name | only people you allow |
| What's visible inside the image | the app, all course content **and the hidden project-grading tests** (reference solutions are **not** included) | same, but only to allowed people |

Public is the simplest for sharing. If you'd rather keep the course content and grading tests private, switch it
on Docker Hub (*Repository → Settings → Visibility → Private*) and tell people to run `docker login` before
`docker compose up -d`.

### Send them the kit

The kit is the `share/` folder: `README.md` (their instructions), `docker-compose.yml` and `.env.example`
(already set to `karthi222/skillforge`). Make the zip:

```bash
cd /Users/karthi/dev/projects/learn-skills/share && rm -f ../skillforge-share.zip && zip -r -X ../skillforge-share.zip README.md docker-compose.yml .env.example && cd ..
```

Send them **`skillforge-share.zip`** (email, chat, USB…) and tell them: *"Unzip it and follow README.md."*
It contains no secrets — each person creates their own passwords in their `.env`.

### When you release a new version

1. Changes are made and the version goes up (shown top right in the app).
2. Run `./scripts/publish.sh`.
3. Tell people: *"Version 1.0.x is out — in your SkillForge folder run `docker compose pull` then
   `docker compose up -d`."* Their accounts and progress are kept; database changes apply automatically on start.

> People still on **1.0.4** can update the same way. This was tested: their database is upgraded automatically and
> their accounts keep working. Everyone is signed out once after that update (login tokens changed format in
> 1.0.17) — they just log in again.

### Alternative: share the source code (for developers)

Your GitHub repository is **private**. To give a developer the source, add them on GitHub (*Settings → Collaborators*).
They then run:

```bash
git clone git@github.com:karthi-mr/learn-skills.git
```

```bash
cd learn-skills && cp .env.example .env
```

Then edit `.env` (set `POSTGRES_PASSWORD` and `JWT_SECRET`) and build and start everything locally (≈ 15–20 minutes
the first time, ≈ 10 GB disk for the build):

```bash
docker compose up -d --build
```

The source includes the reference solutions to every project — only share it with people who should see them.

---

## Part 2 — what THEY do (summary of `share/README.md`)

1. Install **Docker Desktop** (Windows 10/11, macOS) or Docker Engine + compose (Linux) and start it.
2. Unzip `skillforge-share.zip` into a permanent folder.
3. Copy `.env.example` to `.env` and set two long random secrets (`POSTGRES_PASSWORD`, `JWT_SECRET`) — the README
   shows a one-line command to generate them.
4. In a terminal in that folder: `docker compose up -d`
5. Open <http://localhost:8080> → **Create account**.

| They want to… | Command |
|---|---|
| stop / start | `docker compose stop` / `docker compose up -d` |
| update | `docker compose pull` then `docker compose up -d` |
| reset a forgotten password | *Forgot password?* on the login page, then `docker compose logs backend \| grep reset-password` |
| remove everything including progress | `docker compose down -v` |

---

## What it needs (measured on version 1.0.23)

| | Amount |
|---|---|
| Download on first start | ≈ 0.5 GB (backend ≈ 370 MB, database ≈ 115 MB, frontend ≈ 16 MB) |
| Disk | ≈ 2.4 GB (backend ≈ 1.9 GB, database ≈ 0.4 GB, frontend ≈ 60 MB) + a few MB of data per learner |
| Memory | ≈ 200 MB idle (backend ≈ 125 MB, database ≈ 60 MB, frontend ≈ 10 MB); up to ≈ 500 MB while grading a project |
| Computer | 4 GB RAM works, 8 GB comfortable; Windows 10/11 (WSL 2), macOS (Intel or Apple silicon) or Linux (x86-64 or ARM64) |
| Each update | usually tens of MB (only changed layers); `docker image prune` removes old versions |

The SQL lessons and SQL Playground run a real PostgreSQL inside the **browser** (≈ 5 MB, downloaded the first time
a SQL block runs) — nothing extra to install.

On **your** Mac, publishing keeps a build cache for both architectures: plan for 5–10 GB
(`docker builder prune` frees it).

---

## Privacy and security recap

| | Shared? |
|---|---|
| App code and course content (incl. hidden project tests) | ✅ inside the images (public while the repo is public) |
| Your database: accounts, passwords, progress, notes | ❌ never — it lives in your local Docker volume |
| Your `.env` secrets | ❌ |
| Reference solutions and the test suite | ❌ excluded from the images (only in the private GitHub repo) |

- Each person's install is reachable only from their own computer unless they set `APP_BIND=0.0.0.0`.
- Learner code runs in a sandbox inside the backend container (separate user, no capabilities, process and file
  limits); login and password-reset requests are rate-limited.
- Each publish rebuilds the images with the latest OS security updates — publish regularly; check with
  `docker scout quickview karthi222/skillforge:backend-latest`.
