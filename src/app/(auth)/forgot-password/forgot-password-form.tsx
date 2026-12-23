"use client";

import { useState } from "react";
import { authClient } from "@/auth/client";
import {
  EmailField,
  FormError,
  SubmitButton,
} from "@/components/auth/form-parts";
import { useAuthForm } from "@/components/auth/use-auth-form";

export function ForgotPasswordForm() {
  const [sent, setSent] = useState(false);
  const { formProps, pending, error } = useAuthForm(
    (data) =>
      authClient.requestPasswordReset({
        email: String(data.get("email")),
        redirectTo: "/reset-password",
      }),
    () => setSent(true),
  );

  if (sent) {
    return (
      <p role="status" className="text-sm">
        If that email has an account, a reset link is on its way. It works for 1
        hour.
      </p>
    );
  }
  return (
    <form {...formProps} className="flex flex-col gap-4">
      <EmailField />
      <FormError message={error} />
      <SubmitButton
        pending={pending}
        label="Send reset link"
        pendingLabel="Sending…"
      />
    </form>
  );
}
