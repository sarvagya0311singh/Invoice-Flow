import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { lockClient } from "@/clients/clients";
import { clients } from "@/db/schema/clients";
import {
  invoiceLines,
  invoices,
  invoiceTimeEntries,
} from "@/db/schema/invoices";
import { withWorkspace, type WorkspaceTx } from "@/db/with-workspace";
import { addDays } from "@/lib/dates";
import { formatPaise } from "@/lib/money";
import { DEFAULT_SETTINGS } from "@/settings/schema";
import { lockSettings, readSettings } from "@/settings/settings";
import { dayInZone } from "@/time/work-date";
import { assertCan, type WorkspaceAccess } from "@/workspaces/access";
import { UserFacingError } from "@/workspaces/errors";
import { issueInstant } from "./clock";
import { takeInvoiceNumber } from "./numbering";
import type { DetailsInput, LineInput } from "./schema";
import { invoiceTotals, lineAmount, type Totals } from "./totals";

// Lock order everywhere: client, invoice, project, time entries (sorted by id).
// Finalising also locks the settings and then the counter, after the invoice.

const notFoundError = () =>
  new UserFacingError("That invoice could not be found.");

async function lockInvoice(tx: WorkspaceTx, id: string) {
  const [invoice] = await tx
    .select({
      status: invoices.status,
      clientId: invoices.clientId,
      paymentTermsDays: invoices.paymentTermsDays,
    })
    .from(invoices)
    .where(eq(invoices.id, id))
    .for("update");
  if (!invoice) throw notFoundError();
  return invoice;
}

/**
 * Every change to a draft starts here. The lock makes changes to one invoice
 * wait for each other, and for finalising. Triggers in migration 0007 refuse
 * changes to a sent invoice too, in case code ever skips this.
 */
export async function lockDraft(tx: WorkspaceTx, id: string) {
  const invoice = await lockInvoice(tx, id);
  if (invoice.status !== "draft") {
    throw new UserFacingError(
      "This invoice has been finalised, so it can no longer be changed.",
    );
  }
  return invoice;
}

/**
 * Every change to a draft ends here, in the same transaction. It throws, which
 * undoes the change, if the new totals are not allowed.
 */
export async function saveTotals(
  tx: WorkspaceTx,
  id: string,
): Promise<Totals & { lineCount: number }> {
  const [terms] = await tx
    .select({
      discountBps: invoices.discountBps,
      discountFixedPaise: invoices.discountFixedPaise,
      taxRateBps: invoices.taxRateBps,
    })
    .from(invoices)
    .where(eq(invoices.id, id));
  const lines = await tx
    .select({
      quantityMinutes: invoiceLines.quantityMinutes,
      quantityMilli: invoiceLines.quantityMilli,
      unitPricePaise: invoiceLines.unitPricePaise,
    })
    .from(invoiceLines)
    .where(eq(invoiceLines.invoiceId, id));
  const totals = invoiceTotals(lines, terms);
  await tx
    .update(invoices)
    .set({ ...totals, updatedAt: sql`now()` })
    .where(eq(invoices.id, id));
  return { ...totals, lineCount: lines.length };
}

/** The position after the last line. Safe because the invoice is locked. */
export async function nextPosition(tx: WorkspaceTx, invoiceId: string) {
  const [row] = await tx
    .select({
      next: sql<number>`coalesce(max(${invoiceLines.position}), 0) + 1`,
    })
    .from(invoiceLines)
    .where(eq(invoiceLines.invoiceId, invoiceId));
  return row.next;
}

export function createInvoice(access: WorkspaceAccess, clientId: string) {
  assertCan(access, "invoices:manage");
  return withWorkspace(access, async (tx) => {
    // The lock stops the client being archived before the draft exists.
    const { isArchived } = await lockClient(tx, clientId);
    if (isArchived) {
      throw new UserFacingError("This client is archived. Restore it first.");
    }
    const settings = (await readSettings(tx)) ?? DEFAULT_SETTINGS;
    const [invoice] = await tx
      .insert(invoices)
      .values({
        workspaceId: access.workspace.id,
        clientId,
        paymentTermsDays: settings.paymentTermsDays,
        taxLabel: settings.defaultTaxLabel,
        taxRateBps: settings.defaultTaxRateBps,
      })
      .returning({ id: invoices.id });
    return invoice.id;
  });
}

export function updateDetails(
  access: WorkspaceAccess,
  id: string,
  input: DetailsInput,
) {
  assertCan(access, "invoices:manage");
  return withWorkspace(access, async (tx) => {
    await lockDraft(tx, id);
    await tx.update(invoices).set(input).where(eq(invoices.id, id));
    await saveTotals(tx, id);
  });
}

export function addLine(access: WorkspaceAccess, id: string, input: LineInput) {
  assertCan(access, "invoices:manage");
  return withWorkspace(access, async (tx) => {
    await lockDraft(tx, id);
    await tx.insert(invoiceLines).values({
      ...input,
      workspaceId: access.workspace.id,
      invoiceId: id,
      position: await nextPosition(tx, id),
      amountPaise: lineAmount({ ...input, quantityMinutes: null }),
    });
    await saveTotals(tx, id);
  });
}

/** Finds a line of this invoice. Lock the invoice first. */
async function findLine(tx: WorkspaceTx, invoiceId: string, lineId: string) {
  const [line] = await tx
    .select({ quantityMinutes: invoiceLines.quantityMinutes })
    .from(invoiceLines)
    .where(
      and(eq(invoiceLines.id, lineId), eq(invoiceLines.invoiceId, invoiceId)),
    );
  if (!line) throw new UserFacingError("That line could not be found.");
  return { isFromTime: line.quantityMinutes !== null };
}

