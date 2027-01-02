/**
 * Zod-Schemas für alles, was über die API hereinkommt. Server und Web-Oberfläche nutzen dieselben
 * Schemas: der Server prüft damit jeden Body, die Formulare zeigen dieselben Meldungen schon beim Tippen.
 * Nur `zod` und Module ohne Abhängigkeiten importieren, damit die Datei auch im Browser-Bundle läuft.
 */
import { z } from "zod";
import de from "zod/v4/locales/de.js";
import { bookKey } from "./books.js";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from "./paging.js";

// Standardmeldungen auf Deutsch; eigene Meldungen unten für alles, was Nutzer sehen.
z.config(de());

export const MAX_TEXT = 200;
export const MAX_NAME = 60;
export const MAX_INTERVAL_MINUTES = 7 * 24 * 60;
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

const text = (max: number, label: string) =>
  z
    .string({ error: `${label} muss Text sein.` })
    .trim()
    .max(max, `${label}: höchstens ${max} Zeichen.`);

export const titleField = text(MAX_TEXT, "Titel");
export const authorField = text(MAX_TEXT, "Autor:in");
export const nameField = text(MAX_NAME, "Name");
export const requiredTitle = titleField.min(1, "Bitte einen Titel eingeben.");
/** Pflichtname, z. B. beim Umbenennen */
export const requiredName = nameField.min(1, "Bitte einen Namen eingeben.");

/** ISBN aus einer Eingabe, sofern sie wie eine aussieht (10 oder 13 Stellen, Bindestriche egal). */
export function parseIsbn(input: string): string | undefined {
  const isbn = input.replace(/[\s-]/g, "").toUpperCase();
  return /^(?:\d{9}[\dX]|\d{13})$/.test(isbn) ? isbn : undefined;
}

export const isbnField = z
  .string({ error: "ISBN fehlt." })
  .trim()
  .min(1, "ISBN fehlt.")
  .transform((value, ctx) => {
    const isbn = parseIsbn(value);
    if (!isbn) {
      ctx.addIssue({ code: "custom", message: "Ungültige ISBN (10 oder 13 Stellen)." });
      return z.NEVER;
    }
    return isbn;
  });

/** ISBN oder ASIN aus einem Import; ISBN-10 wird zu ISBN-13 */
const bookKeyField = z.string({ error: "ISBN muss Text sein." }).transform((value, ctx) => {
  const key = bookKey(value);
  if (!key) {
    ctx.addIssue({ code: "custom", message: "Ungültige ISBN oder ASIN." });
    return z.NEVER;
  }
  return key;
});

export const searchQueryField = z
  .string({ error: "Suchbegriff fehlt." })
  .trim()
  .min(2, "Bitte mindestens zwei Zeichen eingeben.")
  .max(MAX_TEXT, "Suchbegriff ist zu lang.");

export const intervalField = z.coerce
  .number({ error: "Bitte eine Zahl eingeben." })
  .int("Nur ganze Minuten.")
  .min(1, "Mindestens 1 Minute.")
  .max(MAX_INTERVAL_MINUTES, `Höchstens ${MAX_INTERVAL_MINUTES} Minuten (eine Woche).`);

const coverIdField = z.coerce
  .number({ error: "Ungültige Cover-ID." })
  .int("Ungültige Cover-ID.")
  .positive("Ungültige Cover-ID.")
  .max(Number.MAX_SAFE_INTEGER, "Ungültige Cover-ID.");

const rotationField = z.union([z.literal("device"), z.coerce.number().pipe(z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]))], {
  error: 'Drehung muss "device", 0, 90, 180 oder 270 sein.',
});

const sizeField = z.coerce.number().int().min(64, "Mindestens 64 Pixel.").max(4096, "Höchstens 4096 Pixel.");

// ---- Inhaltsarten

export const ITEM_KIND_VALUES = ["cover", "image", "quote", "reading"] as const;
export const kindField = z.enum(ITEM_KIND_VALUES, { error: "Art muss cover, image, quote oder reading sein." });

export const MAX_QUOTE = 600;
export const quoteTextField = z
  .string({ error: "Bitte einen Text eingeben." })
  .trim()
  .min(1, "Bitte einen Text eingeben.")
  .max(MAX_QUOTE, `Text: höchstens ${MAX_QUOTE} Zeichen, sonst wird die Schrift auf dem Display zu klein.`);
export const sourceField = text(MAX_TEXT, "Quelle");
export const progressField = z.coerce
  .number({ error: "Fortschritt muss eine Zahl sein." })
  .int("Fortschritt in ganzen Prozent.")
  .min(0, "Fortschritt zwischen 0 und 100 %.")
  .max(100, "Fortschritt zwischen 0 und 100 %.");
