import { Client, type Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { authDb, authPool } from "@/auth/db";
import { appDb } from "@/db/client";
import { testPool } from "../helpers/db";

const SHOW = "select current_setting('timezone') as zone";

// Our Docker database already uses UTC, so checking that alone proves nothing.
// This sets the test database to India time first.
describe("when the database is not in UTC", () => {
  let owner: Pool;

  beforeAll(async () => {
    owner = testPool("TEST_DATABASE_MIGRATION_URL");
    await owner.query(
      "alter database invoiceflow_test set timezone = 'Asia/Kolkata'",
    );
  });

  afterAll(async () => {
    await owner.query("alter database invoiceflow_test reset timezone");
    await owner.end();
    await authPool.end();
  });

  it("an ordinary connection gets India time", async () => {
    const client = new Client({
      connectionString: process.env.TEST_DATABASE_URL,
    });
    await client.connect();
    const { rows } = await client.query(SHOW);
    await client.end();
    expect(rows).toEqual([{ zone: "Asia/Kolkata" }]);
  });

  it("the app, auth and test connections still use UTC", async () => {
    expect((await appDb.execute(sql.raw(SHOW))).rows).toEqual([
      { zone: "UTC" },
    ]);
    expect((await authDb.execute(sql.raw(SHOW))).rows).toEqual([
      { zone: "UTC" },
    ]);
    for (const name of [
      "TEST_DATABASE_URL",
      "TEST_DATABASE_AUTH_URL",
      "TEST_DATABASE_MIGRATION_URL",
    ]) {
      const pool = testPool(name);
      expect((await pool.query(SHOW)).rows).toEqual([{ zone: "UTC" }]);
      await pool.end();
    }
  });

  it("times without a zone match the real time", async () => {
    // How Better Auth's columns are filled in and read back.
    const { rows } = await authDb.execute<{ now: string }>(
      sql`select now()::timestamp::text as now`,
    );
    const stored = Date.parse(`${rows[0].now.replace(" ", "T")}Z`);
    expect(Math.abs(stored - Date.now())).toBeLessThan(60_000);
  });
});
