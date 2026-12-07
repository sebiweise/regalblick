/** Schemas der Formulare; Felder und Meldungen kommen aus @shared/schemas, damit Server und Oberfläche gleich prüfen. */
import { z } from "zod";
import {
  authorField,
  intervalField,
  MAX_UPLOAD_BYTES,
  migrationStartBody,
  progressField,
  quoteTextField,
  searchQueryField,
  sourceField,
  titleField,
} from "@shared/schemas";

export const uploadForm = z.object({
  file: z
    .instanceof(File, { error: "Bitte zuerst ein Bild auswählen." })
    .refine((f) => f.type.startsWith("image/"), "Die Datei ist kein Bild.")
    .refine((f) => f.size <= MAX_UPLOAD_BYTES, "Bild ist größer als 20 MB."),
  kind: z.enum(["cover", "image"]),
  title: titleField,
  author: authorField,
});

export const searchForm = z.object({ q: searchQueryField });

export const intervalForm = z.object({ intervalMinutes: intervalField });

export const quoteForm = z.object({ text: quoteTextField, author: authorField, title: sourceField });

/** Fortschritt als Text im Formular: leer heißt „ohne Fortschritt“ */
export const progressText = z
  .string()
  .trim()
  .refine((v) => v === "" || progressField.safeParse(v).success, "Fortschritt zwischen 0 und 100 %, leer lassen für keinen.");

export const readingForm = z.object({
  bookId: z.string().min(1, "Bitte ein Buch auswählen."),
  progress: progressText,
});

/** "" → undefined, sonst die Zahl; passt zu progressText */
export const parseProgress = (v: string): number | undefined => (v.trim() === "" ? undefined : Number(v));

/** Datenübernahme: Häkchen beim Backup; die Meldung kommt aus dem Schema des Servers */
export const migrationForm = z.object({ backupConfirmed: z.boolean().pipe(migrationStartBody.shape.backupConfirmed) });
