import type { Metadata } from "next";
import { listClientOptions } from "@/clients/clients";
import { SelectField, TextLink } from "@/components/auth/form-parts";
import { EmptyState } from "@/components/lists/list-parts";
import { ActionForm } from "@/components/workspaces/action-form";
import { createInvoice } from "@/invoices/actions";
import { requireWorkspacePage } from "@/workspaces/access";

export const metadata: Metadata = { title: "New invoice" };

export default async function NewInvoicePage(
  props: PageProps<"/w/[slug]/invoices/new">,
) {
  const access = await requireWorkspacePage(
    (await props.params).slug,
    "invoices:manage",
  );
  const base = `/w/${access.workspace.slug}`;
  const clients = await listClientOptions(access);
  const { client: wanted } = await props.searchParams;
  const selected = clients.find((client) => client.id === wanted);
  return (
    <>
      <h1 className="text-xl font-semibold">New invoice</h1>
      {clients.length === 0 ? (
        <EmptyState title="Add a client first">
          <p className="text-sm text-muted-foreground">
            Every invoice belongs to a client, and you have no active clients.
          </p>
          <TextLink href={`${base}/clients/new`}>Add a client</TextLink>
        </EmptyState>
      ) : (
        <ActionForm
          action={createInvoice.bind(null, access.workspace.slug)}
          label="Create draft"
          pendingLabel="Creating…"
          className="flex max-w-md flex-col gap-5"
        >
          <SelectField
            label="Client (cannot be changed later)"
            name="clientId"
            required
            defaultValue={selected?.id ?? ""}
          >
            <option value="" disabled>
              Choose a client
            </option>
            {clients.map((client) => (
              <option key={client.id} value={client.id}>
                {client.name}
              </option>
            ))}
          </SelectField>
        </ActionForm>
      )}
      <TextLink href={`${base}/invoices`}>Back to invoices</TextLink>
    </>
  );
}
