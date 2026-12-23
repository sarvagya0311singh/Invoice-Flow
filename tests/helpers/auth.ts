import { randomInt, randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { expect, vi } from "vitest";
import { GET, POST } from "@/app/api/auth/[...all]/route";

const ORIGIN = process.env.BETTER_AUTH_URL!;
export const PASSWORD = "correct-horse-battery";

export const newEmail = () => `user-${randomUUID()}@example.test`;

/** Each call looks like a new visitor, so tests do not hit each other's limits. */
export const newIp = () =>
  `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;

type Options = { cookie?: string; ip?: string; origin?: string };

function headers({ cookie, ip = newIp(), origin = ORIGIN }: Options) {
  return {
    origin,
    "content-type": "application/json",
    "x-forwarded-for": ip,
    ...(cookie && { cookie }),
  };
}

export function post(route: string, body: object, options: Options = {}) {
  return POST(
    new Request(`${ORIGIN}/api/auth${route}`, {
      method: "POST",
      headers: headers(options),
      body: JSON.stringify(body),
    }),
  );
}

export function get(url: string, options: Options = {}) {
  return GET(new Request(new URL(url, ORIGIN), { headers: headers(options) }));
}

export function cookieFrom(response: Response) {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

export async function sessionUser(cookie: string) {
  const response = await get("/api/auth/get-session", { cookie });
  expect(response.status).toBe(200);
  const session = await response.json();
  return session?.user ?? null;
}

/** Emails are sent in the background, so wait for the file to appear. */
export async function waitForEmail(to: string, subject: string) {
  const folder = process.env.EMAIL_OUTBOX_DIR!;
  return vi.waitFor(
    async () => {
      const files = await readdir(folder);
      for (const file of files.filter((name) => name.endsWith(".txt"))) {
        const text = await readFile(path.join(folder, file), "utf8");
        if (text.startsWith(`To: ${to}\nSubject: ${subject}\n`)) {
          const link = text.match(/https?:\/\/\S+/)?.[0];
          if (link) return { text, link };
        }
      }
      throw new Error(`No "${subject}" email for ${to}`);
    },
    { timeout: 5000, interval: 50 },
  );
}

export const signUp = (email: string, name = "Test User") =>
  post("/sign-up/email", {
    name,
    email,
    password: PASSWORD,
    callbackURL: "/verify-email",
  });

export const signIn = (email: string, password = PASSWORD) =>
  post("/sign-in/email", { email, password });

export async function createVerifiedUser() {
  const email = newEmail();
  expect((await signUp(email)).status).toBe(200);
  const { link } = await waitForEmail(
    email,
    "Confirm your email for InvoiceFlow",
  );
  expect((await get(link)).headers.get("location")).toBe("/verify-email");
  return email;
}

export async function signedInCookie(email: string) {
  const response = await signIn(email);
  expect(response.status).toBe(200);
  return cookieFrom(response);
}
