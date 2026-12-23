import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  acceptInvite,
  cancelInvite,
  leaveWorkspace,
} from "@/workspaces/actions";
import { getInvite } from "@/workspaces/invites";
import { newEmail, sessionUser } from "../helpers/auth";
import { testPool } from "../helpers/db";
import { as } from "../helpers/request";
import {
  emailedInviteId,
  invite,
  newPerson,
  newWorkspace,
  type Person,
} from "../helpers/workspaces";

const UNUSABLE = { result: { error: "This invite can no longer be used." } };

describe("invites", () => {
  let db: Pool;
  let owner: Person;
  let slug: string;

  beforeAll(async () => {
    db = testPool("TEST_DATABASE_AUTH_URL");
    owner = await newPerson();
    slug = await newWorkspace(owner);
  });

  afterAll(async () => {
    await db?.end();
  });

  const membershipCount = async (person: Person) => {
    const { rows } = await db.query(
      `select 1 from auth.member m
       join auth."user" u on u.id = m.user_id
       join auth.organization o on o.id = m.organization_id
       where u.email = $1 and o.slug = $2`,
      [person.email, slug],
    );
    return rows.length;
  };

  async function invited() {
    const person = await newPerson();
    await invite(owner, slug, person.email, "member");
    return { person, id: await emailedInviteId(person.email) };
  }

  const state = async (person: Person, id: string) =>
    (await getInvite(id, await sessionUser(person.cookie))).state;
  const accept = (person: Person, id: string) =>
    as(person.cookie, () => acceptInvite(id));

  it("create exactly one membership when accepted three times at once", async () => {
    const { person, id } = await invited();
    const outcomes = await Promise.all([1, 2, 3].map(() => accept(person, id)));
    expect(await membershipCount(person)).toBe(1);
    // Every click ends in the workspace, not in an error.
    expect(outcomes).toEqual(Array(3).fill({ redirect: `/w/${slug}` }));
    expect(await state(person, id)).toBe("joined");
  });

  it("cannot be accepted by a different email", async () => {
    const { person, id } = await invited();
    const other = await newPerson();
    expect(await state(other, id)).toBe("wrong-account");
    expect(await accept(other, id)).toEqual(UNUSABLE);
    expect(await membershipCount(other)).toBe(0);
    expect(await state(person, id)).toBe("open");
  });

  it("send signed-out people to sign in and back", async () => {
    const { id } = await invited();
    expect(await as("", () => acceptInvite(id))).toEqual({
      redirect: `/sign-in?next=${encodeURIComponent(`/invite/${id}`)}`,
    });
  });

  it("cannot be used after being cancelled", async () => {
    const { person, id } = await invited();
    expect(await as(owner.cookie, () => cancelInvite(slug, id))).toHaveProperty(
      "result.success",
    );
    expect(await state(person, id)).toBe("cancelled");
    expect(await accept(person, id)).toEqual(UNUSABLE);
    expect(await membershipCount(person)).toBe(0);
  });

  it("cannot be used after expiring", async () => {
    const { person, id } = await invited();
    await db.query(
      `update auth.invitation set expires_at = now() - interval '1 minute' where id = $1`,
      [id],
    );
    expect(await state(person, id)).toBe("expired");
    expect(await accept(person, id)).toEqual(UNUSABLE);
    expect(await membershipCount(person)).toBe(0);
  });

  it("cannot be used again after leaving", async () => {
    const { person, id } = await invited();
    await accept(person, id);
    await as(person.cookie, () => leaveWorkspace(slug));
    expect(await state(person, id)).toBe("used");
    expect(await accept(person, id)).toEqual(UNUSABLE);
    expect(await membershipCount(person)).toBe(0);
  });

  it("handle ids that do not exist", async () => {
    expect(await state(owner, "not-an-id")).toBe("unknown");
    expect(await state(owner, crypto.randomUUID())).toBe("unknown");
    expect(await accept(owner, "not-an-id")).toHaveProperty("result.error");
  });

  it("are refused for members, open invites and bad input", async () => {
    const email = newEmail();
    const send = (to: string, role = "member") => invite(owner, slug, to, role);
    expect(await send(email)).toHaveProperty("result.success");
    expect(await send(email.toUpperCase())).toHaveProperty("result.error");
    expect(await send(owner.email)).toHaveProperty("result.error");
    expect(await send("not-an-email")).toHaveProperty("result.error");
    expect(await send(newEmail(), "superuser")).toHaveProperty("result.error");
    expect(await send(newEmail(), "member,owner")).toHaveProperty(
      "result.error",
    );
  });
});
