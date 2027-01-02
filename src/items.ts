/**
 * Inhalte der Bibliothek: Arten, Felder und lesbare Namen. Ohne Abhängigkeiten, damit Server und
 * Web-Oberfläche (`@shared/items`) dieselben Namen zeigen.
 */

/**
 * Art eines Inhalts:
 * - cover: Buchcover (Upload, Suche, ISBN)
 * - image: eigenes Bild, z. B. Foto oder Zeichnung
 * - quote: Zitat oder kurzer Text, als Schrift gerendert
 * - reading: „Gerade gelesen“, zeigt ein Cover der Bibliothek mit Fortschritt
 */
export type ItemKind = "cover" | "image" | "quote" | "reading";
export const ITEM_KINDS: readonly ItemKind[] = ["cover", "image", "quote", "reading"];

/** Ein Inhalt der Bibliothek. Heißt aus Kompatibilität weiter Cover (state.json, API /api/covers). */
export interface Cover {
  id: string;
  /** Fehlt in Daten vor 0.2.0 und gilt dann als "cover" */
  kind: ItemKind;
  /** Buchtitel; bei Bildern die Beschriftung, bei Zitaten die Quelle (darf leer sein) */
  title: string;
  author?: string;
  /** Dateiname im covers-Ordner; nur bei cover und image */
  file?: string;
  /** Text eines Zitats */
  text?: string;
  /** reading: ID des Covers, das gerade gelesen wird */
  bookId?: string;
  /** reading: Fortschritt in Prozent (0–100), optional */
  progress?: number;
  /** cover: ISBN-13 oder ASIN, um das Buch beim nächsten Import wiederzuerkennen */
  isbn?: string;
  /** reading: "bookie", wenn der Import den Eintrag angelegt hat und ihn auch wieder entfernen darf */
  source?: "bookie";
  addedAt: string;
}

export interface NewItem {
  kind?: ItemKind;
  title?: string;
  author?: string;
  file?: string;
  text?: string;
  bookId?: string;
  progress?: number;
  isbn?: string;
  source?: "bookie";
  id?: string;
}

export interface ItemPatch {
  title?: string;
  author?: string;
  text?: string;
  bookId?: string;
  /** null entfernt den Fortschritt */
  progress?: number | null;
}

/** Lesbarer Name eines Inhalts für Listen, HA-Auswahl und Meldungen. */
export function itemLabel(item: Cover, book?: Cover): string {
  switch (item.kind) {
    case "quote": {
      const text = item.text ?? "";
      const short = text.length > 60 ? `${text.slice(0, 59).trimEnd()}…` : text;
      return item.author ? `„${short}“ – ${item.author}` : `„${short}“`;
    }
    case "reading":
      return `Gerade gelesen: ${book?.title ?? item.title}`;
    default:
      return item.author ? `${item.title} – ${item.author}` : item.title;
  }
}

/** Name einer Art für die Oberfläche */
export const KIND_LABELS: Record<ItemKind, string> = {
  cover: "Buchcover",
  image: "Bild",
  quote: "Zitat",
  reading: "Gerade gelesen",
};
