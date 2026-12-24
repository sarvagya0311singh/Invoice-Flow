import { expect } from "vitest";
import {
  acceptInvite,
  createWorkspace,
  inviteMember,
} from "@/workspaces/actions";
import { requireWorkspace } from "@/workspaces/access";
import type { Role } from "@/workspaces/permissions";
import { createVerifiedUser, signedInCookie, waitForEmail } from "./auth";
import { as } from "./request";

export type Person = { email: string; cookie: string };

export async function newPerson(): Promise<Person> {
  const email = await createVerifiedUser();
  return { email, cookie: await signedInCookie(email) };
}

export function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

/** Creates a workspace and returns its slug. */
export async function newWorkspace(owner: Person, name = "Test Agency") {
  const outcome = await as(owner.cookie, () => createWorkspace(form({ name })));
  expect(outcome).toHaveProperty("redirect");
  return (outcome as { redirect: string }).redirect.replace("/w/", "");
}

export const invite = (by: Person, slug: string, email: string, role: string) =>
  as(by.cookie, () => inviteMember(slug, form({ email, role })));

export async function emailedInviteId(
  email: string,
  workspace = "Test Agency",
) {
  const { link } = await waitForEmail(
    email,
    `Join ${workspace} on InvoiceFlow`,
  );
  return new URL(link).pathname.replace("/invite/", "");
}

/** Invites a new person and accepts, using the same steps as a real person. */
export async function newMember(by: Person, slug: string, role: Role) {
  const person = await newPerson();
  expect(await invite(by, slug, person.email, role)).toEqual({
    result: { success: `Invite sent to ${person.email}.` },
  });
  const id = await emailedInviteId(person.email);
  expect(await as(person.cookie, () => acceptInvite(id))).toEqual({
    redirect: `/w/${slug}`,
  });
  return person;
}

/** The real access object, from the real check. */
export async function accessFor(person: Person, slug: string) {
  const outcome = await as(person.cookie, () => requireWorkspace(slug));
  if (!("result" in outcome)) throw new Error(`No access to ${slug}`);
  return outcome.result;
}
