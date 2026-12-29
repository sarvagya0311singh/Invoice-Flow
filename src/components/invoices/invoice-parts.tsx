import type { ReactNode } from "react";
import type { Invoice } from "@/invoices/queries";
import { formatDuration } from "@/lib/duration";
import { formatPaise } from "@/lib/money";
import { formatQuantity } from "@/lib/quantity";
import { bpsToPercent } from "@/lib/tax-rate";

type Line = Invoice["lines"][number];

const quantityText = (line: Line) =>
  line.quantityMinutes !== null
    ? `${formatDuration(line.quantityMinutes)} at ${formatPaise(line.unitPricePaise)} per hour`
    : `${formatQuantity(line.quantityMilli ?? 0)} × ${formatPaise(line.unitPricePaise)}`;

/** The lines as a list, which works on a phone better than a wide table. */
export function InvoiceLines(props: {
  lines: Line[];
  /** What to show under a line, such as a form to edit it. */
  footer?: (line: Line) => ReactNode;
}) {
  return (
    <ol className="divide-y rounded-lg border">
      {props.lines.map((line) => (
        <li key={line.id} className="flex flex-col gap-2 p-3">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 wrap-anywhere">
              <p className="font-medium whitespace-pre-line">
                {line.description}
              </p>
              <p className="text-sm text-muted-foreground">
                {quantityText(line)}
              </p>
            </div>
            <p className="font-medium whitespace-nowrap">
              {formatPaise(line.amountPaise)}
            </p>
          </div>
          {props.footer?.(line)}
        </li>
      ))}
    </ol>
  );
}

export function InvoiceTotals({ invoice }: { invoice: Invoice }) {
  const { discountBps, discountPaise } = invoice;
  const row = "flex justify-between gap-4";
  return (
    <dl className="flex flex-col gap-1">
      <div className={row}>
        <dt>Subtotal</dt>
        <dd>{formatPaise(invoice.subtotalPaise)}</dd>
      </div>
      {discountPaise > 0 && (
        <div className={row}>
          <dt>
            Discount
            {discountBps !== null && ` (${bpsToPercent(discountBps)}%)`}
          </dt>
          <dd>−{formatPaise(discountPaise)}</dd>
        </div>
      )}
      <div className={row}>
        <dt className="min-w-0 wrap-anywhere">
          {invoice.taxLabel} ({bpsToPercent(invoice.taxRateBps)}%)
        </dt>
        <dd>{formatPaise(invoice.taxPaise)}</dd>
      </div>
      <div className={`${row} border-t pt-1 font-semibold`}>
        <dt>Total</dt>
        <dd>{formatPaise(invoice.totalPaise)}</dd>
      </div>
    </dl>
  );
}

/** Who the invoice is from, or who it is to. */
export function Party(props: {
  title: string;
  name: string;
  email?: string;
  address: string | null;
  gstin: string | null;
}) {
  return (
    <section className="min-w-0 text-sm wrap-anywhere">
      <h2 className="text-muted-foreground">{props.title}</h2>
      <p className="font-medium">{props.name}</p>
      {props.address && <p className="whitespace-pre-line">{props.address}</p>}
      {props.email && <p>{props.email}</p>}
      {props.gstin && <p>GSTIN: {props.gstin}</p>}
    </section>
  );
}
