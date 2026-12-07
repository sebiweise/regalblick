import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import sharp, { type Metadata } from "sharp";
import { coversDir, store, type Cover } from "./store.js";

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

/** Prüft, ob die Daten ein lesbares Bild sind, und speichert sie normalisiert als JPEG. */
async function saveImage(id: string, data: Buffer): Promise<string> {
  if (data.byteLength > MAX_UPLOAD_BYTES) throw new HttpError(413, "Bild ist größer als 20 MB.");
  let meta: Metadata;
  try {
    meta = await sharp(data).metadata();
  } catch {
    throw new HttpError(400, "Datei ist kein unterstütztes Bild.");
  }
  if (!meta.width || !meta.height) throw new HttpError(400, "Bild hat keine gültige Größe.");
  const file = `${id}.jpg`;
  await sharp(data)
    .rotate()
    .resize({ width: 2000, height: 3000, fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 90 })
    .toFile(path.join(coversDir, file));
  return file;
}

export class HttpError extends Error {
  constructor(
    public status: 400 | 404 | 413 | 502,
    message: string,
  ) {
    super(message);
  }
}

export async function addFromUpload(data: Buffer, meta: { title: string; author?: string }): Promise<Cover> {
  const id = randomUUID();
  const file = await saveImage(id, data);
  return store.addCover({ id, file, ...meta });
}

interface OpenLibraryBook {
  title?: string;
  authors?: { name?: string }[];
}

/** Holt Cover (und wenn möglich Titel/Autor) per ISBN von Open Library. */
export async function addFromIsbn(isbnRaw: string, meta: { title?: string; author?: string }): Promise<Cover> {
  const isbn = isbnRaw.replace(/[^0-9Xx]/g, "").toUpperCase();
  if (isbn.length !== 10 && isbn.length !== 13) throw new HttpError(400, "Ungültige ISBN (10 oder 13 Stellen).");

  let coverRes: Response;
  try {
    coverRes = await fetch(`https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg?default=false`, {
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new HttpError(502, "Open Library ist nicht erreichbar.");
  }
  if (coverRes.status === 404) throw new HttpError(404, "Open Library hat für diese ISBN kein Cover.");
  if (!coverRes.ok) throw new HttpError(502, `Open Library antwortet mit ${coverRes.status}.`);
  const data = Buffer.from(await coverRes.arrayBuffer());

  let title = meta.title?.trim();
  let author = meta.author?.trim();
  if (!title || !author) {
    try {
      const res = await fetch(`https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`, {
        signal: AbortSignal.timeout(10_000),
      });
      const json = (await res.json()) as Record<string, OpenLibraryBook>;
      const book = json[`ISBN:${isbn}`];
      title ||= book?.title;
      author ||= book?.authors?.map((a) => a.name).filter(Boolean).join(", ");
    } catch {
      // Metadaten sind optional
    }
  }

  const id = randomUUID();
  const file = await saveImage(id, data);
  return store.addCover({ id, file, title: title || `ISBN ${isbn}`, author });
}

export async function deleteCover(id: string): Promise<boolean> {
  const removed = await store.removeCover(id);
  if (!removed) return false;
  await fs.rm(path.join(coversDir, removed.file), { force: true });
  return true;
}
