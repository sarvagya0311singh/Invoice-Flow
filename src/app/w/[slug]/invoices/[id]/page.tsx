import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TextLink } from "@/components/auth/form-parts";
import { DraftEditor } from "@/components/invoices/draft-editor";
import { FinalInvoice } from "@/components/invoices/final-invoice";
import { StatusBadge } from "@/components/invoices/status-badge";
import { getInvoice } from "@/invoices/queries";
import { parseDate } from "@/lib/dates";
import { requireWorkspacePage } from "@/workspaces/access";
import { parsePageId } from "@/workspaces/run-action";

export const metadata: Metadata = { title: "Invoice" };

export default async function InvoicePage(
  props: PageProps<"/w/[slug]/invoices/[id]">,
) {
  const { slug, id } = await props.params;
  const access = await requireWorkspacePage(slug, "invoices:manage");
  const invoice = await getInvoice(access, parsePageId(id));
  if (!invoice) notFound();
  const upTo = parseDate((await props.searchParams).upTo);
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold wrap-anywhere">
          Invoice{invoice.number && ` ${invoice.number}`}
        </h1>
        <StatusBadge status={invoice.status} isOverdue={invoice.isOverdue} />
      </div>
      {invoice.status === "draft" ? (
        <DraftEditor access={access} invoice={invoice} upTo={upTo} />
      ) : (
        <FinalInvoice slug={access.workspace.slug} invoice={invoice} />
      )}
      <TextLink href={`/w/${access.workspace.slug}/invoices`}>
        Back to invoices
      </TextLink>
    </>
  );
}
