#!/bin/sh
# Run the backend test suite inside the running backend container (`docker compose up -d` first), where the graders,
# the sandbox and every course tool are installed. Tests run in parallel (pytest-xdist); pass pytest options after
# the script name, e.g. `scripts/test-backend.sh -k fastapi` or `scripts/test-backend.sh -n 0` (one at a time).
# The tests run against this checkout (app, content, migrations, tests and reference solutions are copied to a
# private folder in the container, removed afterwards), not the code baked into the image.
set -eu
cd "$(dirname "$0")/.."
container="$(docker compose ps -q backend)"
[ -n "$container" ] || { echo "The backend container isn't running — start it with: docker compose up -d" >&2; exit 1; }
docker compose exec -T backend sh -c 'rm -rf /tmp/verify && mkdir -m 700 /tmp/verify'
for part in app tests reference_solutions content migrations alembic.ini pyproject.toml ruff.toml; do
  docker cp "backend/$part" "$container:/tmp/verify/$part" >/dev/null
done
status=0
docker compose exec -T backend sh -c 'cd /tmp/verify && ruff check --no-cache .' || status=$?
docker compose exec -T -e REFERENCE_SOLUTIONS=/tmp/verify/reference_solutions -e PYTHONPATH=/tmp/verify backend \
  sh -c 'cd /tmp/verify && python -m pytest -q -p no:cacheprovider "$@"' sh "$@" || status=$?
docker compose exec -T backend rm -rf /tmp/verify /tmp/pytest-of-root
exit "$status"
