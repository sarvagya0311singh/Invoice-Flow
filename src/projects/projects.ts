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
import {
  projectMembers,
  projects,
  type BillingType,
} from "@/db/schema/projects";
import { timeEntries } from "@/db/schema/time-entries";
import { withWorkspace, type WorkspaceTx } from "@/db/with-workspace";
import { PAGE_SIZE, toPage, type ListParams } from "@/lib/list-params";
import { assertCan, type WorkspaceAccess } from "@/workspaces/access";
import { UserFacingError } from "@/workspaces/errors";
import { can } from "@/workspaces/permissions";
import type { ProjectInput } from "./schema";

const byName = [asc(sql`lower(${projects.name})`), asc(projects.id)];

/**
 * The only place that decides which projects a person may see. Row-level
 * security separates workspaces, but not people inside one. Returns undefined
 * for people who may see them all.
 */
export function onlyVisible(tx: WorkspaceTx, access: WorkspaceAccess) {
  if (can(access.role, "projects:manage")) return undefined;
  return exists(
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
}

/**
 * The project list, the project page and the project choices all start here.
 * It returns only what every role may know. Money and contact details come from
 * getProjectBilling, which refuses members.
 */
function findVisibleProjects(
  tx: WorkspaceTx,
  access: WorkspaceAccess,
  filter: SQL,
) {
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
    .where(and(filter, onlyVisible(tx, access)));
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
        .orderBy(...byName)
        .limit(PAGE_SIZE + 1)
        .offset((page - 1) * PAGE_SIZE),
    ),
  );
}

/** Active projects this person can log time on. */
export const listProjectOptions = (tx: WorkspaceTx, access: WorkspaceAccess) =>
  findVisibleProjects(tx, access, isNull(projects.archivedAt)).orderBy(
    ...byName,
  );

export type ProjectForTime = {
  isArchived: boolean;
  isVisible: boolean;
  billingType: BillingType;
  ratePaise: number | null;
};

/**
 * Reads a project for logging time, and stops it being archived, changed or
 * unassigned until the transaction ends. Many people can hold this lock at once.
 * The rate is for saving on the entry. Never send it to a page.
 */
export async function lockProjectForTime(
  tx: WorkspaceTx,
  access: WorkspaceAccess,
  id: string,
): Promise<ProjectForTime | undefined> {
  const [project] = await tx
    .select({
      archivedAt: projects.archivedAt,
      billingType: projects.billingType,
      ratePaise: projects.ratePaise,
    })
    .from(projects)
    .where(eq(projects.id, id))
    .for("share");
  if (!project) return undefined;
  const visible = await findVisibleProjects(tx, access, eq(projects.id, id));
  const { archivedAt, ...billing } = project;
  return {
    ...billing,
    isArchived: archivedAt !== null,
    isVisible: visible.length > 0,
  };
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
    .select({
      archivedAt: projects.archivedAt,
      billingType: projects.billingType,
    })
    .from(projects)
    .where(eq(projects.id, id))
    .for("update");
  if (!project) throw notFoundError();
  if (project.archivedAt) {
    throw new UserFacingError("Restore this project before changing it.");
  }
  return project;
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
    const project = await lockActiveProject(tx, id);
    // Time on a fixed-fee project is never billable, but saved time must not
    // change either. So a project with billable time stays hourly.
    if (project.billingType === "hourly" && input.billingType === "fixed") {
      const billable = await tx.$count(
        timeEntries,
        and(eq(timeEntries.projectId, id), eq(timeEntries.billable, true)),
      );
      if (billable > 0) {
        throw new UserFacingError(
          "This project has billable time, so it must stay hourly.",
        );
      }
    }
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
    const running = await tx.$count(
      timeEntries,
      and(eq(timeEntries.projectId, id), isNull(timeEntries.durationMinutes)),
    );
    if (running > 0) {
      throw new UserFacingError(
        running === 1
          ? "1 timer is running on this project. Stop it first."
          : `${running} timers are running on this project. Stop them first.`,
      );
    }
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
