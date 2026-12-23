import type { Metadata } from "next";
import { AuthCard } from "@/components/auth/auth-card";
import { TextLink } from "@/components/auth/form-parts";
import { ResendForm } from "@/components/auth/resend-form";
import { safeNextPath } from "@/lib/safe-next-path";

export const metadata: Metadata = { title: "Check your email" };

export default async function CheckEmailPage(props: PageProps<"/check-email">) {
  const next = safeNextPath((await props.searchParams).next);
  return (
    <AuthCard
      title="Check your email"
      description="We have sent you an email with a link to continue. It works for 1 hour."
    >
      <details className="text-sm">
        <summary className="cursor-pointer font-medium">
          It has not arrived
        </summary>
        <p className="py-3 text-muted-foreground">
          Check your spam folder first, or ask for a new link.
        </p>
        <ResendForm next={next} />
      </details>
      <TextLink href={`/sign-in?next=${encodeURIComponent(next)}`}>
        Back to sign in
      </TextLink>
    </AuthCard>
  );
}
