// No "server-only" here: the Better Auth CLI and the tests load this file too.
// App code imports ./server instead.
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { organization } from "better-auth/plugins";
import { after } from "next/server";
import * as schema from "../db/schema/auth";
import { getEmailSender } from "../email/sender";
import {
  existingAccountEmail,
  resetPasswordEmail,
  verifyEmailEmail,
} from "../email/templates";
import { MIN_PASSWORD_LENGTH } from "../lib/password";
import { authDb } from "./db";
import { authEnv } from "./env";

export const auth = betterAuth({
  appName: "InvoiceFlow",
  baseURL: authEnv.BETTER_AUTH_URL,
  secret: authEnv.BETTER_AUTH_SECRET,
  database: drizzleAdapter(authDb, {
    provider: "pg",
    schemaName: "auth",
    schema,
    transaction: true,
  }),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    minPasswordLength: MIN_PASSWORD_LENGTH,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await getEmailSender().send(resetPasswordEmail(user, url));
    },
    // The person signing up sees the same response either way. Only the owner
    // of the inbox learns that the account already exists.
    onExistingUserSignUp: async ({ user }) => {
      await getEmailSender().send(
        existingAccountEmail(user, authEnv.BETTER_AUTH_URL),
      );
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: true,
    sendVerificationEmail: async ({ user, url }) => {
      await getEmailSender().send(verifyEmailEmail(user, url));
    },
  },
  rateLimit: {
    // On everywhere, not only in production, so development behaves the same.
    enabled: true,
    storage: "database",
  },
  advanced: {
    // Better Auth skips its redirect and origin checks when NODE_ENV is "test".
    // Setting this explicitly keeps them on, so the tests cover them.
    disableOriginCheck: false,
    database: { generateId: "uuid" },
    backgroundTasks: {
      // Reply before the email is sent. Waiting for it would make the reply
      // slower for real accounts, which reveals that they exist.
      handler: (task) => {
        try {
          after(() => task);
        } catch {
          // Not inside a Next.js request (tests, scripts): it is already running.
        }
      },
    },
  },
  plugins: [
    organization({
      requireEmailVerificationOnInvitation: true,
      disableOrganizationDeletion: true,
    }),
    nextCookies(), // must stay last
  ],
});
