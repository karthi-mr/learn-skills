#!/usr/bin/env bash
# Copy every .log file into a dated backup folder.
set -euo pipefail
dest="backup/$(date +%F)"
mkdir -p "$dest"
cp logs/*.log "$dest"/
count=$(ls "$dest" | wc -l | tr -d " ")
echo "Backed up $count files to $dest"
