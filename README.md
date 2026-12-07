# Regalblick

Ein alter Kindle als Cover-Display im Bücherregal: Bücher-Cover werden über eine kleine Web-Oberfläche verwaltet und rotieren automatisch. Steuern lässt sich das Ganze zusätzlich per Home Assistant (MQTT Discovery).

```
┌──────────────┐  /kindle.png   ┌─────────────────────┐   MQTT    ┌────────────────┐
│ Kindle       │ ─────────────▶ │ Regalblick-Server   │ ◀───────▶ │ Home Assistant │
│ (Jailbreak,  │   ?battery=…   │ Web-UI · Rotation   │           │ Select, Buttons│
│  KUAL-Skript)│ ◀───────────── │ Bild-Rendering      │           │ Schalter, Akku │
└──────────────┘   PNG 8-Bit    └─────────────────────┘           └────────────────┘
```

Der Kindle holt nur ein fertiges Graustufen-PNG ab und zeigt es mit `eips` an. Die ganze Logik liegt auf dem Server.

## Funktionen

- Cover hochladen (Drag & Drop) oder per ISBN von Open Library holen
- Reihenfolge ändern, Titel/Autor bearbeiten, Cover sofort anzeigen
- Automatische Rotation mit einstellbarem Intervall, Pause und Zufallsmodus
- Optional Titel und Autor:in unter dem Cover
- Kindle meldet Akkustand und letzten Abruf zurück
- Home Assistant: Cover-Auswahl, Weiter/Zurück, Pause, Intervall, Vorschau, Akku

## Server starten

### Docker Compose

```bash
cp .env.example .env   # Werte anpassen (PUBLIC_URL, MQTT_*, ADMIN_PASSWORD)
docker compose up -d
```

Das Image `ghcr.io/sebiweise/regalblick` gibt es für amd64 und arm64. Zum lokalen Bauen in `compose.yaml` `build: .` statt `image:` verwenden.

Danach ist die Oberfläche unter `http://<server>:8080` erreichbar.

### Lokal (Entwicklung)

Node.js 26 und pnpm 12, siehe [CONTRIBUTING.md](CONTRIBUTING.md).

```bash
cp .env.example .env
pnpm install
pnpm dev
```

`pnpm dev` liest `.env` automatisch ein.

### Umgebungsvariablen

Alle Variablen mit Erklärung stehen in [`.env.example`](.env.example).

| Variable | Standard | Beschreibung |
| --- | --- | --- |
| `PORT` | `8080` | HTTP-Port |
| `DATA_DIR` | `./data` | Ablage für Cover und `state.json` |
| `PUBLIC_URL` | – | Adresse, unter der HA den Server erreicht. Nötig für die Bildvorschau in HA. |
| `ADMIN_PASSWORD` | – | Basic-Auth-Passwort für Web-UI und API (Benutzername beliebig). `/kindle.png` und `/kindle/sleep` bleiben offen. |
| `MQTT_URL` | – | z. B. `mqtt://192.168.1.20:1883`. Leer = keine HA-Anbindung. |
| `MQTT_USERNAME` / `MQTT_PASSWORD` | – | Zugangsdaten für den Broker |
| `MQTT_DISCOVERY_PREFIX` | `homeassistant` | Discovery-Präfix von HA |
| `MQTT_BASE_TOPIC` | `regalblick` | Basis-Topic für Status und Befehle |
| `MQTT_DEVICE_ID` / `MQTT_DEVICE_NAME` | `regalblick` / `Regalblick` | Für mehrere Displays unterschiedlich setzen |
| `DISPLAY_WIDTH` / `DISPLAY_HEIGHT` | `1236` / `1648` | Auflösung (Paperwhite 11. Gen) |
| `DISPLAY_ROTATE` | `0` | Drehung in Grad, falls der Kindle quer steht |

## Home Assistant

Voraussetzung ist ein MQTT-Broker (z. B. das Mosquitto-Add-on) und die MQTT-Integration in HA. Regalblick meldet sich per MQTT Discovery automatisch als Gerät **Regalblick** mit diesen Entitäten:

| Entität | Typ | Zweck |
| --- | --- | --- |
| Aktuelles Cover | `select` | Cover direkt auswählen |
| Nächstes / Vorheriges Cover | `button` | Blättern |
| Rotation pausiert | `switch` | Automatischen Wechsel anhalten |
| Zufällige Reihenfolge | `switch` | Shuffle |
| Titel einblenden | `switch` | Titel/Autor unter dem Cover |
| Wechselintervall | `number` | Minuten bis zum nächsten Cover |
| Vorschau | `image` | Aktuelles Kindle-Bild (nur mit `PUBLIC_URL`) |
| Nächster Wechsel, Anzahl Cover | `sensor` | Info |
| Kindle Akku, Kindle zuletzt gesehen | `sensor` | Vom Gerät gemeldet |

