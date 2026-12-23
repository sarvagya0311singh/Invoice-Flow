import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createVerifiedUser,
  get,
  newEmail,
  post,
  sessionUser,
  signedInCookie,
  signIn,
  waitForEmail,
} from "../helpers/auth";
import { testPool } from "../helpers/db";

const NEW_PASSWORD = "a-brand-new-password";

const requestReset = (email: string) =>
  post("/request-password-reset", { email, redirectTo: "/reset-password" });

const resetPassword = (token: string, newPassword = NEW_PASSWORD) =>
  post("/reset-password", { token, newPassword });

/** Follows the emailed link and returns the token it hands to our page. */
async function openResetLink(link: string) {
  const location = (await get(link)).headers.get("location")!;
  const url = new URL(location, process.env.BETTER_AUTH_URL);
  expect(url.pathname).toBe("/reset-password");
  return {
    token: url.searchParams.get("token"),
    error: url.searchParams.get("error"),
  };
}

async function emailedLink(email: string) {
  expect((await requestReset(email)).status).toBe(200);
  return (await waitForEmail(email, "Reset your InvoiceFlow password")).link;
}

describe("password reset", () => {
  let auth: Pool;

  beforeAll(() => {
    auth = testPool("TEST_DATABASE_AUTH_URL");
  });

  afterAll(async () => {
    await auth?.end();
  });

  it("changes the password once and ends existing sessions", async () => {
    const email = await createVerifiedUser();
    const cookie = await signedInCookie(email);
    const link = await emailedLink(email);
    const { token } = await openResetLink(link);

    expect((await resetPassword(token!)).status).toBe(200);
    expect(await sessionUser(cookie)).toBeNull();
    expect((await signIn(email)).status).toBe(401);
    expect((await signIn(email, NEW_PASSWORD)).status).toBe(200);

    const reused = await resetPassword(token!, "yet-another-password");
    expect(reused.status).toBe(400);
    expect((await reused.json()).code).toBe("INVALID_TOKEN");
    expect((await openResetLink(link)).error).toBe("INVALID_TOKEN");
    expect((await signIn(email, NEW_PASSWORD)).status).toBe(200);
  });

  it("accepts only one of several simultaneous uses", async () => {
    const email = await createVerifiedUser();
    const { token } = await openResetLink(await emailedLink(email));
    const responses = await Promise.all(
      [1, 2, 3].map((n) => resetPassword(token!, `new-password-${n}`)),
    );
    expect(responses.map((r) => r.status).sort()).toEqual([200, 400, 400]);
  });

  it("refuses an expired link", async () => {
    const email = await createVerifiedUser();
    const link = await emailedLink(email);
    const { token } = await openResetLink(link);
    const { rowCount } = await auth.query(
      `update auth.verification set expires_at = now() - interval '1 minute'
       where identifier = $1`,
      [`reset-password:${token}`],
    );
    expect(rowCount).toBe(1);

    expect((await openResetLink(link)).error).toBe("INVALID_TOKEN");
    expect((await resetPassword(token!)).status).toBe(400);
    expect((await signIn(email)).status).toBe(200);
  });

  it("gives the same response whether or not the email has an account", async () => {
    const known = await requestReset(await createVerifiedUser());
    const unknown = await requestReset(newEmail());
    expect(known.status).toBe(200);
    expect(unknown.status).toBe(200);
    expect(await unknown.json()).toEqual(await known.json());
  });
});
