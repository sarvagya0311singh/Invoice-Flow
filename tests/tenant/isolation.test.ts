import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { withWorkspace } from "@/db/with-workspace";
import type { WorkspaceAccess } from "@/workspaces/access";
import { testPool } from "../helpers/db";
import {
  BLOCKED,
  describeIsolation,
  type TenantTable,
} from "../helpers/isolation";
import { accessFor, newPerson, newWorkspace } from "../helpers/workspaces";

async function addClient(access: WorkspaceAccess) {
  const { rows } = await withWorkspace(access, (tx) =>
    tx.execute<{ id: string }>(sql`${insertClient(access)} returning id`),
  );
  return rows[0].id;
}

async function addProject(access: WorkspaceAccess) {
  const clientId = await addClient(access);
  const { rows } = await withWorkspace(access, (tx) =>
    tx.execute<{ id: string }>(
      sql`${insertProject(access, clientId)} returning id`,
    ),
  );
  return rows[0].id;
}

const insertSettings = ({ workspace }: WorkspaceAccess) =>
  sql`insert into workspace_settings (workspace_id, legal_name, address)
      values (${workspace.id}, 'Legal name', 'Pune')`;
const insertClient = ({ workspace }: WorkspaceAccess) =>
  sql`insert into clients (workspace_id, name, billing_email)
      values (${workspace.id}, 'Client', 'client@example.test')`;
const insertProject = ({ workspace }: WorkspaceAccess, clientId: string) =>
  sql`insert into projects (workspace_id, client_id, name, billing_type, rate_paise)
      values (${workspace.id}, ${clientId}, 'Project', 'hourly', 100)`;
const insertAssignment = (
  { workspace, user }: WorkspaceAccess,
  projectId: string,
) =>
  sql`insert into project_members (workspace_id, project_id, user_id)
      values (${workspace.id}, ${projectId}, ${user.id})`;

const insertTimeEntry = (
  { workspace, user }: WorkspaceAccess,
  projectId: string,
) =>
  sql`insert into time_entries
        (workspace_id, project_id, user_id, work_date, duration_minutes, billable)
      values (${workspace.id}, ${projectId}, ${user.id}, '2026-12-01', 30, false)`;

// Parents before children. Add each new tenant table here.
const TABLES: TenantTable[] = [
  {
    name: "workspace_settings",
    prepare: async (access) => insertSettings(access),
    change: sql`legal_name = 'changed'`,
  },
  {
    name: "clients",
    prepare: async (access) => insertClient(access),
    change: sql`name = 'changed'`,
  },
  {
    name: "projects",
    prepare: async (access) => insertProject(access, await addClient(access)),
    change: sql`name = 'changed'`,
  },
  {
    name: "project_members",
    prepare: async (access) =>
      insertAssignment(access, await addProject(access)),
    change: sql`user_id = user_id`,
  },
  {
    name: "time_entries",
    prepare: async (access) =>
      insertTimeEntry(access, await addProject(access)),
    change: sql`note = 'changed'`,
  },
];

describeIsolation(TABLES);

describe("across workspaces", () => {
  let a: WorkspaceAccess;
  let b: WorkspaceAccess;

  beforeAll(async () => {
    [a, b] = await Promise.all(
      ["Agency A", "Agency B"].map(async (name) => {
        const owner = await newPerson();
        return accessFor(owner, await newWorkspace(owner, name));
      }),
    );
  });

  const violates = (constraint: string) => ({
    cause: { code: "23503", constraint },
  });

  it("a project in B cannot point to A's client", async () => {
    const clientId = await addClient(a);
    await expect(
      withWorkspace(b, (tx) => tx.execute(insertProject(b, clientId))),
    ).rejects.toMatchObject(violates("projects_client_fk"));
  });

  it("B cannot log time on A's project", async () => {
    const projectId = await addProject(a);
    await expect(
      withWorkspace(b, (tx) => tx.execute(insertTimeEntry(b, projectId))),
    ).rejects.toMatchObject(violates("time_entries_project_fk"));
  });

  it("B cannot assign people to A's project", async () => {
    const projectId = await addProject(a);
    await expect(
      withWorkspace(b, (tx) => tx.execute(insertAssignment(b, projectId))),
    ).rejects.toMatchObject(violates("project_members_project_fk"));
  });

  it("B cannot assign A's people to its own project", async () => {
    const projectId = await addProject(b);
    await expect(
      withWorkspace(b, (tx) =>
        tx.execute(
          sql`insert into project_members (workspace_id, project_id, user_id)
              values (${b.workspace.id}, ${projectId}, ${a.user.id})`,
        ),
      ),
    ).rejects.toMatchObject(violates("project_members_member_fk"));
  });

  it("B cannot overwrite A's settings with an upsert", async () => {
    await withWorkspace(a, (tx) => tx.execute(insertSettings(a)));
    await expect(
      withWorkspace(b, (tx) =>
        tx.execute(
          sql`${insertSettings(a)}
              on conflict (workspace_id) do update set legal_name = 'from B'`,
        ),
      ),
    ).rejects.toMatchObject(BLOCKED);
  });

  it("keeps many simultaneous calls apart", async () => {
    for (const access of [a, b]) await addClient(access);
    const calls = Array.from({ length: 60 }, (_, i) => (i % 2 ? a : b));
    const seen = await Promise.all(
      calls.map((access) =>
        withWorkspace(access, async (tx) => {
          const read = () =>
            tx.execute(sql`select distinct workspace_id from clients`);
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

  it("a workspace with data cannot be deleted", async () => {
    await addClient(a);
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
