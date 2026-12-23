"use client";

import { useState } from "react";
import { authClient } from "@/auth/client";
import { Button } from "@/components/ui/button";

export function SignOutButton({ next }: { next?: string }) {
  const [state, setState] = useState<"idle" | "pending" | "failed">("idle");

  async function signOut() {
    setState("pending");
    const failed = await authClient.signOut().then(
      ({ error }) => Boolean(error),
      () => true,
    );
    if (failed) return setState("failed");
    // A full page load, so nothing rendered while signed in stays in memory.
    window.location.assign(
      next ? `/sign-in?next=${encodeURIComponent(next)}` : "/sign-in",
    );
  }

  return (
    <div className="flex items-center gap-3">
      {state === "failed" && (
        <p role="alert" className="text-sm text-destructive">
          Could not sign out. Try again.
        </p>
      )}
      <Button
        variant="outline"
        onClick={signOut}
        disabled={state === "pending"}
      >
        {state === "pending" ? "Signing out…" : "Sign out"}
      </Button>
    </div>
  );
}
