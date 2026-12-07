/** Schemas der Formulare; Felder und Meldungen kommen aus @shared/schemas, damit Server und Oberfläche gleich prüfen. */
import { z } from "zod";
import { authorField, intervalField, MAX_UPLOAD_BYTES, searchQueryField, titleField } from "@shared/schemas";

export const uploadForm = z.object({
  file: z
    .instanceof(File, { error: "Bitte zuerst ein Bild auswählen." })
    .refine((f) => f.type.startsWith("image/"), "Die Datei ist kein Bild.")
    .refine((f) => f.size <= MAX_UPLOAD_BYTES, "Bild ist größer als 20 MB."),
  title: titleField,
  author: authorField,
});

export const searchForm = z.object({ q: searchQueryField });

export const intervalForm = z.object({ intervalMinutes: intervalField });
