import type { Metadata } from "next";
import { AuthCard } from "@/components/auth/auth-card";
import { TextLink } from "@/components/auth/form-parts";
import { safeNextPath } from "@/lib/safe-next-path";
import { SignUpForm } from "./sign-up-form";

export const metadata: Metadata = { title: "Sign up" };

export default async function SignUpPage(props: PageProps<"/sign-up">) {
  const next = safeNextPath((await props.searchParams).next);
  return (
    <AuthCard title="Create your account">
      <SignUpForm next={next} />
      <p className="text-sm">
        Already have an account?{" "}
        <TextLink href={`/sign-in?next=${encodeURIComponent(next)}`}>
          Sign in
        </TextLink>
      </p>
    </AuthCard>
  );
}
