import { tmpdir } from "node:os";
import path from "node:path";

// App code reads the normal variable names. Point them at the test database
// before any app code loads, so a test can never touch development data.
for (const name of ["DATABASE_URL", "DATABASE_AUTH_URL"]) {
  const value = process.env[`TEST_${name}`];
  if (!value) throw new Error(`TEST_${name} is not set. See .env.example.`);
  process.env[name] = value;
}

process.env.EMAIL_OUTBOX_DIR = path.join(tmpdir(), "invoiceflow-test-outbox");
