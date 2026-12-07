import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { dbFile } from "./db/index.js";
import { DEFAULT_DISPLAY_ID, DEFAULT_GROUP_ID, MAX_DISPLAYS, stateFile, store } from "./store.js";

const std = () => store.defaultGroup;
/** Zustand wie in der API (ohne undefined-Felder) */
const snap = () => JSON.parse(JSON.stringify(store.snapshot())) as unknown;
const exists = (file: string) =>
  fs.access(file).then(
    () => true,
    () => false,
  );

/** Leerer Datenordner wie bei einer Neuinstallation; alle Testdateien teilen sich einen. */
async function resetData(): Promise<void> {
  store.close();
  await fs.mkdir(path.dirname(dbFile), { recursive: true });
  for (const f of [dbFile, `${dbFile}-wal`, `${dbFile}-shm`, stateFile]) await fs.rm(f, { force: true });
}

describe("store: Übernahme alter Daten", () => {
  it("macht aus Einstellungen und Kindle der Version 0.0.0 Standardgruppe und Display", async () => {
    await resetData();
    await fs.writeFile(
      stateFile,
      JSON.stringify({
        covers: [{ id: "alt", title: "Altes Buch", file: "alt.jpg", addedAt: "2026-01-01T00:00:00.000Z" }],
        currentId: "alt",
        currentSince: "2026-01-01T00:00:00.000Z",
        settings: { intervalMinutes: 15, paused: true },
        kindle: { lastSeen: "2026-01-02T00:00:00.000Z", battery: 42 },
      }),
    );
    await store.load();

    expect(store.groups.map((g) => g.id)).toEqual([DEFAULT_GROUP_ID]);
    expect(std().settings).toEqual({ intervalMinutes: 15, paused: true, showCaption: false, shuffle: false });
    expect(std().currentId).toBe("alt");
    expect(std().coverIds).toBeNull();
    expect(store.getDisplay(DEFAULT_DISPLAY_ID)).toMatchObject({ battery: 42, groupId: DEFAULT_GROUP_ID, rotation: "device" });
  });

  it("übernimmt erst nach Bestätigung, prüft und löscht dann die state.json", async () => {
    // Fortsetzung: Daten aus state.json sind geladen, aber noch nicht in der Datenbank
    expect(store.migrationStatus()).toEqual({ pending: true, covers: 1, groups: 1, displays: 1 });
    expect(await exists(stateFile)).toBe(true);

    // Displays laufen weiter; Änderungen bleiben bis zur Übernahme im Speicher
    await store.reportDisplay(DEFAULT_DISPLAY_ID, { battery: 30 });
    await store.reportDisplay("neu", {});
    await store.load(); // Neustart ohne Übernahme: wieder aus der Datei, nichts gespeichert
    expect(store.migrationPending).toBe(true);
    expect(store.getDisplay(DEFAULT_DISPLAY_ID)?.battery).toBe(42);
    expect(store.getDisplay("neu")).toBeUndefined();

    await store.reportDisplay(DEFAULT_DISPLAY_ID, { battery: 30 });
    expect(await store.migrateStateFile()).toEqual({ covers: 1, groups: 1, displays: 1, removedFile: true });
    expect(store.migrationPending).toBe(false);
    expect(await exists(stateFile)).toBe(false);
    await expect(store.migrateStateFile()).rejects.toThrow();

    await store.load();
    expect(store.migrationPending).toBe(false);
    expect(store.getDisplay(DEFAULT_DISPLAY_ID)?.battery).toBe(30); // Stand bei der Übernahme
    expect(std().settings).toEqual({ intervalMinutes: 15, paused: true, showCaption: false, shuffle: false });
  });

  it("übernimmt Gruppen, Auswahl und Displays und löst Verweise auf fehlende Cover", async () => {
    await resetData();
    await fs.writeFile(
      stateFile,
      JSON.stringify({
        covers: [
          // „Gerade gelesen“ vor seinem Buch, und eines ohne Buch
          { id: "r", kind: "reading", title: "", bookId: "b", progress: 40, addedAt: "2026-01-01T00:00:00.000Z" },
          { id: "b", kind: "cover", title: "Buch", file: "b.jpg", addedAt: "2026-01-01T00:00:00.000Z" },
          { id: "q", kind: "quote", title: "", text: "Satz", addedAt: "2026-01-01T00:00:00.000Z" },
          { id: "lose", kind: "reading", title: "", bookId: "weg", addedAt: "2026-01-01T00:00:00.000Z" },
        ],
        groups: [
          { id: "standard", name: "Standard", coverIds: null, settings: { intervalMinutes: 5 }, currentId: "weg" },
          { id: "flur", name: "Flur", coverIds: ["q", "weg", "b", "q"], settings: { shuffle: true }, currentId: "q" },
        ],
        displays: [
          { id: "kindle", name: "Kindle", groupId: "flur", rotation: 90, battery: 12 },
          { id: "tablet", name: "Tablet", groupId: "gibt-es-nicht", rotation: "device" },
        ],
      }),
    );
    await store.load();

    expect(store.covers.map((c) => c.id)).toEqual(["r", "b", "q", "lose"]);
    expect(store.getCover("r")).toMatchObject({ bookId: "b", progress: 40 });
    expect(store.getCover("lose")?.bookId).toBeUndefined();
    expect(std().settings.intervalMinutes).toBe(5);
    expect(std().currentId).toBe("r"); // fehlendes Cover: das erste der Gruppe
    expect(store.getGroup("flur")).toMatchObject({ coverIds: ["b", "q"], currentId: "q", settings: { shuffle: true } });
    expect(store.getDisplay("kindle")).toMatchObject({ groupId: "flur", rotation: 90, battery: 12 });
    expect(store.getDisplay("tablet")?.groupId).toBe(DEFAULT_GROUP_ID);

    // Beim nächsten Start kommt alles aus der Datenbank
    await store.migrateStateFile();
    const before = snap();
    await store.load();
    expect(snap()).toEqual(before);
  });
});

