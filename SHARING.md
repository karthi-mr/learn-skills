# Sharing SkillForge through Docker Hub

You publish the app as two images in **one private Docker Hub repository**. The other person runs
them with Docker — no source code, no build. Each machine has its **own** database: your accounts and
progress are never uploaded, and theirs stay on their computer.

```text
YOU (Mac, source code)                 DOCKER HUB (private repo)              THEM (any OS + Docker)
./scripts/publish.sh  ──push──▶  <you>/skillforge:backend-1.0.x  ──pull──▶  docker compose up -d
                                 <you>/skillforge:frontend-1.0.x             http://localhost:8080
```

---

## Part 1 — What YOU do

### One-time setup (≈ 30 minutes)

1. **Create a Docker Hub account** at <https://hub.docker.com> (skip if you have one).
2. **Create the private repository**: *Repositories → Create repository* → name `skillforge`,
   visibility **Private** → *Create*. (The free plan allows one private repo — both images share it.)
3. **Create an access token** for publishing: *Account settings → Personal access tokens → Generate*
   → access **Read & Write** → copy it.
4. **Log in from your Mac** (paste the token when asked for the password):

   ```bash
   docker login -u <your-dockerhub-username>
   ```

5. **Make sure Docker has room**: publishing needs ≈ **10 GB free** in Docker Desktop for build
   caches (see *Resource usage* below). Free old cache any time with `docker builder prune`.

### Publish a version

From the project folder:

```bash
cd /Users/karthi/dev/projects/learn-skills
```

```bash
./scripts/publish.sh <your-dockerhub-username>/skillforge
```

- First time only you pass the repository name; afterwards just run `./scripts/publish.sh`.
- It builds for Intel/AMD **and** ARM machines. The first run takes ≈ 10–20 minutes (your Mac emulates
  Intel for one of them); later runs reuse the cache and are faster.
- It uploads ≈ 0.5 GB the first time (both architectures); later versions upload only what changed.
- It refuses to overwrite a version that's already on Docker Hub — every change gets a new version
  (shown at the top right of the app). Preview without doing anything: `./scripts/publish.sh --dry-run`.

**Check:** your `skillforge` repository on Docker Hub shows the tags `backend-1.0.x`,
`frontend-1.0.x`, `backend-latest`, `frontend-latest`.

### Give someone access

1. Ask for their **Docker Hub username** (they create a free account if needed).
2. On Docker Hub open your `skillforge` repo → **Settings → Collaborators** → add their username.
   - If your plan doesn't offer collaborators on the private repo: create a **Read-only** personal access
     token for your account and send it to them privately; they use your username + that token in
     `docker login`. They can only pull, never push — but it's your account, so revoke the token when
     they no longer need it.
3. Make the bundle to send them:

   ```bash
   cd /Users/karthi/dev/projects/learn-skills/share && zip -r ../skillforge-share.zip . && cd ..
   ```

4. Send them `skillforge-share.zip` and tell them your repository name: `<your-dockerhub-username>/skillforge`.

### Security notes for you

- Version **1.0.3** added sandboxing, login rate limits and security headers. People who got the
  `share/` folder before 1.0.3 should get the new one (it adds `APP_BIND` and resource limits) — the
  security fixes inside the images apply even with the old compose file.
- Each publish rebuilds the images with the latest OS security updates; check them any time with
  `docker scout quickview karthi222/skillforge:frontend-latest` (and `backend-latest`).

### Every update after that

1. Changes are made and the version goes up (1.0.2 → 1.0.3 …).
2. Run `./scripts/publish.sh`.
3. Tell them: *"Version 1.0.3 is out — run `docker compose pull` then `docker compose up -d`."*

---

## Part 2 — What THEY do

### Requirements

- **Docker Desktop** (Windows 10/11 or macOS) or **Docker Engine + compose plugin** (Linux)
  — <https://docs.docker.com/get-docker/>. On Windows, Docker Desktop uses WSL 2 (the installer sets it up).
- ≈ **3 GB free disk**, **4 GB RAM** or more in the computer, internet for the first download.
- A Docker Hub account that you added as a collaborator (or your read-only token).

### First run (≈ 10 minutes, mostly downloading)

