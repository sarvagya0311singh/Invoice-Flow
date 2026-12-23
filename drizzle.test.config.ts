import "dotenv/config";
import { defineConfig } from "drizzle-kit";

const url = process.env.TEST_DATABASE_MIGRATION_URL;
if (!url)
  throw new Error("TEST_DATABASE_MIGRATION_URL is not set. See .env.example.");

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema",
  out: "./drizzle",
  dbCredentials: { url },
  strict: true,
});
