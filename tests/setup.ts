import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, vi } from "vitest";

// App code reads the normal variable names. Point them at the test database
// before any app code loads, so a test can never touch development data.
for (const name of ["DATABASE_URL", "DATABASE_AUTH_URL"]) {
  const value = process.env[`TEST_${name}`];
  if (!value) throw new Error(`TEST_${name} is not set. See .env.example.`);
  process.env[name] = value;
}

const outbox = mkdtempSync(path.join(tmpdir(), "invoiceflow-outbox-"));
process.env.EMAIL_OUTBOX_DIR = outbox;
afterAll(() => rmSync(outbox, { recursive: true, force: true }));

// Next.js supplies these during a real request. Everything else is the real code.
vi.mock("next/headers", async () => {
  const { currentRequest } = await import("./helpers/request");
  return { headers: async () => currentRequest() };
});
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