describe("store", () => {
  it("startet ohne state.json mit der Standardgruppe", async () => {
    await resetData();
    await store.load();
    expect(store.groups).toHaveLength(1);
    expect(store.displays).toHaveLength(0);
    expect(store.current(std())).toBeUndefined();
  });

  it("setzt das erste Cover als aktuelles", async () => {
    const a = await store.addCover({ title: "Erstes Buch", file: "a.jpg" });
    expect(store.current(std())?.id).toBe(a.id);
    expect(store.nextChangeAt(std())).toBeUndefined(); // mit einem Cover keine Rotation
  });

  it("blättert vorwärts und rückwärts im Kreis", async () => {
    const b = await store.addCover({ title: "Zweites Buch", author: "  Autorin  ", file: "b.jpg" });
    expect(b.author).toBe("Autorin");
    const first = store.covers[0]!.id;
    await store.step(DEFAULT_GROUP_ID, 1);
    expect(store.current(std())?.id).toBe(b.id);
    await store.step(DEFAULT_GROUP_ID, 1);
    expect(store.current(std())?.id).toBe(first);
    await store.step(DEFAULT_GROUP_ID, -1);
    expect(store.current(std())?.id).toBe(b.id);
  });

  it("plant den nächsten Wechsel nach dem Intervall und nicht bei Pause", async () => {
    await store.updateGroup(DEFAULT_GROUP_ID, { intervalMinutes: 30, paused: false });
    const since = new Date(std().currentSince!).getTime();
    expect(store.nextChangeAt(std())?.getTime()).toBe(since + 30 * 60_000);
    await store.updateGroup(DEFAULT_GROUP_ID, { paused: true });
    expect(store.nextChangeAt(std())).toBeUndefined();
    await store.updateGroup(DEFAULT_GROUP_ID, { paused: false });
  });

  it("begrenzt das Intervall auf sinnvolle Werte", async () => {
    await store.updateGroup(DEFAULT_GROUP_ID, { intervalMinutes: 0 });
    expect(std().settings.intervalMinutes).toBe(1);
    await store.updateGroup(DEFAULT_GROUP_ID, { intervalMinutes: 999_999 });
    expect(std().settings.intervalMinutes).toBe(7 * 24 * 60);
  });

  it("wählt beim Löschen des aktuellen Covers ein anderes", async () => {
    const current = store.current(std())!;
    await store.removeCover(current.id);
    expect(store.current(std())).toBeDefined();
    expect(store.current(std())?.id).not.toBe(current.id);
  });

  it("ändert die Reihenfolge", async () => {
    const c = await store.addCover({ title: "Drittes Buch", file: "c.jpg" });
    expect(await store.moveCover(c.id, "up")).toBe(true);
    expect(store.covers[0]!.id).toBe(c.id);
    expect(await store.moveCover(c.id, "up")).toBe(false);
  });

  it("speichert in der Datenbank und lädt nach einem Neustart dasselbe", async () => {
    expect(await exists(dbFile)).toBe(true);
    expect(await exists(stateFile)).toBe(false);
    const before = snap();
    await store.load();
    expect(snap()).toEqual(before);
  });
});

