import fs from "node:fs/promises";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { config } from "./config.js";
import { store } from "./store.js";

beforeAll(async () => {
  await store.load();
});

describe("store", () => {
  it("setzt das erste Cover als aktuelles", async () => {
    const a = await store.addCover({ title: "Erstes Buch", file: "a.jpg" });
    expect(store.current?.id).toBe(a.id);
    expect(store.nextChangeAt).toBeUndefined(); // mit einem Cover keine Rotation
  });

  it("blättert vorwärts und rückwärts im Kreis", async () => {
    const b = await store.addCover({ title: "Zweites Buch", author: "  Autorin  ", file: "b.jpg" });
    expect(b.author).toBe("Autorin");
    const first = store.covers[0]!.id;
    await store.step(1);
    expect(store.current?.id).toBe(b.id);
    await store.step(1);
    expect(store.current?.id).toBe(first);
    await store.step(-1);
    expect(store.current?.id).toBe(b.id);
  });

  it("plant den nächsten Wechsel nach dem Intervall und nicht bei Pause", async () => {
    await store.updateSettings({ intervalMinutes: 30, paused: false });
    const since = store.currentSince!.getTime();
    expect(store.nextChangeAt?.getTime()).toBe(since + 30 * 60_000);
    await store.updateSettings({ paused: true });
    expect(store.nextChangeAt).toBeUndefined();
    await store.updateSettings({ paused: false });
  });

  it("begrenzt das Intervall auf sinnvolle Werte", async () => {
    await store.updateSettings({ intervalMinutes: 0 });
    expect(store.settings.intervalMinutes).toBe(1);
    await store.updateSettings({ intervalMinutes: 999_999 });
    expect(store.settings.intervalMinutes).toBe(7 * 24 * 60);
  });

  it("wählt beim Löschen des aktuellen Covers ein anderes", async () => {
    const current = store.current!;
    await store.removeCover(current.id);
    expect(store.current).toBeDefined();
    expect(store.current?.id).not.toBe(current.id);
  });

  it("ändert die Reihenfolge", async () => {
    const c = await store.addCover({ title: "Drittes Buch", file: "c.jpg" });
    expect(await store.moveCover(c.id, "up")).toBe(true);
    expect(store.covers[0]!.id).toBe(c.id);
    expect(await store.moveCover(c.id, "up")).toBe(false);
  });

  it("speichert den Zustand in state.json", async () => {
    const raw = JSON.parse(await fs.readFile(path.join(config.dataDir, "state.json"), "utf8"));
    expect(raw.covers).toHaveLength(store.covers.length);
    expect(raw.settings.intervalMinutes).toBe(store.settings.intervalMinutes);
  });
});