const bookIdField = z.string({ error: "Bitte ein Buch auswählen." }).min(1, "Bitte ein Buch auswählen.");

// ---- Request-Bodies

/** Felder des Uploads (multipart); die Datei prüft der Server beim Lesen des Bildes. */
export const uploadMeta = z.object({
  title: titleField.default(""),
  author: authorField.default(""),
  kind: z.enum(["cover", "image"], { error: "Art muss cover oder image sein." }).default("cover"),
  /** ISBN oder ASIN, wenn das Bild zu einem importierten Buch gehört */
  isbn: bookKeyField.optional(),
});
export const importBookBody = z.object({ isbn: bookKeyField.optional(), title: requiredTitle, author: authorField.optional() });
export const importReadingBody = z.object({ bookIds: z.array(z.string().min(1)).max(1000, "Zu viele Bücher.") });
export const quoteBody = z.object({ text: quoteTextField, author: authorField.optional(), title: sourceField.optional() });
export const readingBody = z.object({ bookId: bookIdField, progress: progressField.optional() });
export const coverPatchBody = z.object({
  title: titleField.optional(),
  author: authorField.optional(),
  /** nur bei Zitaten */
  text: quoteTextField.optional(),
  /** nur bei „Gerade gelesen“ */
  bookId: bookIdField.optional(),
  /** nur bei „Gerade gelesen“; null entfernt den Fortschritt */
  progress: progressField.nullable().optional(),
});
export const isbnBody = z.object({ isbn: isbnField, title: titleField.optional(), author: authorField.optional() });
export const openLibraryBody = z.object({ coverId: coverIdField, title: titleField.optional(), author: authorField.optional() });
export const moveBody = z.object({ direction: z.enum(["up", "down"], { error: 'Richtung muss "up" oder "down" sein.' }) });
export const showBody = z.object({ groupId: z.string().min(1).optional() });
export const groupCreateBody = z.object({ name: nameField.optional() });
export const groupPatchBody = z.object({
  name: nameField.optional(),
  coverIds: z.array(z.string()).nullable().optional(),
  intervalMinutes: intervalField.optional(),
  paused: z.boolean().optional(),
  shuffle: z.boolean().optional(),
  showCaption: z.boolean().optional(),
});
export const displayPatchBody = z
  .object({
    name: nameField.optional(),
    groupId: z.string().min(1).optional(),
    rotation: rotationField.optional(),
    width: sizeField.nullable().optional(),
    height: sizeField.nullable().optional(),
  })
  .refine((b) => (b.width === undefined) === (b.height === undefined), {
    message: "Breite und Höhe nur zusammen angeben.",
    path: ["width"],
  });
/** Start der Übernahme aus state.json: nur mit bestätigtem Backup */
export const migrationStartBody = z.object({
  backupConfirmed: z.literal(true, { error: "Bitte bestätigen, dass du ein Backup hast." }),
});

export const pageField = z.coerce
  .number({ error: "Ungültige Seite." })
  .int("Ungültige Seite.")
  .min(1, "Ungültige Seite.")
  .max(10_000, "Ungültige Seite.");
export const searchQuery = z.object({ q: searchQueryField, page: pageField.default(1) });
/** Blättern in Listen der API, z. B. GET /api/covers?page=2&pageSize=24&q=schätzing */
export const listQuery = z.object({
  page: pageField.default(1),
  pageSize: z.coerce
    .number({ error: "Ungültige Seitengröße." })
    .int("Ungültige Seitengröße.")
    .min(1, "Seitengröße mindestens 1.")
    .max(MAX_PAGE_SIZE, `Seitengröße höchstens ${MAX_PAGE_SIZE}.`)
    .default(DEFAULT_PAGE_SIZE),
  q: z.string().trim().max(MAX_TEXT, "Suchbegriff ist zu lang.").default(""),
  /** Nur Inhalte dieser Art, z. B. kind=quote */
  kind: kindField.optional(),
});
export const coverIdParam = coverIdField;

/**
 * Erste Meldung eines Fehlers. Eigene Meldungen sind ganze Sätze und nennen das Feld selbst;
 * den knappen Standardmeldungen von Zod (ohne Punkt am Ende) wird der Feldname vorangestellt.
 */
export function firstIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Ungültige Eingabe.";
  const field = issue.path.join(".");
  return field && !/[.!?]$/.test(issue.message) ? `${field}: ${issue.message}` : issue.message;
}