describe("store: Gruppen", () => {
  it("legt Gruppen mit stabiler ID aus dem Namen an", async () => {
    const g = (await store.createGroup("Wohnzimmer Ä"))!;
    expect(g.id).toBe("wohnzimmer-ae");
    const again = (await store.createGroup("Wohnzimmer Ä"))!;
    expect(again.id).toBe("wohnzimmer-ae-2");
    await store.updateGroup(g.id, { name: "Anders" });
    expect(store.getGroup(g.id)?.name).toBe("Anders");
    await store.deleteGroup(again.id);
  });

  it("rotiert nur durch die ausgewählten Cover, unabhängig von anderen Gruppen", async () => {
    const [x, y] = store.covers;
    const z = await store.addCover({ title: "Viertes Buch", file: "d.jpg" });
    const g = (await store.createGroup("Auswahl"))!;
    await store.updateGroup(g.id, { coverIds: [z.id, x!.id, "gibt-es-nicht"] });
    // Reihenfolge der Bibliothek, unbekannte IDs fallen weg
    expect(store.getGroup(g.id)?.coverIds).toEqual([x!.id, z.id]);
    expect(store.current(store.getGroup(g.id)!)?.id).toBe(x!.id);

    const before = std().currentId;
    await store.step(g.id, 1);
    expect(store.current(store.getGroup(g.id)!)?.id).toBe(z.id);
    expect(std().currentId).toBe(before);

    expect(await store.setCurrent(g.id, y!.id)).toBe(false); // nicht in der Gruppe
  });

  it("rückt beim Löschen eines Covers in jeder Gruppe nach", async () => {
    const g = store.getGroup("auswahl")!;
    const shown = g.currentId!;
    await store.removeCover(shown);
    expect(g.coverIds).not.toContain(shown);
    expect(g.currentId).toBeDefined();
    expect(g.currentId).not.toBe(shown);
  });

  it("schützt die Standardgruppe und verschiebt Displays gelöschter Gruppen", async () => {
    expect(await store.deleteGroup(DEFAULT_GROUP_ID)).toBe(false);
    await store.reportDisplay("flur", {});
    await store.updateDisplay("flur", { groupId: "auswahl" });
    expect(store.groupOf("flur").id).toBe("auswahl");
    await store.deleteGroup("auswahl");
    expect(store.getDisplay("flur")?.groupId).toBe(DEFAULT_GROUP_ID);
  });

  it("behält Auswahl, Reihenfolge und Displays über einen Neustart", async () => {
    const [first, second] = store.covers;
    const g = (await store.createGroup("Neustart"))!;
    await store.updateGroup(g.id, { coverIds: [second!.id], showCaption: true });
    await store.updateGroup(DEFAULT_GROUP_ID, { coverIds: [] });
    await store.moveCover(second!.id, "up");
    await store.updateDisplay("flur", { groupId: g.id, rotation: 180, width: 600, height: 800 });
    const before = snap();

    await store.load();
    expect(snap()).toEqual(before);
    expect(store.covers.slice(0, 2).map((c) => c.id)).toEqual([second!.id, first!.id]);
    expect(std().coverIds).toEqual([]);
    expect(store.getGroup(g.id)?.coverIds).toEqual([second!.id]);
    expect(store.getDisplay("flur")).toMatchObject({ groupId: g.id, rotation: 180, width: 600 });

    // Gelöschte Gruppe: Display landet auch in der Datenbank in der Standardgruppe
    await store.updateGroup(DEFAULT_GROUP_ID, { coverIds: null });
    await store.deleteGroup(g.id);
    await store.load();
    expect(store.getDisplay("flur")?.groupId).toBe(DEFAULT_GROUP_ID);
  });
});

