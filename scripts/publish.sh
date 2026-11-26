#!/usr/bin/env bash
# Build and push SkillForge images to ONE (private) Docker Hub repository.
#
#   ./scripts/publish.sh <dockerhub-user>/<repo>   first time (the repo name is remembered)
#   ./scripts/publish.sh                           afterwards
#
# Tags pushed (both images share one repo, so the free plan's single private repo is enough):
#   <repo>:backend-<version>   <repo>:backend-latest
#   <repo>:frontend-<version>  <repo>:frontend-latest
# The version comes from frontend/package.json and must match backend/app/main.py.
#
# Options:
#   --force      re-push a version that already exists on Docker Hub
#   --no-latest  don't move the *-latest tags (e.g. when re-publishing an old version)
#   --local      build for this machine only and load into local Docker (no push) — for testing
#   --dry-run    print the commands without running them
#   PLATFORMS=linux/amd64 ./scripts/publish.sh   override target platforms
set -euo pipefail

cd "$(dirname "$0")/.."
readonly REPO_FILE=".dockerhub-repo"
PLATFORMS="${PLATFORMS:-linux/amd64,linux/arm64}"

force=0 latest=1 local_only=0 dry_run=0 repo=""
for arg in "$@"; do
  case "$arg" in
    --force) force=1 ;;
    --no-latest) latest=0 ;;
    --local) local_only=1 ;;
    --dry-run) dry_run=1 ;;
    -h|--help) sed -n '2,19p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    -*) echo "unknown option: $arg" >&2; exit 2 ;;
    *) repo="$arg" ;;
  esac
done

die() { echo "✗ $*" >&2; exit 1; }
run() {
  echo "+ $*"
  ((dry_run)) || "$@"
}

# ---- repository ---------------------------------------------------------------------------
if [[ -z $repo && -f $REPO_FILE ]]; then
  repo="$(tr -d '[:space:]' < "$REPO_FILE")"
fi
[[ -n $repo ]] || die "tell me the repository once: ./scripts/publish.sh <dockerhub-user>/skillforge"
[[ $repo =~ ^[a-z0-9]+([._-][a-z0-9]+)*/[a-z0-9]+([._-][a-z0-9]+)*$ ]] \
  || die "'$repo' is not a valid Docker Hub repository name (lowercase user/repo)"
((dry_run)) || echo "$repo" > "$REPO_FILE"

# ---- version ------------------------------------------------------------------------------
version="$(sed -nE 's/^[[:space:]]*"version":[[:space:]]*"([^"]+)".*/\1/p' frontend/package.json | head -n 1)"
backend_version="$(sed -nE 's/^[[:space:]]*version="([^"]+)".*/\1/p' backend/app/main.py | head -n 1)"
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "could not read a version from frontend/package.json"
[[ $version == "$backend_version" ]] \
  || die "version mismatch: frontend/package.json=$version but backend/app/main.py=$backend_version"

# ---- checks -------------------------------------------------------------------------------
docker info > /dev/null 2>&1 || die "Docker isn't running — start Docker Desktop first"

if ((!local_only && !force && !dry_run)); then
  if docker buildx imagetools inspect "$repo:backend-$version" > /dev/null 2>&1; then
    die "$repo:backend-$version is already on Docker Hub — bump the version first (or use --force)"
  fi
fi

# ---- build & push -------------------------------------------------------------------------
if ((local_only)); then target="this machine only"; else target="$PLATFORMS"; fi
echo "Publishing SkillForge $version → $repo  (platforms: $target)"
for part in backend frontend; do
  tags=(-t "$repo:$part-$version")
  ((latest)) && tags+=(-t "$repo:$part-latest")
  if ((local_only)); then
    run docker buildx build "${tags[@]}" --load "$part"
  else
    run docker buildx build --platform "$PLATFORMS" "${tags[@]}" \
      --label "org.opencontainers.image.version=$version" --push "$part"
  fi
done

if ((dry_run)); then
  echo "(dry run — nothing was built or pushed)"
elif ((local_only)); then
  echo "✓ Built $repo:{backend,frontend}-$version locally (nothing pushed)."
else
  echo
  if ((latest)); then extra=" (and moved the *-latest tags)"; else extra=""; fi
  echo "✓ Published $repo:backend-$version and $repo:frontend-$version$extra"
  echo "  Tell your users:  docker compose pull && docker compose up -d"
fi
