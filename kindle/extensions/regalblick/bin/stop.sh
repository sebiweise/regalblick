#!/bin/sh
# Beendet Regalblick und startet die normale Kindle-Oberfläche wieder.
# Hinweis: Läuft Regalblick, ist die Kindle-Oberfläche (und KUAL) nicht erreichbar. Dann den Kindle neu starten
# (Power-Taste ca. 40 Sekunden halten) – Regalblick startet nicht automatisch.
PIDFILE="/tmp/regalblick.pid"
[ -f "$PIDFILE" ] && kill "$(cat "$PIDFILE")" 2>/dev/null
rm -f "$PIDFILE"
lipc-set-prop com.lab126.powerd preventScreenSaver 0 2>/dev/null
start lab126_gui 2>/dev/null || /etc/init.d/framework start 2>/dev/null
