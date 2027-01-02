# Änderungen

Alle wichtigen Änderungen an Regalblick stehen hier.

Regeln für diese Datei:

- Jeder Pull Request trägt seine Änderung unter **Unveröffentlicht** ein, in Worten für Nutzer.
- Gruppen: `### Neu`, `### Geändert`, `### Behoben`, `### Entfernt` und `### Daten`.
- Unter `### Daten` steht alles, was beim Update gespeicherte Daten (Datenbank `regalblick.db`, früher `state.json`, Cover-Ordner) umbaut oder verwirft.
- Versionen folgen [Semantic Versioning](https://semver.org/lang/de/). Ein Release legt der Workflow „Release vorbereiten“ an, siehe [CONTRIBUTING.md](CONTRIBUTING.md#releases).

## [Unveröffentlicht]

## [0.6.0] - 2027-01-02

### Neu

- Import aus Bookie: Bei jedem Buch ohne Cover öffnet „Im Web suchen“ eine Bildersuche nach Titel und Autor:in. Das gefundene Bild lässt sich direkt daneben hochladen.

### Behoben

- Suche per ISBN: Der erste Treffer zeigt jetzt das Cover genau der eingegebenen Ausgabe. Bisher kam das Cover irgendeiner Ausgabe des Buchs, oft in einer anderen Sprache.
- Import aus Bookie: Findet mehr Cover, weil Bücher mit dem Namen der Reihe im Titel („Titel - Reihe“ oder „Reihe - Titel“) auch ohne ihn gesucht werden. Dafür den Export einfach noch einmal importieren.

## [0.5.0] - 2027-01-02

### Neu

- Import aus Bookie: Unter „Inhalt hinzufügen“ › „Import“ den Bibliotheks-Export der App auswählen und Listen aussuchen. Cover kommen von Open Library, für die übrigen Bücher lässt sich gleich ein eigenes Bild hochladen. Ein späterer Export ergänzt nur neue Bücher und aktualisiert „Gerade gelesen“; eigene Titel, Bilder und von Hand angelegte Einträge bleiben.

### Behoben

- Web-Oberfläche: Lange Titel und Namen drücken Karten und Spalten nicht mehr auf, dadurch überlappt nichts mehr. Auf dem Smartphone und auf schmalen Tablets stehen zwei Cover nebeneinander, die Schilder „Aktuell“ und „Gerade gelesen“ verdecken sich nicht mehr, lange Gruppennamen werden im Auswahlfeld gekürzt, und Dialoge lassen sich auf niedrigen Bildschirmen scrollen.

## [0.4.0] - 2026-12-26

### Neu

- Kindle: Regalblick startet auf aktueller Firmware direkt aus der Bibliothek (Scriptlet `documents/regalblick.sh` im Kindle-ZIP). KUAL funktioniert dort nicht mehr und ist nicht mehr nötig; auf älteren Kindles bleibt der Start über KUAL.

### Geändert

- Anleitung für den Kindle überarbeitet: Schutz vor Updates vor dem Jailbreak, Start über das Scriptlet, Server hinter einem Reverse Proxy und eine Liste getesteter Modelle (Paperwhite 11. Gen. mit Firmware 5.19.2, Modi `plugged` und `battery`).

### Behoben

- Kindle im Akku-Modus: Auf dem Paperwhite (11. Gen.) schlief der Kindle nicht ein und fragte den Server alle paar Sekunden. Das Skript findet die Uhr zum Aufwecken jetzt selbst und schaltet das WLAN vor dem Schlafen aus. Klappt der Schlaf trotzdem nicht, wartet es `MIN_SLEEP` Sekunden und schreibt den Grund ins Log.

## [0.3.0] - 2026-12-07

### Geändert

- Home-Assistant-App: Backups halten die App kurz an, damit die Datenbank vollständig gesichert wird. Displays zeigen in der Zeit weiter ihr letztes Bild.

### Daten

- Cover, Gruppen und Displays liegen jetzt in einer SQLite-Datenbank (`regalblick.db` im Datenordner) statt in `state.json`. Die Übernahme startet nicht von selbst: Nach dem Update zeigt die Web-Oberfläche die Seite „Datenübernahme“. Dort lässt sich die `state.json` herunterladen; nach der Bestätigung, dass ein Backup existiert, übernimmt „Übernahme starten“ die Daten, prüft sie und löscht danach die `state.json`. Bis dahin zeigen Displays weiter ihre Bilder, Änderungen über Oberfläche und API sind gesperrt, und Akkustände oder Wechsel des aktuellen Covers werden erst mit der Übernahme gespeichert. Zurück zu 0.2: `regalblick.db` löschen und die heruntergeladene Datei als `state.json` in den Datenordner legen; Änderungen seit dem Update gehen dabei verloren.

## [0.2.1] - 2026-12-07

### Neu

- Fußzeile mit der laufenden Version und Installationsart (Docker, Home-Assistant-App), Links zu Anleitung, Änderungen, Releases und Lizenz. „Fehler melden“ öffnet ein GitHub-Issue mit der Vorlage und trägt die Version schon ein; „Wunsch äußern“ ebenso mit der Vorlage für Wünsche.
- Darstellung wählbar: System, Hell oder Dunkel. Die Wahl gilt für diesen Browser; ohne Wahl folgt die Oberfläche wie bisher dem System.

## [0.2.0] - 2026-12-07

### Neu

- Home-Assistant-App: Das Repository lässt sich in Home Assistant als App-Repository eintragen. Die App zeigt die Oberfläche in der Seitenleiste (Ingress, ohne eigenes Passwort), verbindet sich von selbst mit dem MQTT-Broker von Home Assistant und erkennt die Adresse für Displays. Optionen für Passwort, eigenen Broker und Displaygröße.
- Neue Inhaltsarten neben Buchcovern: eigene Bilder, Zitate und kurze Texte (als Schrift gerendert, die Größe passt sich der Länge an) und „Gerade gelesen“ (Cover mit Titel, Autor:in und optionalem Fortschrittsbalken). Anlegen unter „Inhalt hinzufügen“ (Hochladen als Buchcover oder eigenes Bild, Zitat, Gerade gelesen), bearbeiten je Art in der Bibliothek, zum Beispiel den Fortschritt. In Home Assistant erscheinen sie in der Auswahl des aktuellen Covers.
- Seiten für die Suche bei Open Library und für die Cover-Liste (24 je Seite). Die API liefert die Bibliothek mit `GET /api/covers?page=…&pageSize=…&q=…` ebenfalls seitenweise.
- Formulare prüfen Eingaben schon beim Tippen und zeigen die Meldung direkt am Feld, etwa „Mindestens 1 Minute.“ beim Intervall oder „Bitte einen Namen eingeben.“ beim Umbenennen. Server und Oberfläche nutzen dieselben Regeln.
- Bücher nach Titel, Autor:in oder ISBN bei Open Library suchen: Treffer mit Cover-Vorschau, ein Klick fügt das Buch hinzu. Findet die Suche zu einer ISBN nichts, holt ein Knopf das Cover direkt über die ISBN.
- Filter über der Cover-Liste: findet Cover nach Titel oder Autor:in, auch ohne Umlaute („schatzing“ findet „Schätzing“).

### Geändert

- Die Cover-Liste heißt jetzt „Bibliothek“ und lässt sich zusätzlich nach Art filtern.
- „Cover hinzufügen“ hat jetzt die Bereiche „Suchen“ und „Bild hochladen“; das eigene ISBN-Feld entfällt, die Suche nimmt ISBNs mit.
- Umgebungsvariablen werden beim Start geprüft. Ein ungültiger Wert, etwa `PORT=abc` oder `MQTT_URL` ohne `mqtt://`, beendet den Server mit einer verständlichen Liste, statt still den Standardwert zu nehmen.
- API: Ungültige Eingaben werden mit 400 und einer verständlichen Meldung abgelehnt, statt still korrigiert oder ignoriert zu werden. Schalter wie `paused` müssen `true`/`false` sein; bisher wurde `"false"` als eingeschaltet gelesen.
- Web-Oberfläche neu gebaut (React mit shadcn/ui): Knöpfe, Auswahlmenüs und Felder haben überall dieselbe Höhe, Symbole statt Schriftzeichen auf den Knöpfen, eigene Auswahlmenüs und Dialoge in den Farben von Regalblick. Funktionen und Adressen bleiben gleich.

### Daten

- Inhalte in `state.json` haben jetzt das Feld `kind`. Bestehende Cover bekommen beim ersten Start `kind: "cover"`; sonst ändert sich nichts.

## [0.1.1] - 2026-12-07

### Behoben

- Web-Oberfläche ohne Maus bedienbar: Bild für den Upload auswählen und ein Cover sofort anzeigen gehen jetzt auch per Tastatur, mit sichtbarem Fokus.
- Screenreader lesen die Symbol-Knöpfe (✎, ✕, ↑, ↓) mit ihrer Aktion und dem Cover- oder Display-Namen vor statt nur des Zeichens.
- Löschen-Knöpfe sind im dunklen Erscheinungsbild wieder gut lesbar.
- Meldungen wie „Cover hinzugefügt.“ und Fehler werden von Screenreadern vorgelesen; Fehler beim Hochladen und bei der ISBN stehen zusätzlich direkt am Formular.
- Das automatische Aktualisieren alle 30 Sekunden setzt den Fokus nicht mehr zurück und schließt keine offenen Auswahlfelder mehr.
- Eingabefelder heben sich deutlicher vom Hintergrund ab.
- Auf Touch-Geräten sind Knöpfe mindestens 44 × 44 px groß, Löschen steht in der Cover-Karte abgesetzt von den anderen Knöpfen.

### Geändert

- Ein Display entfernen fragt nicht mehr nach: Meldet es sich wieder, erscheint es von selbst in „Standard“.
- Die Vorschau der Gruppe steckt in einem Rahmen wie ein E-Reader im Regal; Abschnittstitel stehen in normaler Schreibweise, der Untertitel im Kopf entfällt.
- Auf Touch-Geräten heißt die Upload-Fläche „Bild auswählen“ statt „Bild hierher ziehen“.
- Titel und Autor:in eines Covers ändern sich in einem Dialog mit beiden Feldern, statt in zwei Browser-Abfragen nacheinander; Gruppen und Displays werden im selben Dialog benannt.

## [0.1.0] - 2026-12-07

### Neu

- Erste Version: Server mit Web-Oberfläche zum Hochladen, Sortieren und Anzeigen von Buchcovern, Cover per ISBN von Open Library.
- Automatische Rotation mit Intervall, Pause und Zufallsmodus; Titel und Autor:in lassen sich unter dem Cover einblenden.
- Bild für den Kindle unter `/kindle.png` als 8-Bit-Graustufen-PNG in Displaygröße; der Kindle meldet Akkustand und letzten Abruf zurück.
- Home Assistant per MQTT Discovery: Cover-Auswahl, Weiter/Zurück, Pause, Zufall, Titel, Intervall, Vorschau, Akku und nächster Wechsel.
- KUAL-Erweiterung für gejailbreakte Kindles mit Akku-Modus (schläft bis zum nächsten Wechsel) und Dauerstrom-Modus.
- Docker-Image und `compose.yaml`; Konfiguration über `.env` (Vorlage `.env.example`).
- Mehrere Displays: Jedes Gerät meldet sich mit eigener ID unter `/display/<id>/…` an und erscheint in der Web-Oberfläche mit Akku, Größe und letztem Abruf.
- Gruppen: Displays einer Gruppe zeigen dasselbe Cover; jede Gruppe hat eigene Cover-Auswahl, Intervall, Pause, Zufall und Titel-Einstellung.
- Drehung je Display, fest eingestellt oder vom Gerät gemeldet; quer stehende Displays bekommen ein im Querformat gestaltetes Bild.
- Andere Displays: Vollbild-Anzeige für Tablets und Browser unter `/display/<id>`, die sich beim Drehen anpasst, sowie 1-Bit-BMP für ESP32-E-Paper.
- Kindle-Skript: `DISPLAY_ID` und Erkennung der Displaygröße über `eips -i`; Gruppe und Drehung kommen vom Server.
- Home Assistant: je Gruppe und je Display ein eigenes Gerät; Displays lassen sich dort einer Gruppe zuordnen und drehen.

### Daten

- `state.json` aus der Entwicklungsversion wird beim Start umgebaut: Einstellungen und aktuelles Cover werden zur Gruppe „Standard“, der bisherige Kindle wird zum Display `kindle`.
