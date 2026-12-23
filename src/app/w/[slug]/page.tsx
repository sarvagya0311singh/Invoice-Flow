import type { Metadata } from "next";
import { requireWorkspace } from "@/workspaces/access";
import { ROLE_LABELS } from "@/workspaces/permissions";

export const metadata: Metadata = { title: "Home" };

export default async function WorkspaceHomePage(props: PageProps<"/w/[slug]">) {
  const { workspace, user, role } = await requireWorkspace(
    (await props.params).slug,
  );
  return (
    <>
      <h1 className="text-xl font-semibold wrap-anywhere">{workspace.name}</h1>
      <p className="text-sm text-muted-foreground">
        Welcome, {user.name}. Your role here is {ROLE_LABELS[role]}. Clients,
        projects and invoices will appear here.
      </p>
    </>
  );
}
