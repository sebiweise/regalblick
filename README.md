# Regalblick

[![CI](https://github.com/sebiweise/regalblick/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/sebiweise/regalblick/actions/workflows/ci.yml)
[![Security](https://github.com/sebiweise/regalblick/actions/workflows/security.yml/badge.svg?branch=master)](https://github.com/sebiweise/regalblick/actions/workflows/security.yml)
[![Quality Gate](https://sonarcloud.io/api/project_badges/measure?project=sebiweise_regalblick&metric=alert_status)](https://sonarcloud.io/summary/overall?id=sebiweise_regalblick)
[![Security Rating](https://sonarcloud.io/api/project_badges/measure?project=sebiweise_regalblick&metric=security_rating)](https://sonarcloud.io/summary/overall?id=sebiweise_regalblick)
[![Maintainability](https://sonarcloud.io/api/project_badges/measure?project=sebiweise_regalblick&metric=sqale_rating)](https://sonarcloud.io/summary/overall?id=sebiweise_regalblick)
[![Release](https://img.shields.io/github/v/release/sebiweise/regalblick)](https://github.com/sebiweise/regalblick/releases/latest)
[![Image](https://img.shields.io/badge/image-ghcr.io-blue?logo=docker)](https://github.com/sebiweise/regalblick/pkgs/container/regalblick)
[![Lizenz: MIT](https://img.shields.io/github/license/sebiweise/regalblick)](LICENSE)

Ein alter Kindle als Cover-Display im Bücherregal: Bücher-Cover werden über eine kleine Web-Oberfläche verwaltet und rotieren automatisch. Statt oder neben dem Kindle gehen auch Tablets, alte Smartphones und E-Paper-Displays am ESP32. Steuern lässt sich das Ganze zusätzlich per Home Assistant (MQTT Discovery).

```
┌──────────────┐  /display/<id>/image.png  ┌─────────────────────┐   MQTT    ┌────────────────┐
│ Kindle       │ ────────────────────────▶ │ Regalblick-Server   │ ◀───────▶ │ Home Assistant │
│ Tablet       │   ?battery=…&w=…&h=…      │ Web-UI · Gruppen    │           │ je Gruppe und  │
│ ESP32-E-Ink  │ ◀──────────────────────── │ Rotation · Rendering│           │ Display ein    │
└──────────────┘   PNG 8 Bit / BMP 1 Bit   └─────────────────────┘           │ Gerät          │
                                                                             └────────────────┘
```

Die Displays holen nur ein fertiges Bild in ihrer Größe ab. Die ganze Logik liegt auf dem Server.

## Funktionen

- Bücher nach Titel, Autor:in oder ISBN bei Open Library suchen und mit einem Klick hinzufügen, oder eigene Bilder hochladen (Drag & Drop)
- Bibliothek aus der App [Bookie](https://apps.apple.com/de/app/id1616406453) importieren (CSV-Export), „Gerade gelesen“ wird mit übernommen
- Neben Buchcovern weitere Inhalte: eigene Bilder (Fotos, Zeichnungen), Zitate und kurze Texte (als Schrift gerendert, Größe passt sich an) und „Gerade gelesen“ (Cover mit Titel, Autor:in und Fortschrittsbalken)
- Eigene Bibliothek nach Titel oder Autor:in filtern, Suche und Bibliothek mit Seiten
- Reihenfolge ändern, Titel/Autor bearbeiten, Cover sofort anzeigen
- Automatische Rotation mit einstellbarem Intervall, Pause und Zufallsmodus
- Optional Titel und Autor:in unter dem Cover
- Mehrere Displays, zusammengefasst in Gruppen mit eigener Cover-Auswahl und eigenen Einstellungen
- Drehung je Display: fest eingestellt oder vom Gerät bestimmt; Tablets passen sich beim Drehen automatisch an
- Displays melden Akkustand, Größe und letzten Abruf zurück
- Home Assistant: je Gruppe Cover-Auswahl, Weiter/Zurück, Pause, Intervall, Vorschau; je Display Gruppe, Drehung, Akku

## Server starten

### Als Home-Assistant-App

Wer Home Assistant OS oder Supervised nutzt, kann Regalblick als App (früher Add-on) installieren:

1. Einstellungen › Apps › App Store › ⋮ › Repositories, `https://github.com/sebiweise/regalblick` eintragen.
2. „Regalblick“ installieren und starten, „In Seitenleiste anzeigen“ einschalten.

Die Oberfläche öffnet sich dann in der Seitenleiste von Home Assistant (Ingress, ohne eigenes Passwort). Mit dem MQTT-Broker von Home Assistant (Mosquitto-App) verbindet sich Regalblick von selbst, und die Adresse für Displays ergibt sich aus der IP des Hosts und Port 8080. Optionen und Details: [homeassistant/regalblick/DOCS.md](homeassistant/regalblick/DOCS.md).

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

`pnpm dev` liest `.env` automatisch ein. Die Web-Oberfläche (React) startet `pnpm dev:web` mit Neuladen auf <http://localhost:5173>.

### Umgebungsvariablen

Alle Variablen mit Erklärung stehen in [`.env.example`](.env.example). Der Server prüft sie beim Start ([t3-env](https://env.t3.gg) mit zod). Passt ein Wert nicht, etwa `DISPLAY_ROTATE=45` oder `MQTT_URL` ohne `mqtt://`, beendet er sich mit einer Liste der falschen Variablen. Leere Werte gelten als nicht gesetzt.

| Variable | Standard | Beschreibung |
| --- | --- | --- |
| `PORT` | `8080` | HTTP-Port |
| `DATA_DIR` | `./data` | Ablage für Cover und die Datenbank `regalblick.db` (SQLite) |
| `PUBLIC_URL` | – | Adresse, unter der HA den Server erreicht. Nötig für die Bildvorschau in HA. |
| `ADMIN_PASSWORD` | – | Basic-Auth-Passwort für Web-UI und API (Benutzername beliebig). Die Bild-Endpunkte (`/display/…`, `/kindle.png`, `/group/…/preview.png`) bleiben offen. |
| `INGRESS_PROXY_IP` | – | IP eines Proxys, der selbst anmeldet. Anfragen von dort brauchen kein `ADMIN_PASSWORD`. Setzt die Home-Assistant-App; sonst leer lassen. |
| `MQTT_URL` | – | z. B. `mqtt://192.168.1.20:1883`. Leer = keine HA-Anbindung. |
| `MQTT_USERNAME` / `MQTT_PASSWORD` | – | Zugangsdaten für den Broker |
| `MQTT_DISCOVERY_PREFIX` | `homeassistant` | Discovery-Präfix von HA |
| `MQTT_BASE_TOPIC` | `regalblick` | Basis-Topic für Status und Befehle |
| `MQTT_DEVICE_ID` / `MQTT_DEVICE_NAME` | `regalblick` / `Regalblick` | ID und Name des Hauptgeräts in HA; nur ändern, wenn mehrere Server am selben Broker hängen |
| `DISPLAY_WIDTH` / `DISPLAY_HEIGHT` | `1236` / `1648` | Größe für Displays, die keine melden (Paperwhite 11. Gen) |
| `DISPLAY_ROTATE` | `0` | Drehung für Displays, die keine melden und keine fest eingestellt haben |

## Gruppen und Displays

Jedes Gerät, das Bilder abholt, ist ein **Display** mit eigener ID, z. B. `wohnzimmer` oder `flur-links`. Es meldet sich beim ersten Abruf selbst an und erscheint in der Web-Oberfläche unter **Displays**.

Jedes Display gehört zu einer **Gruppe**. Alle Displays einer Gruppe zeigen dasselbe Cover. Jede Gruppe hat eigene Einstellungen: welche Cover (alle oder eine Auswahl), Intervall, Pause, Zufall und Titel. Die Gruppe **Standard** gibt es immer; neue Displays landen dort. Wer zwei Regale mit unterschiedlichen Büchern bespielen will, legt eine zweite Gruppe an und ordnet die Displays zu.

**Drehung:** Steht ein Display quer, gestaltet der Server das Bild im Querformat und dreht es passend. Pro Display gilt entweder eine feste Drehung (0°, 90°, 180°, 270°) aus der Web-Oberfläche oder **Vom Gerät**: dann zählt, was das Display mit `rotate=` schickt. Die Browser-Anzeige meldet ihre aktuelle Bildschirmgröße und passt sich beim Drehen des Tablets sofort an. Bei Kindles stellst du die Drehung in der Web-Oberfläche oder in HA ein; das Kindle-Skript schickt keine.

## Andere Displays

Alles, was ein Bild per HTTP laden kann, lässt sich als Display nutzen. `<id>` frei wählen (a–z, 0–9, `-`, `_`, max. 32 Zeichen).

| Gerät | Adresse |
| --- | --- |
| Tablet, altes Smartphone, Browser | `http://<server>:8080/display/<id>`: Vollbild, lädt zum nächsten Wechsel neu, meldet Größe und (wo möglich) Akku |
| PNG, 8 Bit Graustufen | `http://<server>:8080/display/<id>/image.png` |
| BMP, 1 Bit schwarz/weiß mit Dithering | `http://<server>:8080/display/<id>/image.bmp`, z. B. für ESP32 mit GxEPD2 oder Inkplate |

Parameter (alle optional): `w` und `h` = Displaygröße in Pixeln, so wie das Gerät zeichnet (64 bis 4096), `rotate` = 0, 90, 180 oder 270, `battery` = Akku in Prozent. Ohne `w`/`h` gilt die zuletzt gemeldete Größe, sonst `DISPLAY_WIDTH`/`DISPLAY_HEIGHT`. Die Antwort trägt ein `ETag` und den Header `X-Regalblick-Sleep` mit den Sekunden bis zum nächsten Wechsel; dieselbe Zahl liefert `/display/<id>/sleep`.

Beispiel für [ESPHome](https://esphome.io/components/online_image.html) mit einem 7,5"-E-Paper (800 × 480, quer). Eine Skizze, nicht auf echter Hardware getestet:

```yaml
http_request:

online_image:
  - id: cover
    url: http://192.168.1.10:8080/display/flur/image.png?w=800&h=480
    format: PNG
    type: BINARY
    on_download_finished:
      - component.update: epaper

display:
  - platform: waveshare_epaper
    id: epaper
    model: 7.50inV2
    # Pins je nach Board
    update_interval: never
    lambda: |-
      it.image(0, 0, id(cover));

interval:
  - interval: 30min
    then:
      - component.update: cover
```

## Home Assistant

Voraussetzung ist ein MQTT-Broker (z. B. das Mosquitto-Add-on) und die MQTT-Integration in HA. Regalblick meldet sich per MQTT Discovery automatisch an. Die Gruppe **Standard** ist das Gerät **Regalblick**, jede weitere Gruppe und jedes Display ein eigenes Gerät (**Regalblick Wohnzimmer** usw.). Gelöschte Gruppen und Displays verschwinden auch aus HA.

Entitäten je Gruppe:

| Entität | Typ | Zweck |
| --- | --- | --- |
| Aktuelles Cover | `select` | Cover der Gruppe direkt auswählen |
| Nächstes / Vorheriges Cover | `button` | Blättern |
| Rotation pausiert | `switch` | Automatischen Wechsel anhalten |
| Zufällige Reihenfolge | `switch` | Shuffle |
| Titel einblenden | `switch` | Titel/Autor unter dem Cover |
| Wechselintervall | `number` | Minuten bis zum nächsten Cover |
| Vorschau | `image` | Aktuelles Bild der Gruppe (nur mit `PUBLIC_URL`) |
| Nächster Wechsel, Anzahl Cover | `sensor` | Info |

Entitäten je Display:

| Entität | Typ | Zweck |
| --- | --- | --- |
| Gruppe | `select` | Display einer anderen Gruppe zuordnen |
| Drehung | `select` | Vom Gerät, 0°, 90°, 180°, 270° |
| Akku, Zuletzt gesehen | `sensor` | Vom Display gemeldet |
| Bild | `image` | Was das Display gerade zeigt (nur mit `PUBLIC_URL`) |

Die Entity-IDs sind stabil: Standardgruppe `select.regalblick_cover`, weitere Gruppen `select.regalblick_<gruppe>_cover`, Displays z. B. `sensor.regalblick_<display>_battery` (Bindestriche werden zu `_`).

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

Voraussetzung: ein [gejailbreakter Kindle](https://kindlemodding.org). Welche Jailbreak-Methode passt, hängt von Modell und Firmware ab; das sagt der [Assistent von KindleModding](https://kindlemodding.org/jailbreak-wizard.html). Vor dem Jailbreak im Flugmodus [den Speicher füllen](https://kindlemodding.org/jailbreaking/prevent-auto-update/), erst dann ins WLAN: Ein automatisches Update kann den Jailbreak unmöglich machen.

1. `regalblick-kindle-X.Y.Z.zip` aus dem [neuesten Release](https://github.com/sebiweise/regalblick/releases/latest) in das Hauptverzeichnis des Kindle entpacken (per USB), sodass `extensions/regalblick/` und `documents/regalblick.sh` entstehen. Alternativ den Inhalt von `kindle/` aus dem Repository kopieren.
2. In `extensions/regalblick/config.sh` die `SERVER_URL` setzen (`http://` oder `https://`; die Adresse muss `/display/<id>/image.png` ohne Anmeldung liefern, bei einem Reverse Proxy mit Login also diese Pfade ausnehmen). Die Datei braucht LF-Zeilenenden. Bei mehreren Kindles je eine eigene `DISPLAY_ID`. Gruppe und Drehung (z. B. 90° bei quer stehendem Kindle) stellst du danach in der Web-Oberfläche unter **Displays** ein; am Kindle ändert sich dafür nichts. Die Displaygröße erkennt das Skript über `eips -i`; klappt das nicht, `WIDTH`/`HEIGHT` setzen. Dann den Modus wählen:
   - `battery`: Kindle schläft zwischen den Abrufen und wacht zum nächsten geplanten Wechsel seiner Gruppe auf (`/display/<id>/sleep`), begrenzt durch `MIN_SLEEP`/`MAX_SLEEP`.
   - `plugged`: Kindle bleibt wach und fragt alle `POLL_SECONDS` nach.
3. Kindle auswerfen, WLAN einschalten und in der Bibliothek auf **Regalblick** tippen. Der Eintrag ist ein [Scriptlet](https://kindlemodding.org/kindle-dev/scriptlets.html). Auf älteren Kindles mit KUAL geht auch KUAL → **Regalblick → Starten**; auf aktueller Firmware [funktioniert KUAL nicht mehr](https://kindlemodding.org/jailbreaking/whats-next/installing-homebrew.html).

Am besten zuerst mit `MODE="plugged"` am Netzteil testen und erst danach auf `battery` umstellen.

Das Skript stoppt die Kindle-Oberfläche, damit sie nicht über das Bild zeichnet. **Zum Beenden** den Kindle neu starten (Power-Taste ca. 40 Sekunden halten). Regalblick startet nicht automatisch mit, danach ist der Kindle wieder ganz normal nutzbar.

Ein Log liegt unter `/mnt/us/extensions/regalblick/regalblick.log`.

> ⚠️ Das Kindle-Skript nutzt Standardwerkzeuge der Kindle-Firmware (`eips`, `lipc-*`, `curl`) und den Wecker des Kernels (`/sys/class/rtc`). Diese unterscheiden sich je nach Modell und Firmware leicht. Rückmeldungen zu weiteren Modellen und PRs sind willkommen. Falls der Kindle nicht aus dem Schlaf aufwacht, in `config.sh` eine andere Uhr probieren (`RTC_DEVICE="/dev/rtc1"`) oder zunächst `MODE="plugged"` nutzen.

Auf echten Geräten getestet:

| Modell | Firmware | Jailbreak | Start | `plugged` | `battery` |
|---|---|---|---|---|---|
| Paperwhite (11. Gen.) | 5.19.2 | [SpiderCat](https://kindlemodding.org/jailbreaking/SpiderCat/) | Scriptlet | Cover wird angezeigt (Server über HTTPS, Let's Encrypt) | schläft und wacht zum Coverwechsel auf; Akkulaufzeit noch nicht gemessen |

## API

Bodys werden geprüft (Schemas in `src/schemas.ts`). Ungültige Eingaben beantwortet der Server mit `400` und `{ "error": "…" }`, z. B. `{ "error": "Mindestens 1 Minute." }`. Schalter wie `paused` erwarten `true`/`false`, nicht `"true"`.

| Methode | Pfad | Beschreibung |
| --- | --- | --- |
| `GET` | `/display/:id/image.png`, `/display/:id/image.bmp` | Bild für ein Display (ETag-fähig), Parameter siehe [Andere Displays](#andere-displays). `?preview=1` zählt nicht als Abruf. |
| `GET` | `/display/:id/sleep` | Sekunden bis zum nächsten Wechsel der Gruppe (leer = keiner geplant) |
| `GET` | `/display/:id` | Vollbild-Anzeige im Browser |
| `GET` | `/kindle.png?id=…`, `/kindle/sleep?id=…` | Kurzform; ohne `id` gilt das Display `kindle` |
| `GET` | `/group/:id/preview.png` | Aktuelles Bild einer Gruppe in Standardgröße |
| `GET` | `/api/state` | Kompletter Zustand: Cover, Gruppen, Displays, `migration` (siehe `/api/migration`); dazu `server` mit `version`, `installation` (`Docker`, `Home-Assistant-App`, `Node.js`) und `publicUrl` |
| `POST` | `/api/covers` | Upload (`multipart/form-data`: `file`, `title`, `author`, `kind` = `cover` oder `image`, optional `isbn`) |
| `POST` | `/api/covers/quote` | Zitat, `{ "text", "author", "title" (Quelle) }`, Text höchstens 600 Zeichen |
| `POST` | `/api/covers/reading` | „Gerade gelesen“ zu einem Cover der Bibliothek, `{ "bookId", "progress" (0–100, optional) }` |
| `POST` | `/api/covers/isbn` | `{ "isbn": "…" }` |
| `POST` | `/api/import/book` | Buch aus einem Export übernehmen, `{ "title", "author", "isbn" (ISBN oder ASIN) }`: `{ status: "added" \| "existing" \| "missing", cover }`, `missing` = kein Cover bei Open Library, nichts angelegt |
| `POST` | `/api/import/reading` | „Gerade gelesen“ an den Export angleichen, `{ "bookIds" }`; von Hand angelegte Einträge bleiben |
| `GET` | `/api/covers?page=1&pageSize=24&q=…` | Bibliothek seitenweise, optional nach Titel oder Autor:in gefiltert: `{ items, page, pageSize, pages, total }` (`pageSize` höchstens 100) |
| `GET` | `/api/search?q=…&page=1` | Bücher mit Cover bei Open Library suchen (Titel, Autor:in oder ISBN), 24 Treffer je Seite: `{ results: [{ coverId, title, author, year }], page, pages, total }` |
| `GET` | `/api/search/cover/:coverId` | Vorschaubild eines Treffers, über den Server geholt |
| `POST` | `/api/covers/openlibrary` | Treffer übernehmen, `{ "coverId", "title", "author" }` |
| `PATCH` | `/api/covers/:id` | `{ "title", "author" }`, bei Zitaten auch `"text"`, bei „Gerade gelesen“ `"bookId"` und `"progress"` (`null` entfernt ihn) |
| `DELETE` | `/api/covers/:id` | Inhalt löschen; bei einem Buch auch seine „Gerade gelesen“-Einträge |
| `POST` | `/api/covers/:id/move` | `{ "direction": "up" \| "down" }` |
| `POST` | `/api/covers/:id/show` | Cover sofort anzeigen, `{ "groupId" }` (ohne: Standardgruppe) |
| `POST` | `/api/groups` | Gruppe anlegen, `{ "name" }` |
| `PATCH` | `/api/groups/:id` | `{ "name", "coverIds" (Liste oder null = alle), "intervalMinutes", "paused", "shuffle", "showCaption" }` |
| `DELETE` | `/api/groups/:id` | Gruppe löschen, ihre Displays wechseln zu Standard |
| `POST` | `/api/groups/:id/next`, `/api/groups/:id/previous` | Blättern |
| `PATCH` | `/api/displays/:id` | `{ "name", "groupId", "rotation" ("device" oder 0/90/180/270), "width", "height" }` |
| `DELETE` | `/api/displays/:id` | Display vergessen; meldet es sich wieder, erscheint es neu |
| `GET` | `/api/migration` | Stand der Übernahme einer alten `state.json` (bis 0.2): `pending` und Anzahl der Inhalte, Gruppen, Displays. Solange sie aussteht, antworten ändernde Aufrufe mit 409. |
| `GET` | `/api/migration/state.json` | Alte `state.json` herunterladen, solange sie noch nicht übernommen ist |
| `POST` | `/api/migration` | Übernahme starten, Body `{ "backupConfirmed": true }`; schreibt alles in die Datenbank, prüft es und löscht dann die `state.json` |
| `POST` | `/api/next`, `/api/previous`, `PATCH` `/api/settings` | Kurzformen für die Standardgruppe |

## Mitmachen

Siehe [CONTRIBUTING.md](CONTRIBUTING.md). Änderungen stehen in [CHANGELOG.md](CHANGELOG.md).

## Lizenz

[MIT](LICENSE)
