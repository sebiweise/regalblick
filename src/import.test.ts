import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { importBook } from "./covers.js";
import { dbFile } from "./db/index.js";
import { stateFile, store } from "./store.js";

const jpeg = await sharp({ create: { width: 20, height: 30, channels: 3, background: "#888" } }).jpeg().toBuffer();

/** Open Library nachstellen: Pfad (ohne Query) → JSON, Bilddaten oder Fehlerstatus; alles andere ist 404. */
function openLibrary(routes: Record<string, unknown>) {
  const calls: URL[] = [];
  vi.stubGlobal("fetch", async (input: string) => {
    const url = new URL(input);
    calls.push(url);
    const hit = routes[url.pathname];
    if (hit === undefined) return new Response("", { status: 404 });
    if (typeof hit === "number") return new Response("", { status: hit });
    return Buffer.isBuffer(hit) ? new Response(new Uint8Array(hit)) : Response.json(hit);
  });
  return calls;
}

beforeEach(async () => {
  store.close();
  await fs.mkdir(path.dirname(dbFile), { recursive: true });
  for (const f of [dbFile, `${dbFile}-wal`, `${dbFile}-shm`, stateFile]) await fs.rm(f, { force: true });
  await store.load();
});
afterEach(() => vi.unstubAllGlobals());

const schwarm = { isbn: "9783462033748", title: "Der Schwarm", author: "Frank Schätzing" };

describe("importBook", () => {
  it("nimmt das Cover der Ausgabe und legt das Buch beim zweiten Mal nicht noch einmal an", async () => {
    const calls = openLibrary({ "/isbn/9783462033748.json": { covers: [-1, 42] }, "/b/id/42-L.jpg": jpeg });
    expect((await importBook(schwarm)).status).toBe("added");
    await store.load(); // ISBN kommt aus der Datenbank zurück
    const before = calls.length;
    expect(await importBook(schwarm)).toMatchObject({ status: "existing", cover: { isbn: schwarm.isbn, title: "Der Schwarm" } });
    expect(calls).toHaveLength(before);
    expect(store.covers).toHaveLength(1);
  });

  it("sucht E-Books über Titel und Autor:in und nimmt kein fremdes Buch", async () => {
    const book = { isbn: "B0GFXNWPLL", title: "Der Schwarm: Roman (Reihe 1)", author: "Frank Schätzing" };
    openLibrary({ "/search.json": { docs: [{ title: "Der Schwarm", author_name: ["Jemand Anders"], cover_i: 1 }] } });
    expect(await importBook(book)).toEqual({ status: "missing" });
    expect(store.covers).toHaveLength(0);
    const calls = openLibrary({
      "/search.json": { docs: [{ title: "Der Schwarm", author_name: ["Frank Schätzing"], cover_i: 7 }] },
      "/b/id/7-L.jpg": jpeg,
    });
    expect((await importBook(book)).status).toBe("added");
    expect(calls[0]!.searchParams.get("title")).toBe("Der Schwarm");
  });

  describe("mit Reihenname im Titel", () => {
    const author = "Roxy Sloane";
    /** Suche nach Titel nachstellen: Titel → Cover-ID, null für ein Buch ohne Cover */
    function library(books: Record<string, number | null>) {
      vi.stubGlobal("fetch", async (input: string) => {
        const url = new URL(input);
        if (url.pathname !== "/search.json") return new Response(new Uint8Array(jpeg));
        const title = url.searchParams.get("title")!;
        return Response.json({ docs: title in books ? [{ title, author_name: [author], cover_i: books[title] }] : [] });
      });
    }

    it("findet das Buch, egal ob die Reihe vorn oder hinten steht", async () => {
      library({ "Break My Rules": 7, "Cross My Heart": 8 });
      expect(await importBook({ title: "Break My Rules - Oxford Legacy", author })).toMatchObject({
        status: "added",
        cover: { title: "Break My Rules - Oxford Legacy" },
      });
      expect((await importBook({ title: "Oxford Legacy - Cross My Heart", author })).status).toBe("added");
    });

    it("nimmt kein Cover, wenn auch die Reihe wie ein Buch heißt", async () => {
      library({ "Seal My Fate": null, "Oxford Legacy": 9 });
      expect(await importBook({ title: "Seal My Fate - Oxford Legacy", author })).toEqual({ status: "missing" });
    });
  });

  it("erkennt von Hand angelegte Bücher und ändert Titel und Bild nicht", async () => {
    openLibrary({});
    const own = await store.addCover({ title: "der schwarm", file: "eigen.jpg" });
    expect(await importBook(schwarm)).toMatchObject({ status: "existing", cover: { id: own.id, title: "der schwarm", file: "eigen.jpg", isbn: schwarm.isbn } });
  });

  it("meldet Störungen von Open Library, statt das Buch als fehlend zu zählen", async () => {
    openLibrary({ "/isbn/9783462033748.json": 503 });
    await expect(importBook(schwarm)).rejects.toMatchObject({ status: 502 });
  });
});

describe("syncImportedReadings", () => {
  it("folgt dem Export, lässt aber eigene Einträge samt Fortschritt stehen", async () => {
    const [a, b, c] = [
      await store.addCover({ title: "A", file: "a.jpg" }),
      await store.addCover({ title: "B", file: "b.jpg" }),
      await store.addCover({ title: "C", file: "c.jpg" }),
    ];
    const own = await store.addCover({ kind: "reading", bookId: a.id, progress: 40 });
    expect(await store.syncImportedReadings([a.id, b.id, "gibt-es-nicht"])).toEqual({ added: 1, removed: 0 });
    await store.load(); // die Herkunft übersteht einen Neustart
    expect(await store.syncImportedReadings([c.id])).toEqual({ added: 1, removed: 1 });
    expect(store.covers.filter((x) => x.kind === "reading").map((x) => x.bookId)).toEqual([a.id, c.id]);
    expect(store.getCover(own.id)?.progress).toBe(40);
  });
});