describe("store: Displays", () => {
  it("meldet Displays beim ersten Abruf an und merkt sich Größe, Drehung und Akku", async () => {
    const d = (await store.reportDisplay("wohnzimmer", { width: 758, height: 1024, rotation: 90, battery: 80 }))!;
    expect(d).toMatchObject({ name: "wohnzimmer", groupId: DEFAULT_GROUP_ID, rotation: "device", reportedRotation: 90 });
    expect(d.width).toBe(758);
    expect(d.lastSeen).toBeDefined();
  });

  it("lehnt ungültige IDs ab", async () => {
    expect(await store.reportDisplay("Mit Leerzeichen", {})).toBeUndefined();
    expect(await store.reportDisplay("../etc", {})).toBeUndefined();
  });

  it("ändert Name, Drehung und Größe, ignoriert Unsinn", async () => {
    await store.updateDisplay("wohnzimmer", { name: "Regal oben", rotation: 270, width: 10, height: 99_999 });
    const d = store.getDisplay("wohnzimmer")!;
    expect(d.name).toBe("Regal oben");
    expect(d.rotation).toBe(270);
    expect(d.width).toBe(758); // ungültige Größe nicht übernommen
    await store.updateDisplay("wohnzimmer", { rotation: 45, groupId: "gibt-es-nicht" });
    expect(d.rotation).toBe(270);
    expect(d.groupId).toBe(DEFAULT_GROUP_ID);
  });

  it("begrenzt die Zahl der Displays", async () => {
    for (let i = store.displays.length; i < MAX_DISPLAYS; i++) await store.reportDisplay(`d${i}`, {});
    expect(await store.reportDisplay("eins-zu-viel", {})).toBeUndefined();
    expect(await store.reportDisplay("wohnzimmer", {})).toBeDefined(); // bekannte gehen weiter
    for (const d of [...store.displays]) if (/^d\d+$/.test(d.id)) await store.deleteDisplay(d.id);
  });
});

describe("store: Inhaltsarten", () => {
  it("macht aus Covern ohne Art beim Laden Buchcover", async () => {
    await resetData();
    await fs.writeFile(
      stateFile,
      JSON.stringify({ covers: [{ id: "alt", title: "Altes Buch", file: "alt.jpg", addedAt: "2026-01-01T00:00:00.000Z" }] }),
    );
    await store.load();
    expect(store.getCover("alt")?.kind).toBe("cover");
    await store.migrateStateFile();
    await store.load();
    expect(store.getCover("alt")?.kind).toBe("cover");
  });

  it("legt Zitate ohne Titel an und behält beim Bearbeiten den Text, wenn der neue leer ist", async () => {
    const q = await store.addCover({ kind: "quote", text: "  Ein Satz.  ", author: "Jemand" });
    expect(q).toMatchObject({ kind: "quote", title: "", text: "Ein Satz.", author: "Jemand" });
    await store.updateCover(q.id, { text: "  ", title: "Quelle" });
    expect(store.getCover(q.id)).toMatchObject({ text: "Ein Satz.", title: "Quelle" });
  });

  it("löscht mit einem Buch auch seine „Gerade gelesen“-Einträge", async () => {
    const book = await store.addCover({ kind: "cover", title: "Buch", file: "buch.jpg" });
    const other = await store.addCover({ kind: "cover", title: "Anderes", file: "anderes.jpg" });
    const reading = await store.addCover({ kind: "reading", bookId: book.id, progress: 10 });
    const keep = await store.addCover({ kind: "reading", bookId: other.id });
    const removed = await store.removeCover(book.id);
    expect(removed.map((r) => r.id)).toEqual([book.id, reading.id]);
    expect(store.getCover(reading.id)).toBeUndefined();
    expect(store.getCover(keep.id)).toBeDefined();
    expect(await store.removeCover("gibt-es-nicht")).toEqual([]);
  });

  it("ändert bei „Gerade gelesen“ Fortschritt und Buch, aber nur auf Cover mit Bild", async () => {
    const book = await store.addCover({ kind: "cover", title: "Buch", file: "buch.jpg" });
    const quote = await store.addCover({ kind: "quote", text: "Kein Buch" });
    const reading = await store.addCover({ kind: "reading", bookId: book.id, progress: 10 });
    await store.updateCover(reading.id, { progress: 55, bookId: quote.id });
    expect(store.getCover(reading.id)).toMatchObject({ progress: 55, bookId: book.id });
    await store.updateCover(reading.id, { progress: null });
    expect(store.getCover(reading.id)?.progress).toBeUndefined();
  });
});
