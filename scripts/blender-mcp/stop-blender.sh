#!/usr/bin/env bash
# Stop the Blender started by start-blender.sh. Leaves Xvfb running so the next
# start is faster; it exits on its own when the display is no longer needed.
set -euo pipefail

pids=$(ps -eo pid=,args= | awk '$2=="/opt/blender/blender"{print $1}')
if [ -z "$pids" ]; then
  echo "Blender is not running"
  exit 0
fi

for pid in $pids; do
  kill -TERM "$pid"
done
echo "Stopped Blender ($pids)"
