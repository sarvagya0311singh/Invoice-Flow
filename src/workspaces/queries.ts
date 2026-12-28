import "server-only";
import { and, asc, eq, gt, inArray } from "drizzle-orm";
import { authDb } from "@/auth/db";
import { invitation, member, organization, user } from "@/db/schema/auth";
import { assertCan, type WorkspaceAccess } from "./access";
import { PermissionError } from "./errors";
import { can } from "./permissions";

/** The workspaces this user belongs to. */
export function listWorkspaces(userId: string) {
  return authDb
    .select({
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
      role: member.role,
    })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(eq(member.userId, userId))
    .orderBy(asc(organization.name));
}

// These take the result of requireWorkspace, not an id, so they cannot be
// called without checking access first.

export function listMembers({ workspace }: WorkspaceAccess) {
  return authDb
    .select({
      id: member.id,
      userId: member.userId,
      role: member.role,
      name: user.name,
      email: user.email,
    })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(eq(member.organizationId, workspace.id))
    .orderBy(asc(member.createdAt));
}

export async function listPendingInvites({ workspace, role }: WorkspaceAccess) {
  if (!can(role, "invites:manage")) throw new PermissionError();
  return authDb
    .select({
      id: invitation.id,
      email: invitation.email,
      role: invitation.role,
      expiresAt: invitation.expiresAt,
    })
    .from(invitation)
    .where(
      and(
        eq(invitation.organizationId, workspace.id),
        eq(invitation.status, "pending"),
        gt(invitation.expiresAt, new Date()),
      ),
    )
    .orderBy(asc(invitation.createdAt));
}

/**
 * Names for time entries, including people who have left. Pass only ids that
 * come from this workspace's own entries: this cannot check that by itself.
 */
export async function getUserNames(
  access: WorkspaceAccess,
  userIds: string[],
): Promise<Map<string, { name: string; hasLeft: boolean }>> {
  assertCan(access, "time:manage");
  if (userIds.length === 0) return new Map();
  const rows = await authDb
    .select({ id: user.id, name: user.name, memberId: member.id })
    .from(user)
    .leftJoin(
      member,
      and(
        eq(member.userId, user.id),
        eq(member.organizationId, access.workspace.id),
      ),
    )
    .where(inArray(user.id, userIds))
    .orderBy(asc(user.name));
  return new Map(
    rows.map((row) => [
      row.id,
      { name: row.name, hasLeft: row.memberId === null },
    ]),
  );
}
