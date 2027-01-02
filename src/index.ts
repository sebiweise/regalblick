import { createHash, timingSafeEqual } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { getConnInfo } from "@hono/node-server/conninfo";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono, type Context } from "hono";
import type { z } from "zod";
import { config } from "./config.js";
import {
  addFromIsbn,
  addFromOpenLibrary,
  addFromUpload,
  addQuote,
  addReading,
  deleteCover,
  HttpError,
  searchOpenLibrary,
  searchThumbnail,
  importBook,
} from "./covers.js";
import { startMqtt, stopMqtt } from "./mqtt.js";
import { matchesQuery, paginate } from "./paging.js";
import {
  coverIdParam,
  coverPatchBody,
  displayPatchBody,
  firstIssue,
  groupCreateBody,
  groupPatchBody,
  importBookBody,
  importReadingBody,
  isbnBody,
  listQuery,
  migrationStartBody,
  moveBody,
  openLibraryBody,
  quoteBody,
  readingBody,
  searchQuery,
  showBody,
  uploadMeta,
} from "./schemas.js";
import { CONTENT_TYPES, renderGroup, targetFor, thumbnail, type ImageFormat } from "./render.js";
import { secondsUntilNextChange, startRotation } from "./rotation.js";
import { clampSize, DEFAULT_DISPLAY_ID, DEFAULT_GROUP_ID, itemLabel, parseRotation, stateFile, store } from "./store.js";
import { installation, version } from "./version.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(here, "../public");
/** Von Vite gebaute Web-Oberfläche (web/); gleicher Pfad aus src/ (pnpm dev) und dist/ (Build). */
const webDir = path.resolve(here, "../dist/public");

const app = new Hono();

app.onError((err, c) => {
  if (err instanceof HttpError) return c.json({ error: err.message }, err.status);
  console.error(err);
  return c.json({ error: "Interner Fehler" }, 500);
});

// ---- Display-Endpunkte (ohne Auth, damit Geräte nur curl o. Ä. brauchen) ----------------

/** Antwort mit Bild und ETag, damit unveränderte Bilder nicht neu übertragen und gezeichnet werden. */
async function serveImage(c: Context, displayId: string, format: ImageFormat): Promise<Response> {
  const q = c.req.query();
  const preview = q.preview === "1";
  const rotation = parseRotation(q.rotate);
  const width = clampSize(q.w);
  const height = clampSize(q.h);
  const size = width && height ? { width, height } : {};

  let display = store.getDisplay(displayId);
  if (!preview) {
    const battery = Number.parseInt(q.battery ?? "", 10);
    display = await store.reportDisplay(displayId, {
      ...size,
      ...(rotation !== undefined ? { rotation } : {}),
      ...(Number.isFinite(battery) && battery >= 0 && battery <= 100 ? { battery } : {}),
    });
    if (!display) {
      return c.text("Ungültige Display-ID (a–z, 0–9, - und _, max. 32 Zeichen) oder zu viele Displays.", 400);
    }
  }

  const group = display ? store.groupOf(display.id) : store.defaultGroup;
  const target = { ...targetFor(display, format, { rotation }), ...size };
  const { data, key } = await renderGroup(group, target);
  const etag = `"${createHash("sha1").update(key).digest("hex").slice(0, 16)}"`;
  c.header("ETag", etag);
  c.header("Cache-Control", "no-cache");
  const sleep = secondsUntilNextChange(group);
  if (sleep !== undefined) c.header("X-Regalblick-Sleep", String(sleep));
  if (c.req.header("If-None-Match") === etag) return c.body(null, 304);
  return c.body(new Uint8Array(data), 200, { "Content-Type": CONTENT_TYPES[format] });
}

function sleepText(displayId: string): string {
  return String(secondsUntilNextChange(store.groupOf(displayId)) ?? "");
}

/**
 * Bild für ein Display.
 * Query: battery=87, w/h = native Displaygröße, rotate=0|90|180|270, preview=1 (zählt nicht als Abruf).
 */
app.get("/display/:id/:file{image\\.(?:png|bmp)}", (c) =>
  serveImage(c, c.req.param("id"), c.req.param("file").endsWith(".bmp") ? "bmp" : "png"),
);

