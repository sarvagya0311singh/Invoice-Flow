import type { Metadata } from "next";
import { createClient } from "@/clients/actions";
import { TextLink } from "@/components/auth/form-parts";
import { ClientFields } from "@/components/lists/client-fields";
import { ActionForm } from "@/components/workspaces/action-form";
import { requireWorkspacePage } from "@/workspaces/access";

export const metadata: Metadata = { title: "Add a client" };

export default async function NewClientPage(
  props: PageProps<"/w/[slug]/clients/new">,
) {
  const { workspace } = await requireWorkspacePage(
    (await props.params).slug,
    "clients:manage",
  );
  return (
    <>
      <h1 className="text-xl font-semibold">Add a client</h1>
      <ActionForm
        action={createClient.bind(null, workspace.slug)}
        label="Add client"
        pendingLabel="Adding…"
        className="flex max-w-md flex-col gap-5"
      >
        <ClientFields />
      </ActionForm>
      <TextLink href={`/w/${workspace.slug}/clients`}>Back to clients</TextLink>
    </>
  );
}
