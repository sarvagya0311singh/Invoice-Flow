import type { Metadata } from "next";
import { requireSession } from "@/auth/session";
import { SignOutButton } from "@/components/auth/sign-out-button";

export const metadata: Metadata = { title: "Workspaces" };

export default async function WorkspacesPage() {
  const { user } = await requireSession("/workspaces");
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 p-4">
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-xl font-semibold">Welcome, {user.name}</h1>
        <SignOutButton />
      </header>
      <p className="text-sm text-muted-foreground">
        You are signed in as {user.email}. Workspaces will appear here.
      </p>
    </main>
  );
}
