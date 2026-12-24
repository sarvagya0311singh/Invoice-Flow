import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testPool } from "../helpers/db";
import { findTenantProblems } from "../helpers/tenant-guard";

const CHECK = "workspace_id = current_setting('app.workspace_id')::uuid";

describe("tenant table guard", () => {
  let owner: Pool;

  beforeAll(() => {
    owner = testPool("TEST_DATABASE_MIGRATION_URL");
  });

  afterAll(async () => {
    await owner?.end();
  });

  it("finds no unprotected tables", async () => {
    // If this fails, fix the table. See "How to add a tenant table" in CLAUDE.md.
    expect(await findTenantProblems(owner)).toEqual([]);
  });

  it("really looks at the tables in public", async () => {
    const { rows } = await owner.query(
      "select tablename from pg_tables where schemaname = 'public'",
    );
    expect(rows).toContainEqual({ tablename: "workspace_settings" });
  });

  /** Runs the guard against tables that never outlive the test. */
  async function problemsWith(sql: string, allowlist?: string[]) {
    const client = await owner.connect();
    try {
      await client.query("begin");
      await client.query(sql);
      return await findTenantProblems(client, allowlist);
    } finally {
      await client.query("rollback");
      client.release();
    }
  }

  it("reports a table with no protection at all", async () => {
    const sql = "create table bad (id uuid primary key)";
    expect(await problemsWith(sql)).toEqual([
      "bad: needs a NOT NULL workspace_id",
      "bad: needs row-level security enabled",
      "bad: needs a policy for invoiceflow_app with USING and WITH CHECK",
    ]);
    expect(await problemsWith(sql, ["bad"])).toEqual([]);
    // The rollback removed it.
    expect(await findTenantProblems(owner)).toEqual([]);
  });

  it("accepts a well protected table", async () => {
    const sql = `create table good (workspace_id uuid not null, client_id uuid,
        foreign key (workspace_id, client_id) references clients (workspace_id, id));
      alter table good enable row level security;
      create policy p on good to invoiceflow_app using (${CHECK}) with check (${CHECK});`;
    expect(await problemsWith(sql)).toEqual([]);
  });

  it.each([
    {
      mistake: "workspace_id can be null",
      sql: `create table bad (workspace_id uuid);
            alter table bad enable row level security;
            create policy p on bad to invoiceflow_app using (${CHECK}) with check (${CHECK});`,
      problem: "bad: needs a NOT NULL workspace_id",
    },
    {
      mistake: "there is a policy but RLS is off",
      sql: `create table bad (workspace_id uuid not null);
            create policy p on bad to invoiceflow_app using (${CHECK}) with check (${CHECK});`,
      problem: "bad: needs row-level security enabled",
    },
    {
      mistake: "WITH CHECK is missing",
      sql: `create table bad (workspace_id uuid not null);
            alter table bad enable row level security;
            create policy p on bad to invoiceflow_app using (${CHECK});`,
      problem:
        "bad: needs a policy for invoiceflow_app with USING and WITH CHECK",
    },
    {
      mistake: "an extra policy applies to everyone",
      sql: `create table bad (workspace_id uuid not null);
            alter table bad enable row level security;
            create policy p on bad to invoiceflow_app using (${CHECK}) with check (${CHECK});
            create policy extra on bad using (${CHECK}) with check (${CHECK});`,
      problem: "bad: has a policy for PUBLIC",
    },
    {
      mistake: "an extra policy lets every row through",
      sql: `create table bad (workspace_id uuid not null);
            alter table bad enable row level security;
            create policy p on bad to invoiceflow_app using (${CHECK}) with check (${CHECK});
            create policy extra on bad to invoiceflow_app using (true) with check (true);`,
      problem: "bad: has a policy that ignores app.workspace_id",
    },
    {
      mistake: "a foreign key leaves out the workspace",
      sql: `create table bad (workspace_id uuid not null,
                              client_id uuid references clients (id));
            alter table bad enable row level security;
            create policy p on bad to invoiceflow_app using (${CHECK}) with check (${CHECK});`,
      problem:
        "bad: foreign key bad_client_id_fkey must include workspace_id on both sides",
    },
    {
      mistake: "a foreign key matches workspace_id to another column",
      sql: `create table bad (workspace_id uuid not null, client_id uuid,
              constraint swapped foreign key (client_id, workspace_id)
                references clients (workspace_id, id));
            alter table bad enable row level security;
            create policy p on bad to invoiceflow_app using (${CHECK}) with check (${CHECK});`,
      problem:
        "bad: foreign key swapped must include workspace_id on both sides",
    },
    {
      mistake: "a view skips the policies",
      sql: "create view bad as select * from workspace_settings",
      problem: "bad: is not a plain table",
    },
  ])("reports when $mistake", async ({ sql, problem }) => {
    expect(await problemsWith(sql)).toEqual([problem]);
  });
});
