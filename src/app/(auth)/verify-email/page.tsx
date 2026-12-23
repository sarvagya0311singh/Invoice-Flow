import type { Metadata } from "next";
import { AuthCard } from "@/components/auth/auth-card";
import { TextLink } from "@/components/auth/form-parts";
import { ResendForm } from "@/components/auth/resend-form";
import { safeNextPath } from "@/lib/safe-next-path";

export const metadata: Metadata = { title: "Confirm your email" };

// Better Auth checks the link first, then sends people here. It adds ?error=
// if the link was expired or invalid.
export default async function VerifyEmailPage(
  props: PageProps<"/verify-email">,
) {
  const { error, next: rawNext } = await props.searchParams;
  const next = safeNextPath(rawNext);

  if (error) {
    return (
      <AuthCard
        title="This link has expired"
        description="Confirmation links work for 1 hour. Enter your email to get a new one."
      >
        <ResendForm next={next} />
      </AuthCard>
    );
  }
  return (
    <AuthCard
      title="Email confirmed"
      description="You can now sign in to your account."
    >
      <TextLink href={`/sign-in?next=${encodeURIComponent(next)}`}>
        Sign in
      </TextLink>
    </AuthCard>
  );
}
