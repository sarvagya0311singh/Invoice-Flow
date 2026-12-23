"use client";

import { authClient } from "@/auth/client";
import {
  EmailField,
  Field,
  FormError,
  SubmitButton,
} from "@/components/auth/form-parts";
import { useAuthForm } from "@/components/auth/use-auth-form";

export function SignInForm({ next }: { next: string }) {
  const { formProps, pending, error } = useAuthForm(
    (data) =>
      authClient.signIn.email({
        email: String(data.get("email")),
        password: String(data.get("password")),
        // Only used in the new confirmation link sent to unverified accounts.
        callbackURL: `/verify-email?next=${encodeURIComponent(next)}`,
      }),
    // A full page load, so nothing rendered while signed out is reused.
    () => window.location.assign(next),
  );

  return (
    <form {...formProps} className="flex flex-col gap-4">
      <EmailField />
      <Field
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
      />
      <FormError message={error} />
      <SubmitButton
        pending={pending}
        label="Sign in"
        pendingLabel="Signing in…"
      />
    </form>
  );
}