/** Sekunden bis zum nächsten Wechsel der Gruppe des Displays. Leer = kein Wechsel geplant. */
app.get("/display/:id/sleep", (c) => c.text(sleepText(c.req.param("id"))));

/** Vollbild-Anzeige im Browser, z. B. für ein altes Tablet oder Smartphone. */
app.get("/display/:id", async (c) => c.html(await fs.readFile(path.join(publicDir, "display.html"), "utf8")));

/** Kurzform für Kindles: /kindle.png?id=wohnzimmer; ohne id gilt das Display "kindle". */
app.get("/kindle.png", (c) => serveImage(c, c.req.query("id") || DEFAULT_DISPLAY_ID, "png"));
app.get("/kindle/sleep", (c) => c.text(sleepText(c.req.query("id") || DEFAULT_DISPLAY_ID)));

/** Vorschau einer Gruppe in Standardgröße (für die HA-Bildentität). */
app.get("/group/:id/preview.png", async (c) => {
  const group = store.getGroup(c.req.param("id"));
  if (!group) return c.text("Nicht gefunden", 404);
  const { data } = await renderGroup(group);
  c.header("Cache-Control", "no-cache");
  return c.body(new Uint8Array(data), 200, { "Content-Type": "image/png" });
});

app.get("/healthz", (c) => c.text("ok"));

// ---- Auth für UI und API ---------------------------------------------------------------

/** Kommt die Anfrage über Ingress von Home Assistant? Dann hat HA schon angemeldet. */
function viaIngress(c: Context): boolean {
  if (!config.ingressProxyIp) return false;
  const address = getConnInfo(c).remote.address?.replace(/^::ffff:/, "");
  return address === config.ingressProxyIp;
}

function checkAuth(c: Context): boolean {
  if (!config.adminPassword || viaIngress(c)) return true;
  const header = c.req.header("Authorization") ?? "";
  if (!header.startsWith("Basic ")) return false;
  const decoded = Buffer.from(header.slice(6), "base64").toString();
  const password = Buffer.from(decoded.slice(decoded.indexOf(":") + 1));
  const expected = Buffer.from(config.adminPassword);
  return password.length === expected.length && timingSafeEqual(password, expected);
}

app.use("*", async (c, next) => {
  if (checkAuth(c)) return next();
  c.header("WWW-Authenticate", 'Basic realm="Regalblick"');
  return c.text("Anmeldung erforderlich", 401);
});

// ---- API -------------------------------------------------------------------------------

const api = new Hono();

/** JSON-Body lesen; leerer Body ergibt {}, kaputter Body 400. */
/** Prüft einen Wert gegen ein Schema; Fehler werden zu 400 mit verständlicher Meldung. */
function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value);
  if (!result.success) throw new HttpError(400, firstIssue(result.error));
  return result.data;
}

/** JSON-Body lesen und gegen ein Schema prüfen. */
async function body<S extends z.ZodType>(c: Context, schema: S): Promise<z.output<S>> {
  return parse(schema, await readJson(c));
}

async function readJson<T = Record<string, unknown>>(c: Context): Promise<T> {
  const text = await c.req.text();
  if (!text.trim()) return {} as T;
  try {
    const value: unknown = JSON.parse(text);
    if (value && typeof value === "object" && !Array.isArray(value)) return value as T;
  } catch {
    // unten als 400 melden
  }
  throw new HttpError(400, "Ungültiger JSON-Body.");
}

/**
 * Zustand plus Angaben zum Server: publicUrl nennt der Oberfläche die Adresse für Displays (unter Ingress unbekannt),
 * version und installation stehen in der Fußzeile und im Link für Fehlermeldungen.
 */
api.get("/state", (c) =>
  c.json({
    ...store.snapshot(),
    migration: store.migrationStatus(),
    server: { publicUrl: config.publicUrl || undefined, version, installation },
  }),
);

// ---- Übernahme aus state.json (bis 0.2) ------------------------------------------------

/** Solange die Übernahme aussteht, wird nichts gespeichert: Änderungen wären sonst verloren. */
api.use("*", async (c, next) => {
  if (store.migrationPending && c.req.method !== "GET" && !c.req.path.startsWith("/api/migration")) {
    throw new HttpError(409, "Erst die gespeicherten Daten übernehmen (Seite „Datenübernahme“), dann sind Änderungen wieder möglich.");
  }
  await next();
});

