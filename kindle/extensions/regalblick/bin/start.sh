#!/bin/sh
EXT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
PIDFILE="/tmp/regalblick.pid"

if [ -f "$PIDFILE" ] && kill -0 "$(cat "$PIDFILE")" 2>/dev/null; then
  eips 1 1 "Regalblick laeuft bereits"
  exit 0
fi

eips 1 1 "Regalblick startet ..."
nohup sh "$EXT_DIR/bin/regalblick.sh" > /dev/null 2>&1 &
echo $! > "$PIDFILE"
