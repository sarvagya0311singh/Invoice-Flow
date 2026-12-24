import { sql, type SQL } from "drizzle-orm";
import type { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appDb } from "@/db/client";
import { withWorkspace } from "@/db/with-workspace";
import type { WorkspaceAccess } from "@/workspaces/access";
import { testPool } from "./db";
import { accessFor, newPerson, newWorkspace } from "./workspaces";

export type TenantTable = {
  name: string;
  /** Adds what one row needs first, and returns the INSERT for that row. */
  prepare: (access: WorkspaceAccess) => Promise<SQL>;
  /** Any harmless change, such as sql`name = 'changed'`. */
  change: SQL;
};

export const BLOCKED = {
  cause: { message: expect.stringContaining("violates row-level security") },
};

/**
 * The isolation tests every tenant table must pass. They use plain SQL with no
 * WHERE filter, so only row-level security can stop them.
 */
export function describeIsolation(tables: TenantTable[]) {
  describe("tenant isolation", () => {
    let app: Pool;
    let a: WorkspaceAccess;
    let b: WorkspaceAccess;

    beforeAll(async () => {
      app = testPool("TEST_DATABASE_URL");
      [a, b] = await Promise.all(
        ["Agency A", "Agency B"].map(async (name) => {
          const owner = await newPerson();
          return accessFor(owner, await newWorkspace(owner, name));
        }),
      );
    });

    afterAll(async () => {
      await app?.end();
    });

    it("covers every table in public that has a workspace", async () => {
      // A new tenant table must be added to the list in isolation.test.ts.
      const { rows } = await app.query(
        `select c.relname as name from pg_class c
         join pg_attribute t on t.attrelid = c.oid and t.attname = 'workspace_id'
         where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
         order by 1`,
      );
      expect(tables.map((table) => table.name).sort()).toEqual(
        rows.map((row) => row.name),
      );
    });

    describe.each(tables)("$name", ({ name, prepare, change }) => {
      const table = sql.identifier(name);
      let insertA: SQL;
      let insertB: SQL;

      const run = (access: WorkspaceAccess, query: SQL) =>
        withWorkspace(access, (tx) => tx.execute(query));
      const read = async (access: WorkspaceAccess) =>
        (await run(access, sql`select * from ${table}`)).rows;

      beforeEach(async () => {
        for (const access of [a, b]) {
          // Children first, so foreign keys do not get in the way.
          for (const { name } of [...tables].reverse()) {
            await run(access, sql`delete from ${sql.identifier(name)}`);
          }
        }
        insertA = await prepare(a);
        insertB = await prepare(b);
        await run(a, insertA);
        await run(b, insertB);
      });

      it("shows each workspace only its own row", async () => {
        for (const access of [a, b]) {
          expect(await read(access)).toEqual([
            expect.objectContaining({ workspace_id: access.workspace.id }),
          ]);
        }
      });

      it("stops B inserting a row into A", async () => {
        const before = await read(a);
        await expect(run(b, insertA)).rejects.toMatchObject(BLOCKED);
        expect(await read(a)).toEqual(before);
      });

      it("changes only B's row when B updates everything", async () => {
        const before = await read(a);
        const { rowCount } = await run(b, sql`update ${table} set ${change}`);
        expect(rowCount).toBe(1);
        expect(await read(a)).toEqual(before);
      });

      it("deletes only B's row when B deletes everything", async () => {
        const before = await read(a);
        const { rowCount } = await run(b, sql`delete from ${table}`);
        expect(rowCount).toBe(1);
        expect(await read(a)).toEqual(before);
        expect(await read(b)).toEqual([]);
      });

      it("stops B moving its row into A", async () => {
        const before = await read(b);
        await expect(
          run(b, sql`update ${table} set workspace_id = ${a.workspace.id}`),
        ).rejects.toMatchObject(BLOCKED);
        expect(await read(b)).toEqual(before);
      });

      it("shows and accepts nothing when no workspace is set", async () => {
        const count = async (query: SQL) =>
          (await appDb.execute(query)).rowCount;
        expect(await count(sql`select * from ${table}`)).toBe(0);
        expect(await count(sql`update ${table} set ${change}`)).toBe(0);
        expect(await count(sql`delete from ${table}`)).toBe(0);
        await expect(appDb.execute(insertA)).rejects.toMatchObject(BLOCKED);
      });
    });
  });
}
