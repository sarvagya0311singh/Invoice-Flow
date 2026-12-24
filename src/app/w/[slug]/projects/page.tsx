import type { Metadata } from "next";
import Link from "next/link";
import { TextLink } from "@/components/auth/form-parts";
import {
  ArchiveTabs,
  EmptyState,
  listHref,
  Pagination,
} from "@/components/lists/list-parts";
import { buttonVariants } from "@/components/ui/button";
import { parseListParams } from "@/lib/list-params";
import { listProjects } from "@/projects/projects";
import { BILLING_LABELS } from "@/projects/schema";
import { requireWorkspace } from "@/workspaces/access";
import { can } from "@/workspaces/permissions";

export const metadata: Metadata = { title: "Projects" };

export default async function ProjectsPage(
  props: PageProps<"/w/[slug]/projects">,
) {
  const access = await requireWorkspace((await props.params).slug);
  const canManage = can(access.role, "projects:manage");
  const params = parseListParams(await props.searchParams);
  const { items, hasMore } = await listProjects(access, params);
  const base = `/w/${access.workspace.slug}/projects`;
  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-xl font-semibold">Projects</h1>
        {canManage && (
          <Link href={`${base}/new`} className={buttonVariants()}>
            Add project
          </Link>
        )}
      </div>
      <ArchiveTabs base={base} archived={params.archived} />
      {items.length > 0 ? (
        <ul className="divide-y rounded-lg border">
          {items.map((project) => (
            <li key={project.id} className="p-3 wrap-anywhere">
              <TextLink href={`${base}/${project.id}`}>{project.name}</TextLink>
              <p className="text-sm text-muted-foreground">
                {project.clientName}, {BILLING_LABELS[project.billingType]}
              </p>
            </li>
          ))}
        </ul>
      ) : params.page > 1 ? (
        <EmptyState title="There is nothing on this page" />
      ) : params.archived ? (
        <EmptyState title="No archived projects" />
      ) : canManage ? (
        <EmptyState title="Add your first project">
          <p className="text-sm text-muted-foreground">
            A project belongs to one client and is billed by the hour or for a
            fixed fee.
          </p>
          <TextLink href={`${base}/new`}>Add a project</TextLink>
        </EmptyState>
      ) : (
        <EmptyState title="No projects yet">
          <p className="text-sm text-muted-foreground">
            You will see projects here once an owner or admin assigns you to
            one.
          </p>
        </EmptyState>
      )}
      <Pagination
        page={params.page}
        hasMore={hasMore}
        hrefFor={(page) => listHref(base, { ...params, page })}
      />
    </>
  );
}
