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

Other people only get what's on Docker Hub. After a new version, publish it:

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

**Check:** <https://hub.docker.com/r/karthi222/skillforge/tags> (signed in) shows
`backend-<version>` / `frontend-<version>` and `*-latest` with today's date.

### Decide: public or private images?

Your Docker Hub repository `karthi222/skillforge` is currently **private**.

| | Public | Private (current) |
|---|---|---|
| What they need | nothing — just Docker | a Docker Hub account you add as a collaborator (or a read-only token from you), then `docker login` |
| Who can download it | anyone who knows the name | only people you allow |
| What's visible inside the image | the app, all course content **and the hidden project-grading tests** (reference solutions are **not** included) | same, but only to allowed people |

While it's private, add each person on Docker Hub (*Repository → Collaborators*); they run `docker login` before
`docker compose up -d`. You can change it under *Repository → Settings → Visibility*.

### Send them the kit

The kit is the `share/` folder: `README.md` (their instructions), `docker-compose.yml` and `.env.example`
(already set to `karthi222/skillforge`). Make the zip:

```bash
cd /Users/karthi/dev/projects/learn-skills/share && rm -f ../skillforge-share.zip && zip -r -X ../skillforge-share.zip README.md docker-compose.yml .env.example && cd ..
```

Send them **`skillforge-share.zip`** (email, chat, USB…) and tell them: *"Unzip it and follow README.md."*
It contains no secrets — each person creates their own passwords in their `.env`.

### When you release a new version

1. Changes are made and the version goes up (shown in the app's footer).
2. Run `./scripts/publish.sh`.
3. Tell people: *"Version 1.0.x is out — in your SkillForge folder run `docker compose pull` then
   `docker compose up -d`."* Their accounts and progress are kept; database changes apply automatically on start.

> People still on **1.0.4** can update the same way. This was tested: their database is upgraded automatically and
> their accounts keep working. Everyone is signed out once after that update (login tokens changed format in
> 1.0.17) — they just log in again.

### Alternative: share the source code (for developers)

Your GitHub repository is currently **public**: anyone can read the source, including the hidden tests and the reference
solutions. To limit it, make it private on GitHub (*Settings → General → Danger Zone*) and add developers under
*Settings → Collaborators*. They then run:

```bash
git clone https://github.com/karthi-mr/learn-skills.git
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
4. In a terminal in that folder: `docker login`, then `docker compose up -d`
5. Open <http://localhost:8080> → **Create account**.

| They want to… | Command |
|---|---|
| stop / start | `docker compose stop` / `docker compose up -d` |
| update | `docker compose pull` then `docker compose up -d` |
| reset a forgotten password | *Forgot password?* on the login page, then `docker compose logs backend \| grep reset-password` |
| remove everything including progress | `docker compose down -v` |

---

## What it needs (measured on version 1.0.178)

| | Amount |
|---|---|
| Download on first start | ≈ 1.1 GB (backend ≈ 0.9 GB, database ≈ 115 MB, frontend ≈ 41 MB) |
| Disk | ≈ 3.3 GB (backend ≈ 2.7 GB, database ≈ 0.4 GB, frontend ≈ 100 MB) + a few MB of data per learner |
| Memory | ≈ 0.6 GB in use (backend ≈ 550 MB, database ≈ 50 MB, frontend ≈ 10 MB); the backend is capped at 2 GB |
| Computer | 4 GB RAM works, 8 GB comfortable; Windows 10/11 (WSL 2), macOS (Intel or Apple silicon) or Linux (x86-64 or ARM64); the MongoDB parts need AVX on Intel and AMD |
| Each update | usually tens of MB (only changed layers); `docker image prune` removes old versions |

The SQL lessons and SQL Playground run a real PostgreSQL inside the **browser** (≈ 5 MB, downloaded the first time
a SQL block runs) — nothing extra to install.

On **your** Mac, publishing keeps a build cache for both architectures: plan for 5–10 GB
(`docker builder prune` frees it).

---

## Privacy and security recap

| | Shared? |
|---|---|
| App code and course content (incl. hidden project tests) | ✅ inside the images, for people with Docker Hub access; also in the GitHub repository, which is public |
| Your database: accounts, passwords, progress, notes | ❌ never — it lives in your local Docker volume |
| Your `.env` secrets | ❌ |
| Reference solutions and the test suite | ⚠️ not in the images, but readable in the GitHub repository while it's public |

- Each person's install is reachable only from their own computer unless they set `APP_BIND=0.0.0.0`.
- Learner code runs in a sandbox inside the backend container (separate user, no capabilities, process and file
  limits); login and password-reset requests are rate-limited.
- Each publish rebuilds the images with the latest OS security updates — publish regularly; check with
  `docker scout quickview karthi222/skillforge:backend-latest`.
