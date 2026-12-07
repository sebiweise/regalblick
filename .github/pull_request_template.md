## Worum geht es?

<!-- Kurz: Was ändert sich am Display, in der Oberfläche oder in Home Assistant? Verweis auf Issue, z. B. „Schließt #12“. -->

## Prüfliste

- [ ] `/kindle.png` bleibt ein 8-Bit-Graustufen-PNG ohne Alpha in Displaygröße (Test in `render.test.ts`)
- [ ] Kindle-Skripte sind POSIX-`sh` (BusyBox), mit LF-Zeilenenden, und brauchen nichts außer der Kindle-Firmware
- [ ] Neue Einstellungen gibt es in Web-Oberfläche, API und MQTT, und sie stehen in der README
- [ ] Neue HA-Entitäten haben eine stabile `unique_id` und `default_entity_id`
- [ ] `CHANGELOG.md` unter „Unveröffentlicht“ ergänzt; Umbauten gespeicherter Daten unter „Daten“
- [ ] Texte auf Deutsch
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` und `pnpm build` laufen

## Auf einem Kindle getestet?

<!-- Modell und Firmware, z. B. Paperwhite 11. Gen, 5.19.2. Oder: nur Server geändert. -->

## Screenshots

<!-- Bei Änderungen an Oberfläche oder Bild: Web-Oberfläche und /kindle.png. -->
