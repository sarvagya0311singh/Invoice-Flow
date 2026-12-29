import Link from "next/link";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { TimerBar } from "@/components/time/timer-bar";
import { ActionForm } from "@/components/workspaces/action-form";
import { requireWorkspace } from "@/workspaces/access";
import { switchWorkspace } from "@/workspaces/actions";
import { can } from "@/workspaces/permissions";
import { listWorkspaces } from "@/workspaces/queries";

// Pages call requireWorkspace too: Next.js does not run a layout again when
// someone moves between pages inside it.
export default async function WorkspaceLayout({
  params,
  children,
}: LayoutProps<"/w/[slug]">) {
  const access = await requireWorkspace((await params).slug);
  const { workspace, user, role } = access;
  const others = (await listWorkspaces(user.id)).filter(
    (w) => w.id !== workspace.id,
  );
  const base = `/w/${workspace.slug}`;
  const link = "text-sm font-medium underline-offset-4 hover:underline";
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 p-4">
      <header className="flex flex-col gap-3 border-b pb-4">
        <div className="flex items-start justify-between gap-4">
          <details className="min-w-0">
            <summary className="cursor-pointer font-semibold wrap-anywhere">
              {workspace.name}
              <span className="sr-only"> (switch workspace)</span>
            </summary>
            <ul className="mt-2 flex flex-col items-start gap-2 rounded-lg border p-3">
              {others.map((other) => (
                <li key={other.id}>
                  <ActionForm
                    action={switchWorkspace.bind(null, other.slug)}
                    label={other.name}
                    accessibleLabel={`Switch to ${other.name}`}
                    pendingLabel="Switching…"
                    variant="outline"
                  />
                </li>
              ))}
              <li>
                <Link href="/workspaces" className={link}>
                  All workspaces
                </Link>
              </li>
              <li>
                <Link href="/workspaces/new" className={link}>
                  Create a workspace
                </Link>
              </li>
            </ul>
          </details>
          <SignOutButton />
        </div>
        <nav aria-label="Workspace" className="flex flex-wrap gap-4">
          <Link href={base} className={link}>
            Home
          </Link>
          <Link href={`${base}/time`} className={link}>
            Time
          </Link>
          <Link href={`${base}/projects`} className={link}>
            Projects
          </Link>
          {can(role, "clients:manage") && (
            <Link href={`${base}/clients`} className={link}>
              Clients
            </Link>
          )}
          {can(role, "invoices:manage") && (
            <Link href={`${base}/invoices`} className={link}>
              Invoices
            </Link>
          )}
          <Link href={`${base}/members`} className={link}>
            Members
          </Link>
          {can(role, "settings:manage") && (
            <Link href={`${base}/settings`} className={link}>
              Settings
            </Link>
          )}
        </nav>
        <TimerBar access={access} />
      </header>
      <main className="flex flex-1 flex-col gap-6">{children}</main>
    </div>
  );
}
