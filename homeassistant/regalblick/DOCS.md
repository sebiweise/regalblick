# Regalblick

Ein alter, gejailbreakter Kindle zeigt im Bücherregal rotierende Buchcover, Zitate oder eigene Bilder. Diese App ist der Server dazu: Sie rechnet die Bilder, der Kindle holt sie nur ab.

## Einrichten

1. App starten und **In Seitenleiste anzeigen** einschalten. Die Oberfläche öffnet sich über „Regalblick“ in der Seitenleiste, ohne eigenes Passwort.
2. Mit dem Mosquitto-Broker von Home Assistant verbindet sich die App von selbst. Unter Einstellungen › Geräte & Dienste erscheint das Gerät „Regalblick“ mit Auswahl des Covers, Weiter/Zurück, Pause und Akkustand der Displays.
3. Auf dem Kindle in `config.sh` die Adresse eintragen: IP von Home Assistant und Port 8080, z. B. `http://192.168.1.20:8080`. Unter „Displays“ › „Neues Display verbinden“ zeigt die Oberfläche die genauen Adressen.

## Optionen

| Option | Bedeutung |
|---|---|
| Passwort | Schützt die Oberfläche, wenn sie direkt über Port 8080 geöffnet wird. Die Bilder für Displays bleiben ohne Passwort erreichbar. |
| Adresse für Displays | Nur nötig, wenn die erkannte Adresse nicht stimmt, etwa hinter einem Reverse Proxy. |
| MQTT-Broker, -Benutzer, -Passwort | Nur für einen anderen Broker als den von Home Assistant. |
| Displaybreite, -höhe, Drehung | Standard für Displays, die ihre Größe nicht selbst melden. Je Display lässt sich das auch in der Oberfläche einstellen. |

## Daten

Cover, Gruppen und Displays liegen im Datenordner der App (Bilder und eine SQLite-Datenbank) und sind in Backups von Home Assistant enthalten. Für das Backup hält Home Assistant die App kurz an, damit die Datenbank vollständig gesichert wird.

Beim Update von Version 0.2 zeigt die Oberfläche zuerst die Seite „Datenübernahme“: Backup anlegen (Einstellungen → System → Backups), bestätigen und „Übernahme starten“ drücken. Bis dahin zeigen die Displays weiter ihre Bilder, Änderungen sind aber gesperrt.

Mehr: <https://github.com/sebiweise/regalblick>
