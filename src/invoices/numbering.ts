import "server-only";
import { sql } from "drizzle-orm";
import { invoiceCounters } from "@/db/schema/invoices";
import type { WorkspaceTx } from "@/db/with-workspace";
import { financialYear, formatInvoiceNumber } from "@/lib/invoice-number";
import type { WorkspaceAccess } from "@/workspaces/access";
import { UserFacingError } from "@/workspaces/errors";

const SERIES = "invoice";

/**
 * Takes the next number. Postgres locks the counter row until the transaction
 * ends, so the next person waits and then gets the number after this one. If
 * this transaction fails, the counter goes back too, so there is no gap.
 */
export async function takeInvoiceNumber(
  tx: WorkspaceTx,
  access: WorkspaceAccess,
  prefix: string,
  issueDate: string,
): Promise<string> {
  const year = financialYear(issueDate);
  const [counter] = await tx
    .insert(invoiceCounters)
    .values({
      workspaceId: access.workspace.id,
      series: SERIES,
      financialYear: year,
      nextValue: 2, // the first invoice takes 1
    })
    .onConflictDoUpdate({
      target: [
        invoiceCounters.workspaceId,
        invoiceCounters.series,
        invoiceCounters.financialYear,
      ],
      set: { nextValue: sql`${invoiceCounters.nextValue} + 1` },
    })
    .returning({ nextValue: invoiceCounters.nextValue });
  const number = formatInvoiceNumber(prefix, year, counter.nextValue - 1);
  if (!number) {
    throw new UserFacingError(
      "The invoice number would be longer than 16 characters. Use a shorter invoice prefix in Settings.",
    );
  }
  return number;
}
