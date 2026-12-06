#!/usr/bin/env bash
# shellcheck source-path=SCRIPTDIR  # lets `shellcheck -x` find lib/
# Module 8 — Shell Utility Library (reference solution). Source me.

# The code lives in lib/, by what it does:
#   lib/strings.sh  String helpers
#   lib/files.sh    File helpers
#   lib/process.sh  Process and environment helpers
# a private name, unset below: sourcing this must not change the caller's variables
_lib_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/strings.sh
source "$_lib_dir/lib/strings.sh"
# shellcheck source=lib/files.sh
source "$_lib_dir/lib/files.sh"
# shellcheck source=lib/process.sh
source "$_lib_dir/lib/process.sh"
unset _lib_dir