1. **Install Docker** and start it (wait until Docker Desktop says it's running).
2. **Unzip** `skillforge-share.zip` into a new folder, e.g. `Documents/skillforge`.
3. In that folder, **copy `.env.example` to `.env`** and edit it:
   - `SKILLFORGE_REPO=` the repository name they were given, e.g. `ana/skillforge`
   - `POSTGRES_PASSWORD=` any long random text (keep it — don't change it later)
   - `APP_BIND=` leave `127.0.0.1` (only this computer); `0.0.0.0` also lets other devices on the
     same network open it — only do that on a network you trust
   - `JWT_SECRET=` a different long random text; generate one with
     `docker run --rm alpine sh -c "head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n'"`

   (Windows: hidden files like `.env.example` may be invisible in Explorer — enable *View → Show →
   Hidden items*, or use the terminal: `copy .env.example .env` then `notepad .env`.)
4. **Open a terminal in that folder** (Windows: right-click the folder → *Open in Terminal*;
   macOS: right-click → *New Terminal at Folder*) and log in to Docker Hub:

   ```bash
   docker login
   ```

5. **Start SkillForge:**

   ```bash
   docker compose up -d
   ```

6. Open **<http://localhost:8080>**, click **Create account**, and start learning.
   The version is at the top right.

### Day to day

| Task | Command (in the SkillForge folder) |
|---|---|
| Stop it | `docker compose stop` |
| Start it again | `docker compose up -d` (or start the containers from Docker Desktop) |
| **Update** to the newest version | `docker compose pull` then `docker compose up -d` |
| Use a specific version | set `SKILLFORGE_VERSION=1.0.2` in `.env`, then `docker compose up -d` |
| Free disk after updates | `docker image prune` (removes old versions' images) |
| Remove everything **including all progress** | `docker compose down -v` |

Accounts and progress live in the `skillforge_pgdata` Docker volume, so stopping, restarting and
updating never lose them — only `down -v` (or deleting the volume) does.

### If something goes wrong

| Message | Fix |
|---|---|
| `pull access denied` / `repository does not exist` | run `docker login` with the account that has access; check `SKILLFORGE_REPO` spelling in `.env` |
| `required variable … is missing a value` | `.env` is missing or not in the same folder as `docker-compose.yml` |
| `port is already allocated` | set `APP_PORT=8090` in `.env`, `docker compose up -d`, open <http://localhost:8090> |
| page doesn't load right after starting | wait ~20 s; `docker compose ps` should show all three services running/healthy |
| `no space left on device` | free disk space, or run `docker system prune` |

---

## Resource usage (measured on version 1.0.4)

### Disk

| Item | Download | On disk |
|---|---|---|
| Backend image (app, course content, Python + Linux tools, Node.js + React toolkit) | ≈ 300 MB | ≈ 1.7 GB |
| Frontend image (web pages + nginx) | ≈ 22 MB | ≈ 80 MB |
| Database image (`postgres:16-alpine`) | ≈ 113 MB | ≈ 410 MB |
| **Total for them** | **≈ 0.45 GB** | **≈ 2.2 GB** (Docker Desktop may show up to ~2.5 GB as it also keeps compressed layers) |
| Database data (accounts, progress, submissions) | — | ≈ 50 MB to start, growing by well under 1 MB per learner |
| Each later update | usually tens of MB (only changed layers) | old version stays until `docker image prune` |

On **your** Mac, publishing also keeps a build cache for both architectures: plan for **5–10 GB**
(currently 8.4 GB, most of it reclaimable with `docker builder prune`).

### Memory (RAM)

| Container | Idle | Busy |
|---|---|---|
| Backend (API + grader) | ≈ 85 MB | ≈ 125 MB grading Python/Linux projects; ≈ 280 MB peak grading React projects (Vitest + jsdom, ≈ 5–8 s) |
| Database | ≈ 40 MB | ≈ 50–100 MB |
| Frontend (nginx) | ≈ 10 MB | ≈ 10 MB |
| **Total** | **≈ 125 MB** | **≈ 450 MB** with one person actively using it |

Docker Desktop itself (on Windows/macOS) runs a small Linux VM that reserves more than the containers
use — its default settings (≥ 2 GB) are plenty; a computer with **4 GB RAM** works, **8 GB** is comfortable.
CPU is idle except for the few seconds a quiz or project is being graded.

---

## Privacy recap

| | Shared via Docker Hub? |
|---|---|
| App code and course content (incl. hidden project tests) | ✅ — that's why the repo is private |
| Your database: accounts, passwords, progress, submissions | ❌ never (lives in your local Docker volume) |
| Your `.env` secrets | ❌ |
| Reference solutions and tests | ❌ (excluded from the image) |
