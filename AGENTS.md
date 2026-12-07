# Regalblick

Ein alter, gejailbreakter Kindle zeigt im Bücherregal rotierende Buchcover. Die ganze Logik liegt auf einem kleinen Server; der Kindle holt nur ein fertiges Bild ab. Gesteuert wird über eine Web-Oberfläche und über Home Assistant (MQTT Discovery).

## Aufbau

- `src/index.ts`: Hono-Server, HTTP-Routen (`/kindle.png`, `/kindle/sleep`, `/api/*`, Web-Oberfläche), Basic Auth über `ADMIN_PASSWORD`
- `src/store.ts`: Zustand (Cover, aktuelles Cover, Einstellungen, Kindle-Status) als `state.json` im `DATA_DIR`; Events `change` und `kindle`
- `src/rotation.ts`: Timer für den automatischen Wechsel; `secondsUntilNextChange()` sagt dem Kindle, wie lange er schlafen darf
- `src/render.ts`: Bild für den Kindle mit sharp
- `src/covers.ts`: Upload und Open-Library-Abruf, speichert normalisierte JPEGs unter `DATA_DIR/covers`
- `src/mqtt.ts`: Discovery-Konfiguration, Status-Topic, Befehle aus HA
- `src/config.ts`: alle Umgebungsvariablen
- `public/index.html`: Web-Oberfläche, ein Dokument ohne Build und ohne externe Abhängigkeiten
- `kindle/extensions/regalblick/`: KUAL-Erweiterung (Shell-Skripte für den Kindle)

## Regeln

- **Kindle-Bildformat:** `/kindle.png` ist immer ein PNG in Displaygröße mit genau einem Graustufen-Kanal, ohne Alpha. `eips` zeigt andere PNGs falsch oder gar nicht an. `render.test.ts` prüft das; neue Bildvarianten dort mit abdecken. Bilder laufen über `finalize()` in `render.ts`.
- **Kindle-Skripte:** POSIX `sh` (BusyBox), keine Bash-Erweiterungen, nur Werkzeuge der Kindle-Firmware (`eips`, `lipc-*`, `curl`, `rtcwake`). LF-Zeilenenden (`.gitattributes`). Die CI prüft mit ShellCheck. Firmware-Befehle unterscheiden sich je Modell: Fehler abfangen und ins Log schreiben, statt das Skript abbrechen zu lassen.
- **Neue Einstellungen** gehören in `Settings` (`store.ts`), die API (`PATCH /api/settings`), die Web-Oberfläche, MQTT (Entität und Befehl in `mqtt.ts`) und die README.
- **MQTT-Entitäten** brauchen eine stabile `unique_id` und `default_entity_id` (`<komponente>.regalblick_<name>`), damit Automationen der Nutzer nicht brechen. Bestehende IDs nicht umbenennen.
- **Gespeicherte Daten:** Felder in `state.json` nur ergänzen und beim Laden mit Standardwerten auffüllen (`store.load()`), nichts stillschweigend verwerfen. Umbauten unter `### Daten` in `CHANGELOG.md`.
- Die Web-Oberfläche lädt nichts aus dem Netz (keine CDN-Skripte, keine Web-Fonts); sie läuft im Heimnetz, oft ohne Internet.
- Texte für Nutzer auf Deutsch, Code-Bezeichner auf Englisch wie im Bestand.

## Arbeitsweise

- `pnpm dev` startet den Server mit Neuladen, Daten unter `./data`.
- Vor jedem Pull Request: `pnpm lint && pnpm typecheck && pnpm test && pnpm build`.
- Änderungen, die Nutzer merken, unter „Unveröffentlicht“ in `CHANGELOG.md` eintragen.
- Pull Requests gegen `master`, Merge per Squash.
