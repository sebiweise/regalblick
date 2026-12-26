# Regalblick – Konfiguration für den Kindle
# shellcheck shell=sh disable=SC2034
# (Variablen werden von bin/regalblick.sh eingelesen)
# Diese Datei nach dem Kopieren auf den Kindle anpassen.

# Adresse des Regalblick-Servers im Heimnetz (ohne Slash am Ende)
SERVER_URL="http://192.168.1.10:8080"

# Name dieses Kindles beim Server (a–z, 0–9, - und _). Jeder Kindle braucht eine eigene ID.
# Gruppe und Drehung stellst du danach in der Web-Oberfläche (oder in Home Assistant) ein,
# nicht hier: Der Server entscheidet anhand dieser ID, welches Bild der Kindle bekommt.
DISPLAY_ID="kindle"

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

# Uhr für das Aufwecken aus dem Schlaf. Leer = automatisch (erste gefundene, z. B. rtc0 beim Paperwhite 11. Gen.).
# Nur setzen, wenn der Kindle nicht aufwacht und es mehrere gibt, z. B. "/dev/rtc1".
RTC_DEVICE=""
