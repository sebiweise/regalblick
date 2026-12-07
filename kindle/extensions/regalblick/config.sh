# Regalblick – Konfiguration für den Kindle
# shellcheck shell=sh disable=SC2034
# (Variablen werden von bin/regalblick.sh eingelesen)
# Diese Datei nach dem Kopieren auf den Kindle anpassen.

# Adresse des Regalblick-Servers im Heimnetz (ohne Slash am Ende)
SERVER_URL="http://192.168.1.10:8080"

# Name dieses Kindles beim Server (a–z, 0–9, - und _). Jeder Kindle braucht eine eigene ID.
# In der Web-Oberfläche ordnest du ihn dann einer Gruppe zu.
DISPLAY_ID="kindle"

# Drehung des Bildes in Grad (0, 90, 180, 270), z. B. 90 wenn der Kindle quer im Regal steht.
# Leer = Einstellung in der Web-Oberfläche gilt.
ROTATE=""

# Displaygröße in Pixeln (Hochformat). Leer = automatisch über eips erkennen,
# klappt das nicht, gilt die zuletzt gemeldete Größe bzw. DISPLAY_WIDTH/HEIGHT des Servers.
WIDTH=""
HEIGHT=""

# battery  = Kindle schläft zwischen den Abrufen (Akku hält Wochen, Änderungen aus HA erscheinen erst beim nächsten Aufwachen)
# plugged  = Kindle bleibt wach und fragt alle POLL_SECONDS nach (für Dauerstrom, Änderungen fast sofort sichtbar)
MODE="battery"

# Nur MODE=plugged: Abfrageintervall in Sekunden
POLL_SECONDS=30

# Nur MODE=battery: Schlafdauer begrenzen. Der Kindle wacht zum nächsten geplanten Wechsel auf,
# aber nie früher als MIN_SLEEP und nie später als MAX_SLEEP (damit Änderungen aus HA irgendwann ankommen).
MIN_SLEEP=300
MAX_SLEEP=1800

# Nach so vielen neuen Bildern einmal komplett schwarz/weiß blitzen, um Geisterbilder zu entfernen
FULL_REFRESH_EVERY=6

# Frontlicht ausschalten (1) oder unverändert lassen (0)
FRONTLIGHT_OFF=1

# RTC-Gerät für das Aufwecken aus dem Schlaf. Auf den meisten neueren Kindles /dev/rtc1, sonst /dev/rtc0 probieren.
RTC_DEVICE="/dev/rtc1"
