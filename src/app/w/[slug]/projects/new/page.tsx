import type { Metadata } from "next";
import { listClientOptions } from "@/clients/clients";
import { SelectField, TextLink } from "@/components/auth/form-parts";
import { EmptyState } from "@/components/lists/list-parts";
import { ProjectFields } from "@/components/lists/project-fields";
import { ActionForm } from "@/components/workspaces/action-form";
import { createProject } from "@/projects/actions";
import { requireWorkspacePage } from "@/workspaces/access";

export const metadata: Metadata = { title: "Add a project" };

export default async function NewProjectPage(
  props: PageProps<"/w/[slug]/projects/new">,
) {
  const access = await requireWorkspacePage(
    (await props.params).slug,
    "projects:manage",
  );
  const base = `/w/${access.workspace.slug}`;
  const clients = await listClientOptions(access);
  const { client: wanted } = await props.searchParams;
  const selected = clients.find((client) => client.id === wanted);
  return (
    <>
      <h1 className="text-xl font-semibold">Add a project</h1>
      {clients.length === 0 ? (
        <EmptyState title="Add a client first">
          <p className="text-sm text-muted-foreground">
            Every project belongs to a client, and you have no active clients.
          </p>
          <TextLink href={`${base}/clients/new`}>Add a client</TextLink>
        </EmptyState>
      ) : (
        <ActionForm
          action={createProject.bind(null, access.workspace.slug)}
          label="Add project"
          pendingLabel="Adding…"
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
          <ProjectFields />
        </ActionForm>
      )}
      <TextLink href={`${base}/projects`}>Back to projects</TextLink>
    </>
  );
}
