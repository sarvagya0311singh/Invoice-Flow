import "server-only";
import { and, eq } from "drizzle-orm";
import { authDb } from "@/auth/db";
import { member, organization } from "@/db/schema/auth";
import type { WorkspaceAccess } from "./access";
import { PermissionError, UserFacingError } from "./errors";
import { can, isRole, type Role } from "./permissions";

type Tx = Parameters<Parameters<typeof authDb.transaction>[0]>[0];

/**
 * Locks the workspace, then reads its members. Changes to one workspace's
 * members wait for each other, so two owners cannot demote each other at the
 * same moment and leave the workspace with none.
 */
function withLockedMembers(
  access: WorkspaceAccess,
  change: (
    tx: Tx,
    members: { id: string; userId: string; role: string }[],
    actorRole: Role,
  ) => Promise<void>,
) {
  return authDb.transaction(async (tx) => {
    await tx
      .select({ id: organization.id })
      .from(organization)
      .where(eq(organization.id, access.workspace.id))
      .for("update");
    const members = await tx
      .select({ id: member.id, userId: member.userId, role: member.role })
      .from(member)
      .where(eq(member.organizationId, access.workspace.id));
    // The role may have changed while waiting for the lock, so read it again.
    const actor = members.find((m) => m.userId === access.user.id);
    if (!actor || !isRole(actor.role)) throw new PermissionError();
    await change(tx, members, actor.role);
  });
}

function assertOwnerRemains(
  members: { id: string; role: string }[],
  leavingId: string,
) {
  if (!members.some((m) => m.role === "owner" && m.id !== leavingId)) {
    throw new UserFacingError(
      "A workspace needs at least one owner. Make someone else an owner first.",
    );
  }
}

/** `role` is the new role, or null to remove the person. */
export function changeMember(
  access: WorkspaceAccess,
  memberId: string,
  role: Role | null,
) {
  return withLockedMembers(access, async (tx, members, actorRole) => {
    if (!can(actorRole, "members:manage")) throw new PermissionError();
    const target = members.find((m) => m.id === memberId);
    if (!target) {
      throw new UserFacingError("That person is no longer in this workspace.");
    }
    const touchesOwner = target.role === "owner" || role === "owner";
    if (touchesOwner && !can(actorRole, "owners:manage")) {
      throw new PermissionError();
    }
    if (target.role === "owner" && role !== "owner") {
      assertOwnerRemains(members, target.id);
    }
    const isTarget = and(
      eq(member.id, target.id),
      eq(member.organizationId, access.workspace.id),
    );
    if (role) await tx.update(member).set({ role }).where(isTarget);
    else await tx.delete(member).where(isTarget);
  });
}

export function leave(access: WorkspaceAccess) {
  return withLockedMembers(access, async (tx, members, actorRole) => {
    const self = members.find((m) => m.userId === access.user.id)!;
    if (actorRole === "owner") assertOwnerRemains(members, self.id);
    await tx
      .delete(member)
      .where(
        and(
          eq(member.id, self.id),
          eq(member.organizationId, access.workspace.id),
        ),
      );
  });
}
