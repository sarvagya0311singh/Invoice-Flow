import type { Metadata } from "next";
import { requireSession } from "@/auth/session";
import { AuthCard } from "@/components/auth/auth-card";
import { Field, TextLink } from "@/components/auth/form-parts";
import { ActionForm } from "@/components/workspaces/action-form";
import { createWorkspace } from "@/workspaces/actions";

export const metadata: Metadata = { title: "Create a workspace" };

export default async function NewWorkspacePage() {
  await requireSession("/workspaces/new");
  return (
    <main className="flex flex-1 flex-col items-center justify-center p-4">
      <AuthCard
        title="Create a workspace"
        description="A workspace is private to your agency. You can invite your team next."
      >
        <ActionForm
          action={createWorkspace}
          label="Create workspace"
          pendingLabel="Creating…"
          className="flex flex-col gap-4"
        >
          <Field
            label="Agency or business name"
            name="name"
            autoComplete="organization"
            maxLength={60}
          />
        </ActionForm>
        <TextLink href="/workspaces">Back to your workspaces</TextLink>
      </AuthCard>
    </main>
  );
}
