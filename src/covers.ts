import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import sharp, { type Metadata } from "sharp";
import { bookKey, cleanTitle, sameAuthor, sameTitle, titleParts } from "./books.js";
import { MAX_UPLOAD_BYTES, parseIsbn } from "./schemas.js";
import { coversDir, store, type Cover } from "./store.js";

export { parseIsbn };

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
    public status: 400 | 404 | 409 | 413 | 502,
    message: string,
  ) {
    super(message);
  }
}

/** Hochgeladenes Bild als Buchcover oder als eigenes Bild (kind "image"). */
export async function addFromUpload(
  data: Buffer,
  meta: { title: string; author?: string; kind?: "cover" | "image"; isbn?: string },
): Promise<Cover> {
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

export interface SearchResult {
  /** Cover-ID bei Open Library (covers.openlibrary.org/b/id/<coverId>) */
  coverId: number;
  title: string;
  author?: string;
  year?: number;
}

interface OpenLibrarySearch {
  numFound?: number;
  docs?: { title?: string; author_name?: string[]; cover_i?: number; first_publish_year?: number }[];
}

/** Treffer je Seite bei Open Library. Ohne Cover fallen welche weg, eine Seite zeigt also höchstens so viele. */
export const SEARCH_PAGE_SIZE = 24;
/** Open Library liefert über die Suche nicht beliebig weit; mehr Seiten sind auch selten sinnvoll. */
export const SEARCH_MAX_PAGES = 40;

export interface SearchPage {
  results: SearchResult[];
  page: number;
  /** Seiten insgesamt, geschätzt aus der Trefferzahl von Open Library */
  pages: number;
  /** Treffer bei Open Library insgesamt, auch ohne Cover */
  total: number;
}

const validCoverId = (id: unknown): id is number => Number.isSafeInteger(id) && (id as number) > 0;

/** Titel und Cover genau der Ausgabe zu einer ISBN; null, wenn Open Library sie nicht kennt oder kein Cover hat. */
async function findEdition(isbn: string): Promise<{ coverId: number; title?: string } | null> {
  const res = await orNull(fetchOpenLibrary(`https://openlibrary.org/isbn/${isbn}.json`, 15_000, "Nicht gefunden."));
  const edition = res && ((await res.json()) as { title?: string; covers?: unknown[] });
  const coverId = edition?.covers?.find(validCoverId);
  return coverId ? { coverId, title: edition?.title } : null;
}

/**
 * Sucht Bücher mit Cover bei Open Library, nach Titel, Autor:in oder ISBN, seitenweise.
 * Die Suche liefert je Buch ein Cover irgendeiner Ausgabe; bei einer ISBN steht deshalb das Cover genau dieser Ausgabe vorn.
 */
export async function searchOpenLibrary(query: string, page = 1): Promise<SearchPage> {
  const q = query.trim();
  if (q.length < 2) throw new HttpError(400, "Bitte mindestens zwei Zeichen eingeben.");
  if (q.length > 200) throw new HttpError(400, "Suchbegriff ist zu lang.");
  if (!Number.isSafeInteger(page) || page < 1 || page > SEARCH_MAX_PAGES) throw new HttpError(400, "Ungültige Seite.");
  const params = new URLSearchParams({
    fields: "title,author_name,cover_i,first_publish_year",
    limit: String(SEARCH_PAGE_SIZE),
    page: String(page),
  });
  const isbn = parseIsbn(q);
  if (isbn) params.set("isbn", isbn);
  else params.set("q", q);
  const [res, edition] = await Promise.all([
    fetchOpenLibrary(`https://openlibrary.org/search.json?${params}`, 15_000, "Nichts gefunden."),
    // Nur eine Verbesserung: Schlägt der Abruf fehl, bleiben die Treffer der Suche
    isbn && page === 1 ? findEdition(isbn).catch(() => null) : null,
  ]);
  const data = (await res.json()) as OpenLibrarySearch;
  const seen = new Set<number>();
  const results: SearchResult[] = [];
  if (edition) {
    const work = data.docs?.[0];
    seen.add(edition.coverId);
    results.push({
      coverId: edition.coverId,
      title: edition.title || work?.title || `ISBN ${isbn}`,
      author: work?.author_name?.slice(0, 3).join(", ") || undefined,
      year: work?.first_publish_year,
    });
  }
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
  }
  const total = Math.max(data.numFound ?? 0, results.length);
  return { results, page, pages: Math.min(Math.max(1, Math.ceil(total / SEARCH_PAGE_SIZE)), SEARCH_MAX_PAGES), total };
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
export async function addFromOpenLibrary(meta: { coverId?: unknown; title?: string; author?: string; isbn?: string }): Promise<Cover> {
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
  return store.addCover({ id, file, title, author, isbn: meta.isbn });
}

/** null statt 404, damit die Suche nach einem Cover beim nächsten Weg weitergeht. */
async function orNull<T>(promise: Promise<T>): Promise<T | null> {
  try {
    return await promise;
  } catch (err) {
    if (err instanceof HttpError && err.status === 404) return null;
    throw err;
  }
}

/** Bücher mit genau diesem Titel von dieser Autor:in, auch solche ohne Cover. */
async function findByTitle(title: string, author: string): Promise<{ coverId?: number }[]> {
  const params = new URLSearchParams({
    title: cleanTitle(title),
    author: author.split(/[,;&]/)[0]!.trim(),
    fields: "title,author_name,cover_i",
    limit: "10",
  });
  const res = await orNull(fetchOpenLibrary(`https://openlibrary.org/search.json?${params}`, 15_000, "Nichts gefunden."));
  const docs = res ? (((await res.json()) as OpenLibrarySearch).docs ?? []) : [];
  return docs
    .filter((d) => sameTitle(d.title ?? "", title) && sameAuthor(author, (d.author_name ?? []).join(" ")))
    .map((d) => ({ coverId: validCoverId(d.cover_i) ? d.cover_i : undefined }));
}

/**
 * Cover-ID bei Open Library: erst genau die Ausgabe zur ISBN, sonst ein Buch mit gleichem Titel und gleicher
 * Autor:in, zuletzt ohne den Reihennamen im Titel. Abrufe per Cover-ID sind dort nicht begrenzt, Cover direkt
 * per ISBN nur 100 in 5 Minuten.
 */
async function findCoverId(book: { isbn?: string; title: string; author?: string }): Promise<number | undefined> {
  if (book.isbn && parseIsbn(book.isbn)) {
    const edition = await findEdition(book.isbn);
    if (edition) return edition.coverId;
  }
  // Ohne Autor:in wäre ein gleicher Titel zu oft ein anderes Buch
  if (!book.author) return undefined;
  const coverOf = (books: { coverId?: number }[]) => books.find((b) => b.coverId)?.coverId;
  const full = coverOf(await findByTitle(book.title, book.author));
  if (full) return full;
  // Welcher Teil die Reihe ist, steht nirgends. Gibt es zu mehreren Teilen ein Buch (etwa einen Sammelband, der
  // wie die Reihe heißt), ist die Zuordnung offen: lieber kein Cover als ein falsches.
  const matches: { coverId?: number }[][] = [];
  for (const part of titleParts(book.title)) {
    const found = await findByTitle(part, book.author);
    if (found.length > 0) matches.push(found);
  }
  return matches.length === 1 ? coverOf(matches[0]!) : undefined;
}

export type ImportResult = { status: "added" | "existing"; cover: Cover } | { status: "missing" };

/** Ein Buch aus einem Import übernehmen. Vorhandene Bücher bleiben, wie sie sind; ohne Cover wird nichts angelegt. */
export async function importBook(book: { isbn?: string; title: string; author?: string }): Promise<ImportResult> {
  const existing = store.findBook(book);
  if (existing) {
    if (book.isbn) await store.setIsbn(existing.id, book.isbn);
    return { status: "existing", cover: existing };
  }
  const coverId = await findCoverId(book);
  if (!coverId) return { status: "missing" };
  const cover = await orNull(addFromOpenLibrary({ ...book, coverId }));
  return cover ? { status: "added", cover } : { status: "missing" };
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
  return store.addCover({ id, file, title: title || `ISBN ${isbn}`, author, isbn: bookKey(isbn) });
}

/** Löscht einen Inhalt samt Bilddatei; „Gerade gelesen“-Einträge zu diesem Cover gehen mit. Liefert die Zahl der entfernten Inhalte. */
export async function deleteCover(id: string): Promise<number> {
  const removed = await store.removeCover(id);
  for (const item of removed) {
    if (item.file) await fs.rm(path.join(coversDir, item.file), { force: true });
  }
  return removed.length;
}

/** Zitat oder kurzer Text; wird als Schrift gerendert. */
export function addQuote(input: { text: string; author?: string; title?: string }): Promise<Cover> {
  return store.addCover({ kind: "quote", text: input.text, author: input.author, title: input.title });
}

/** „Gerade gelesen“ zu einem Cover oder Bild der Bibliothek. */
export function addReading(input: { bookId: string; progress?: number }): Promise<Cover> {
  const book = store.getCover(input.bookId);
  if (!store.isBook(book)) throw new HttpError(400, "„Gerade gelesen“ braucht ein Cover oder Bild aus der Bibliothek.");
  return store.addCover({ kind: "reading", bookId: book.id, progress: input.progress });
}
