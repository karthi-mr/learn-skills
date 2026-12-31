# The MongoDB course and playground run real MongoDB: every run starts a private server for a moment (grader/mongo_run.py)
FROM mongo:8 AS mongo

# Node.js runs the JavaScript, TypeScript and React courses. Debian's own package is Node 20, which no longer gets security
# fixes, so the long-term version comes from the official image (same Debian release as python:3.13-slim).
FROM node:26-slim AS node

FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    SANDBOX_UID=2000 \
    SANDBOX_GID=2000 \
    SANDBOX_UID_POOL=999 \
    REACT_KIT=/opt/react-kit

WORKDIR /code

# Security updates for the base image + Linux tooling used by the Linux & Shell course
# (lesson runner + script grading). scripts/publish.sh passes today's date as SECURITY_UPDATES, so a published
# image always gets the latest fixes instead of a cached layer from an older build.
ARG SECURITY_UPDATES=
RUN echo "security updates: ${SECURITY_UPDATES:-cached}" && apt-get update \
 && apt-get upgrade -y \
 && apt-get install -y --no-install-recommends tini iptables git libatomic1 libstdc++6 procps shellcheck bc jq file tree zip unzip less psmisc iproute2 gawk curl rsync openssh-client bsdextrautils bzip2 xz-utils zstd shfmt \
 && rm -rf /var/lib/apt/lists/*

COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm && ln -s ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx \
 && node -v && npm -v

# requirements.lock: the exact versions (scripts/lock-backend.sh makes it from requirements.txt), so every build is the same
COPY requirements.txt requirements.lock ./
RUN pip install --upgrade pip setuptools wheel && pip install -r requirements.lock

# Pre-build matplotlib's font cache once (read-only); notebook runs copy it so plotting starts instantly.
RUN MPLCONFIGDIR=/opt/mplconfig MPLBACKEND=Agg python -c "import matplotlib.pyplot as plt, seaborn; plt.figure(); print('matplotlib ok')" \
 && chmod -R a+rX /opt/mplconfig

COPY --from=mongo --chown=root:root --chmod=0755 /usr/bin/mongod /usr/bin/mongosh /usr/local/bin/
COPY --from=mongo /usr/share/doc/mongodb-org-server /usr/share/doc/mongodb-org-server
COPY --from=mongo /usr/share/doc/mongodb-mongosh /usr/share/doc/mongodb-mongosh
RUN ! ldd /usr/local/bin/mongod | grep "not found"

# React toolkit: compiles lesson snippets (esbuild) and grades React projects (Vitest + Testing Library).
# Owned by root, so it's read-only for the server and the sandbox user.
COPY react-kit/package.json /opt/react-kit/package.json
RUN cd /opt/react-kit \
 && npm install --no-audit --no-fund \
 && npm cache clean --force \
 && node --input-type=module -e "await import('react'); await import('esbuild'); console.log('react-kit ok, node', process.version)"

# Two unprivileged users:
#   skillforge (1000) — runs the API server
#   sandbox    (2000) — the start-up probes; each learner run uses its own uid from 2001–2999 (no passwd entry
#                       needed). None can read the server's environment (secrets), read or write the app, or signal
#                       the server — or each other's runs
RUN groupadd --gid 1000 skillforge && useradd --create-home --uid 1000 --gid 1000 skillforge \
 && groupadd --gid 2000 sandbox && useradd --create-home --uid 2000 --gid 2000 --shell /bin/bash sandbox \
 && for i in $(seq 2001 $((2000 + SANDBOX_UID_POOL))); do \
      echo "run$i:x:$i:$i:SkillForge run:/nonexistent:/bin/bash" >> /etc/passwd; echo "run$i:x:$i:" >> /etc/group; \
    done
# ↑ the per-run users need names: tools such as ssh-keygen refuse a uid without one

# Application files stay owned by root and writable by no one. /code itself is closed to everyone but root and the
# skillforge group, so learner code (the sandbox users) can't read the app, the course content — hidden tests and
# quiz answers — or the content folder mounted over it.
COPY app ./app
COPY migrations ./migrations
COPY alembic.ini ./
COPY content ./content
COPY RELEASE_NOTES.md ./
RUN chown root:skillforge /code && chmod 0750 /code

EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health')" || exit 1

# tini is PID 1: it reaps orphaned processes (e.g. background jobs killed by the grader's timeout).
# sandbox-firewall.sh (as root, needs NET_ADMIN) cuts learner code off from the network, then runs the command.
COPY sandbox-firewall.sh /usr/local/bin/sandbox-firewall
ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/sandbox-firewall"]

# Start as root only long enough for setpriv to switch to `skillforge`, keeping a single privilege —
# switching to the sandbox user (CAP_SETUID/CAP_SETGID) — and blocking privilege gain via
# setuid binaries (no_new_privs). The grader drops even those before running learner code.
CMD ["setpriv", "--reuid=skillforge", "--regid=skillforge", "--init-groups", \
     "--inh-caps=-all,+setuid,+setgid", "--ambient-caps=-all,+setuid,+setgid", \
     "--bounding-set=-all,+setuid,+setgid", "--no-new-privs", "--", \
     "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--forwarded-allow-ips", "*"]
