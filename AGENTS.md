# Regalblick

Ein alter, gejailbreakter Kindle zeigt im Bücherregal rotierende Buchcover. Die ganze Logik liegt auf einem kleinen Server; der Kindle holt nur ein fertiges Bild ab. Gesteuert wird über eine Web-Oberfläche und über Home Assistant (MQTT Discovery).

## Aufbau

- `src/index.ts`: Hono-Server, HTTP-Routen (offen: `/display/:id/…`, `/kindle.png`, `/group/:id/preview.png`; geschützt: `/api/*`, Web-Oberfläche), Basic Auth über `ADMIN_PASSWORD`
- `src/store.ts`: Zustand im Speicher, jede Änderung sofort in SQLite (`DATA_DIR/regalblick.db`): Cover-Bibliothek, Gruppen (Cover-Auswahl, Einstellungen, aktuelles Cover) und Displays (Gruppe, Drehung, Größe, Akku). Die Gruppe `standard` gibt es immer. Events `change` und `display`
- `src/db/`: SQLite mit Drizzle und better-sqlite3 (synchron). `schema.ts` hat die Tabellen, `index.ts` öffnet die Datenbank und spielt die Migrationen aus `drizzle/` ein. Liegt neben einer leeren Datenbank eine `state.json` (Aufbau bis 0.2), läuft der Store aus der Datei, schreibt aber nichts (`migrationPending`), bis die Seite „Datenübernahme“ der Oberfläche (`web/src/components/migration-page.tsx`, API `/api/migration`) mit bestätigtem Backup `migrateStateFile()` auslöst; danach wird die Datei gelöscht
- `src/rotation.ts`: Timer für den automatischen Wechsel je Gruppe; `secondsUntilNextChange()` sagt einem Display, wie lange es schlafen darf
- `src/render.ts`: Bild je Display mit sharp: Größe und Drehung aus `targetFor()`, Formate PNG (8 Bit grau) und BMP (1 Bit)
- `src/covers.ts`: Upload und Open-Library-Abruf, speichert normalisierte JPEGs unter `DATA_DIR/covers`
- `src/mqtt.ts`: Discovery-Konfiguration, Status-Topic, Befehle aus HA
- `src/main.ts`: Einstieg des Docker-Images; lädt erst `src/addon.ts` (Optionen und MQTT-Zugang vom Supervisor, wenn als Home-Assistant-App gestartet), dann `src/index.ts`
- `src/config.ts`: alle Umgebungsvariablen, mit `createEnv` (t3-env) und zod beim Start geprüft. Neue Variablen dort ins Schema, in `.env.example` und in die README; nie `process.env` direkt lesen
- `src/version.ts`: laufende Version (aus `package.json`) und Installationsart; `/api/state` liefert beides für die Fußzeile
- `src/items.ts`: Arten von Inhalten (`ItemKind`), `itemLabel()` und `KIND_LABELS`, gemeinsam für Server und Oberfläche (`@shared/items`)
- `src/books.ts`: Bücher wiedererkennen (`bookKey()`, `cleanTitle()`) und Export von Bookie lesen, gemeinsam für Server und Oberfläche (`@shared/books`); die Oberfläche schickt die Bücher einzeln an `/api/import/book`
- `src/paging.ts`: Blättern (`paginate()`) und Filtern (`matchesQuery()`) für API und Oberfläche (`@shared/paging`); lange Listen nutzen das und `ui/pagination.tsx`
- `src/schemas.ts`: zod-Schemas für alle API-Eingaben; die Web-Oberfläche importiert sie als `@shared/schemas` für ihre Formulare
- `web/src/lib/project.ts`: Links zum Repository und zu den Issue-Vorlagen (Fußzeile); Rückmeldungen laufen über GitHub Issues, es gibt keinen eigenen Feedback-Dienst
- `web/src/lib/color-scheme.ts`: Darstellung System/Hell/Dunkel (Klasse an `<html>`, Farben in `index.css` mit `light-dark()`)
- `web/`: Web-Oberfläche mit React, Tailwind und shadcn/ui (`web/src/components/ui`); Vite baut sie nach `dist/public` (`vite.config.mts`), der Server liefert sie unter `/` und `/assets/` aus
- `public/display.html`: Vollbild-Anzeige für Tablets und Browser unter `/display/:id`
- `homeassistant/regalblick/`: Home-Assistant-App (`config.yaml`, Dockerfile auf Basis des veröffentlichten Images, Übersetzungen der Optionen); `repository.yaml` im Wurzelordner macht das Repo zum App-Repository
- `kindle/`: Inhalt des Release-ZIPs, kommt so nach `/mnt/us/` auf dem Kindle. `extensions/regalblick/` enthält die Shell-Skripte und `config.sh` (dazu `menu.json`/`config.xml` für KUAL auf älteren Kindles), `documents/regalblick.sh` ist das Scriptlet, über das Regalblick auf aktueller Firmware aus der Bibliothek startet (KUAL geht dort nicht mehr)

## Regeln

