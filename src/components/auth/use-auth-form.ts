"use client";

import { useState, type SubmitEvent } from "react";
import { authErrorMessage } from "@/auth/error-message";

type Result = { error: { status: number; code?: string } | null };

/**
 * Shared submit handling: loading state, error text and network failures.
 * `submit` calls the auth client, `onSuccess` runs only if it worked.
 */
export function useAuthForm(
  submit: (data: FormData) => Promise<Result>,
  onSuccess: () => void,
) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | undefined>();

  async function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    setErrorCode(undefined);
    try {
      const result = await submit(data);
      if (!result.error) return onSuccess();
      setError(authErrorMessage(result.error));
      setErrorCode(result.error.code);
    } catch {
      setError("Could not reach the server. Check your connection.");
    } finally {
      setPending(false);
    }
  }

  // method="post" keeps the password out of the URL if the form is submitted
  // before the page's JavaScript has loaded.
  return {
    formProps: { onSubmit, method: "post" as const },
    pending,
    error,
    errorCode,
  };
}
