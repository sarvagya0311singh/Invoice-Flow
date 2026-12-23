import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

describe("invoiceflow_app database role", () => {
  let pool: Pool;

  beforeAll(() => {
    const connectionString = process.env.TEST_DATABASE_URL;
    // Without this check, pg would silently fall back to its default connection.
    if (!connectionString) throw new Error("TEST_DATABASE_URL is not set");
    pool = new Pool({ connectionString });
  });

  afterAll(async () => {
    await pool?.end();
  });

  it("is the current role, not a superuser, and cannot bypass RLS", async () => {
    const { rows } = await pool.query(
      `select rolname, rolsuper, rolbypassrls
       from pg_roles where rolname = current_user`,
    );
    expect(rows).toEqual([
      { rolname: "invoiceflow_app", rolsuper: false, rolbypassrls: false },
    ]);
  });

  it("owns no tables", async () => {
    const { rows } = await pool.query(
      `select c.relname from pg_class c
       join pg_roles r on r.oid = c.relowner
       where r.rolname = current_user and c.relkind in ('r', 'p')`,
    );
    expect(rows).toEqual([]);
  });

  it("cannot create a table", async () => {
    await expect(
      pool.query("create table public.should_not_exist (id int)"),
    ).rejects.toThrow("permission denied");
  });
});
