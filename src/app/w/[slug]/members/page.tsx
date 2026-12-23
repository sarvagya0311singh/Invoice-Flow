import type { Metadata } from "next";
import { Field } from "@/components/auth/form-parts";
import { ActionForm } from "@/components/workspaces/action-form";
import { RoleSelect } from "@/components/workspaces/role-select";
import { requireWorkspace, type WorkspaceAccess } from "@/workspaces/access";
import {
  cancelInvite,
  changeRole,
  inviteMember,
  leaveWorkspace,
  removeMember,
} from "@/workspaces/actions";
import {
  assignableRoles,
  can,
  isRole,
  ROLE_LABELS,
} from "@/workspaces/permissions";
import { listMembers, listPendingInvites } from "@/workspaces/queries";

export const metadata: Metadata = { title: "Members" };

const row = "flex flex-wrap items-center justify-between gap-3 p-3";
const dateFormat = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

const roleLabel = (role: string | null) =>
  isRole(role) ? ROLE_LABELS[role] : "Unknown";

// Hiding a button here is only for convenience. The server actions check again.
export default async function MembersPage(
  props: PageProps<"/w/[slug]/members">,
) {
  const access = await requireWorkspace((await props.params).slug);
  const { workspace } = access;
  return (
    <>
      <h1 className="text-xl font-semibold">Members</h1>
      <MemberList access={access} />
      {can(access.role, "invites:manage") && <Invites access={access} />}
      <section className="flex flex-col items-start gap-3 border-t pt-6">
        <h2 className="font-semibold">Leave this workspace</h2>
        <ActionForm
          action={leaveWorkspace.bind(null, workspace.slug)}
          label="Leave workspace"
          pendingLabel="Leaving…"
          variant="destructive"
          confirm={`Leave ${workspace.name}? You will need a new invite to come back.`}
          className="flex flex-col items-start gap-2"
        />
      </section>
    </>
  );
}

async function MemberList({ access }: { access: WorkspaceAccess }) {
  const { workspace, user, role: ownRole } = access;
  const members = await listMembers(access);
  return (
    <ul className="divide-y rounded-lg border">
      {members.map((member) => {
        const isSelf = member.userId === user.id;
        const canManage =
          can(ownRole, "members:manage") &&
          (member.role !== "owner" || can(ownRole, "owners:manage"));
        return (
          <li key={member.id} className={row}>
            <div className="min-w-0">
              <p className="font-medium wrap-anywhere">
                {member.name}
                {isSelf && " (you)"}
              </p>
              <p className="text-sm wrap-anywhere text-muted-foreground">
                {member.email}
              </p>
            </div>
            {canManage && isRole(member.role) ? (
              <div className="flex flex-wrap items-start gap-2">
                <ActionForm
                  action={changeRole.bind(null, workspace.slug, member.id)}
                  label="Save"
                  accessibleLabel={`Save role for ${member.name}`}
                  pendingLabel="Saving…"
                  variant="outline"
                  className="flex flex-wrap gap-2"
                >
                  <RoleSelect
                    id={`role-${member.id}`}
                    label={`Role for ${member.name}`}
                    roles={assignableRoles(ownRole)}
                    defaultValue={member.role}
                  />
                </ActionForm>
                {!isSelf && (
                  <ActionForm
                    action={removeMember.bind(null, workspace.slug, member.id)}
                    label="Remove"
                    accessibleLabel={`Remove ${member.name}`}
                    pendingLabel="Removing…"
                    variant="destructive"
                    confirm={`Remove ${member.name} from ${workspace.name}?`}
                  />
                )}
              </div>
            ) : (
              <p className="text-sm">{roleLabel(member.role)}</p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

async function Invites({ access }: { access: WorkspaceAccess }) {
  const { workspace, role: ownRole } = access;
  const invites = await listPendingInvites(access);
  return (
    <section className="flex flex-col gap-4">
      <h2 className="font-semibold">Invite someone</h2>
      <ActionForm
        action={inviteMember.bind(null, workspace.slug)}
        label="Send invite"
        pendingLabel="Sending…"
        className="flex flex-wrap items-end gap-3"
      >
        <div className="min-w-56 flex-1">
          <Field label="Email" name="email" type="email" autoComplete="off" />
        </div>
        <RoleSelect
          id="invite-role"
          label="Role for the new member"
          roles={assignableRoles(ownRole)}
          defaultValue="member"
        />
      </ActionForm>
      {invites.length > 0 && (
        <>
          <h2 className="font-semibold">Open invites</h2>
          <ul className="divide-y rounded-lg border">
            {invites.map((invite) => (
              <li key={invite.id} className={row}>
                <div className="min-w-0">
                  <p className="font-medium wrap-anywhere">{invite.email}</p>
                  <p className="text-sm text-muted-foreground">
                    {roleLabel(invite.role)}, expires{" "}
                    {dateFormat.format(invite.expiresAt)}
                  </p>
                </div>
                {(invite.role !== "owner" || can(ownRole, "owners:manage")) && (
                  <ActionForm
                    action={cancelInvite.bind(null, workspace.slug, invite.id)}
                    label="Cancel"
                    accessibleLabel={`Cancel invite for ${invite.email}`}
                    pendingLabel="Cancelling…"
                    variant="outline"
                  />
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
