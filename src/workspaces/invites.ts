import "server-only";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { authDb } from "@/auth/db";
import { invitation, member, organization, user } from "@/db/schema/auth";
import type { WorkspaceAccess } from "./access";
import { UserFacingError } from "./errors";
import { can, isRole, type Role } from "./permissions";

type InviteDetails = {
  workspace: { id: string; name: string; slug: string };
  inviterName: string;
  role: Role;
};

export type Invite =
  | { state: "unknown" | "wrong-account" | "used" | "cancelled" | "expired" }
  | ({ state: "joined" } & InviteDetails)
  | ({ state: "open" } & InviteDetails);

/** What this invite means for the signed-in person. */
export async function getInvite(
  id: string,
  viewer: { id: string; email: string },
): Promise<Invite> {
  if (!z.uuid().safeParse(id).success) return { state: "unknown" };
  const [row] = await authDb
    .select({
      email: invitation.email,
      status: invitation.status,
      role: invitation.role,
      expiresAt: invitation.expiresAt,
      inviterName: user.name,
      workspace: {
        id: organization.id,
        name: organization.name,
        slug: organization.slug,
      },
      memberId: member.id,
    })
    .from(invitation)
    .innerJoin(organization, eq(organization.id, invitation.organizationId))
    .innerJoin(user, eq(user.id, invitation.inviterId))
    .leftJoin(
      member,
      and(
        eq(member.organizationId, invitation.organizationId),
        eq(member.userId, viewer.id),
      ),
    )
    .where(eq(invitation.id, id));

  if (!row || !isRole(row.role)) return { state: "unknown" };
  // Checked before anything else, so other people learn nothing about it.
  if (row.email.toLowerCase() !== viewer.email.toLowerCase()) {
    return { state: "wrong-account" };
  }
  const { workspace, inviterName, role } = row;
  if (row.memberId) return { state: "joined", workspace, inviterName, role };
  if (row.status === "accepted") return { state: "used" };
  if (row.status !== "pending") return { state: "cancelled" };
  if (row.expiresAt <= new Date()) return { state: "expired" };
  return { state: "open", workspace, inviterName, role };
}

export async function cancelPendingInvite(
  { workspace, role }: WorkspaceAccess,
  inviteId: string,
) {
  const cancelled = await authDb
    .update(invitation)
    .set({ status: "canceled" }) // Better Auth's spelling
    .where(
      and(
        eq(invitation.id, inviteId),
        eq(invitation.organizationId, workspace.id),
        eq(invitation.status, "pending"),
        can(role, "owners:manage") ? undefined : ne(invitation.role, "owner"),
      ),
    )
    .returning({ id: invitation.id });
  if (cancelled.length === 0) {
    throw new UserFacingError("That invite can no longer be cancelled.");
  }
}
