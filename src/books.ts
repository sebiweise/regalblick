/**
 * Bücher wiedererkennen und Exporte von Bookie lesen. Ohne Abhängigkeiten, damit Server und
 * Web-Oberfläche (`@shared/books`) dieselben Regeln nutzen.
 */

/** Liste in Bookie mit dem, was gerade gelesen wird */
export const BOOKIE_READING_LIST = "currently_reading";
/** Bücher, die noch gar nicht im Regal stehen; beim Import nicht vorausgewählt */
export const BOOKIE_WISHLIST = "wishlist";
/** Namen der festen Listen von Bookie; eigene Listen behalten ihren Namen */
export const BOOKIE_LISTS: Readonly<Record<string, string>> = {
  [BOOKIE_READING_LIST]: "Lese ich gerade",
  finished: "Gelesen",
  want_to_read: "Möchte ich lesen",
  did_not_finish: "Abgebrochen",
  [BOOKIE_WISHLIST]: "Wunschliste",
};

/**
 * Kennung eines Buchs: ISBN-13 (ISBN-10 wird umgerechnet) oder die ASIN eines E-Books.
 * undefined, wenn die Eingabe keins von beiden ist.
 */
export function bookKey(input: string): string | undefined {
  const raw = input.replace(/[\s-]/g, "").toUpperCase();
  if (/^\d{13}$/.test(raw)) return raw;
  if (/^\d{9}[\dX]$/.test(raw)) {
    const body = `978${raw.slice(0, 9)}`;
    const sum = [...body].reduce((acc, digit, i) => acc + Number(digit) * (i % 2 ? 3 : 1), 0);
    return `${body}${(10 - (sum % 10)) % 10}`;
  }
  return /^B[\dA-Z]{9}$/.test(raw) ? raw : undefined;
}

const GENRE =
  /\s*(?::|\||\s[-–—])\s*(?:roman|dark romance|thriller|psychothriller|krimi|kriminalroman|liebesroman|novelle|erzählung|erzählungen)\s*(?=$|[-–—:|,.(]).*$/iu;

/** Klammer am Ende */
const TRAILING_PARENS = /\s*\(([^()]*)\)[\s:]*$/;
/** Klammern mit Bandnummer, Reihe oder Ausgabe; „(in Love)“ gehört dagegen zum Titel */
const SERIES = /\d|\b(?:reihe|serie|series|edition|ausgabe)\b/i;

function stripSeries(title: string): string {
  let rest = title;
  let match = TRAILING_PARENS.exec(rest);
  if (!match || !SERIES.test(match[1]!)) return title;
  // Vor „(German Edition)“ stehen oft weitere Klammern mit Reihe und Genre
  for (; match; match = TRAILING_PARENS.exec(rest)) rest = rest.slice(0, match.index);
  return rest.replace(/[\s:]+$/, "");
}

/** Titel ohne Reihe in Klammern am Ende und ohne Werbetext, wie ihn Shops an den Titel hängen. */
export function cleanTitle(title: string): string {
  const full = title.replace(/\s+/g, " ").trim();
  const short = stripSeries(full)
    .replace(/\s+mit farbig gestaltetem (?:buch|farb)schnitt\b.*$/i, "")
    .replace(GENRE, "")
    // „Reihe / Reihe 3“ → „Reihe 3“
    .replace(/^(.+) \/ (?=\1)/, "")
    .trim();
  return short || full;
}

/**
 * Die Teile um „ - “, denn Shops hängen den Reihennamen vorn oder hinten an („Reihe - Titel“, „Titel - Reihe“).
 * Leer, wenn der Titel nur aus einem Teil besteht.
 */
export function titleParts(title: string): string[] {
  const parts = cleanTitle(title)
    .split(/\s[-–—]\s/)
    .map((part) => part.trim())
    .filter((part) => normalizeText(part) !== "");
  return parts.length > 1 ? [...new Set(parts)] : [];
}

/** Bildersuche im Web nach dem Cover. Öffnet nur der Nutzer, der Server lädt von dort nichts. */
export function coverSearchUrl(book: { title: string; author?: string }): string {
  const q = [book.title, book.author, "Buchcover"].filter(Boolean).join(" ");
  return `https://www.google.com/search?${new URLSearchParams({ udm: "2", q })}`;
}

/** Text zum Vergleichen: klein, ohne Akzente und Satzzeichen */
export function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/ß/g, "ss")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function sameTitle(a: string, b: string): boolean {
  const na = normalizeText(cleanTitle(a));
  return na !== "" && na === normalizeText(cleanTitle(b));
}

/** Kommt mindestens ein Name aus `a` ganz in `b` vor? Reihenfolge der Namensteile ist egal. */
export function sameAuthor(a: string, b: string): boolean {
  const known = new Set(normalizeText(b).split(" "));
  return a.split(/[,;&]/).some((name) => {
    const parts = normalizeText(name).split(" ").filter(Boolean);
    return parts.length > 0 && parts.every((p) => known.has(p));
  });
}

/** Einheitliche Leerzeichen, „Wonda, J. S.“ → „J. S. Wonda“ */
function cleanAuthor(author: string): string {
  return author
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^([\p{L}'’-]+), ((?:\p{L}\.\s?)+)$/u, "$2 $1");
}

export interface ImportBook {
  /** ISBN-13 oder ASIN, falls bekannt */
  isbn?: string;
  title: string;
  author?: string;
  /** Listen in Bookie, in denen das Buch steht */
  lists: string[];
}

export interface BookieExport {
  books: ImportBook[];
  lists: { name: string; count: number }[];
}

/** CSV nach RFC 4180: Felder in Anführungszeichen dürfen Kommas, Zeilenumbrüche und "" enthalten. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const endRow = () => {
    row.push(field);
    if (row.length > 1 || row[0] !== "") rows.push(row);
    row = [];
    field = "";
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (ch === '"' && field === "") quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") endRow();
    else if (ch !== "\r") field += ch;
  }
  if (field !== "" || row.length > 0) endRow();
  return rows;
}

/** Liest den Bibliotheks-Export von Bookie. Ein Buch in mehreren Listen kommt einmal heraus. */
export function parseBookieExport(text: string): BookieExport {
  const [header, ...rows] = parseCsv(text.replace(/^\uFEFF/, ""));
  const columns = (header ?? []).map((h) => h.trim().toLowerCase());
  const at = { isbn: columns.indexOf("isbn"), title: columns.indexOf("title"), author: columns.indexOf("contributors"), list: columns.indexOf("list_name") };
  if (at.title < 0 || at.list < 0) throw new Error("Das ist kein Bibliotheks-Export von Bookie: Die Spalten „title“ und „list_name“ fehlen.");

  const books = new Map<string, ImportBook>();
  for (const row of rows) {
    const get = (i: number) => (row[i] ?? "").trim();
    const title = get(at.title);
    if (!title) continue;
    const isbn = bookKey(get(at.isbn));
    const author = cleanAuthor(get(at.author)) || undefined;
    const id = isbn ?? `${normalizeText(title)}|${normalizeText(author ?? "")}`;
    const book = books.get(id) ?? { isbn, title: cleanTitle(title), author, lists: [] };
    const list = get(at.list);
    if (list && !book.lists.includes(list)) book.lists.push(list);
    books.set(id, book);
  }

  const counts = new Map<string, number>();
  for (const book of books.values()) for (const list of book.lists) counts.set(list, (counts.get(list) ?? 0) + 1);
  return { books: [...books.values()], lists: [...counts].map(([name, count]) => ({ name, count })) };
}
