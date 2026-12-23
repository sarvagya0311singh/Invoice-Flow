import type { Metadata } from "next";
import Link from "next/link";
import { requireSession } from "@/auth/session";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { buttonVariants } from "@/components/ui/button";
import { ActionForm } from "@/components/workspaces/action-form";
import { switchWorkspace } from "@/workspaces/actions";
import { isRole, ROLE_LABELS } from "@/workspaces/permissions";
import { listWorkspaces } from "@/workspaces/queries";

export const metadata: Metadata = { title: "Workspaces" };

export default async function WorkspacesPage() {
  const { user } = await requireSession("/workspaces");
  const workspaces = await listWorkspaces(user.id);
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 p-4">
      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold">Your workspaces</h1>
          <p className="text-sm wrap-anywhere text-muted-foreground">
            Signed in as {user.email}
          </p>
        </div>
        <SignOutButton />
      </header>
      {workspaces.length === 0 ? (
        <p className="text-sm">
          You are not in any workspace yet. Create one, or open the link in an
          invite email.
        </p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {workspaces.map((workspace) => (
            <li
              key={workspace.id}
              className="flex items-center justify-between gap-4 p-3"
            >
              <div className="min-w-0">
                <p className="font-medium wrap-anywhere">{workspace.name}</p>
                <p className="text-sm text-muted-foreground">
                  {isRole(workspace.role) && ROLE_LABELS[workspace.role]}
                </p>
              </div>
              <ActionForm
                action={switchWorkspace.bind(null, workspace.slug)}
                label="Open"
                accessibleLabel={`Open ${workspace.name}`}
                pendingLabel="Opening…"
                variant="outline"
              />
            </li>
          ))}
        </ul>
      )}
      <Link
        href="/workspaces/new"
        className={buttonVariants({ size: "lg", className: "self-start" })}
      >
        Create a workspace
      </Link>
    </main>
  );
}
