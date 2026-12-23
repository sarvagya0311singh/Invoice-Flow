import { redirect } from "next/navigation";
import { requireSession } from "@/auth/session";
import { listWorkspaces } from "@/workspaces/queries";

/**
 * Where people land after signing in. The active workspace is only a hint here:
 * the workspace page checks access again.
 */
export async function GET() {
  const { user, session } = await requireSession("/start");
  const workspaces = await listWorkspaces(user.id);
  if (workspaces.length === 0) redirect("/workspaces/new");
  const target =
    workspaces.find((w) => w.id === session.activeOrganizationId) ??
    (workspaces.length === 1 ? workspaces[0] : null);
  redirect(target ? `/w/${target.slug}` : "/workspaces");
}
