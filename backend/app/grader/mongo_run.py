"""Runs inside the sandbox: a private MongoDB server for one run of a learner's code.

    python -I mongo_run.py <command …>

It starts mongod as the run's own user, listening only on a Unix socket in the run's own folder (loopback ports are
shared by all runs, a private folder isn't), makes it a one-node replica set (transactions and change streams need
one), puts its address into MONGODB_URI, runs the command and stops the server again. The data dies with the run.

This file intentionally imports nothing from the platform package.
"""

from __future__ import annotations

import os
import resource
import shutil
import signal
import subprocess
import sys
import tempfile
import time
from urllib.parse import quote


def start(folder: str) -> tuple[subprocess.Popen, str]:
    data, sock = os.path.join(folder, "data"), os.path.join(folder, "m.sock")
    os.mkdir(data)
    server = subprocess.Popen(
        ["mongod", "--dbpath", data, "--bind_ip", sock, "--unixSocketPrefix", folder, "--replSet", "rs0", "--oplogSize", "64",
         "--wiredTigerCacheSizeGB", "0.25", "--wiredTigerEngineConfigString", "log=(file_max=16MB,prealloc=false)",
         "--setParameter", "diagnosticDataCollectionEnabled=false", "--setParameter", "ttlMonitorSleepSecs=1",
         "--setParameter", "wiredTigerDisableSecureConfigStringHandling=true",
         "--logpath", os.path.join(folder, "log"), "--quiet"],
        stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    uri = f"mongodb://{quote(sock, safe='')}/?directConnection=true"

    from pymongo import MongoClient
    from pymongo.errors import PyMongoError

    deadline, asked = time.monotonic() + 18, False
    while time.monotonic() < deadline and server.poll() is None:
        try:
            with MongoClient(uri, serverSelectionTimeoutMS=300) as client:
                while time.monotonic() < deadline:
                    if not asked:
                        client.admin.command("replSetInitiate", {"_id": "rs0", "members": [{"_id": 0, "host": sock}]})
                        asked = True
                    if client.admin.command("hello").get("isWritablePrimary"):
                        return server, uri
                    time.sleep(0.02)
        except PyMongoError:
            time.sleep(0.02)
    if server.poll() == -signal.SIGILL:
        raise SystemExit("MongoDB can't run on this computer: its processor has no AVX instructions, which MongoDB needs.")
    if server.poll() is not None:
        raise SystemExit(f"The MongoDB server stopped while it was starting (exit code {server.returncode}).")
    server.kill()
    raise SystemExit("The MongoDB server didn't start in time. Try again in a moment.")


def main() -> int:
    folder = tempfile.mkdtemp(prefix="mg")          # TMPDIR is the run's own folder
    # mongod may reserve up to the hard memory limit; the learner's code gets the soft one, and can't raise it again
    soft, hard = resource.getrlimit(resource.RLIMIT_DATA)
    resource.setrlimit(resource.RLIMIT_DATA, (hard, hard))
    server, uri = start(folder)
    resource.setrlimit(resource.RLIMIT_DATA, (soft, soft))
    try:
        child = subprocess.Popen(sys.argv[1:], env={**os.environ, "MONGODB_URI": uri},
                                 close_fds=False)                         # the grader hands over an open socket
        signal.signal(signal.SIGTERM, lambda *_: child.kill())           # `timeout` stops the run
        code = child.wait()
        return 128 - code if code < 0 else code
    finally:
        server.kill()
        server.wait()
        shutil.rmtree(folder, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
