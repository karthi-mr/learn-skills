# SkillForge — how to run it

You only need **Docker Desktop** (Windows/macOS) or Docker Engine with the compose plugin (Linux),
and access to the private Docker Hub repository (the owner adds you as a collaborator).

## What it needs

| | |
|---|---|
| Download (first time) | ≈ 0.4 GB |
| Disk space | ≈ 2 GB for the app + a few MB for your progress |
| Memory | ≈ 125 MB idle, ≈ 300 MB while you use it — any computer with 4 GB RAM works (8 GB comfortable) |
| Updates | usually tens of MB each; `docker image prune` removes old versions |
| Docker | Docker Desktop on Windows 10/11 (uses WSL 2) or macOS; Docker Engine + compose on Linux |

Your accounts and progress stay on **your** computer — nothing is sent back to the owner.

## First time

1. Put `docker-compose.yml` and `.env.example` from this folder into an empty folder, e.g. `skillforge`.
2. In that folder, copy `.env.example` to `.env` and edit it (on Windows, hidden files may not show in
   Explorer — use *View → Show → Hidden items*, or in a terminal `copy .env.example .env` then `notepad .env`):
   - `SKILLFORGE_REPO` — the repository name you were given (e.g. `ana/skillforge`)
   - `POSTGRES_PASSWORD` and `JWT_SECRET` — two different long random strings
     (the command to generate one is in the file)
3. Open a terminal in that folder (Windows: right-click the folder → *Open in Terminal*; macOS:
   right-click → *New Terminal at Folder*) and sign in to Docker Hub with **your** account:

   ```bash
   docker login
   ```

4. Start everything (the first start downloads ≈ 0.4 GB, later starts are instant):

   ```bash
   docker compose up -d
   ```

5. Open <http://localhost:8080>, click **Create account**, and start learning.
   The version is shown at the top right of every page.

## Updating to a new version

When you're told a new version is out:

```bash
docker compose pull
```

```bash
docker compose up -d
```

Your account and progress are kept — they live in the `pgdata` Docker volume, not in the images.

## Everyday commands

| Task | Command |
|---|---|
| Stop the app | `docker compose stop` |
| Start it again | `docker compose up -d` |
| See status | `docker compose ps` |
| See logs | `docker compose logs -f backend` |
| Go back to a specific version | set `SKILLFORGE_VERSION=1.0.1` in `.env`, then `docker compose up -d` |
| Remove the app **and all progress** | `docker compose down -v` (careful: `-v` deletes the database) |

## Troubleshooting

- **`pull access denied` / `repository does not exist`** — run `docker login` with the account that
  was given access, and check `SKILLFORGE_REPO` in `.env` (it's case-sensitive).
- **`port is already allocated`** — something else uses 8080: set `APP_PORT=8090` in `.env`, run
  `docker compose up -d` again and open <http://localhost:8090>.
- **`Set POSTGRES_PASSWORD in .env`** — the `.env` file is missing or not in the same folder as
  `docker-compose.yml`.
- **Page doesn't load right after starting** — the backend needs ~20 seconds on first start;
  check `docker compose ps` until all three services show `healthy`/`running`.
