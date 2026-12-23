"use client";

import { useState } from "react";
import { authClient } from "@/auth/client";
import { EmailField, FormError, SubmitButton } from "./form-parts";
import { useAuthForm } from "./use-auth-form";

export function ResendForm({ next }: { next: string }) {
  const [sent, setSent] = useState(false);
  const { formProps, pending, error } = useAuthForm(
    (data) =>
      authClient.sendVerificationEmail({
        email: String(data.get("email")),
        callbackURL: `/verify-email?next=${encodeURIComponent(next)}`,
      }),
    () => setSent(true),
  );

  if (sent) {
    return (
      <p role="status" className="text-sm">
        If that account still needs confirming, a new link is on its way.
      </p>
    );
  }
  return (
    <form {...formProps} className="flex flex-col gap-4">
      <EmailField />
      <FormError message={error} />
      <SubmitButton
        pending={pending}
        label="Send a new link"
        pendingLabel="Sending…"
      />
    </form>
  );
}
