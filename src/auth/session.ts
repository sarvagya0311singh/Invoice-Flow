import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./server";

/** Reads and validates the session in the database. */
export async function getSession() {
  return auth.api.getSession({ headers: await headers() });
}

/** For signed-in pages. `path` is where to come back to after signing in. */
export async function requireSession(path: string) {
  const session = await getSession();
  if (!session) redirect(`/sign-in?next=${encodeURIComponent(path)}`);
  return session;
}
