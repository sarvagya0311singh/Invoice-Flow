import { sql } from "drizzle-orm";
import type { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { withWorkspace } from "@/db/with-workspace";
import type { WorkspaceAccess } from "@/workspaces/access";
import { testPool } from "../helpers/db";
import { accessFor, newPerson, newWorkspace } from "../helpers/workspaces";

const BLOCKED = {
  cause: { message: expect.stringContaining("violates row-level security") },
};

// Plain SQL with no WHERE filter, so only row-level security can stop it.
describe("workspace_settings isolation", () => {
  let app: Pool;
  let a: WorkspaceAccess;
  let b: WorkspaceAccess;
  let empty: WorkspaceAccess;

  beforeAll(async () => {
    app = testPool("TEST_DATABASE_URL");
    [a, b, empty] = await Promise.all(
      ["Agency A", "Agency B", "Agency C"].map(async (name) => {
        const owner = await newPerson();
        return accessFor(owner, await newWorkspace(owner, name));
      }),
    );
  });

  afterAll(async () => {
    await app?.end();
  });

  const insertFor = (target: WorkspaceAccess, name: string) =>
    sql`insert into workspace_settings (workspace_id, legal_name, address)
        values (${target.workspace.id}, ${name}, 'Pune')`;

  const names = async (access: WorkspaceAccess) => {
    const { rows } = await withWorkspace(access, (tx) =>
      tx.execute(sql`select legal_name from workspace_settings`),
    );
    return rows.map((row) => row.legal_name);
  };

  beforeEach(async () => {
    for (const [access, name] of [
      [a, "A"],
      [b, "B"],
    ] as const) {
      await withWorkspace(access, async (tx) => {
        await tx.execute(sql`delete from workspace_settings`);
        await tx.execute(insertFor(access, name));
      });
    }
  });

  it("lets each workspace read only its own row", async () => {
    expect(await names(a)).toEqual(["A"]);
    expect(await names(b)).toEqual(["B"]);
    expect(await names(empty)).toEqual([]);
  });

  it("stops B inserting a row for another workspace", async () => {
    for (const target of [a, empty]) {
      await expect(
        withWorkspace(b, (tx) => tx.execute(insertFor(target, "from B"))),
      ).rejects.toMatchObject(BLOCKED);
    }
    await expect(
      withWorkspace(b, (tx) =>
        tx.execute(
          sql`${insertFor(a, "from B")}
              on conflict (workspace_id) do update set legal_name = 'from B'`,
        ),
      ),
    ).rejects.toMatchObject(BLOCKED);
    expect(await names(a)).toEqual(["A"]);
    expect(await names(empty)).toEqual([]);
  });

  it("changes only B's row when B updates everything", async () => {
    const { rowCount } = await withWorkspace(b, (tx) =>
      tx.execute(sql`update workspace_settings set legal_name = 'changed'`),
    );
    expect(rowCount).toBe(1);
    expect(await names(a)).toEqual(["A"]);
    expect(await names(b)).toEqual(["changed"]);
  });

  it("deletes only B's row when B deletes everything", async () => {
    const { rowCount } = await withWorkspace(b, (tx) =>
      tx.execute(sql`delete from workspace_settings`),
    );
    expect(rowCount).toBe(1);
    expect(await names(a)).toEqual(["A"]);
    expect(await names(b)).toEqual([]);
  });

  it("stops B moving its row to another workspace", async () => {
    await expect(
      withWorkspace(b, (tx) =>
        tx.execute(
          sql`update workspace_settings set workspace_id = ${empty.workspace.id}`,
        ),
      ),
    ).rejects.toMatchObject(BLOCKED);
    expect(await names(b)).toEqual(["B"]);
    expect(await names(empty)).toEqual([]);
  });

  it("shows nothing and refuses inserts when no workspace is set", async () => {
    const { rows } = await app.query("select * from workspace_settings");
    expect(rows).toEqual([]);
    expect(
      (await app.query("update workspace_settings set legal_name = 'x'"))
        .rowCount,
    ).toBe(0);
    expect((await app.query("delete from workspace_settings")).rowCount).toBe(
      0,
    );
    await expect(
      app.query(
        `insert into workspace_settings (workspace_id, legal_name, address)
         values ($1, 'x', 'x')`,
        [empty.workspace.id],
      ),
    ).rejects.toThrow("violates row-level security");
  });

  it("keeps many simultaneous calls apart", async () => {
    const calls = Array.from({ length: 60 }, (_, i) => (i % 2 ? a : b));
    const seen = await Promise.all(
      calls.map((access) =>
        withWorkspace(access, async (tx) => {
          const read = () =>
            tx.execute(sql`select workspace_id from workspace_settings`);
          const first = await read();
          // Hold the transaction open so the calls really overlap.
          await tx.execute(sql`select pg_sleep(0.01)`);
          const second = await read();
          return [...first.rows, ...second.rows].map((r) => r.workspace_id);
        }),
      ),
    );
    expect(seen).toEqual(
      calls.map(({ workspace }) => [workspace.id, workspace.id]),
    );
  });

  it("stops a workspace with settings from being deleted", async () => {
    const auth = testPool("TEST_DATABASE_AUTH_URL");
    try {
      await expect(
        auth.query("delete from auth.organization where id = $1", [
          a.workspace.id,
        ]),
      ).rejects.toThrow("violates foreign key constraint");
    } finally {
      await auth.end();
    }
  });
});