- **Kindle-Bildformat:** Jedes PNG für Displays ist ein PNG in Displaygröße (auch bei Drehung) mit genau einem Graustufen-Kanal, ohne Alpha. `eips` zeigt andere PNGs falsch oder gar nicht an. `render.test.ts` prüft das; neue Bildvarianten und Formate dort mit abdecken. Bilder laufen über `finalize()` in `render.ts`.
- **Inhalte:** Die Bibliothek (`state.covers`, API `/api/covers`) enthält Inhalte mit `kind`: `cover`, `image`, `quote`, `reading`. Typ und Name bleiben aus Kompatibilität `Cover`. Eine neue Art braucht: `ItemKind`, `itemLabel()` und `KIND_LABELS` in `items.ts`, eine Render-Funktion in `renderCover()` und `contentKey()` (`render.ts`), Tests in `render.test.ts` (Kindle-Format), Schema und Route, die Web-Oberfläche und die README.
- **Gruppen und Displays:** Einstellungen, die das Cover betreffen, gehören zur Gruppe; was das Gerät betrifft (Drehung, Größe), zum Display. IDs von Gruppen und Displays ändern sich nach dem Anlegen nie, nur Namen.
- **Kindle-Skripte:** POSIX `sh` (BusyBox), keine Bash-Erweiterungen, nur Werkzeuge der Kindle-Firmware (`eips`, `lipc-*`, `curl`), Wecker über `/sys/class/rtc/*/wakealarm`. Aktives WLAN verhindert den Schlaf, deshalb schaltet `suspend_for()` es vorher aus. LF-Zeilenenden (`.gitattributes`). Die CI prüft mit ShellCheck. Kopfzeilen des Scriptlets (`# Name:`, `# Author:`, `# DontUseFBInk`) nicht entfernen, der Kindle liest sie aus. Getestete Modelle stehen in der README unter „Kindle einrichten“; neue Testergebnisse dort eintragen. Firmware-Befehle unterscheiden sich je Modell: Fehler abfangen und ins Log schreiben, statt das Skript abbrechen zu lassen.
- **Neue Einstellungen** einer Gruppe gehören in `Settings` (`store.ts`, `updateGroup()`), die API (`PATCH /api/groups/:id` und `groupPatchBody` in `schemas.ts`), die Web-Oberfläche, MQTT (Entität und Befehl in `groupEntities()`/`groupCommand()` in `mqtt.ts`) und die README. Für Displays entsprechend `Display`, `updateDisplay()`, `PATCH /api/displays/:id` und `displayEntities()`/`displayCommand()`.
- **MQTT-Entitäten** brauchen eine stabile `unique_id` und `default_entity_id` (`<komponente>.regalblick_<name>`, bei weiteren Gruppen und Displays `regalblick_<id>_<name>`), damit Automationen der Nutzer nicht brechen. Bestehende IDs nicht umbenennen; die Standardgruppe behält Topics und IDs ohne Gruppen-Präfix.
- **Gespeicherte Daten:** Tabellen und Spalten in `src/db/schema.ts` nur ergänzen (neue Spalten mit Standardwert oder nullbar), nichts umbenennen oder löschen. Danach `pnpm db:generate` und die erzeugte Migration in `drizzle/` mit committen; erzeugte Migrationen nie nachträglich ändern. Store-Methoden schreiben ihre Änderung selbst (`saveCover()`, `saveGroup()`, `saveDisplay()`), mehrere Schreibvorgänge in `transaction()`. Die Übernahme von `state.json` (`migrate()`, `readStateFile()`, `migrateStateFile()`) bleibt für alte Installationen; Schreibvorgänge laufen immer über `write()`/`transaction()`, damit sie bei ausstehender Übernahme entfallen. Umbauten unter `### Daten` in `CHANGELOG.md`.
- Die Web-Oberfläche lädt nichts aus dem Netz (keine CDN-Skripte, keine Web-Fonts); sie läuft im Heimnetz, oft ohne Internet. Alles kommt ins Bundle, Schrift ist die Systemschrift. Adressen in der Oberfläche sind relativ (`api/…`, nicht `/api/…`), weil sie unter Ingress von Home Assistant hinter einem Pfad-Präfix läuft.
- **Web-Oberfläche:** Bedienelemente aus `web/src/components/ui` (shadcn/ui), nicht selbst gebaut. Formulare mit react-hook-form, `zodResolver` und den Schemas aus `@shared/schemas`, Meldungen über `Field`/`FieldError` am Feld. `src/schemas.ts` importiert nur `zod` und Module ohne Abhängigkeiten, weil es auch im Browser läuft. Knöpfe, Felder und Auswahlmenüs haben dieselbe Höhe (`h-9`, bei Touch `pointer-coarse:h-11`), damit Zeilen bündig sind. Layout in Karten mit Container-Varianten (`@md:` statt `md:`), weil die Spalten unabhängig vom Fenster schmal sein können; Grids mit Text brauchen `grid-cols-1` bzw. `minmax(0,1fr)`, sonst drückt ein langer Name die Spalte auf. Symbol-Knöpfe brauchen ein `aria-label` mit Bezug zum Objekt. Farben nur über die Tokens in `web/src/index.css`, je Token hell und dunkel mit `light-dark()`; `dark:` gilt für System und gewählte Darstellung.
- Texte für Nutzer auf Deutsch, Code-Bezeichner auf Englisch wie im Bestand.

## Arbeitsweise

- `pnpm dev` startet den Server mit Neuladen, Daten unter `./data`. `pnpm dev:web` startet dazu die Oberfläche mit Neuladen auf <http://localhost:5173> und leitet API und Bilder an den Server weiter.
- Vor jedem Pull Request: `pnpm lint && pnpm typecheck && pnpm test && pnpm build`.
- Änderungen, die Nutzer merken, unter „Unveröffentlicht“ in `CHANGELOG.md` eintragen.
- Pull Requests gegen `master`, Merge per Squash.
