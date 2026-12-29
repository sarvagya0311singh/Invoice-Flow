export const INVOICE_FILTERS = [
  "all",
  "draft",
  "sent",
  "overdue",
  "void",
] as const;
export type InvoiceFilter = (typeof INVOICE_FILTERS)[number];

export const FILTER_LABELS: Record<InvoiceFilter, string> = {
  all: "All",
  draft: "Drafts",
  sent: "Sent",
  overdue: "Overdue",
  void: "Void",
};

/** Reads ?status=overdue from the address. Anything odd means all. */
export const parseInvoiceFilter = (value: unknown): InvoiceFilter =>
  INVOICE_FILTERS.find((filter) => filter === value) ?? "all";

/** The opposite: the same filter and page as an address. */
export function invoicesHref(base: string, status: InvoiceFilter, page = 1) {
  const query = new URLSearchParams();
  if (status !== "all") query.set("status", status);
  if (page > 1) query.set("page", String(page));
  return query.size > 0 ? `${base}?${query}` : base;
}
