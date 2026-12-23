import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testPool } from "../helpers/db";

describe.each([
  { role: "invoiceflow_app", url: "TEST_DATABASE_URL" },
  { role: "invoiceflow_auth", url: "TEST_DATABASE_AUTH_URL" },
])("$role database role", ({ role, url }) => {
  let pool: Pool;

  beforeAll(() => {
    pool = testPool(url);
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
      { rolname: role, rolsuper: false, rolbypassrls: false },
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

  it.each(["public", "auth"])("cannot create a table in %s", async (schema) => {
    await expect(
      pool.query(`create table ${schema}.should_not_exist (id int)`),
    ).rejects.toThrow("permission denied");
  });
});

describe("the auth schema", () => {
  let app: Pool;
  let auth: Pool;

  beforeAll(() => {
    app = testPool("TEST_DATABASE_URL");
    auth = testPool("TEST_DATABASE_AUTH_URL");
  });

  afterAll(async () => {
    await Promise.all([app?.end(), auth?.end()]);
  });

  it.each(["user", "session", "account", "member"])(
    "lets invoiceflow_auth read auth.%s, but not invoiceflow_app",
    async (table) => {
      const query = `select 1 from auth."${table}" limit 1`;
      await expect(auth.query(query)).resolves.toBeDefined();
      await expect(app.query(query)).rejects.toThrow(
        "permission denied for schema auth",
      );
    },
  );
});
