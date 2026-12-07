import { defineConfig } from "drizzle-kit";

// Erzeugt Migrationen aus src/db/schema.ts: pnpm db:generate
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  casing: "snake_case",
});
