import { sql, type SQL } from "drizzle-orm";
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

const insertInvoice = ({ workspace }: WorkspaceAccess, clientId: string) =>
  sql`insert into invoices (workspace_id, client_id, payment_terms_days, tax_label, tax_rate_bps)
      values (${workspace.id}, ${clientId}, 15, 'GST', 0)`;
const insertLine = ({ workspace }: WorkspaceAccess, invoiceId: string) =>
  sql`insert into invoice_lines
        (workspace_id, invoice_id, position, description, quantity_milli, unit_price_paise, amount_paise)
      values (${workspace.id}, ${invoiceId}, 1, 'Line', 1000, 100, 100)`;
const insertInvoicedTime = (
  { workspace }: WorkspaceAccess,
  lineId: string,
  entryId: string,
) =>
  sql`insert into invoice_time_entries (workspace_id, line_id, time_entry_id)
      values (${workspace.id}, ${lineId}, ${entryId})`;
const insertCounter = ({ workspace }: WorkspaceAccess) =>
  sql`insert into invoice_counters (workspace_id, series, financial_year, next_value)
      values (${workspace.id}, 'invoice', '26-27', 1)`;

async function addRow(access: WorkspaceAccess, insert: SQL) {
  const { rows } = await withWorkspace(access, (tx) =>
    tx.execute<{ id: string }>(sql`${insert} returning id`),
  );
  return rows[0].id;
}
const addInvoice = async (access: WorkspaceAccess) =>
  addRow(access, insertInvoice(access, await addClient(access)));
const addInvoiceLine = async (access: WorkspaceAccess) =>
  addRow(access, insertLine(access, await addInvoice(access)));
const addTimeEntry = async (access: WorkspaceAccess) =>
  addRow(access, insertTimeEntry(access, await addProject(access)));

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
  {
    name: "invoices",
    prepare: async (access) => insertInvoice(access, await addClient(access)),
    change: sql`notes = 'changed'`,
  },
  {
    name: "invoice_lines",
    prepare: async (access) => insertLine(access, await addInvoice(access)),
    change: sql`description = 'changed'`,
  },
  {
    name: "invoice_time_entries",
    prepare: async (access) =>
      insertInvoicedTime(
        access,
        await addInvoiceLine(access),
        await addTimeEntry(access),
      ),
    // Triggers refuse every real change to this table while it is a draft.
    change: sql`released_at = released_at`,
  },
  {
    name: "invoice_counters",
    prepare: async (access) => insertCounter(access),
    change: sql`next_value = next_value + 1`,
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

  it("an invoice in B cannot use A's client, lines or time", async () => {
    const clientId = await addClient(a);
    const invoiceOfA = await addInvoice(a);
    const [lineOfA, lineOfB] = [
      await addInvoiceLine(a),
      await addInvoiceLine(b),
    ];
    const [timeOfA, timeOfB] = [await addTimeEntry(a), await addTimeEntry(b)];
    for (const [insert, constraint] of [
      [insertInvoice(b, clientId), "invoices_client_fk"],
      [insertLine(b, invoiceOfA), "invoice_lines_invoice_fk"],
      [insertInvoicedTime(b, lineOfA, timeOfB), "invoice_time_entries_line_fk"],
      [
        insertInvoicedTime(b, lineOfB, timeOfA),
        "invoice_time_entries_time_entry_fk",
      ],
    ] as const) {
      await expect(
        withWorkspace(b, (tx) => tx.execute(insert)),
      ).rejects.toMatchObject(violates(constraint));
    }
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
