import "server-only";
import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { authDb } from "@/auth/db";
import { requireSession } from "@/auth/session";
import { member, organization } from "@/db/schema/auth";
import { PermissionError } from "./errors";
import { can, isRole, type Permission, type Role } from "./permissions";

declare const verified: unique symbol;

/**
 * Proof that the signed-in user is a member. Only requireWorkspace creates it:
 * `verified` is not exported, so a hand-made object does not compile.
 */
export type WorkspaceAccess = {
  readonly [verified]: true;
  workspace: { id: string; name: string; slug: string };
  user: { id: string; name: string; email: string };
  role: Role;
};

async function findMembership(userId: string, slug: string) {
  const [row] = await authDb
    .select({
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
      role: member.role,
    })
    .from(organization)
    .innerJoin(member, eq(member.organizationId, organization.id))
    .where(and(eq(organization.slug, slug), eq(member.userId, userId)));
  return row;
}

/**
 * Every workspace page, server action and route calls this first.
 * It reads the session and the membership from the database each time, so a
 * removed member or changed role takes effect on the next request.
 */
export async function requireWorkspace(
  slug: string,
  permission: Permission = "workspace:view",
): Promise<WorkspaceAccess> {
  const { user } = await requireSession(`/w/${encodeURIComponent(slug)}`);
  // One query for both cases, so "does not exist" and "not yours" look the same.
  const found = await findMembership(user.id, slug);
  if (!found || !isRole(found.role)) notFound();
  if (!can(found.role, permission)) throw new PermissionError();
  return {
    workspace: { id: found.id, name: found.name, slug: found.slug },
    user: { id: user.id, name: user.name, email: user.email },
    role: found.role,
  } as WorkspaceAccess;
}

/**
 * For pages that only some roles may open. Everyone else sees "not found".
 * Server actions use requireWorkspace(slug, permission), which explains why.
 */
export async function requireWorkspacePage(
  slug: string,
  permission: Permission,
) {
  const access = await requireWorkspace(slug);
  if (!can(access.role, permission)) notFound();
  return access;
}

/** A second check inside functions that return or change sensitive data. */
export function assertCan(access: WorkspaceAccess, permission: Permission) {
  if (!can(access.role, permission)) throw new PermissionError();
}
