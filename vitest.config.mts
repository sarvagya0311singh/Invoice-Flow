import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // Next.js handles this marker package itself. Outside Next.js it always
      // throws, so tests use the empty version that ships with it.
      "server-only": fileURLToPath(
        new URL("./node_modules/server-only/empty.js", import.meta.url),
      ),
    },
  },
  test: {
    setupFiles: ["dotenv/config", "./tests/setup.ts"],
    include: ["tests/**/*.test.ts"],
    // Test files share one database, so run them one at a time.
    fileParallelism: false,
    // These tests do real password hashing, which is slow on busy machines.
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
});
