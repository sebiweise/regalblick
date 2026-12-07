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

/** Lädt etwas von Open Library; Netzwerkfehler und Fehlerstatus werden zu verständlichen Meldungen. */
async function fetchOpenLibrary(url: string, timeoutMs: number, notFound: string): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    throw new HttpError(502, "Open Library ist nicht erreichbar.");
  }
  if (res.status === 404) throw new HttpError(404, notFound);
  if (!res.ok) throw new HttpError(502, `Open Library antwortet mit ${res.status}.`);
  return res;
}

/** ISBN aus einer Eingabe, sofern sie wie eine aussieht (10 oder 13 Stellen, Bindestriche egal). */
export function parseIsbn(input: string): string | undefined {
  const isbn = input.replace(/[\s-]/g, "").toUpperCase();
  return /^(?:\d{9}[\dX]|\d{13})$/.test(isbn) ? isbn : undefined;
}

export interface SearchResult {
  /** Cover-ID bei Open Library (covers.openlibrary.org/b/id/<coverId>) */
  coverId: number;
  title: string;
  author?: string;
  year?: number;
}

interface OpenLibrarySearch {
  docs?: { title?: string; author_name?: string[]; cover_i?: number; first_publish_year?: number }[];
}

const SEARCH_LIMIT = 24;

/** Sucht Bücher mit Cover bei Open Library, nach Titel, Autor:in oder ISBN. */
export async function searchOpenLibrary(query: string): Promise<SearchResult[]> {
  const q = query.trim();
  if (q.length < 2) throw new HttpError(400, "Bitte mindestens zwei Zeichen eingeben.");
  if (q.length > 200) throw new HttpError(400, "Suchbegriff ist zu lang.");
  const params = new URLSearchParams({ fields: "title,author_name,cover_i,first_publish_year", limit: "40" });
  const isbn = parseIsbn(q);
  if (isbn) params.set("isbn", isbn);
  else params.set("q", q);
  const res = await fetchOpenLibrary(`https://openlibrary.org/search.json?${params}`, 15_000, "Nichts gefunden.");
  const data = (await res.json()) as OpenLibrarySearch;
  const seen = new Set<number>();
  const results: SearchResult[] = [];
  for (const doc of data.docs ?? []) {
    // Ohne Cover nützt ein Treffer hier nichts; gleiche Cover nur einmal.
    if (!Number.isSafeInteger(doc.cover_i) || doc.cover_i! <= 0 || seen.has(doc.cover_i!) || !doc.title) continue;
    seen.add(doc.cover_i!);
    results.push({
      coverId: doc.cover_i!,
      title: doc.title,
      author: doc.author_name?.slice(0, 3).join(", ") || undefined,
      year: doc.first_publish_year,
    });
    if (results.length === SEARCH_LIMIT) break;
  }
  return results;
}

function parseCoverId(value: unknown): number {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) throw new HttpError(400, "Ungültige Cover-ID.");
  return id;
}

/** Kleines Vorschaubild eines Suchtreffers; läuft über den Server, damit der Browser nichts aus dem Netz lädt. */
export async function searchThumbnail(coverIdRaw: unknown): Promise<Buffer> {
  const coverId = parseCoverId(coverIdRaw);
  const res = await fetchOpenLibrary(
    `https://covers.openlibrary.org/b/id/${coverId}-M.jpg?default=false`,
    15_000,
    "Kein Cover gefunden.",
  );
  return Buffer.from(await res.arrayBuffer());
}

/** Fügt einen Suchtreffer als Cover hinzu (große Fassung von Open Library). */
export async function addFromOpenLibrary(meta: { coverId?: unknown; title?: string; author?: string }): Promise<Cover> {
  const coverId = parseCoverId(meta.coverId);
  const res = await fetchOpenLibrary(
    `https://covers.openlibrary.org/b/id/${coverId}-L.jpg?default=false`,
    20_000,
    "Open Library hat dieses Cover nicht mehr.",
  );
  const data = Buffer.from(await res.arrayBuffer());
  const id = randomUUID();
  const file = await saveImage(id, data);
  const title = meta.title?.trim().slice(0, 200) || "Ohne Titel";
  const author = meta.author?.trim().slice(0, 200) || undefined;
  return store.addCover({ id, file, title, author });
}

interface OpenLibraryBook {
  title?: string;
  authors?: { name?: string }[];
}

/** Holt Cover (und wenn möglich Titel/Autor) per ISBN von Open Library. */
export async function addFromIsbn(isbnRaw: string, meta: { title?: string; author?: string }): Promise<Cover> {
  const isbn = isbnRaw.replace(/[^0-9Xx]/g, "").toUpperCase();
  if (isbn.length !== 10 && isbn.length !== 13) throw new HttpError(400, "Ungültige ISBN (10 oder 13 Stellen).");

  const coverRes = await fetchOpenLibrary(
    `https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg?default=false`,
    15_000,
    "Open Library hat für diese ISBN kein Cover.",
  );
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
