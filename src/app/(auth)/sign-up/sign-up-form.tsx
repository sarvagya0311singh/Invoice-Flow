"use client";

import { useRouter } from "next/navigation";
import { authClient } from "@/auth/client";
import {
  EmailField,
  Field,
  FormError,
  NewPasswordField,
  SubmitButton,
} from "@/components/auth/form-parts";
import { useAuthForm } from "@/components/auth/use-auth-form";

export function SignUpForm({ next }: { next: string }) {
  const router = useRouter();
  const query = `?next=${encodeURIComponent(next)}`;
  const { formProps, pending, error } = useAuthForm(
    (data) =>
      authClient.signUp.email({
        name: String(data.get("name")),
        email: String(data.get("email")),
        password: String(data.get("password")),
        callbackURL: `/verify-email${query}`,
      }),
    () => router.push(`/check-email${query}`),
  );

  return (
    <form {...formProps} className="flex flex-col gap-4">
      <Field
        label="Your name"
        name="name"
        autoComplete="name"
        maxLength={100}
      />
      <EmailField />
      <NewPasswordField label="Password" />
      <FormError message={error} />
      <SubmitButton
        pending={pending}
        label="Create account"
        pendingLabel="Creating account…"
      />
    </form>
  );
}
