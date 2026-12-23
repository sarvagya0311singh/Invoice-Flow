import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/auth/session";
import { AuthCard } from "@/components/auth/auth-card";
import { TextLink } from "@/components/auth/form-parts";
import { safeNextPath } from "@/lib/safe-next-path";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage(props: PageProps<"/sign-in">) {
  const next = safeNextPath((await props.searchParams).next);
  if (await getSession()) redirect(next);
  return (
    <AuthCard title="Sign in">
      <SignInForm next={next} />
      <TextLink href="/forgot-password">Forgot your password?</TextLink>
      <p className="text-sm">
        New here?{" "}
        <TextLink href={`/sign-up?next=${encodeURIComponent(next)}`}>
          Create an account
        </TextLink>
      </p>
    </AuthCard>
  );
}
