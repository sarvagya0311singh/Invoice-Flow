import { sql } from "drizzle-orm";
import { expect } from "vitest";
import {
  addLine,
  addUnbilledTime,
  createInvoice,
  finaliseInvoice,
  voidInvoice,
} from "@/invoices/actions";
import { tickedProjectValue } from "@/invoices/schema";
import { getUnbilledTime } from "@/invoices/unbilled-time";
import { updateSettings } from "@/settings/actions";
import type { WorkspaceAccess } from "@/workspaces/access";
import { as } from "./request";
import { DONE, query } from "./time";
import { form, type Person } from "./workspaces";

export const SETTINGS = {
  legalName: "Rao Design LLP",
  address: "1 MG Road\nPune 411001",
  gstin: "27AAPFU0939F1ZV",
  timeZone: "Asia/Kolkata",
  invoicePrefix: "INV",
  defaultTaxLabel: "GST",
  defaultTaxRateBps: "18",
  paymentTermsDays: "15",
};

export async function saveSettings(
  by: Person,
  slug: string,
  changes: Partial<typeof SETTINGS> = {},
) {
  const data = form({ ...SETTINGS, ...changes });
  expect(await as(by.cookie, () => updateSettings(slug, data))).toEqual(DONE);
}

export async function newDraft(by: Person, slug: string, clientId: string) {
  const outcome = await as(by.cookie, () =>
    createInvoice(slug, form({ clientId })),
  );
  expect(outcome).toHaveProperty("redirect");
  return (outcome as { redirect: string }).redirect.split("/").at(-1)!;
}

export const LINE = {
  description: "Design work",
  quantityMilli: "1",
  unitPricePaise: "1,000",
};

export const tryAddLine = (
  by: Person,
  slug: string,
  id: string,
  changes: Partial<typeof LINE> = {},
) => as(by.cookie, () => addLine(slug, id, form({ ...LINE, ...changes })));

/** A draft with one line, ready to finalise. */
export async function readyDraft(by: Person, slug: string, clientId: string) {
  const id = await newDraft(by, slug, clientId);
  expect(await tryAddLine(by, slug, id)).toEqual(DONE);
  return id;
}

export type InvoiceRow = Record<string, unknown> & {
  id: string;
  status: string;
  number: string | null;
  issue_date: string | null;
  due_date: string | null;
  subtotal_paise: string;
  discount_paise: string;
  tax_paise: string;
  total_paise: string;
};
export type LineRow = Record<string, unknown> & {
  id: string;
  description: string;
  quantity_minutes: number | null;
  unit_price_paise: string;
  amount_paise: string;
};

export async function readInvoice(access: WorkspaceAccess, id: string) {
  const [row] = await query<InvoiceRow>(
    access,
    sql`select *, issue_date::text, due_date::text from invoices where id = ${id}`,
  );
  return row;
}

export const readLines = (access: WorkspaceAccess, id: string) =>
  query<LineRow>(
    access,
    sql`select * from invoice_lines where invoice_id = ${id} order by position`,
  );

/** The invoice, its lines and its time links, to prove nothing changed. */
export const readEverything = async (access: WorkspaceAccess, id: string) => ({
  invoice: await readInvoice(access, id),
  lines: await readLines(access, id),
  links: await query(
    access,
    sql`select t.* from invoice_time_entries t
        join invoice_lines l on l.id = t.line_id
        where l.invoice_id = ${id} order by t.id`,
  ),
});

/** Finalises with the total that is on the invoice now. */
export async function finalise(
  by: Person,
  access: WorkspaceAccess,
  id: string,
) {
  const { total_paise } = await readInvoice(access, id);
  return as(by.cookie, () =>
    finaliseInvoice(access.workspace.slug, id, Number(total_paise)),
  );
}

export async function newSent(
  by: Person,
  access: WorkspaceAccess,
  clientId: string,
) {
  const id = await readyDraft(by, access.workspace.slug, clientId);
  expect(await finalise(by, access, id)).toEqual(DONE);
  return id;
}

export const voidIt = (by: Person, slug: string, id: string, reason = "Typo") =>
  as(by.cookie, () => voidInvoice(slug, id, form({ reason })));

/** What the page would send for these projects, or for all of them. */
export async function timeForm(
  access: WorkspaceAccess,
  id: string,
  projectIds?: string[],
  upTo = "2026-12-31",
) {
  const { projects } = await getUnbilledTime(access, id, upTo);
  const data = form({ upTo });
  for (const project of projects) {
    if (!projectIds || projectIds.includes(project.id)) {
      data.append("project", tickedProjectValue(project));
    }
  }
  return data;
}

export async function addTime(
  by: Person,
  access: WorkspaceAccess,
  id: string,
  projectIds?: string[],
  upTo?: string,
) {
  const data = await timeForm(access, id, projectIds, upTo);
  return as(by.cookie, () => addUnbilledTime(access.workspace.slug, id, data));
}
