# Mitmachen bei Regalblick

Danke, dass du Regalblick verbessern willst. Die wichtigsten Regeln stehen in [AGENTS.md](AGENTS.md).

## Fragen, Fehler, Ideen

- Fehler und Wünsche über die [Issue-Vorlagen](https://github.com/sebiweise/regalblick/issues/new/choose). Bei Problemen mit dem Kindle bitte Modell, Firmware und einen Auszug aus `regalblick.log` mitschicken.
- Sicherheitsprobleme vertraulich, siehe [SECURITY.md](SECURITY.md).
- Keine Zugangsdaten (MQTT, WLAN, Passwörter) in Issues oder Pull Requests.

## Entwicklung

```bash
npm install -g pnpm@12   # Corepack fehlt ab Node.js 25
pnpm install
pnpm dev       # Server mit Neuladen auf :8080, Daten in ./data
pnpm dev:web   # Web-Oberfläche mit Neuladen auf :5173 (zweites Terminal)
```

Die Oberfläche läuft dann unter <http://localhost:5173>. Unter <http://localhost:8080> liefert der Server die zuletzt mit `pnpm build` gebaute Oberfläche aus. Für die MQTT-Anbindung `MQTT_URL` setzen, z. B. auf einen lokalen Mosquitto.

Vor jedem Pull Request:

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

Wer `src/db/schema.ts` ändert, erzeugt die Migration mit `pnpm db:generate` und committet sie aus `drizzle/` mit.

Kindle-Skripte zusätzlich mit `shellcheck -s sh kindle/extensions/regalblick/bin/*.sh kindle/extensions/regalblick/config.sh kindle/documents/*.sh` prüfen und, wenn möglich, auf einem echten Gerät testen.

## Pull Requests

- Ein Thema je Pull Request, Beschreibung auf Deutsch.
- Änderungen, die Nutzer merken, unter **Unveröffentlicht** in [CHANGELOG.md](CHANGELOG.md) eintragen. Alles, was gespeicherte Daten umbaut, gehört unter `### Daten`. Der CI-Job „Changelog-Eintrag“ meldet einen Pull Request, der Server, Oberfläche oder Kindle-Skripte ändert, aber `CHANGELOG.md` nicht; bei Änderungen ohne Auswirkung für Nutzer das Label `kein-changelog` setzen. Dependabot- und Release-PRs sind ausgenommen.
- Die CI (Lint, Typen, Tests, Build, Kindle-Skripte, Docker) muss grün sein.
- Gemergt wird per Squash.
- Mit dem Einreichen stimmst du zu, dass dein Beitrag unter der [MIT-Lizenz](LICENSE) steht.

## Releases

Versionen folgen [Semantic Versioning](https://semver.org/lang/de/): `patch` nur für Fehlerbehebungen, `minor` für neue Funktionen, `major` für Änderungen, nach denen bestehende Installationen, Automationen oder Kindle-Skripte angepasst werden müssen.

1. Unter **Actions → Release vorbereiten → Run workflow** die Art wählen. Der Workflow macht aus „Unveröffentlicht“ in `CHANGELOG.md` die neue Version, erhöht `version` in `package.json` und öffnet den Pull Request „Release vX.Y.Z“. Die CI für diesen Pull Request startet er selbst.
2. Pull Request prüfen und mergen.
3. Nach dem Merge legt der Workflow **Release** das Tag `vX.Y.Z` und das GitHub-Release mit dem Abschnitt aus `CHANGELOG.md` und `regalblick-kindle-X.Y.Z.zip` an und veröffentlicht das Docker-Image `ghcr.io/sebiweise/regalblick`.

Lokal geht Schritt 1 auch mit `node scripts/release.mjs vorbereiten minor`.

Einmalig in den Repository-Einstellungen: unter **Settings → Actions → General** „Allow GitHub Actions to create and approve pull requests“ einschalten. Das Paket `regalblick` ist nach dem ersten Release unter **Packages** zunächst privat und muss dort auf „Public“ gestellt werden, damit `docker pull` ohne Anmeldung geht.
