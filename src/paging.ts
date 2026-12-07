/**
 * Blättern und Filtern für Listen, gemeinsam für Server (`GET /api/covers`) und Web-Oberfläche (`@shared/paging`).
 * Ohne Abhängigkeiten, damit die Datei auch im Browser-Bundle läuft.
 */

export const DEFAULT_PAGE_SIZE = 24;
export const MAX_PAGE_SIZE = 100;

export interface Page<T> {
  items: T[];
  /** Aktuelle Seite, ab 1; liegt die gewünschte hinter dem Ende, die letzte */
  page: number;
  pageSize: number;
  /** Seiten insgesamt, mindestens 1 */
  pages: number;
  /** Einträge insgesamt (nach dem Filter) */
  total: number;
}

export function paginate<T>(all: readonly T[], page: number, pageSize = DEFAULT_PAGE_SIZE): Page<T> {
  const size = Math.min(Math.max(1, Math.floor(pageSize)), MAX_PAGE_SIZE);
  const pages = Math.max(1, Math.ceil(all.length / size));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  const start = (current - 1) * size;
  return { items: all.slice(start, start + size), page: current, pageSize: size, pages, total: all.length };
}

/** Für die Suche: Kleinbuchstaben ohne Akzente, damit „schatzing“ auch „Schätzing“ findet. */
export function foldText(text: string): string {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

/** Passt ein Eintrag zum Suchbegriff? Leerer Begriff passt immer; alle Wörter müssen vorkommen. */
export function matchesQuery(query: string, ...fields: (string | undefined)[]): boolean {
  const words = foldText(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const haystack = foldText(fields.filter(Boolean).join(" "));
  return words.every((w) => haystack.includes(w));
}

/**
 * Seitenzahlen für eine Navigation: erste, letzte und die Nachbarn der aktuellen, Lücken als "gap".
 * Beispiel bei 10 Seiten auf Seite 5: 1 … 4 5 6 … 10
 */
export function pageNumbers(page: number, pages: number): (number | "gap")[] {
  const keep = new Set([1, pages, page - 1, page, page + 1].filter((p) => p >= 1 && p <= pages));
  const sorted = [...keep].sort((a, b) => a - b);
  const out: (number | "gap")[] = [];
  for (const p of sorted) {
    const prev = out.at(-1);
    if (typeof prev === "number" && p - prev === 2) out.push(prev + 1);
    else if (typeof prev === "number" && p - prev > 2) out.push("gap");
    out.push(p);
  }
  return out;
}
