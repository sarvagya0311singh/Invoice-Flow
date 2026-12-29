import "server-only";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { clients } from "@/db/schema/clients";
import {
  invoiceLines,
  invoices,
  type InvoiceStatus,
} from "@/db/schema/invoices";
import { withWorkspace } from "@/db/with-workspace";
import { PAGE_SIZE, toPage } from "@/lib/list-params";
import { readSettings } from "@/settings/settings";
import { getToday } from "@/time/work-date";
import { assertCan, type WorkspaceAccess } from "@/workspaces/access";
import type { InvoiceFilter } from "./filters";

const onClient = and(
  eq(clients.workspaceId, invoices.workspaceId),
  eq(clients.id, invoices.clientId),
);

/** Worked out each time and never stored, so it cannot be out of date. */
const isOverdue = (today: string) =>
  sql<boolean>`(${invoices.status} = 'sent' and ${invoices.dueDate} < ${today}::date)`;

export function listInvoices(
  access: WorkspaceAccess,
  { status, page }: { status: InvoiceFilter; page: number },
) {
  assertCan(access, "invoices:manage");
  return withWorkspace(access, async (tx) => {
    const overdue = isOverdue(await getToday(tx));
    return toPage(
      await tx
        .select({
          id: invoices.id,
          status: invoices.status,
          number: invoices.number,
          // A finalised invoice keeps the name it was issued with.
          clientName: sql<string>`coalesce(${invoices.clientSnapshot} ->> 'name', ${clients.name})`,
          issueDate: invoices.issueDate,
          dueDate: invoices.dueDate,
          totalPaise: invoices.totalPaise,
          isOverdue: overdue,
        })
        .from(invoices)
        .innerJoin(clients, onClient)
        .where(
          status === "all"
            ? undefined
            : status === "overdue"
              ? overdue
              : eq(invoices.status, status),
        )
        .orderBy(desc(invoices.createdAt), desc(invoices.id))
        .limit(PAGE_SIZE + 1)
        .offset((page - 1) * PAGE_SIZE),
    );
  });
}

/** One invoice for its page. Undefined if this workspace has no such invoice. */
export function getInvoice(access: WorkspaceAccess, id: string) {
  assertCan(access, "invoices:manage");
  return withWorkspace(access, async (tx) => {
    const [row] = await tx
      .select({
        invoice: {
          id: invoices.id,
          status: sql<InvoiceStatus>`${invoices.status}`,
          number: invoices.number,
          issueDate: invoices.issueDate,
          dueDate: invoices.dueDate,
          paymentTermsDays: invoices.paymentTermsDays,
          notes: invoices.notes,
          discountBps: invoices.discountBps,
          discountFixedPaise: invoices.discountFixedPaise,
          taxLabel: invoices.taxLabel,
          taxRateBps: invoices.taxRateBps,
          subtotalPaise: invoices.subtotalPaise,
          discountPaise: invoices.discountPaise,
          taxPaise: invoices.taxPaise,
          totalPaise: invoices.totalPaise,
          voidReason: invoices.voidReason,
          isOverdue: isOverdue(await getToday(tx)),
        },
        sellerSnapshot: invoices.sellerSnapshot,
        clientSnapshot: invoices.clientSnapshot,
        liveClient: {
          name: clients.name,
          billingEmail: clients.billingEmail,
          address: clients.address,
          gstin: clients.gstin,
        },
      })
      .from(invoices)
      .innerJoin(clients, onClient)
      .where(eq(invoices.id, id));
    if (!row) return undefined;
    const lines = await tx
      .select({
        id: invoiceLines.id,
        description: invoiceLines.description,
        quantityMinutes: invoiceLines.quantityMinutes,
        quantityMilli: invoiceLines.quantityMilli,
        unitPricePaise: invoiceLines.unitPricePaise,
        amountPaise: invoiceLines.amountPaise,
      })
      .from(invoiceLines)
      .where(eq(invoiceLines.invoiceId, id))
      .orderBy(asc(invoiceLines.position), asc(invoiceLines.id));

    // A draft shows today's details. After that, only the saved copies.
    const isDraft = row.invoice.status === "draft";
    const settings = isDraft ? await readSettings(tx) : undefined;
    return {
      ...row.invoice,
      lines,
      seller: isDraft
        ? settings && {
            legalName: settings.legalName,
            address: settings.address,
            gstin: settings.gstin,
          }
        : row.sellerSnapshot!,
      client: isDraft ? row.liveClient : row.clientSnapshot!,
    };
  });
}

export type Invoice = NonNullable<Awaited<ReturnType<typeof getInvoice>>>;