export function updateLine(
  access: WorkspaceAccess,
  id: string,
  lineId: string,
  input: LineInput,
) {
  assertCan(access, "invoices:manage");
  return withWorkspace(access, async (tx) => {
    await lockDraft(tx, id);
    const { isFromTime } = await findLine(tx, id, lineId);
    if (isFromTime) {
      throw new UserFacingError(
        "This line comes from tracked time, so only its description can be changed.",
      );
    }
    await tx
      .update(invoiceLines)
      .set({
        ...input,
        amountPaise: lineAmount({ ...input, quantityMinutes: null }),
      })
      .where(eq(invoiceLines.id, lineId));
    await saveTotals(tx, id);
  });
}

/** For lines made from tracked time, whose hours and rate are fixed. */
export function updateLineDescription(
  access: WorkspaceAccess,
  id: string,
  lineId: string,
  input: { description: string },
) {
  assertCan(access, "invoices:manage");
  return withWorkspace(access, async (tx) => {
    await lockDraft(tx, id);
    await findLine(tx, id, lineId);
    await tx
      .update(invoiceLines)
      .set({ description: input.description })
      .where(eq(invoiceLines.id, lineId));
    await saveTotals(tx, id);
  });
}

/** Also frees the line's time, because its links are deleted with it. */
export function removeLine(
  access: WorkspaceAccess,
  id: string,
  lineId: string,
) {
  assertCan(access, "invoices:manage");
  return withWorkspace(access, async (tx) => {
    await lockDraft(tx, id);
    await findLine(tx, id, lineId);
    await tx.delete(invoiceLines).where(eq(invoiceLines.id, lineId));
    await saveTotals(tx, id);
  });
}

/** Deletes the lines and frees their time as well. */
export function deleteDraft(access: WorkspaceAccess, id: string) {
  assertCan(access, "invoices:manage");
  return withWorkspace(access, async (tx) => {
    await lockDraft(tx, id);
    await tx.delete(invoices).where(eq(invoices.id, id));
  });
}

/**
 * Gives a draft its number and makes it permanent. Either all of this happens
 * or none of it. `seenTotalPaise` is only compared, never saved.
 */
export function finaliseInvoice(
  access: WorkspaceAccess,
  id: string,
  seenTotalPaise: number,
) {
  assertCan(access, "invoices:manage");
  return withWorkspace(access, async (tx) => {
    // An invoice's client never changes, so it is safe to read it first.
    const [found] = await tx
      .select({ clientId: invoices.clientId })
      .from(invoices)
      .where(eq(invoices.id, id));
    if (!found) throw notFoundError();
    const { isArchived } = await lockClient(tx, found.clientId);
    const invoice = await lockDraft(tx, id);
    if (isArchived) {
      throw new UserFacingError("This client is archived. Restore it first.");
    }

    const { lineCount, totalPaise } = await saveTotals(tx, id);
    if (lineCount === 0) {
      throw new UserFacingError("Add at least one line first.");
    }
    if (totalPaise === 0) {
      throw new UserFacingError("The total must be above zero.");
    }
    if (totalPaise !== seenTotalPaise) {
      throw new UserFacingError(
        `This invoice has changed, and its total is now ${formatPaise(totalPaise)}. Refresh the page, check it and try again.`,
      );
    }

    // Everyone finalising in this workspace waits here, and only then reads the
    // date. So a later number never has an earlier date, even at midnight.
    const settings = await lockSettings(tx);
    if (!settings) {
      throw new UserFacingError(
        "Save your business details in Settings first. They go on the invoice.",
      );
    }
    const { rows } = await tx.execute<{ today: string }>(
      sql`select ${dayInZone(issueInstant(), settings.timeZone)}::text as today`,
    );
    const issueDate = rows[0].today;
    const [clientSnapshot] = await tx
      .select({
        name: clients.name,
        billingEmail: clients.billingEmail,
        address: clients.address,
        gstin: clients.gstin,
      })
      .from(clients)
      .where(eq(clients.id, invoice.clientId));
    const number = await takeInvoiceNumber(
      tx,
      access,
      settings.invoicePrefix,
      issueDate,
    );
    await tx
      .update(invoices)
      .set({
        status: "sent",
        number,
        issueDate,
        dueDate: addDays(issueDate, invoice.paymentTermsDays),
        sellerSnapshot: {
          legalName: settings.legalName,
          address: settings.address,
          gstin: settings.gstin,
        },
        clientSnapshot,
        sentAt: sql`now()`,
        updatedAt: sql`now()`,
      })
      .where(eq(invoices.id, id));
    return number;
  });
}

/** Keeps the number and the lines, and frees the time to be billed again. */
export function voidInvoice(
  access: WorkspaceAccess,
  id: string,
  reason: string,
) {
  assertCan(access, "invoices:manage");
  return withWorkspace(access, async (tx) => {
    const { status } = await lockInvoice(tx, id);
    if (status === "draft") {
      throw new UserFacingError(
        "This invoice is still a draft. Delete it instead of voiding it.",
      );
    }
    if (status === "void") {
      throw new UserFacingError("This invoice is already void.");
    }
    await tx
      .update(invoices)
      .set({
        status: "void",
        voidedAt: sql`now()`,
        voidReason: reason,
        updatedAt: sql`now()`,
      })
      .where(eq(invoices.id, id));
    // After the status, because the trigger only frees time on a void invoice.
    await tx
      .update(invoiceTimeEntries)
      .set({ releasedAt: sql`now()` })
      .where(
        inArray(
          invoiceTimeEntries.lineId,
          tx
            .select({ id: invoiceLines.id })
            .from(invoiceLines)
            .where(eq(invoiceLines.invoiceId, id)),
        ),
      );
  });
}
