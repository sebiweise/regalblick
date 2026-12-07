import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
    // Jeder Testlauf bekommt einen leeren Datenordner.
    env: { DATA_DIR: mkdtempSync(path.join(tmpdir(), "regalblick-test-")) },
    // Der Store ist ein Singleton: Testdateien nacheinander ausführen.
    fileParallelism: false,
    // Nur mit --coverage (pnpm test:coverage). lcov liest SonarCloud.
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts"],
      reporter: ["text-summary", "lcov"],
    },
  },
});
