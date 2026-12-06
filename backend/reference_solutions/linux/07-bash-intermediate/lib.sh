#!/usr/bin/env bash
# shellcheck source-path=SCRIPTDIR  # lets `shellcheck -x` find lib/
# Module 8 — Shell Utility Library (reference solution). Source me.

# The code lives in lib/, by what it does:
#   lib/strings.sh  String helpers
#   lib/files.sh    File helpers
#   lib/process.sh  Process and environment helpers
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/strings.sh
source "$here/lib/strings.sh"
# shellcheck source=lib/files.sh
source "$here/lib/files.sh"
# shellcheck source=lib/process.sh
source "$here/lib/process.sh"
