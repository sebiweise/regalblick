#!/bin/sh
# Regalblick – Hauptschleife auf dem Kindle.
# Holt regelmäßig /kindle.png vom Server und zeigt es mit eips an.

EXT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
# shellcheck source=/dev/null
. "$EXT_DIR/config.sh"

IMG="/tmp/regalblick.png"
TMP="/tmp/regalblick.new.png"
LOG="$EXT_DIR/regalblick.log"
draws=0
last_sum=""

log() {
  echo "$(date '+%Y-%m-%d %H:%M:%S') $*" >> "$LOG"
  # Log klein halten
  if [ "$(wc -c < "$LOG" 2>/dev/null || echo 0)" -gt 200000 ]; then
    tail -n 500 "$LOG" > "$LOG.tmp" && mv "$LOG.tmp" "$LOG"
  fi
}

battery_level() {
  lipc-get-prop com.lab126.powerd battLevel 2>/dev/null || gasgauge-info -c 2>/dev/null | tr -dc '0-9'
}

# Displaygröße als Query-Teil, z. B. "&w=1236&h=1648". Leer, wenn unbekannt.
screen_query() {
  w="$WIDTH"
  h="$HEIGHT"
  if [ -z "$w" ] || [ -z "$h" ]; then
    # eips -i listet u. a. "xres: 1236 ... yres: 1648"; das Format unterscheidet sich je nach Firmware
    info="$(eips -i 2>/dev/null)"
    w="$(echo "$info" | grep -o 'xres: *[0-9]*' | head -n 1 | tr -dc '0-9')"
    h="$(echo "$info" | grep -o 'yres: *[0-9]*' | head -n 1 | tr -dc '0-9')"
    # Kindles stehen hochkant. Ein quer gemeldeter Framebuffer deutet auf ein Modell hin,
    # bei dem eips selbst dreht; dann lieber die Größe vom Server nehmen.
    if [ -z "$w" ] || [ -z "$h" ] || [ "$w" -gt "$h" ]; then
      log "Displaygröße nicht erkannt (eips -i: ${w:-?}x${h:-?}), Größe vom Server gilt"
      return 0
    fi
  fi
  echo "&w=$w&h=$h"
}

wifi_up() {
  lipc-set-prop com.lab126.cmd wirelessEnable 1 2>/dev/null
  i=0
  while [ $i -lt 30 ]; do
    if [ "$(lipc-get-prop com.lab126.wifid cmState 2>/dev/null)" = "CONNECTED" ]; then
      return 0
    fi
    sleep 1
    i=$((i + 1))
  done
  log "WLAN nicht verbunden"
  return 1
}

fetch_and_draw() {
  bat="$(battery_level)"
  url="$SERVER_URL/display/$DISPLAY_ID/image.png?battery=$bat$SCREEN"
  [ -n "$ROTATE" ] && url="$url&rotate=$ROTATE"
  if ! curl -fsS --max-time 30 -o "$TMP" "$url"; then
    log "Abruf fehlgeschlagen ($SERVER_URL)"
    return 1
  fi
  sum="$(md5sum "$TMP" | cut -d' ' -f1)"
  if [ "$sum" = "$last_sum" ]; then
    return 0 # unverändert, nicht neu zeichnen
  fi
  mv "$TMP" "$IMG"
  last_sum="$sum"
  draws=$((draws + 1))
  if [ "$draws" -eq 1 ] || [ $((draws % FULL_REFRESH_EVERY)) -eq 0 ]; then
    eips -c
    eips -c
  fi
  eips -f -g "$IMG"
  log "Neues Bild angezeigt (Akku ${bat}%)"
}

sleep_seconds() {
  s="$(curl -fsS --max-time 10 "$SERVER_URL/display/$DISPLAY_ID/sleep" 2>/dev/null | tr -dc '0-9')"
  [ -z "$s" ] && s=$MAX_SLEEP
  s=$((s + 5)) # kurz nach dem Wechsel aufwachen
  [ "$s" -lt "$MIN_SLEEP" ] && s=$MIN_SLEEP
  [ "$s" -gt "$MAX_SLEEP" ] && s=$MAX_SLEEP
  echo "$s"
}

suspend_for() {
  log "Schlafe ${1}s"
  # Wecker stellen und in den Suspend-to-RAM gehen
  rtcwake -d "$RTC_DEVICE" -m no -s "$1" >/dev/null 2>&1 \
    || echo "+$1" > "/sys/class/rtc/$(basename "$RTC_DEVICE")/wakealarm"
  echo mem > /sys/power/state
  # Nach dem Aufwachen kurz warten, bis das System wieder bereit ist
  sleep 2
}

DISPLAY_ID="${DISPLAY_ID:-kindle}"
SCREEN="$(screen_query)"
log "Start (Modus: $MODE, Server: $SERVER_URL, Display: $DISPLAY_ID$SCREEN)"

# Kindle-Oberfläche anhalten, damit sie nicht über das Bild zeichnet und keinen Bildschirmschoner zeigt
lipc-set-prop com.lab126.powerd preventScreenSaver 1 2>/dev/null
stop lab126_gui 2>/dev/null || /etc/init.d/framework stop 2>/dev/null
sleep 2
[ "$FRONTLIGHT_OFF" = "1" ] && lipc-set-prop com.lab126.powerd flIntensity 0 2>/dev/null

while true; do
  wifi_up && fetch_and_draw
  if [ "$MODE" = "plugged" ]; then
    sleep "$POLL_SECONDS"
  else
    secs="$(sleep_seconds)"
    suspend_for "$secs"
  fi
done
