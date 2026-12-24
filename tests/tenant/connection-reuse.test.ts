import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { withWorkspace } from "@/db/with-workspace";
import type { WorkspaceAccess } from "@/workspaces/access";
import { accessFor, newPerson, newWorkspace } from "../helpers/workspaces";

// One connection, so every query below is forced to reuse it.
const { pool } = await vi.hoisted(async () => {
  const { createPool } = await import("@/db/pool");
  return { pool: createPool(process.env.TEST_DATABASE_URL!, { max: 1 }) };
});
vi.mock("@/db/client", () => ({ appDb: drizzle({ client: pool }) }));

describe("a reused connection", () => {
  let access: WorkspaceAccess;
  let connectionId: number;

  const state = async () => {
    const { rows } = await pool.query(
      `select pg_backend_pid() as connection,
              coalesce(current_setting('app.workspace_id', true), '') as workspace,
              (select count(*)::int from workspace_settings) as visible`,
    );
    return rows[0];
  };

  beforeAll(async () => {
    const owner = await newPerson();
    access = await accessFor(owner, await newWorkspace(owner));
    connectionId = (await state()).connection;
    await withWorkspace(access, (tx) =>
      tx.execute(
        sql`insert into workspace_settings (workspace_id, legal_name, address)
            values (${access.workspace.id}, 'A', 'Pune')`,
      ),
    );
  });

  // After each way of ending, the same connection has forgotten the workspace.
  afterEach(async () => {
    expect(await state()).toEqual({
      connection: connectionId,
      workspace: "",
      visible: 0,
    });
  });

  afterAll(async () => {
    await pool.end();
  });

  const inside = sql`select pg_backend_pid() as connection,
    current_setting('app.workspace_id') as workspace,
    (select count(*)::int from workspace_settings) as visible`;

  it("forgets the workspace after a commit", async () => {
    const { rows } = await withWorkspace(access, (tx) => tx.execute(inside));
    expect(rows).toEqual([
      { connection: connectionId, workspace: access.workspace.id, visible: 1 },
    ]);
  });

  it("forgets the workspace after a rollback", async () => {
    await expect(
      withWorkspace(access, async (tx) => {
        await tx.execute(inside);
        tx.rollback();
      }),
    ).rejects.toThrow("Rollback");
  });

  it("forgets the workspace after our code throws", async () => {
    await expect(
      withWorkspace(access, async (tx) => {
        await tx.execute(inside);
        throw new Error("bug in our code");
      }),
    ).rejects.toThrow("bug in our code");
  });

  it("forgets the workspace after a database error", async () => {
    await expect(
      withWorkspace(access, (tx) => tx.execute(sql`select 1 / 0`)),
    ).rejects.toMatchObject({ cause: { message: "division by zero" } });
  });
});
