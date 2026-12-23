"use server";

// Every function exported here can be called by anyone over the internet with
// any arguments. Each one checks its input, the session and the role itself.

import { APIError } from "better-auth/api";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { auth } from "@/auth/server";
import { requireSession } from "@/auth/session";
import { requireWorkspace } from "./access";
import { PermissionError, UserFacingError } from "./errors";
import { cancelPendingInvite, getInvite } from "./invites";
import { changeMember, leave } from "./members";
import { can, ROLES } from "./permissions";
import { slugify, withRandomSuffix } from "./slug";

export type ActionResult = { error: string } | { success: string };

const idSchema = z.uuid("Something is wrong with that request.");
const roleSchema = z.enum(ROLES, "Choose a role.");
const nameSchema = z
  .string()
  .transform((name) => name.replace(/\s+/g, " ").trim())
  .pipe(
    z
      .string()
      .min(1, "Enter a name.")
      .max(60, "Use 60 characters or fewer for the name."),
  );
const inviteSchema = z.object({
  email: z.email("Enter a valid email address."),
  role: roleSchema,
});

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new UserFacingError(result.error.issues[0].message);
  }
  return result.data;
}

/** Shows expected errors to the person. Redirects and real bugs pass through. */
async function run(work: () => Promise<string>): Promise<ActionResult> {
  try {
    return { success: await work() };
  } catch (error) {
    if (error instanceof UserFacingError) return { error: error.message };
    throw error;
  }
}

const apiErrorCode = (error: unknown) =>
  error instanceof APIError ? error.body?.code : undefined;

export async function createWorkspace(data: FormData) {
  return run(async () => {
    await requireSession("/workspaces/new");
    const name = parse(nameSchema, data.get("name"));
    const slug = await createWithFreeSlug(name);
    redirect(`/w/${slug}`);
  });
}

async function createWithFreeSlug(name: string) {
  const base = slugify(name);
  // Add a random ending instead of saying the address is taken, because that
  // would reveal which workspaces exist.
  const candidates = [
    base || withRandomSuffix(base),
    withRandomSuffix(base),
    withRandomSuffix(base),
  ];
  for (const slug of candidates) {
    try {
      await auth.api.createOrganization({
        body: { name, slug },
        headers: await headers(),
      });
      return slug;
    } catch (error) {
      if (apiErrorCode(error) !== "ORGANIZATION_ALREADY_EXISTS") throw error;
    }
  }
  throw new UserFacingError("Could not create the workspace. Try again.");
}

export async function switchWorkspace(slug: string) {
  return run(async () => {
    const { workspace } = await requireWorkspace(slug);
    await auth.api.setActiveOrganization({
      body: { organizationId: workspace.id },
      headers: await headers(),
    });
    redirect(`/w/${workspace.slug}`);
  });
}

export async function inviteMember(slug: string, data: FormData) {
  return run(async () => {
    const { workspace, role: actorRole } = await requireWorkspace(
      slug,
      "invites:manage",
    );
    const { email, role } = parse(inviteSchema, {
      email: data.get("email"),
      role: data.get("role"),
    });
    if (role === "owner" && !can(actorRole, "owners:manage")) {
      throw new PermissionError();
    }
    try {
      await auth.api.createInvitation({
        body: { organizationId: workspace.id, email, role },
        headers: await headers(),
      });
    } catch (error) {
      switch (apiErrorCode(error)) {
        case "USER_IS_ALREADY_A_MEMBER_OF_THIS_ORGANIZATION":
          throw new UserFacingError("That person is already in the workspace.");
        case "USER_IS_ALREADY_INVITED_TO_THIS_ORGANIZATION":
          throw new UserFacingError(
            "That person already has an invite. Cancel it first to send a new one.",
          );
        case "INVITATION_LIMIT_REACHED":
          throw new UserFacingError(
            "There are too many open invites. Cancel some first.",
          );
      }
      throw error;
    }
    revalidatePath(`/w/${workspace.slug}/members`);
    return `Invite sent to ${email}.`;
  });
}

export async function cancelInvite(slug: string, inviteId: string) {
  return run(async () => {
    const access = await requireWorkspace(slug, "invites:manage");
    await cancelPendingInvite(access, parse(idSchema, inviteId));
    revalidatePath(`/w/${access.workspace.slug}/members`);
    return "Invite cancelled.";
  });
}

export async function changeRole(
  slug: string,
  memberId: string,
  data: FormData,
) {
  return run(async () => {
    const access = await requireWorkspace(slug, "members:manage");
    const role = parse(roleSchema, data.get("role"));
    await changeMember(access, parse(idSchema, memberId), role);
    revalidatePath(`/w/${access.workspace.slug}/members`);
    return "Role changed.";
  });
}

export async function removeMember(slug: string, memberId: string) {
  return run(async () => {
    const access = await requireWorkspace(slug, "members:manage");
    await changeMember(access, parse(idSchema, memberId), null);
    revalidatePath(`/w/${access.workspace.slug}/members`);
    return "Member removed.";
  });
}

export async function leaveWorkspace(slug: string) {
  return run(async () => {
    await leave(await requireWorkspace(slug, "workspace:leave"));
    redirect("/workspaces");
  });
}

export async function acceptInvite(inviteId: string) {
  return run(async () => {
    const id = parse(idSchema, inviteId);
    const { user } = await requireSession(`/invite/${id}`);
    let invite = await getInvite(id, user);
    if (invite.state === "open") {
      try {
        await auth.api.acceptInvitation({
          body: { invitationId: id },
          headers: await headers(),
        });
      } catch (error) {
        // Another tab may have accepted it a moment earlier, so look again.
        invite = await getInvite(id, user);
        if (invite.state === "open") throw error;
      }
    }
    // Better Auth marks the invite as used just before it adds the member. On a
    // double click, give the first click up to half a second to finish.
    for (let i = 0; i < 5 && invite.state === "used"; i++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      invite = await getInvite(id, user);
    }
    if (invite.state !== "open" && invite.state !== "joined") {
      throw new UserFacingError("This invite can no longer be used.");
    }
    redirect(`/w/${invite.workspace.slug}`);
  });
}