Beispiel-Automation: abends Rotation pausieren und ein bestimmtes Buch zeigen.

```yaml
automation:
  - alias: Regalblick – Lieblingsbuch am Abend
    triggers:
      - trigger: time
        at: "20:00:00"
    actions:
      - action: select.select_option
        target:
          entity_id: select.regalblick_cover
        data:
          option: "Der Name des Windes – Patrick Rothfuss"
      - action: switch.turn_on
        target:
          entity_id: switch.regalblick_paused
```

**Wichtig:** Der Kindle *holt* das Bild ab. Im Akku-Modus sieht man Änderungen aus HA erst beim nächsten Aufwachen (spätestens nach `MAX_SLEEP`). Für sofortige Änderungen den Kindle mit Strom versorgen und `MODE="plugged"` nutzen.

## Kindle einrichten

Voraussetzung: ein [gejailbreakter Kindle](https://kindlemodding.org) mit KUAL. Welche Jailbreak-Methode passt, hängt von der Firmware-Version ab.

1. `regalblick-kindle-X.Y.Z.zip` aus dem [neuesten Release](https://github.com/sebiweise/regalblick/releases/latest) in das Hauptverzeichnis des Kindle entpacken (per USB), sodass `extensions/regalblick/` entsteht. Alternativ den Ordner `kindle/extensions/regalblick` aus dem Repository kopieren.
2. In `config.sh` die `SERVER_URL` setzen und den Modus wählen:
   - `battery`: Kindle schläft zwischen den Abrufen und wacht zum nächsten geplanten Wechsel auf (`/kindle/sleep`), begrenzt durch `MIN_SLEEP`/`MAX_SLEEP`.
   - `plugged`: Kindle bleibt wach und fragt alle `POLL_SECONDS` nach.
3. KUAL öffnen → **Regalblick → Starten**.

Das Skript stoppt die Kindle-Oberfläche, damit sie nicht über das Bild zeichnet. **Zum Beenden** den Kindle neu starten (Power-Taste ca. 40 Sekunden halten). Regalblick startet nicht automatisch mit, danach ist der Kindle wieder ganz normal nutzbar.

Ein Log liegt unter `/mnt/us/extensions/regalblick/regalblick.log`.

> ⚠️ Das Kindle-Skript nutzt Standardwerkzeuge der Kindle-Firmware (`eips`, `lipc-*`, `rtcwake`, `curl`). Diese unterscheiden sich je nach Modell und Firmware leicht. Es ist bisher nicht auf einem echten Gerät getestet – Rückmeldungen und PRs sind willkommen. Falls der Kindle nicht aus dem Schlaf aufwacht, `RTC_DEVICE="/dev/rtc0"` probieren oder zunächst `MODE="plugged"` nutzen.

## API

| Methode | Pfad | Beschreibung |
| --- | --- | --- |
| `GET` | `/kindle.png?battery=N` | Aktuelles Bild (ETag-fähig). `?preview=1` zählt nicht als Kindle-Abruf. |
| `GET` | `/kindle/sleep` | Sekunden bis zum nächsten Wechsel (leer = keiner geplant) |
| `GET` | `/api/state` | Kompletter Zustand |
| `POST` | `/api/covers` | Upload (`multipart/form-data`: `file`, `title`, `author`) |
| `POST` | `/api/covers/isbn` | `{ "isbn": "…" }` |
| `PATCH` | `/api/covers/:id` | `{ "title", "author" }` |
| `DELETE` | `/api/covers/:id` | Cover löschen |
| `POST` | `/api/covers/:id/move` | `{ "direction": "up" \| "down" }` |
| `POST` | `/api/covers/:id/show` | Cover sofort anzeigen |
| `POST` | `/api/next`, `/api/previous` | Blättern |
| `PATCH` | `/api/settings` | `{ "intervalMinutes", "paused", "shuffle", "showCaption" }` |

## Mitmachen

Siehe [CONTRIBUTING.md](CONTRIBUTING.md). Änderungen stehen in [CHANGELOG.md](CHANGELOG.md).

## Lizenz

[MIT](LICENSE)
