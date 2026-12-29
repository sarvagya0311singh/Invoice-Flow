import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { archiveClient, restoreClient, updateClient } from "@/clients/actions";
import { getClient } from "@/clients/clients";
import { TextLink } from "@/components/auth/form-parts";
import { ClientFields } from "@/components/lists/client-fields";
import { Detail } from "@/components/lists/list-parts";
import { ActionForm } from "@/components/workspaces/action-form";
import { requireWorkspacePage } from "@/workspaces/access";
import { parsePageId } from "@/workspaces/run-action";

export const metadata: Metadata = { title: "Client" };

export default async function ClientPage(
  props: PageProps<"/w/[slug]/clients/[id]">,
) {
  const { slug, id } = await props.params;
  const access = await requireWorkspacePage(slug, "clients:manage");
  const client = await getClient(access, parsePageId(id));
  if (!client) notFound();
  const base = `/w/${access.workspace.slug}`;

  if (client.archivedAt) {
    return (
      <>
        <h1 className="text-xl font-semibold wrap-anywhere">{client.name}</h1>
        <p className="text-sm">
          This client is archived. Restore it to make changes.
        </p>
        <dl className="flex flex-col gap-3">
          <Detail label="Billing email">{client.billingEmail}</Detail>
          <Detail label="Address">{client.address ?? "Not given"}</Detail>
          <Detail label="GSTIN">{client.gstin ?? "Not given"}</Detail>
        </dl>
        <ActionForm
          key="restore"
          action={restoreClient.bind(null, access.workspace.slug, client.id)}
          label="Restore client"
          pendingLabel="Restoring…"
        />
        <TextLink href={`${base}/clients?show=archived`}>
          Back to archived clients
        </TextLink>
      </>
    );
  }
  return (
    <>
      <h1 className="text-xl font-semibold wrap-anywhere">{client.name}</h1>
      <TextLink href={`${base}/projects/new?client=${client.id}`}>
        Add a project for this client
      </TextLink>
      <TextLink href={`${base}/invoices/new?client=${client.id}`}>
        Create an invoice for this client
      </TextLink>
      <ActionForm
        action={updateClient.bind(null, access.workspace.slug, client.id)}
        label="Save client"
        pendingLabel="Saving…"
        keepValues
        className="flex max-w-md flex-col gap-5"
      >
        <ClientFields client={client} />
      </ActionForm>
      <section className="flex flex-col items-start gap-3 border-t pt-6">
        <h2 className="font-semibold">Archive this client</h2>
        <p className="text-sm text-muted-foreground">
          Hides it from the list. You can restore it later. First archive its
          active projects, and finalise or delete its draft invoices.
        </p>
        <ActionForm
          key="archive"
          action={archiveClient.bind(null, access.workspace.slug, client.id)}
          label="Archive client"
          pendingLabel="Archiving…"
          variant="outline"
        />
      </section>
      <TextLink href={`${base}/clients`}>Back to clients</TextLink>
    </>
  );
}
