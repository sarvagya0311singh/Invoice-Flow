import { createPool } from "@/db/pool";

/** Connects with one of the TEST_... URLs. Remember to call end(). */
export function testPool(name: string) {
  const connectionString = process.env[name];
  // Without this check, pg would silently fall back to its default connection.
  if (!connectionString) throw new Error(`${name} is not set`);
  return createPool(connectionString);
}
