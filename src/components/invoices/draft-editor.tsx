import { Field, TextLink } from "@/components/auth/form-parts";
import { EmptyState } from "@/components/lists/list-parts";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ActionForm } from "@/components/workspaces/action-form";
import {
  addLine,
  deleteDraft,
  finaliseInvoice,
  removeLine,
  updateDetails,
  updateLine,
  updateLineDescription,
} from "@/invoices/actions";
import type { Invoice } from "@/invoices/queries";
import type { DiscountType } from "@/invoices/schema";
import { formatPaise, paiseToText } from "@/lib/money";
import { formatQuantity } from "@/lib/quantity";
import { bpsToPercent } from "@/lib/tax-rate";
import type { WorkspaceAccess } from "@/workspaces/access";
import { DiscountFields } from "./discount-fields";
import { InvoiceLines, InvoiceTotals, Party } from "./invoice-parts";
import { DescriptionField, LineFields } from "./line-fields";
import { UnbilledTime } from "./unbilled-time";

const FORM = "flex max-w-md flex-col gap-5";

export function DraftEditor(props: {
  access: WorkspaceAccess;
  invoice: Invoice;
  /** For the unbilled time. Null means today. */
  upTo: string | null;
}) {
  const { access, invoice, upTo } = props;
  const { slug } = access.workspace;
  return (
    <>
      <p className="text-sm text-muted-foreground">
        This is a draft. It gets its number when you finalise it.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        {invoice.seller ? (
          <Party
            title="From"
            name={invoice.seller.legalName}
            address={invoice.seller.address}
            gstin={invoice.seller.gstin}
          />
        ) : (
          <section className="text-sm">
            <h2 className="text-muted-foreground">From</h2>
            <p>You have not saved your business details yet.</p>
            <TextLink href={`/w/${slug}/settings`}>Open settings</TextLink>
          </section>
        )}
        <Party
          title="To"
          name={invoice.client.name}
          email={invoice.client.billingEmail}
          address={invoice.client.address}
          gstin={invoice.client.gstin}
        />
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="font-semibold">Lines</h2>
        {invoice.lines.length > 0 ? (
          <InvoiceLines
            lines={invoice.lines}
            footer={(line) => (
              <LineEditor slug={slug} invoiceId={invoice.id} line={line} />
            )}
          />
        ) : (
          <EmptyState title="No lines yet">
            <p className="text-sm text-muted-foreground">
              Add tracked time, or type a line yourself.
            </p>
          </EmptyState>
        )}
        <InvoiceTotals invoice={invoice} />
      </section>

      <UnbilledTime access={access} invoiceId={invoice.id} wantedDate={upTo} />

      <section className="flex flex-col gap-4 border-t pt-6">
        <h2 className="font-semibold">Add a line</h2>
        <ActionForm
          action={addLine.bind(null, slug, invoice.id)}
          label="Add line"
          pendingLabel="Adding…"
          className={FORM}
        >
          <LineFields id="new" />
        </ActionForm>
      </section>

      <section className="flex flex-col gap-4 border-t pt-6">
        <h2 className="font-semibold">Discount, tax and terms</h2>
        <DetailsForm slug={slug} invoice={invoice} />
      </section>

      <section className="flex flex-col items-start gap-3 border-t pt-6">
        <h2 className="font-semibold">Finalise</h2>
        <p className="text-sm text-muted-foreground">
          The invoice gets its number and today&apos;s date, and can no longer
          be edited. Nothing is emailed to the client yet.
        </p>
        <ActionForm
          action={finaliseInvoice.bind(
            null,
            slug,
            invoice.id,
            invoice.totalPaise,
          )}
          label="Finalise invoice"
          pendingLabel="Finalising…"
          confirm={`Finalise this invoice for ${formatPaise(invoice.totalPaise)}? It gets a number and can no longer be edited.`}
        />
      </section>

      <section className="flex flex-col items-start gap-3 border-t pt-6">
        <h2 className="font-semibold">Delete this draft</h2>
        <p className="text-sm text-muted-foreground">
          Any tracked time on it can then be billed on another invoice.
        </p>
        <ActionForm
          action={deleteDraft.bind(null, slug, invoice.id)}
          label="Delete draft"
          pendingLabel="Deleting…"
          variant="destructive"
          confirm="Delete this draft? You cannot undo this."
        />
      </section>
    </>
  );
}

function LineEditor(props: {
  slug: string;
  invoiceId: string;
  line: Invoice["lines"][number];
}) {
  const { slug, invoiceId, line } = props;
  const isFromTime = line.quantityMinutes !== null;
  return (
    <details>
      <summary className="w-fit cursor-pointer text-sm font-medium underline-offset-4 hover:underline">
        Edit<span className="sr-only"> {line.description}</span>
      </summary>
      <div className="flex flex-col gap-4 pt-3">
        {isFromTime ? (
          <ActionForm
            action={updateLineDescription.bind(null, slug, invoiceId, line.id)}
            label="Save line"
            pendingLabel="Saving…"
            keepValues
            className={FORM}
          >
            <DescriptionField id={line.id} value={line.description} />
            <p className="text-xs text-muted-foreground">
              The hours and rate come from tracked time. To change them, remove
              this line, correct the time and add it again.
            </p>
          </ActionForm>
        ) : (
          <ActionForm
            action={updateLine.bind(null, slug, invoiceId, line.id)}
            label="Save line"
            pendingLabel="Saving…"
            keepValues
            className={FORM}
          >
            <LineFields
              id={line.id}
              description={line.description}
              quantity={formatQuantity(line.quantityMilli ?? 0)}
              unitPrice={paiseToText(line.unitPricePaise)}
            />
          </ActionForm>
        )}
        <ActionForm
          action={removeLine.bind(null, slug, invoiceId, line.id)}
          label="Remove line"
          accessibleLabel={`Remove line: ${line.description}`}
          pendingLabel="Removing…"
          variant="destructive"
        />
      </div>
    </details>
  );
}

function DetailsForm(props: { slug: string; invoice: Invoice }) {
  const { slug, invoice } = props;
  const { discountBps, discountFixedPaise } = invoice;
  const [type, value]: [DiscountType, string] =
    discountBps !== null
      ? ["percent", bpsToPercent(discountBps)]
      : discountFixedPaise !== null
        ? ["fixed", paiseToText(discountFixedPaise)]
        : ["none", ""];
  return (
    <ActionForm
      action={updateDetails.bind(null, slug, invoice.id)}
      label="Save details"
      pendingLabel="Saving…"
      keepValues
      className={FORM}
    >
      <DiscountFields type={type} value={value} />
      <Field
        label="Tax name"
        name="taxLabel"
        defaultValue={invoice.taxLabel}
        maxLength={30}
      />
      <Field
        label="Tax rate (%)"
        name="taxRateBps"
        defaultValue={bpsToPercent(invoice.taxRateBps)}
        inputMode="decimal"
        autoComplete="off"
        hint="For example 18 or 18.5. Use 0 if you do not charge tax."
      />
      <Field
        label="Payment terms (days)"
        name="paymentTermsDays"
        defaultValue={invoice.paymentTermsDays}
        inputMode="numeric"
        autoComplete="off"
        hint="The due date is this many days after you finalise."
      />
      <div className="flex flex-col gap-2">
        <Label htmlFor="notes">Notes (optional)</Label>
        <Textarea
          id="notes"
          name="notes"
          maxLength={1000}
          rows={3}
          defaultValue={invoice.notes ?? ""}
        />
      </div>
    </ActionForm>
  );
}
