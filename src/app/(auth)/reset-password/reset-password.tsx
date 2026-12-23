"use client";

import { useState } from "react";
import { authClient } from "@/auth/client";
import { AuthCard } from "@/components/auth/auth-card";
import {
  FormError,
  NewPasswordField,
  SubmitButton,
  TextLink,
} from "@/components/auth/form-parts";
import { useAuthForm } from "@/components/auth/use-auth-form";

export function ResetPassword({ token }: { token: string | null }) {
  const [done, setDone] = useState(false);
  const { formProps, pending, error, errorCode } = useAuthForm(
    (data) =>
      authClient.resetPassword({
        newPassword: String(data.get("password")),
        token: token ?? "",
      }),
    () => setDone(true),
  );

  if (done) {
    return (
      <AuthCard
        title="Password changed"
        description="We have signed you out everywhere. Sign in with your new password."
      >
        <TextLink href="/sign-in">Sign in</TextLink>
      </AuthCard>
    );
  }
  if (!token || errorCode === "INVALID_TOKEN") {
    return (
      <AuthCard
        title="This link no longer works"
        description="Reset links work once, for 1 hour."
      >
        <TextLink href="/forgot-password">Get a new link</TextLink>
      </AuthCard>
    );
  }
  return (
    <AuthCard title="Choose a new password">
      <form {...formProps} className="flex flex-col gap-4">
        <NewPasswordField label="New password" />
        <FormError message={error} />
        <SubmitButton
          pending={pending}
          label="Change password"
          pendingLabel="Changing password…"
        />
      </form>
    </AuthCard>
  );
}
