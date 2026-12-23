import type { Metadata } from "next";
import type { ReactNode } from "react";
import { getSession } from "@/auth/session";
import { AuthCard } from "@/components/auth/auth-card";
import { TextLink } from "@/components/auth/form-parts";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { ActionForm } from "@/components/workspaces/action-form";
import { acceptInvite } from "@/workspaces/actions";
import { getInvite } from "@/workspaces/invites";
import { ROLE_LABELS } from "@/workspaces/permissions";

export const metadata: Metadata = {
  title: "Invite",
  referrer: "no-referrer",
};

export default async function InvitePage(props: PageProps<"/invite/[id]">) {
  const { id } = await props.params;
  return (
    <main className="flex flex-1 flex-col items-center justify-center p-4">
      {await inviteCard(id)}
    </main>
  );
}

async function inviteCard(id: string): Promise<ReactNode> {
  const path = `/invite/${encodeURIComponent(id)}`;
  const session = await getSession();

  // Says the same for every link, so it reveals nothing about the invite.
  if (!session) {
    const query = `?next=${encodeURIComponent(path)}`;
    return (
      <AuthCard
        title="You have been invited"
        description="Sign in or create an account with the email address that received the invite. You will come back here afterwards."
      >
        <TextLink href={`/sign-in${query}`}>Sign in</TextLink>
        <TextLink href={`/sign-up${query}`}>Create an account</TextLink>
      </AuthCard>
    );
  }

  const { user } = session;
  const invite = await getInvite(id, user);
  const home = <TextLink href="/start">Go to your workspaces</TextLink>;
  switch (invite.state) {
    case "open":
      return (
        <AuthCard
          title={`Join ${invite.workspace.name}`}
          description={`${invite.inviterName} has invited you as ${ROLE_LABELS[invite.role]}. You are signed in as ${user.email}.`}
        >
          <ActionForm
            action={acceptInvite.bind(null, id)}
            label="Accept invite"
            pendingLabel="Joining…"
            className="flex flex-col gap-3"
          />
        </AuthCard>
      );
    case "joined":
      return (
        <AuthCard title={`You are already in ${invite.workspace.name}`}>
          <TextLink href={`/w/${invite.workspace.slug}`}>
            Open the workspace
          </TextLink>
        </AuthCard>
      );
    case "wrong-account":
      return (
        <AuthCard
          title="This invite is for someone else"
          description={`You are signed in as ${user.email}, but the invite was sent to a different email address. Sign out, then use that address.`}
        >
          <SignOutButton next={path} />
        </AuthCard>
      );
    case "expired":
      return (
        <AuthCard
          title="This invite has expired"
          description="Ask the person who invited you to send a new one."
        >
          {home}
        </AuthCard>
      );
    case "cancelled":
      return (
        <AuthCard
          title="This invite was cancelled"
          description="If you think that is a mistake, ask the person who invited you."
        >
          {home}
        </AuthCard>
      );
    case "used":
      return (
        <AuthCard
          title="This invite has already been used"
          description="You are no longer in that workspace. Ask for a new invite to join again."
        >
          {home}
        </AuthCard>
      );
    case "unknown":
      return (
        <AuthCard
          title="We could not find this invite"
          description="Check that you opened the whole link from the email."
        >
          {home}
        </AuthCard>
      );
  }
}