api.get("/migration", (c) => c.json(store.migrationStatus()));

/** Die alte Datei zum Aufheben, solange sie noch da ist */
api.get("/migration/state.json", async (c) => {
  if (!store.migrationPending) throw new HttpError(404, "Es gibt keine state.json mehr.");
  const data = await fs.readFile(stateFile);
  c.header("Content-Type", "application/json");
  c.header("Content-Disposition", 'attachment; filename="regalblick-state.json"');
  c.header("Cache-Control", "no-store");
  return c.body(data);
});

api.post("/migration", async (c) => {
  await body(c, migrationStartBody);
  if (!store.migrationPending) throw new HttpError(409, "Die Daten sind schon übernommen.");
  return c.json(await store.migrateStateFile());
});

/** Bibliothek seitenweise, optional gefiltert nach Titel oder Autor:in: { items, page, pageSize, pages, total } */
api.get("/covers", (c) => {
  const { page, pageSize, q, kind } = parse(listQuery, c.req.query());
  const matching = store.covers.filter(
    (cv) => (!kind || cv.kind === kind) && matchesQuery(q, cv.title, cv.author, cv.text, itemLabel(cv, store.getCover(cv.bookId ?? ""))),
  );
  return c.json(paginate(matching, page, pageSize));
});

// ---- Cover

api.post("/covers", async (c) => {
  const body = await c.req.parseBody();
  const file = body.file;
  if (!(file instanceof File)) throw new HttpError(400, "Feld 'file' fehlt.");
  const meta = parse(uploadMeta, { title: body.title, author: body.author, kind: body.kind, isbn: body.isbn });
  const cover = await addFromUpload(Buffer.from(await file.arrayBuffer()), {
    kind: meta.kind,
    title: meta.title || file.name.replace(/\.[^.]+$/, ""),
    author: meta.author || undefined,
    isbn: meta.isbn,
  });
  return c.json(cover, 201);
});

/** Zitat oder kurzer Text. Body: { text, author?, title? (Quelle) } */
api.post("/covers/quote", async (c) => c.json(await addQuote(await body(c, quoteBody)), 201));

/** „Gerade gelesen“ zu einem Cover der Bibliothek. Body: { bookId, progress? } */
api.post("/covers/reading", async (c) => c.json(await addReading(await body(c, readingBody)), 201));

api.post("/covers/isbn", async (c) => {
  const { isbn, ...meta } = await body(c, isbnBody);
  return c.json(await addFromIsbn(isbn, meta), 201);
});

/** Ein Buch aus einem Export übernehmen. Body: { title, author?, isbn? }; ohne Cover bei Open Library: status "missing" */
api.post("/import/book", async (c) => c.json(await importBook(await body(c, importBookBody))));

/** „Gerade gelesen“ an den Export angleichen. Body: { bookIds } */
api.post("/import/reading", async (c) => c.json(await store.syncImportedReadings((await body(c, importReadingBody)).bookIds)));

/** Bücher bei Open Library suchen (Titel, Autor:in oder ISBN); nur Treffer mit Cover. */
api.get("/search", async (c) => {
  const { q, page } = parse(searchQuery, c.req.query());
  return c.json(await searchOpenLibrary(q, page));
});

/** Vorschaubild eines Suchtreffers, über den Server geholt. */
api.get("/search/cover/:coverId", async (c) => {
  const data = await searchThumbnail(parse(coverIdParam, c.req.param("coverId")));
  c.header("Cache-Control", "private, max-age=86400");
  return c.body(new Uint8Array(data), 200, { "Content-Type": "image/jpeg" });
});

/** Suchtreffer als Cover übernehmen. Body: { coverId, title, author? } */
api.post("/covers/openlibrary", async (c) =>
  c.json(await addFromOpenLibrary(await body(c, openLibraryBody)), 201),
);

api.patch("/covers/:id", async (c) => {
  const cover = await store.updateCover(c.req.param("id"), await body(c, coverPatchBody));
  return cover ? c.json(cover) : c.json({ error: "Nicht gefunden" }, 404);
});

api.delete("/covers/:id", async (c) =>
  (await deleteCover(c.req.param("id"))) ? c.body(null, 204) : c.json({ error: "Nicht gefunden" }, 404),
);

