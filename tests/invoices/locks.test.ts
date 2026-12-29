import { sql, type SQL } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { withWorkspace } from "@/db/with-workspace";
import type { WorkspaceAccess } from "@/workspaces/access";
import {
  addTime,
  finalise,
  newDraft,
  readEverything,
  readInvoice,
  readLines,
  readyDraft,
  saveSettings,
  tryAddLine,
  voidIt,
} from "../helpers/invoices";
import { newClient, newProject } from "../helpers/projects";
import { addEntry, DONE, query } from "../helpers/time";
import {
  accessFor,
  newPerson,
  newWorkspace,
  type Person,
} from "../helpers/workspaces";

// Plain SQL as invoiceflow_app, which is what a bug in our own code could run.

let owner: Person;
let slug: string;
let access: WorkspaceAccess;
let clientId: string;
let otherClient: string;
let projectId: string;
let spareEntry: string;

beforeAll(async () => {
  owner = await newPerson();
  slug = await newWorkspace(owner);
  access = await accessFor(owner, slug);
  await saveSettings(owner, slug);
  clientId = await newClient(owner, slug);
  otherClient = await newClient(owner, slug, { name: "Other" });
  projectId = await newProject(owner, slug, clientId);
});

/** An invoice with a typed line and a line from time. */
async function invoiceWith(status: "draft" | "sent" | "void") {
  await addEntry(owner, access, { projectId });
  const id = await newDraft(owner, slug, clientId);
  await addTime(owner, access, id);
  await tryAddLine(owner, slug, id);
  if (status !== "draft") {
    expect(await finalise(owner, access, id)).toEqual(DONE);
  }
  if (status === "void") expect(await voidIt(owner, slug, id)).toEqual(DONE);
  return id;
}

const raises = (message: string) => ({
  cause: { message: expect.stringContaining(message) },
});

describe.each(["sent", "void"] as const)("a %s invoice", (status) => {
  let id: string;
  let draft: string;

  beforeAll(async () => {
    id = await invoiceWith(status);
    draft = await readyDraft(owner, slug, clientId);
    spareEntry = await addEntry(owner, access, { projectId });
  });

  async function refuses(statement: SQL, message?: string) {
    const before = await readEverything(access, id);
    const attempt = expect(query(access, statement)).rejects;
    await (message
      ? attempt.toMatchObject(raises(message))
      : attempt.toThrow());
    expect(await readEverything(access, id)).toEqual(before);
  }

  it("refuses a change to any column", async () => {
    // Read from the database, so a column added later is tested as well.
    const columns = await query<{ name: string; type: string }>(
      access,
      sql`select column_name::text as name, data_type::text as type
          from information_schema.columns
          where table_schema = 'public' and table_name = 'invoices'`,
    );
    expect(columns.length).toBeGreaterThanOrEqual(24);
    const different: Record<string, (column: SQL) => SQL> = {
      uuid: () => sql`gen_random_uuid()`,
      text: (c) => sql`coalesce(${c}, '') || 'x'`,
      integer: (c) => sql`coalesce(${c}, 0) + 1`,
      bigint: (c) => sql`coalesce(${c}, 0) + 1`,
      date: (c) => sql`${c} + 1`,
      jsonb: () => sql`'{"name": "changed"}'::jsonb`,
      "timestamp with time zone": (c) =>
        sql`coalesce(${c}, now()) + interval '1 day'`,
    };
    for (const { name, type } of columns) {
      const column = sql.identifier(name);
      await refuses(
        sql`update invoices set ${column} = ${different[type](sql`${column}`)} where id = ${id}`,
      );
    }
  });

  it.each([
    ["notes", sql`notes = 'changed'`],
    ["tax_label", sql`tax_label = 'changed'`],
    ["due_date", sql`due_date = due_date + 30`],
    ["number", sql`number = 'INV/26-27/9999'`],
    ["client_snapshot", sql`client_snapshot = '{"name": "Other"}'`],
    ["updated_at", sql`updated_at = now() + interval '1 hour'`],
    ["totals", sql`subtotal_paise = 1, tax_paise = 0, total_paise = 1`],
    [
      "status",
      sql`status = 'draft', number = null, issue_date = null, due_date = null,
          seller_snapshot = null, client_snapshot = null, sent_at = null,
          voided_at = null, void_reason = null`,
    ],
  ])("has a trigger that refuses changing %s", async (_, change) => {
    // These pass every CHECK, so only the trigger can stop them.
    await refuses(
      sql`update invoices set ${change} where id = ${id}`,
      `A ${status} invoice cannot be changed`,
    );
  });

  it("refuses another client and being deleted", async () => {
    await refuses(
      sql`update invoices set client_id = ${otherClient} where id = ${id}`,
      `A ${status} invoice cannot be changed`,
    );
    await refuses(sql`delete from invoices where id = ${id}`, "Only a draft");
  });

  it("refuses any change to its lines", async () => {
    const message = `The lines of a ${status} invoice cannot be changed`;
    const [line] = await readLines(access, id);
    const [draftLine] = await readLines(access, draft);
    for (const statement of [
      sql`update invoice_lines set description = 'changed' where id = ${line.id}`,
      sql`update invoice_lines set amount_paise = 1 where id = ${line.id}`,
      sql`delete from invoice_lines where id = ${line.id}`,
      // Moving a line out of it, and moving a draft's line into it.
      sql`update invoice_lines set invoice_id = ${draft} where id = ${line.id}`,
      sql`update invoice_lines set invoice_id = ${id} where id = ${draftLine.id}`,
      sql`insert into invoice_lines
            (workspace_id, invoice_id, position, description, quantity_milli, unit_price_paise, amount_paise)
          values (${access.workspace.id}, ${id}, 9, 'Extra', 1000, 1, 1)`,
    ]) {
      await refuses(statement, message);
    }
  });

  it("refuses any change to its time", async () => {
    const [{ id: lineId }] = await readLines(access, id);
    const time = `The time on a ${status} invoice cannot be changed`;
    const release = "only be released, once, by voiding";
    await refuses(
      sql`delete from invoice_time_entries where line_id = ${lineId}`,
      time,
    );
    await refuses(
      sql`insert into invoice_time_entries (workspace_id, line_id, time_entry_id)
          values (${access.workspace.id}, ${lineId}, ${spareEntry})`,
      time,
    );
    for (const change of [
      sql`time_entry_id = ${spareEntry}`,
      sql`released_at = now() + interval '1 day'`,
      ...(status === "void" ? [sql`released_at = null`] : []),
    ]) {
      await refuses(
        sql`update invoice_time_entries set ${change} where line_id = ${lineId}`,
        release,
      );
    }
  });
});

