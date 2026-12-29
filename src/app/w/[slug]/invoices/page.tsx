import type { Metadata } from "next";
import Link from "next/link";
import { TextLink } from "@/components/auth/form-parts";
import { StatusBadge } from "@/components/invoices/status-badge";
import { EmptyState, Pagination } from "@/components/lists/list-parts";
import { buttonVariants } from "@/components/ui/button";
import {
  FILTER_LABELS,
  INVOICE_FILTERS,
  invoicesHref,
  parseInvoiceFilter,
} from "@/invoices/filters";
import { listInvoices } from "@/invoices/queries";
import { formatDate } from "@/lib/dates";
import { parsePage } from "@/lib/list-params";
import { formatPaise } from "@/lib/money";
import { requireWorkspacePage } from "@/workspaces/access";

export const metadata: Metadata = { title: "Invoices" };

export default async function InvoicesPage(
  props: PageProps<"/w/[slug]/invoices">,
) {
  const access = await requireWorkspacePage(
    (await props.params).slug,
    "invoices:manage",
  );
  const searchParams = await props.searchParams;
  const status = parseInvoiceFilter(searchParams.status);
  const page = parsePage(searchParams.page);
  const { items, hasMore } = await listInvoices(access, { status, page });
  const base = `/w/${access.workspace.slug}/invoices`;
  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-xl font-semibold">Invoices</h1>
        <Link href={`${base}/new`} className={buttonVariants()}>
          New invoice
        </Link>
      </div>
      <nav aria-label="Filter" className="flex flex-wrap gap-4 text-sm">
        {INVOICE_FILTERS.map((filter) => (
          <Link
            key={filter}
            href={invoicesHref(base, filter)}
            aria-current={filter === status ? "page" : undefined}
            className="text-muted-foreground underline-offset-4 hover:underline aria-[current=page]:font-medium aria-[current=page]:text-foreground aria-[current=page]:underline"
          >
            {FILTER_LABELS[filter]}
          </Link>
        ))}
      </nav>
      {items.length > 0 ? (
        <ul className="divide-y rounded-lg border">
          {items.map((invoice) => (
            <li
              key={invoice.id}
              className="flex items-start justify-between gap-4 p-3"
            >
              <div className="min-w-0 wrap-anywhere">
                <TextLink href={`${base}/${invoice.id}`}>
                  {invoice.number ?? `Draft for ${invoice.clientName}`}
                </TextLink>
                {invoice.number && (
                  <p className="text-sm">{invoice.clientName}</p>
                )}
                {invoice.dueDate && invoice.status === "sent" && (
                  <p className="text-sm text-muted-foreground">
                    Due {formatDate(invoice.dueDate)}
                  </p>
                )}
              </div>
              <div className="flex flex-col items-end gap-1">
                <p className="font-medium whitespace-nowrap">
                  {formatPaise(invoice.totalPaise)}
                </p>
                <StatusBadge
                  status={invoice.status}
                  isOverdue={invoice.isOverdue}
                />
              </div>
            </li>
          ))}
        </ul>
      ) : page > 1 ? (
        <EmptyState title="There is nothing on this page" />
      ) : status !== "all" ? (
        <EmptyState title="No invoices match this filter" />
      ) : (
        <EmptyState title="Create your first invoice">
          <p className="text-sm text-muted-foreground">
            Start a draft, add tracked time or your own lines, then finalise it
            to give it a number.
          </p>
          <TextLink href={`${base}/new`}>Create an invoice</TextLink>
        </EmptyState>
      )}
      <Pagination
        page={page}
        hasMore={hasMore}
        hrefFor={(next) => invoicesHref(base, status, next)}
      />
    </>
  );
}
