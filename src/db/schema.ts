/**
 * Tabellen der SQLite-Datenbank (Drizzle). Spaltennamen in der Datenbank sind snake_case (`casing` in
 * `db/index.ts` und `drizzle.config.ts`). Nach einer Änderung hier: `pnpm db:generate` erzeugt die Migration
 * in `drizzle/`, die beim nächsten Start eingespielt wird. Nur ergänzen, nichts umbenennen oder löschen.
 */
import { integer, primaryKey, sqliteTable, text, type AnySQLiteColumn } from "drizzle-orm/sqlite-core";

/** Inhalte der Bibliothek (Name aus Kompatibilität `covers`, siehe `items.ts`). */
export const covers = sqliteTable("covers", {
  id: text().primaryKey(),
  kind: text({ enum: ["cover", "image", "quote", "reading"] }).notNull(),
  title: text().notNull().default(""),
  author: text(),
  file: text(),
  text: text(),
  /** reading: das gelesene Buch; mit dem Buch verschwindet auch der Eintrag */
  bookId: text().references((): AnySQLiteColumn => covers.id, { onDelete: "cascade" }),
  progress: integer(),
  /** cover: ISBN-13 oder ASIN */
  isbn: text(),
  /** reading: vom Import angelegt; null = von Hand */
  source: text({ enum: ["bookie"] }),
  /** Reihenfolge der Bibliothek */
  position: integer().notNull(),
  /** ISO-Zeitpunkt, wie in der API */
  addedAt: text().notNull(),
});

export const groups = sqliteTable("groups", {
  id: text().primaryKey(),
  name: text().notNull(),
  /** true = alle Cover, auch künftige (in der API `coverIds: null`); sonst die Auswahl in `group_covers` */
  allCovers: integer({ mode: "boolean" }).notNull().default(true),
  intervalMinutes: integer().notNull().default(60),
  paused: integer({ mode: "boolean" }).notNull().default(false),
  showCaption: integer({ mode: "boolean" }).notNull().default(false),
  shuffle: integer({ mode: "boolean" }).notNull().default(false),
  currentId: text().references(() => covers.id, { onDelete: "set null" }),
  currentSince: text(),
});

/** Cover-Auswahl einer Gruppe; die Reihenfolge kommt aus `covers.position`. */
export const groupCovers = sqliteTable(
  "group_covers",
  {
    groupId: text()
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    coverId: text()
      .notNull()
      .references(() => covers.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.groupId, t.coverId] })],
);

export const displays = sqliteTable("displays", {
  id: text().primaryKey(),
  name: text().notNull(),
  groupId: text()
    .notNull()
    .default("standard")
    .references(() => groups.id, { onDelete: "set default" }),
  /** "device" oder feste Drehung in Grad */
  rotation: text({ enum: ["device", "0", "90", "180", "270"] })
    .notNull()
    .default("device"),
  reportedRotation: integer().$type<0 | 90 | 180 | 270>(),
  width: integer(),
  height: integer(),
  lastSeen: text(),
  battery: integer(),
});
