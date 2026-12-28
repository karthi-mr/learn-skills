# SkillForge — how to run it

SkillForge is an interactive learning platform: 27 courses on programming (Python, JavaScript,
TypeScript), web development (HTML & CSS, React, FastAPI, Flask, Django), databases (PostgreSQL, MongoDB, Redis), data and
AI (pandas, statistics, machine learning, LLMs), cloud and DevOps, and interviews — with quizzes, auto-graded projects, module tests, final exams and certificates.

It runs entirely on **your own computer** with Docker. Your account and progress stay on your machine; nothing is
sent to the person who shared it with you.

## What you need

| | |
|---|---|
| Software | **Docker Desktop** (Windows 10/11 or macOS) or Docker Engine + the compose plugin (Linux) — <https://docs.docker.com/get-docker/> |
| Download (first start) | ≈ 1.1 GB |
| Disk space | ≈ 3.5 GB |
| Memory | ≈ 0.6 GB in normal use, at most 2 GB for running code — 4 GB RAM works, 8 GB is comfortable |
| Processor | any 64-bit Intel, AMD or ARM. The MongoDB course and playground need AVX on Intel and AMD (nearly all since 2013) |
| Browser | any current Chrome, Edge, Firefox or Safari |
| Docker Hub account | **needed** — the images are in a private Docker Hub repository; ask the person who sent you SkillForge to give your Docker Hub account access |

## First start (about 10 minutes, mostly downloading)

1. **Install Docker Desktop** and start it. Wait until it says *Docker Desktop is running*.
   (Windows: the installer sets up WSL 2 — accept and restart if asked.)
2. **Unzip** this folder somewhere permanent, e.g. `Documents/skillforge`.
3. **Create your settings file** in that folder:
   - copy `.env.example` to `.env`
   - open `.env` in a text editor and replace the two placeholder secrets (`POSTGRES_PASSWORD`, `JWT_SECRET`)
     with long random text. To generate one, run this in a terminal (works on every OS with Docker):

     ```bash
     docker run --rm alpine sh -c "head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n'"
     ```

     Run it twice — use one result for each secret. **Keep `.env` safe and don't change `POSTGRES_PASSWORD` later**
     (the database is created with it).

   Windows tip: files starting with a dot can be hidden in Explorer — use *View → Show → Hidden items*, or in a
   terminal: `copy .env.example .env` then `notepad .env`.
4. **Open a terminal in that folder** (Windows: right-click the folder → *Open in Terminal*; macOS: right-click →
   *New Terminal at Folder*; Linux: `cd` into it). Sign in to Docker Hub once with the account that was given access
   (Docker Desktop: you can also sign in from its window), then start SkillForge:

   ```bash
   docker login
   ```

   ```bash
   docker compose up -d
   ```

   If it says *pull access denied* or *repository does not exist*, the account you signed in with hasn't been given
   access yet.

5. Open **<http://localhost:8080>**, click **Create account**, and start learning. The version is shown at the
   bottom of every page; click it to see what's new.

## Everyday use

| Task | Command (run in the SkillForge folder) |
|---|---|
| Stop it | `docker compose stop` |
| Start it again | `docker compose up -d` (or press ▶ on the containers in Docker Desktop) |
| Check it's running | `docker compose ps` — all four services should be `running` (`db` also `healthy`) |
| **Update** when told a new version is out (from v1.0.136 a banner in the app tells you) | `docker compose pull` then `docker compose up -d` |
| Free disk space after updates | `docker image prune` |
| Remove the app **and all progress** | `docker compose down -v` (⚠️ `-v` deletes the database; the `backups` folder stays) |

Your accounts and progress live in a Docker volume, so stopping, restarting, rebooting and updating never lose
them — only `docker compose down -v` does.

All courses are free unless an admin on your copy turns on **Paid courses**. To begin one course again, open it and click
**Start over**. To share your certificates and projects on one page, turn on **Account → Profile → Public profile**. On your own
computer only you can open that link; others need a copy of SkillForge they can reach.

**After a big update**, ask for the newest `docker-compose.yml` too and replace yours (keep your `.env`): new settings only work
with it.

## Backups

A copy of the database is saved every night (03:00 UTC, and once when you start it) into the `backups` folder next
to `docker-compose.yml`; the last 7 days are kept. Copy that folder somewhere safe now and then — it holds account
emails and password hashes, so keep it private. To change the time or how many days are kept, set `BACKUP_HOUR` and
`BACKUP_KEEP_DAYS` in `.env`.

To go back to a backup (⚠️ this replaces all accounts and progress with the backup's), the easy way is
**Admin → Status → Restore a backup**: pick one and type `RESTORE`. The current database is saved first as a
"before restore" backup, so you can undo it the same way. (This needs the `docker-compose.yml` from v1.0.165 or later.)

Or by hand, in the SkillForge folder:

```bash
docker compose stop backend
```

```bash
docker compose cp backups/skillforge-20261207-0300.dump db:/tmp/restore.dump
```

```bash
docker compose exec db pg_restore --clean --if-exists --no-owner -U skillforge -d skillforge /tmp/restore.dump
```

```bash
docker compose start backend
```

## Forgot your password?

On the login page click **Forgot password?** and enter your email. This copy of SkillForge doesn't send email, so the
reset link is written to the app's log instead. Get it with:

```bash
docker compose logs backend | grep reset-password
```

Open the last link shown (it works once, for 30 minutes) and choose a new password.

## Troubleshooting

| You see | Fix |
|---|---|
| `required variable … is missing a value` / `Set POSTGRES_PASSWORD in .env` | `.env` is missing, still named `.env.example`, or not in the same folder as `docker-compose.yml` |
| `port is already allocated` | another program uses port 8080: set `APP_PORT=8090` in `.env`, run `docker compose up -d`, open <http://localhost:8090> |
| `Cannot connect to the Docker daemon` | Docker Desktop isn't running — start it and wait until it's ready |
| The page doesn't load right after starting | the first start takes ~30 seconds; check `docker compose ps` until everything is `healthy` |
| `no space left on device` | free disk space, or run `docker system prune` |
| Everyone got logged out after an update | expected only if `JWT_SECRET` changed — keep the same `.env` |

## Using it from other devices (optional)

By default only this computer can open SkillForge. To use it from a phone or another computer **on the same
trusted network**, set `APP_BIND=0.0.0.0` in `.env`, run `docker compose up -d`, and open
`http://<this-computer's-IP>:8080`. Don't do this on public Wi-Fi.
