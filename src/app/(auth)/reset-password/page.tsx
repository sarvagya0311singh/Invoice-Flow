import type { Metadata } from "next";
import { ResetPassword } from "./reset-password";

export const metadata: Metadata = {
  title: "Choose a new password",
  // The address contains the reset token, so never pass it to other sites.
  referrer: "no-referrer",
};

// Better Auth checks the link first, then sends people here with ?token=, or
// with ?error= if the link was expired or already used.
export default async function ResetPasswordPage(
  props: PageProps<"/reset-password">,
) {
  const { token } = await props.searchParams;
  return <ResetPassword token={typeof token === "string" ? token : null} />;
}
