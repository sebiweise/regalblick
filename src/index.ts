import { createHash, timingSafeEqual } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { Hono, type Context } from "hono";
import { config } from "./config.js";
import { addFromIsbn, addFromUpload, deleteCover, HttpError } from "./covers.js";
import { startMqtt, stopMqtt } from "./mqtt.js";
import { renderCurrent, thumbnail } from "./render.js";
import { secondsUntilNextChange, startRotation } from "./rotation.js";
import { store } from "./store.js";

const publicDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public");

const app = new Hono();

app.onError((err, c) => {
  if (err instanceof HttpError) return c.json({ error: err.message }, err.status);
  console.error(err);
  return c.json({ error: "Interner Fehler" }, 500);
});

// ---- Kindle-Endpunkte (ohne Auth, damit das Gerät nur curl braucht) ---------------------

/**
 * Das Bild für den Kindle.
 * Query: ?battery=87 meldet den Akkustand, ?preview=1 markiert Abrufe, die nicht vom Kindle kommen.
 * Liefert ein ETag, damit unveränderte Bilder nicht neu gezeichnet werden müssen.
 */
app.get("/kindle.png", async (c) => {
  if (c.req.query("preview") !== "1") {
    const battery = Number.parseInt(c.req.query("battery") ?? "", 10);
    await store.reportKindle({
      lastSeen: new Date().toISOString(),
      ...(Number.isFinite(battery) && battery >= 0 && battery <= 100 ? { battery } : {}),
    });
  }
  const { png, key } = await renderCurrent();
  const etag = `"${createHash("sha1").update(key).digest("hex").slice(0, 16)}"`;
  c.header("ETag", etag);
  c.header("Cache-Control", "no-cache");
  if (c.req.header("If-None-Match") === etag) return c.body(null, 304);
  return c.body(new Uint8Array(png), 200, { "Content-Type": "image/png" });
});

/** Sekunden bis zum nächsten geplanten Wechsel – der Kindle schläft bis dahin. Leer = kein Wechsel geplant. */
app.get("/kindle/sleep", (c) => c.text(String(secondsUntilNextChange() ?? "")));

app.get("/healthz", (c) => c.text("ok"));

// ---- Auth für UI und API ---------------------------------------------------------------

function checkAuth(c: Context): boolean {
  if (!config.adminPassword) return true;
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

api.get("/state", (c) => c.json(store.snapshot()));

api.post("/covers", async (c) => {
  const body = await c.req.parseBody();
  const file = body.file;
  if (!(file instanceof File)) throw new HttpError(400, "Feld 'file' fehlt.");
  const cover = await addFromUpload(Buffer.from(await file.arrayBuffer()), {
    title: String(body.title ?? "") || file.name.replace(/\.[^.]+$/, ""),
    author: body.author ? String(body.author) : undefined,
  });
  return c.json(cover, 201);
});

api.post("/covers/isbn", async (c) => {
  const body = await c.req.json<{ isbn?: string; title?: string; author?: string }>();
  if (!body.isbn) throw new HttpError(400, "ISBN fehlt.");
  return c.json(await addFromIsbn(body.isbn, body), 201);
});

api.patch("/covers/:id", async (c) => {
  const cover = await store.updateCover(c.req.param("id"), await c.req.json());
  return cover ? c.json(cover) : c.json({ error: "Nicht gefunden" }, 404);
});

api.delete("/covers/:id", async (c) =>
  (await deleteCover(c.req.param("id"))) ? c.body(null, 204) : c.json({ error: "Nicht gefunden" }, 404),
);

api.post("/covers/:id/move", async (c) => {
  const { direction } = await c.req.json<{ direction: "up" | "down" }>();
  await store.moveCover(c.req.param("id"), direction === "up" ? "up" : "down");
  return c.json(store.snapshot());
});

api.post("/covers/:id/show", async (c) =>
  (await store.setCurrent(c.req.param("id"))) ? c.json(store.snapshot()) : c.json({ error: "Nicht gefunden" }, 404),
);

api.get("/covers/:id/thumb", async (c) => {
  const cover = store.getCover(c.req.param("id"));
  if (!cover) return c.json({ error: "Nicht gefunden" }, 404);
  return c.body(new Uint8Array(await thumbnail(cover)), 200, {
    "Content-Type": "image/jpeg",
    "Cache-Control": "private, max-age=86400",
  });
});

api.post("/next", async (c) => {
  await store.step(1);
  return c.json(store.snapshot());
});

api.post("/previous", async (c) => {
  await store.step(-1);
  return c.json(store.snapshot());
});

api.patch("/settings", async (c) => {
  await store.updateSettings(await c.req.json());
  return c.json(store.snapshot());
});

app.route("/api", api);

// ---- Web-UI ----------------------------------------------------------------------------

app.get("/", async (c) => c.html(await fs.readFile(path.join(publicDir, "index.html"), "utf8")));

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