api.post("/covers/:id/move", async (c) => {
  const { direction } = await body(c, moveBody);
  await store.moveCover(c.req.param("id"), direction);
  return c.json(store.snapshot());
});

/** Cover sofort anzeigen; ohne groupId in der Standardgruppe. */
api.post("/covers/:id/show", async (c) => {
  const { groupId } = await body(c, showBody);
  const ok = await store.setCurrent(groupId ?? DEFAULT_GROUP_ID, c.req.param("id"));
  return ok ? c.json(store.snapshot()) : c.json({ error: "Das Cover gehört nicht zu dieser Gruppe." }, 404);
});

api.get("/covers/:id/thumb", async (c) => {
  const cover = store.getCover(c.req.param("id"));
  if (!cover) return c.json({ error: "Nicht gefunden" }, 404);
  return c.body(new Uint8Array(await thumbnail(cover)), 200, {
    "Content-Type": "image/jpeg",
    "Cache-Control": "private, max-age=86400",
  });
});

// ---- Kurzformen für die Standardgruppe

api.post("/next", async (c) => {
  await store.step(DEFAULT_GROUP_ID, 1);
  return c.json(store.snapshot());
});

api.post("/previous", async (c) => {
  await store.step(DEFAULT_GROUP_ID, -1);
  return c.json(store.snapshot());
});

api.patch("/settings", async (c) => {
  await store.updateGroup(DEFAULT_GROUP_ID, await body(c, groupPatchBody));
  return c.json(store.snapshot());
});

// ---- Gruppen

api.post("/groups", async (c) => {
  const { name } = await body(c, groupCreateBody);
  const group = await store.createGroup(name ?? "");
  return group ? c.json(group, 201) : c.json({ error: "Zu viele Gruppen." }, 400);
});

api.patch("/groups/:id", async (c) => {
  const group = await store.updateGroup(c.req.param("id"), await body(c, groupPatchBody));
  return group ? c.json(store.snapshot()) : c.json({ error: "Nicht gefunden" }, 404);
});

api.delete("/groups/:id", async (c) => {
  const id = c.req.param("id");
  if (id === DEFAULT_GROUP_ID) return c.json({ error: "Die Standardgruppe lässt sich nicht löschen." }, 400);
  return (await store.deleteGroup(id)) ? c.json(store.snapshot()) : c.json({ error: "Nicht gefunden" }, 404);
});

api.post("/groups/:id/next", async (c) => {
  if (!store.getGroup(c.req.param("id"))) return c.json({ error: "Nicht gefunden" }, 404);
  await store.step(c.req.param("id"), 1);
  return c.json(store.snapshot());
});

api.post("/groups/:id/previous", async (c) => {
  if (!store.getGroup(c.req.param("id"))) return c.json({ error: "Nicht gefunden" }, 404);
  await store.step(c.req.param("id"), -1);
  return c.json(store.snapshot());
});

// ---- Displays

api.patch("/displays/:id", async (c) => {
  const display = await store.updateDisplay(c.req.param("id"), await body(c, displayPatchBody));
  return display ? c.json(store.snapshot()) : c.json({ error: "Nicht gefunden" }, 404);
});

api.delete("/displays/:id", async (c) =>
  (await store.deleteDisplay(c.req.param("id"))) ? c.json(store.snapshot()) : c.json({ error: "Nicht gefunden" }, 404),
);

app.route("/api", api);

// ---- Web-UI ----------------------------------------------------------------------------

// Dateinamen unter /assets enthalten einen Hash, dürfen also lange im Cache bleiben.
app.use(
  "/assets/*",
  serveStatic({ root: path.relative(process.cwd(), webDir), onFound: (_path, c) => c.header("Cache-Control", "public, max-age=31536000, immutable") }),
);

app.get("/", async (c) => {
  try {
    return c.html(await fs.readFile(path.join(webDir, "index.html"), "utf8"));
  } catch {
    return c.text("Die Web-Oberfläche ist nicht gebaut: pnpm build (oder pnpm dev:web für die Entwicklung).", 503);
  }
});

// ---- Start -----------------------------------------------------------------------------

await store.load();
startRotation();
startMqtt();

const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(`Regalblick läuft auf http://localhost:${info.port} (Daten: ${config.dataDir})`);
});

async function shutdown() {
  await stopMqtt().catch(() => {});
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
