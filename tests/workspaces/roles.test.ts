import { beforeEach, describe, expect, it } from "vitest";
import { requireWorkspace } from "@/workspaces/access";
import {
  cancelInvite,
  changeRole,
  leaveWorkspace,
  removeMember,
} from "@/workspaces/actions";
import { listMembers, listPendingInvites } from "@/workspaces/queries";
import { newEmail } from "../helpers/auth";
import { as } from "../helpers/request";
import {
  emailedInviteId,
  form,
  invite,
  newMember,
  newPerson,
  newWorkspace,
  type Person,
} from "../helpers/workspaces";

const DENIED = {
  result: { error: "You do not have permission to do that." },
};
const LAST_OWNER = {
  result: { error: expect.stringContaining("at least one owner") },
};

let owner: Person;
let slug: string;

beforeEach(async () => {
  owner = await newPerson();
  slug = await newWorkspace(owner);
});

async function roles() {
  // Any member can read the list, so use whoever still has access.
  for (const person of [owner, ...extra]) {
    const outcome = await as(person.cookie, async () =>
      listMembers(await requireWorkspace(slug)),
    );
    if ("result" in outcome) {
      return Object.fromEntries(
        outcome.result.map((m) => [m.email, { id: m.id, role: m.role }]),
      );
    }
  }
  throw new Error("Nobody can read the member list");
}
let extra: Person[] = [];
beforeEach(() => {
  extra = [];
});

async function add(role: "owner" | "admin" | "member") {
  const person = await newMember(owner, slug, role);
  extra.push(person);
  return person;
}

const setRole = async (by: Person, target: Person, role: string) => {
  const { id } = (await roles())[target.email];
  return as(by.cookie, () => changeRole(slug, id, form({ role })));
};
const remove = async (by: Person, target: Person) => {
  const { id } = (await roles())[target.email];
  return as(by.cookie, () => removeMember(slug, id));
};
const leave = (person: Person) => as(person.cookie, () => leaveWorkspace(slug));

describe("an admin", () => {
  it("can invite and manage admins and members", async () => {
    const admin = await add("admin");
    const member = await add("member");
    expect(await invite(admin, slug, newEmail(), "admin")).toHaveProperty(
      "result.success",
    );
    expect(await setRole(admin, member, "admin")).toHaveProperty(
      "result.success",
    );
    expect(await remove(admin, member)).toHaveProperty("result.success");
  });

  it("cannot invite an owner, become one, or change or remove one", async () => {
    const admin = await add("admin");
    const member = await add("member");
    expect(await invite(admin, slug, newEmail(), "owner")).toEqual(DENIED);
    expect(await setRole(admin, admin, "owner")).toEqual(DENIED);
    expect(await setRole(admin, member, "owner")).toEqual(DENIED);
    expect(await setRole(admin, owner, "member")).toEqual(DENIED);
    expect(await remove(admin, owner)).toEqual(DENIED);
    expect(await roles()).toMatchObject({
      [owner.email]: { role: "owner" },
      [admin.email]: { role: "admin" },
      [member.email]: { role: "member" },
    });
  });

  it("cannot cancel an owner's invite", async () => {
    const admin = await add("admin");
    const email = newEmail();
    await invite(owner, slug, email, "owner");
    const id = await emailedInviteId(email);
    expect(await as(admin.cookie, () => cancelInvite(slug, id))).toHaveProperty(
      "result.error",
    );
    expect(await as(owner.cookie, () => cancelInvite(slug, id))).toHaveProperty(
      "result.success",
    );
  });
});

describe("a member", () => {
  it("cannot invite, see invites or manage anyone", async () => {
    const member = await add("member");
    expect(await invite(member, slug, newEmail(), "member")).toEqual(DENIED);
    expect(await setRole(member, member, "admin")).toEqual(DENIED);
    expect(await remove(member, owner)).toEqual(DENIED);
    const list = await as(member.cookie, async () =>
      listPendingInvites(await requireWorkspace(slug)),
    );
    expect(list).toHaveProperty("crash.message", DENIED.result.error);
  });

  it("can leave", async () => {
    const member = await add("member");
    expect(await leave(member)).toEqual({ redirect: "/workspaces" });
    expect(await roles()).not.toHaveProperty([member.email]);
  });
});

describe("the last owner", () => {
  it("cannot leave, be removed or be demoted", async () => {
    await add("admin");
    expect(await leave(owner)).toEqual(LAST_OWNER);
    expect(await remove(owner, owner)).toEqual(LAST_OWNER);
    expect(await setRole(owner, owner, "admin")).toEqual(LAST_OWNER);
    expect((await roles())[owner.email].role).toBe("owner");
  });

  it("can leave once there is another owner", async () => {
    const second = await add("owner");
    expect(await leave(owner)).toEqual({ redirect: "/workspaces" });
    expect(await leave(second)).toEqual(LAST_OWNER);
  });

  it("remains when two owners leave at the same moment", async () => {
    const second = await add("owner");
    const outcomes = await Promise.all([leave(owner), leave(second)]);
    expect(outcomes).toContainEqual({ redirect: "/workspaces" });
    expect(outcomes).toContainEqual(LAST_OWNER);
    expect(Object.values(await roles())).toMatchObject([{ role: "owner" }]);
  });

  it("remains when two owners demote each other at the same moment", async () => {
    const second = await add("owner");
    const current = await roles();
    const demote = (by: Person, target: Person) =>
      as(by.cookie, () =>
        changeRole(slug, current[target.email].id, form({ role: "member" })),
      );
    const outcomes = await Promise.all([
      demote(owner, second),
      demote(second, owner),
    ]);
    expect(outcomes).toContainEqual({ result: { success: "Role changed." } });
    expect(outcomes).toContainEqual(DENIED);
    const left = Object.values(await roles()).map((m) => m.role);
    expect(left.sort()).toEqual(["member", "owner"]);
  });
});
