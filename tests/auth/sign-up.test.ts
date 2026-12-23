import { createEmailVerificationToken } from "better-auth/api";
import { describe, expect, it } from "vitest";
import {
  cookieFrom,
  createVerifiedUser,
  get,
  newEmail,
  newIp,
  PASSWORD,
  post,
  sessionUser,
  signIn,
  signUp,
  waitForEmail,
} from "../helpers/auth";

/** Everything a visitor could compare, without values that always differ. */
async function visibleParts(response: Response) {
  const body = await response.json();
  return {
    status: response.status,
    cookies: response.headers.getSetCookie(),
    headers: [...response.headers.keys()].sort(),
    body: {
      ...body,
      user: {
        ...body.user,
        id: typeof body.user.id,
        email: typeof body.user.email,
        createdAt: typeof body.user.createdAt,
        updatedAt: typeof body.user.updatedAt,
      },
    },
  };
}

describe("email verification", () => {
  it("refuses sign-in before the email is verified and allows it after", async () => {
    const email = newEmail();
    expect(cookieFrom(await signUp(email))).toBe("");

    const refused = await signIn(email);
    expect(refused.status).toBe(403);
    expect((await refused.json()).code).toBe("EMAIL_NOT_VERIFIED");
    expect(cookieFrom(refused)).toBe("");

    const { link } = await waitForEmail(
      email,
      "Confirm your email for InvoiceFlow",
    );
    await get(link);

    const allowed = await signIn(email);
    expect(allowed.status).toBe(200);
    expect((await sessionUser(cookieFrom(allowed))).email).toBe(email);
  });

  it("does not verify the email with an expired link", async () => {
    const email = newEmail();
    await signUp(email);
    const token = await createEmailVerificationToken(
      process.env.BETTER_AUTH_SECRET!,
      email,
      undefined,
      -10,
    );
    const response = await get(
      `/api/auth/verify-email?token=${token}&callbackURL=/verify-email`,
    );
    expect(response.headers.get("location")).toContain("error=TOKEN_EXPIRED");
    expect((await signIn(email)).status).toBe(403);
  });
});

describe("sign-up", () => {
  it("gives the same response for an existing email as for a new one", async () => {
    const existing = await createVerifiedUser();
    const forExisting = await visibleParts(await signUp(existing));
    const forNew = await visibleParts(await signUp(newEmail()));

    expect(forNew.status).toBe(200);
    expect(forExisting).toEqual(forNew);
    // Only the inbox owner finds out.
    await waitForEmail(existing, "You already have an InvoiceFlow account");
  });

  it("does not change the existing account", async () => {
    const email = await createVerifiedUser();
    await post("/sign-up/email", {
      name: "Someone else",
      email,
      password: "attacker-password",
    });
    expect((await signIn(email, "attacker-password")).status).toBe(401);
    expect((await signIn(email)).status).toBe(200);
  });

  it("refuses a password shorter than 10 characters", async () => {
    const response = await post("/sign-up/email", {
      name: "Test User",
      email: newEmail(),
      password: "123456789",
    });
    expect(response.status).toBe(400);
    expect((await response.json()).code).toBe("PASSWORD_TOO_SHORT");
  });

  it("refuses to redirect to another site", async () => {
    const response = await post("/sign-up/email", {
      name: "Test User",
      email: newEmail(),
      password: PASSWORD,
      callbackURL: "https://evil.example",
    });
    expect(response.status).toBe(403);
  });
});

describe("sign-in", () => {
  it("gives the same response for a wrong password and an unknown email", async () => {
    const email = await createVerifiedUser();
    const wrongPassword = await signIn(email, "wrong-password");
    const unknownEmail = await signIn(newEmail());
    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(await unknownEmail.json()).toEqual(await wrongPassword.json());
  });

  it("ends the session on sign-out", async () => {
    const email = await createVerifiedUser();
    const cookie = cookieFrom(await signIn(email));
    expect(await sessionUser(cookie)).not.toBeNull();
    expect((await post("/sign-out", {}, { cookie })).status).toBe(200);
    expect(await sessionUser(cookie)).toBeNull();
  });

  it("refuses signed-in requests sent from another site", async () => {
    const cookie = cookieFrom(await signIn(await createVerifiedUser()));
    const response = await post(
      "/sign-out",
      {},
      { cookie, origin: "https://evil.example" },
    );
    expect(response.status).toBe(403);
    expect(await sessionUser(cookie)).not.toBeNull();
  });

  it("limits repeated attempts from one address", async () => {
    const ip = newIp();
    const body = { email: newEmail(), password: PASSWORD };
    const attempt = () => post("/sign-in/email", body, { ip });
    const statuses = [];
    for (let i = 0; i < 4; i++) statuses.push((await attempt()).status);
    expect(statuses).toEqual([401, 401, 401, 429]);
  });
});
