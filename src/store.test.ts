import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { config } from "./config.js";
import { DEFAULT_DISPLAY_ID, DEFAULT_GROUP_ID, MAX_DISPLAYS, store } from "./store.js";

const stateFile = path.join(config.dataDir, "state.json");
const std = () => store.defaultGroup;

describe("store: Übernahme alter Daten", () => {
  it("macht aus Einstellungen und Kindle der Version 0.0.0 Standardgruppe und Display", async () => {
    await fs.mkdir(config.dataDir, { recursive: true });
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
});

describe("store", () => {
  it("startet ohne state.json mit der Standardgruppe", async () => {
    await fs.rm(stateFile, { force: true });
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

  it("speichert den Zustand in state.json", async () => {
    const raw = JSON.parse(await fs.readFile(stateFile, "utf8"));
    expect(raw.covers).toHaveLength(store.covers.length);
    expect(raw.groups[0].settings.intervalMinutes).toBe(std().settings.intervalMinutes);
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
    await fs.writeFile(
      stateFile,
      JSON.stringify({ covers: [{ id: "alt", title: "Altes Buch", file: "alt.jpg", addedAt: "2026-01-01T00:00:00.000Z" }] }),
    );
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