describe("voiding", () => {
  it("cannot change anything else at the same time", async () => {
    const id = await invoiceWith("sent");
    const voiding = sql`status = 'void', voided_at = now(), void_reason = 'Typo'`;
    for (const extra of [
      sql`notes = 'changed'`,
      sql`due_date = due_date + 1`,
      sql`created_at = now()`,
    ]) {
      await expect(
        query(
          access,
          sql`update invoices set ${voiding}, ${extra} where id = ${id}`,
        ),
      ).rejects.toMatchObject(raises("cannot be changed"));
    }
    await query(
      access,
      sql`update invoices set ${voiding}, updated_at = now() where id = ${id}`,
    );
    expect(await readInvoice(access, id)).toMatchObject({ status: "void" });
  });
});

describe("a draft", () => {
  it("cannot change client, skip to void or hold released time", async () => {
    const id = await invoiceWith("draft");
    await expect(
      query(
        access,
        sql`update invoices set client_id = ${otherClient} where id = ${id}`,
      ),
    ).rejects.toMatchObject(raises("client of an invoice"));
    await expect(
      query(
        access,
        sql`update invoices set status = 'void', number = 'X', issue_date = now(),
              due_date = now(), seller_snapshot = '{}', client_snapshot = '{}',
              sent_at = now(), voided_at = now(), void_reason = 'x'
            where id = ${id}`,
      ),
    ).rejects.toMatchObject(raises("draft invoice cannot be voided"));
    await expect(
      query(
        access,
        sql`update invoice_time_entries set released_at = now()
        where line_id in (select id from invoice_lines where invoice_id = ${id})`,
      ),
    ).rejects.toMatchObject(raises("by voiding"));
  });

  it("is deleted together with its lines and time links", async () => {
    const id = await invoiceWith("draft");
    await query(access, sql`delete from invoices where id = ${id}`);
    expect(await readEverything(access, id)).toEqual({
      invoice: undefined,
      lines: [],
      links: [],
    });
  });

  it("cannot gain a line while it is being finalised", async () => {
    const id = await readyDraft(owner, slug, clientId);
    let adding!: Promise<unknown>;
    await withWorkspace(access, async (tx) => {
      await tx.execute(
        sql`update invoices set status = 'sent', number = 'RACE/1', issue_date = now(),
              due_date = now(), seller_snapshot = '{}', client_snapshot = '{}', sent_at = now()
            where id = ${id}`,
      );
      // Skips our own lock on purpose, so only the trigger can catch it.
      adding = query(
        access,
        sql`insert into invoice_lines
              (workspace_id, invoice_id, position, description, quantity_milli, unit_price_paise, amount_paise)
            values (${access.workspace.id}, ${id}, 9, 'Late', 1000, 1, 1)`,
      ).catch((error: unknown) => error);
      await tx.execute(sql`select pg_sleep(0.3)`);
    });
    expect(await adding).toMatchObject(raises("lines of a sent invoice"));
    expect(await readLines(access, id)).toHaveLength(1);
  });

  it.each([
    ["a number", sql`number = 'X'`, "invoices_state_check"],
    ["a void reason", sql`void_reason = 'x'`, "invoices_void_check"],
    [
      "two discounts",
      sql`discount_bps = 1, discount_fixed_paise = 1`,
      "invoices_discount_input_check",
    ],
    [
      "a discount above the subtotal",
      sql`discount_paise = subtotal_paise + 1, total_paise = tax_paise - 1`,
      "invoices_totals_check",
    ],
    [
      "a total that does not add up",
      sql`total_paise = total_paise + 1`,
      "invoices_totals_check",
    ],
    [
      "sent without its details",
      sql`status = 'sent', number = 'X'`,
      "invoices_state_check",
    ],
  ])("cannot have %s", async (_, change, constraint) => {
    const id = await readyDraft(owner, slug, clientId);
    await expect(
      query(access, sql`update invoices set ${change} where id = ${id}`),
    ).rejects.toMatchObject({ cause: { constraint } });
  });
});
