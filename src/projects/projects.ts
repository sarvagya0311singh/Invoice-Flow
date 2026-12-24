import "server-only";
import {
  and,
  asc,
  eq,
  exists,
  isNotNull,
  isNull,
  sql,
  type SQL,
} from "drizzle-orm";
import { lockClient } from "@/clients/clients";
import { isForeignKeyError } from "@/db/errors";
import { clients } from "@/db/schema/clients";
import { projectMembers, projects } from "@/db/schema/projects";
import { withWorkspace, type WorkspaceTx } from "@/db/with-workspace";
import { PAGE_SIZE, toPage, type ListParams } from "@/lib/list-params";
import { assertCan, type WorkspaceAccess } from "@/workspaces/access";
import { UserFacingError } from "@/workspaces/errors";
import { can } from "@/workspaces/permissions";
import type { ProjectInput } from "./schema";

/**
 * The only place that decides which projects a person may see. Row-level
 * security separates workspaces, but not people inside one. The project list
 * and the project page both start here.
 *
 * It returns only what every role may know. Money and contact details come from
 * getProjectBilling, which refuses members.
 */
function findVisibleProjects(
  tx: WorkspaceTx,
  access: WorkspaceAccess,
  filter: SQL,
) {
  const isAssigned = exists(
    tx
      .select({ one: sql`1` })
      .from(projectMembers)
      .where(
        and(
          eq(projectMembers.workspaceId, projects.workspaceId),
          eq(projectMembers.projectId, projects.id),
          eq(projectMembers.userId, access.user.id),
        ),
      ),
  );
  return tx
    .select({
      id: projects.id,
      name: projects.name,
      clientName: clients.name,
      billingType: projects.billingType,
      isArchived: sql<boolean>`${projects.archivedAt} is not null`,
    })
    .from(projects)
    .innerJoin(
      clients,
      and(
        eq(clients.workspaceId, projects.workspaceId),
        eq(clients.id, projects.clientId),
      ),
    )
    .where(
      and(filter, can(access.role, "projects:manage") ? undefined : isAssigned),
    );
}

export function listProjects(
  access: WorkspaceAccess,
  { archived, page }: ListParams,
) {
  return withWorkspace(access, async (tx) =>
    toPage(
      await findVisibleProjects(
        tx,
        access,
        archived ? isNotNull(projects.archivedAt) : isNull(projects.archivedAt),
      )
        .orderBy(asc(sql`lower(${projects.name})`), asc(projects.id))
        .limit(PAGE_SIZE + 1)
        .offset((page - 1) * PAGE_SIZE),
    ),
  );
}

export async function getProject(access: WorkspaceAccess, id: string) {
  const [project] = await withWorkspace(access, (tx) =>
    findVisibleProjects(tx, access, eq(projects.id, id)),
  );
  return project;
}

/** The parts of a project that members must never receive. */
export async function getProjectBilling(access: WorkspaceAccess, id: string) {
  assertCan(access, "projects:manage");
  const [billing] = await withWorkspace(access, (tx) =>
    tx
      .select({
        clientId: projects.clientId,
        ratePaise: projects.ratePaise,
        fixedFeePaise: projects.fixedFeePaise,
      })
      .from(projects)
      .where(eq(projects.id, id)),
  );
  return billing;
}

export async function listAssignedUserIds(access: WorkspaceAccess, id: string) {
  assertCan(access, "projects:manage");
  const rows = await withWorkspace(access, (tx) =>
    tx
      .select({ userId: projectMembers.userId })
      .from(projectMembers)
      .where(eq(projectMembers.projectId, id)),
  );
  return new Set(rows.map((row) => row.userId));
}

const notFoundError = () =>
  new UserFacingError("That project could not be found.");

/** Locks the project and refuses if it is archived. */
async function lockActiveProject(tx: WorkspaceTx, id: string) {
  const [project] = await tx
    .select({ archivedAt: projects.archivedAt })
    .from(projects)
    .where(eq(projects.id, id))
    .for("update");
  if (!project) throw notFoundError();
  if (project.archivedAt) {
    throw new UserFacingError("Restore this project before changing it.");
  }
}

/** Locks the client, so it cannot be archived until this transaction ends. */
async function lockActiveClient(tx: WorkspaceTx, clientId: string) {
  const { isArchived } = await lockClient(tx, clientId);
  if (isArchived) {
    throw new UserFacingError("This client is archived. Restore it first.");
  }
}

export function createProject(
  access: WorkspaceAccess,
  clientId: string,
  input: ProjectInput,
) {
  assertCan(access, "projects:manage");
  return withWorkspace(access, async (tx) => {
    await lockActiveClient(tx, clientId);
    const [project] = await tx
      .insert(projects)
      .values({ ...input, clientId, workspaceId: access.workspace.id })
      .returning({ id: projects.id });
    return project.id;
  });
}

export function updateProject(
  access: WorkspaceAccess,
  id: string,
  input: ProjectInput,
) {
  assertCan(access, "projects:manage");
  return withWorkspace(access, async (tx) => {
    await lockActiveProject(tx, id);
    await tx
      .update(projects)
      .set({ ...input, updatedAt: sql`now()` })
      .where(eq(projects.id, id));
  });
}

export function archiveProject(access: WorkspaceAccess, id: string) {
  assertCan(access, "projects:manage");
  return withWorkspace(access, async (tx) => {
    await lockActiveProject(tx, id);
    await tx
      .update(projects)
      .set({ archivedAt: sql`now()`, updatedAt: sql`now()` })
      .where(eq(projects.id, id));
  });
}

export function restoreProject(access: WorkspaceAccess, id: string) {
  assertCan(access, "projects:manage");
  return withWorkspace(access, async (tx) => {
    // The client of a project never changes, so it is safe to read it first.
    const [project] = await tx
      .select({ clientId: projects.clientId })
      .from(projects)
      .where(eq(projects.id, id));
    if (!project) throw notFoundError();
    await lockActiveClient(tx, project.clientId);
    await tx
      .update(projects)
      .set({ archivedAt: null, updatedAt: sql`now()` })
      .where(eq(projects.id, id));
  });
}

export async function assignPerson(
  access: WorkspaceAccess,
  projectId: string,
  userId: string,
) {
  assertCan(access, "projects:manage");
  try {
    await withWorkspace(access, async (tx) => {
      await lockActiveProject(tx, projectId);
      await tx
        .insert(projectMembers)
        .values({ workspaceId: access.workspace.id, projectId, userId })
        .onConflictDoNothing();
    });
  } catch (error) {
    // The database checks membership, so nobody can slip in between.
    if (isForeignKeyError(error, "project_members_member_fk")) {
      throw new UserFacingError("That person is not in this workspace.");
    }
    throw error;
  }
}

export function unassignPerson(
  access: WorkspaceAccess,
  projectId: string,
  userId: string,
) {
  assertCan(access, "projects:manage");
  return withWorkspace(access, async (tx) => {
    await lockActiveProject(tx, projectId);
    await tx
      .delete(projectMembers)
      .where(
        and(
          eq(projectMembers.projectId, projectId),
          eq(projectMembers.userId, userId),
        ),
      );
  });
}
