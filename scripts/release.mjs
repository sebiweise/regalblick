// Release-Hilfen für die GitHub-Workflows (auch lokal nutzbar).
//
//   node scripts/release.mjs vorbereiten <patch|minor|major> [datum]
//     Trägt „Unveröffentlicht“ als neue Version in CHANGELOG.md ein, erhöht die
//     Version in package.json und gibt die neue Version aus.
//   node scripts/release.mjs notizen [version]
//     Gibt den Abschnitt der Version (Standard: package.json) als Markdown aus.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const changelogPfad = path.join(root, "CHANGELOG.md");
const packagePfad = path.join(root, "package.json");
const kindlePfad = path.join(root, "kindle/extensions/regalblick/config.xml");
const appPfad = path.join(root, "homeassistant/regalblick");
const UNVEROEFFENTLICHT = "## [Unveröffentlicht]";

function fehler(text) {
  console.error(text);
  process.exit(1);
}

/** Zerlegt CHANGELOG.md in Abschnitte je Version (version null = Unveröffentlicht). */
function abschnitte(text) {
  const liste = [];
  let aktuell;
  for (const zeile of text.split("\n")) {
    const kopf = zeile.match(/^## \[(.+?)\]/);
    if (kopf) {
      aktuell = { version: kopf[1] === "Unveröffentlicht" ? null : kopf[1], zeilen: [] };
      liste.push(aktuell);
    } else if (aktuell) {
      aktuell.zeilen.push(zeile);
    }
  }
  return liste;
}

const inhalt = (abschnitt) => abschnitt.zeilen.join("\n").trim();
const istLeer = (abschnitt) => !abschnitt || !/^[ \t]*[-*] /m.test(inhalt(abschnitt));

function versionErhoehen(version, art) {
  const [major, minor, patch] = version.split(".").map(Number);
  if (art === "major") return `${major + 1}.0.0`;
  if (art === "minor") return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

const [befehl, ...argumente] = process.argv.slice(2);
const changelog = readFileSync(changelogPfad, "utf8");
const paket = readFileSync(packagePfad, "utf8");
const version = JSON.parse(paket).version;

if (befehl === "vorbereiten") {
  const [art, datum = new Date().toISOString().slice(0, 10)] = argumente;
  if (!["patch", "minor", "major"].includes(art)) fehler("Art fehlt: patch, minor oder major.");
  const liste = abschnitte(changelog);
  if (istLeer(liste.find((a) => a.version === null))) {
    fehler("CHANGELOG.md: Unter „Unveröffentlicht“ steht nichts. Ohne Änderungen kein Release.");
  }
  const neu = versionErhoehen(version, art);
  if (liste.some((a) => a.version === neu)) fehler(`Version ${neu} steht schon in CHANGELOG.md.`);
  if (!changelog.includes(UNVEROEFFENTLICHT)) fehler(`CHANGELOG.md: Überschrift „${UNVEROEFFENTLICHT}“ fehlt.`);
  writeFileSync(changelogPfad, changelog.replace(UNVEROEFFENTLICHT, `${UNVEROEFFENTLICHT}\n\n## [${neu}] - ${datum}`));
  writeFileSync(packagePfad, paket.replace(`"version": "${version}"`, `"version": "${neu}"`));
  // Version der Kindle-Erweiterung mitziehen
  const kindle = readFileSync(kindlePfad, "utf8");
  writeFileSync(kindlePfad, kindle.replace(/<version>[^<]*<\/version>/, `<version>${neu}</version>`));
  // Home-Assistant-App: Version und Tag des Images, auf dem sie aufbaut
  const appConfig = path.join(appPfad, "config.yaml");
  writeFileSync(appConfig, readFileSync(appConfig, "utf8").replace(/^version: .*$/m, `version: "${neu}"`));
  const appDocker = path.join(appPfad, "Dockerfile");
  const zeilen = readFileSync(appDocker, "utf8").split("\n");
  const from = zeilen.findIndex((z) => z.startsWith("FROM "));
  if (from < 0) fehler(`${appDocker}: FROM fehlt.`);
  zeilen[from] = `${zeilen[from].slice(0, zeilen[from].lastIndexOf(":") + 1)}${neu}`;
  writeFileSync(appDocker, zeilen.join("\n"));
  console.log(neu);
} else if (befehl === "notizen") {
  const gesucht = argumente[0] ?? version;
  const abschnitt = abschnitte(changelog).find((a) => a.version === gesucht);
  if (!abschnitt) fehler(`Version ${gesucht} fehlt in CHANGELOG.md.`);
  console.log(inhalt(abschnitt));
} else {
  fehler("Befehl: vorbereiten <patch|minor|major> | notizen [version]");
}
