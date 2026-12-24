import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SelectField, TextLink } from "@/components/auth/form-parts";
import { Detail } from "@/components/lists/list-parts";
import { ProjectFields } from "@/components/lists/project-fields";
import { ActionForm } from "@/components/workspaces/action-form";
import { formatPaise, paiseToText } from "@/lib/money";
import {
  archiveProject,
  assignPerson,
  restoreProject,
  unassignPerson,
  updateProject,
} from "@/projects/actions";
import {
  getProject,
  getProjectBilling,
  listAssignedUserIds,
} from "@/projects/projects";
import { BILLING_LABELS } from "@/projects/schema";
import { requireWorkspace, type WorkspaceAccess } from "@/workspaces/access";
import { can } from "@/workspaces/permissions";
import { listMembers } from "@/workspaces/queries";
import { parsePageId } from "@/workspaces/run-action";

export const metadata: Metadata = { title: "Project" };

type Project = NonNullable<Awaited<ReturnType<typeof getProject>>>;

export default async function ProjectPage(
  props: PageProps<"/w/[slug]/projects/[id]">,
) {
  const { slug, id } = await props.params;
  const access = await requireWorkspace(slug);
  const project = await getProject(access, parsePageId(id));
  if (!project) notFound();
  return (
    <>
      <div>
        <h1 className="text-xl font-semibold wrap-anywhere">{project.name}</h1>
        {project.isArchived && (
          <p className="text-sm">This project is archived.</p>
        )}
      </div>
      <dl className="flex flex-col gap-3">
        <Detail label="Client">{project.clientName}</Detail>
        <Detail label="Billing">{BILLING_LABELS[project.billingType]}</Detail>
      </dl>
      {can(access.role, "projects:manage") && (
        <ManageProject access={access} project={project} />
      )}
      <TextLink href={`/w/${access.workspace.slug}/projects`}>
        Back to projects
      </TextLink>
    </>
  );
}

/** Only for owners and admins. The queries it uses refuse anyone else. */
async function ManageProject(props: {
  access: WorkspaceAccess;
  project: Project;
}) {
  const { access, project } = props;
  const { slug } = access.workspace;
  const [billing, members, assigned] = await Promise.all([
    getProjectBilling(access, project.id),
    listMembers(access),
    listAssignedUserIds(access, project.id),
  ]);
  const paise = billing.ratePaise ?? billing.fixedFeePaise ?? 0;
  const team = members.filter((m) => assigned.has(m.userId));
  const others = members.filter((m) => !assigned.has(m.userId));
  return (
    <>
      <TextLink href={`/w/${slug}/clients/${billing.clientId}`}>
        Open this client
      </TextLink>
      {project.isArchived ? (
        <dl>
          <Detail
            label={
              project.billingType === "hourly" ? "Rate per hour" : "Fixed fee"
            }
          >
            {formatPaise(paise)}
          </Detail>
        </dl>
      ) : (
        <ActionForm
          action={updateProject.bind(null, slug, project.id)}
          label="Save project"
          pendingLabel="Saving…"
          keepValues
          className="flex max-w-md flex-col gap-5"
        >
          <ProjectFields
            name={project.name}
            billingType={project.billingType}
            amount={paiseToText(paise)}
          />
        </ActionForm>
      )}
      <section className="flex flex-col gap-3 border-t pt-6">
        <h2 className="font-semibold">People on this project</h2>
        {team.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nobody is assigned yet. Members only see projects they are assigned
            to.
          </p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {team.map((person) => (
              <li
                key={person.userId}
                className="flex flex-wrap items-center justify-between gap-3 p-3"
              >
                <div className="min-w-0 wrap-anywhere">
                  <p className="font-medium">{person.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {person.email}
                  </p>
                </div>
                {!project.isArchived && (
                  <ActionForm
                    action={unassignPerson.bind(
                      null,
                      slug,
                      project.id,
                      person.userId,
                    )}
                    label="Remove"
                    accessibleLabel={`Remove ${person.name} from this project`}
                    pendingLabel="Removing…"
                    variant="outline"
                  />
                )}
              </li>
            ))}
          </ul>
        )}
        {!project.isArchived && others.length > 0 && (
          <ActionForm
            action={assignPerson.bind(null, slug, project.id)}
            label="Assign"
            pendingLabel="Assigning…"
            className="flex max-w-md flex-col items-start gap-3"
          >
            <SelectField label="Assign someone" name="userId">
              {others.map((person) => (
                <option key={person.userId} value={person.userId}>
                  {person.name} ({person.email})
                </option>
              ))}
            </SelectField>
          </ActionForm>
        )}
      </section>
      <section className="border-t pt-6">
        {project.isArchived ? (
          <ActionForm
            key="restore"
            action={restoreProject.bind(null, slug, project.id)}
            label="Restore project"
            pendingLabel="Restoring…"
          />
        ) : (
          <ActionForm
            key="archive"
            action={archiveProject.bind(null, slug, project.id)}
            label="Archive project"
            pendingLabel="Archiving…"
            variant="outline"
          />
        )}
      </section>
    </>
  );
}
