import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { config } from "../config.js";
import * as schema from "./schema.js";

export * as schema from "./schema.js";

export const dbFile = path.join(config.dataDir, "regalblick.db");

/** Migrationen aus `drizzle/` im Wurzelordner: von `src/db/` (Entwicklung) und `dist/db/` (Image) aus gleich weit. */
const migrationsFolder = fileURLToPath(new URL("../../drizzle", import.meta.url));

export type Db = BetterSQLite3Database<typeof schema> & { $client: Database.Database };

/**
 * Öffnet die Datenbank und spielt fehlende Migrationen ein. Synchron (better-sqlite3): Abfragen laufen
 * im selben Prozess ohne Netz, und der Store bleibt so ohne `await` lesbar.
 */
export function openDb(file = dbFile): Db {
  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("synchronous = NORMAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");
  const db = drizzle({ client: sqlite, schema, casing: "snake_case" });
  migrate(db, { migrationsFolder });
  return db;
}
