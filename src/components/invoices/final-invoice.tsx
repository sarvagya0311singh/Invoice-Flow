import { Field } from "@/components/auth/form-parts";
import { Detail } from "@/components/lists/list-parts";
import { ActionForm } from "@/components/workspaces/action-form";
import { voidInvoice } from "@/invoices/actions";
import type { Invoice } from "@/invoices/queries";
import { formatDate } from "@/lib/dates";
import { InvoiceLines, InvoiceTotals, Party } from "./invoice-parts";

/** A sent or void invoice. It shows only what was saved when finalising. */
export function FinalInvoice(props: { slug: string; invoice: Invoice }) {
  const { slug, invoice } = props;
  return (
    <>
      {invoice.status === "void" ? (
        <p className="text-sm whitespace-pre-line wrap-anywhere">
          This invoice is void. Reason: {invoice.voidReason}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          This invoice is final and cannot be edited. Nothing has been emailed
          to the client: InvoiceFlow cannot send invoices yet.
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        {invoice.seller && (
          <Party
            title="From"
            name={invoice.seller.legalName}
            address={invoice.seller.address}
            gstin={invoice.seller.gstin}
          />
        )}
        <Party
          title="To"
          name={invoice.client.name}
          email={invoice.client.billingEmail}
          address={invoice.client.address}
          gstin={invoice.client.gstin}
        />
      </div>
      <dl className="grid gap-4 sm:grid-cols-2">
        <Detail label="Issue date">
          {invoice.issueDate && formatDate(invoice.issueDate)}
        </Detail>
        <Detail label="Due date">
          {invoice.dueDate && formatDate(invoice.dueDate)}
        </Detail>
      </dl>
      <section className="flex flex-col gap-3">
        <h2 className="font-semibold">Lines</h2>
        <InvoiceLines lines={invoice.lines} />
        <InvoiceTotals invoice={invoice} />
      </section>
      {invoice.notes && (
        <dl>
          <Detail label="Notes">{invoice.notes}</Detail>
        </dl>
      )}
      {invoice.status === "sent" && (
        <section className="flex flex-col gap-3 border-t pt-6">
          <h2 className="font-semibold">Void this invoice</h2>
          <p className="text-sm text-muted-foreground">
            Use this if the invoice is wrong. It keeps its number, and its
            tracked time can be billed again.
          </p>
          <ActionForm
            action={voidInvoice.bind(null, slug, invoice.id)}
            label="Void invoice"
            pendingLabel="Voiding…"
            variant="destructive"
            confirm="Void this invoice? You cannot undo this."
            className="flex max-w-md flex-col items-start gap-5 *:w-full *:data-[slot=button]:w-fit"
          >
            <Field
              label="Reason"
              name="reason"
              maxLength={500}
              autoComplete="off"
            />
          </ActionForm>
        </section>
      )}
    </>
  );
}
