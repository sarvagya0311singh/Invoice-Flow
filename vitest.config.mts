import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    setupFiles: ["dotenv/config"],
    include: ["tests/**/*.test.ts"],
    // Test files share one database, so run them one at a time.
    fileParallelism: false,
  },
});
