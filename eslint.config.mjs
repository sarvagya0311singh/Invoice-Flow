import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const authConnection = {
  group: ["**/auth/db", "**/auth/config"],
  message: "Use @/auth/server or @/auth/session instead.",
};
const appConnection = {
  group: ["**/db/client"],
  message: "Use withWorkspace from @/db/with-workspace instead.",
};
const databaseDriver = {
  group: ["pg", "drizzle-orm/node-postgres", "**/db/pool"],
  message: "Use withWorkspace from @/db/with-workspace instead.",
};

// A later entry replaces an earlier one for the same file.
const restrictImports = (folder, patterns) => ({
  files: [folder],
  rules: { "no-restricted-imports": ["error", { patterns }] },
});

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Each folder may import only the database connections it needs.
  restrictImports("src/**", [authConnection, appConnection, databaseDriver]),
  restrictImports("src/auth/**", [appConnection]),
  restrictImports("src/workspaces/**", [appConnection, databaseDriver]),
  restrictImports("src/db/**", [authConnection]),
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
