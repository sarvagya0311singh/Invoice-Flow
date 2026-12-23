import { beforeAll, describe, expect, it } from "vitest";
import { GET as start } from "@/app/start/route";
import MembersPage from "@/app/w/[slug]/members/page";
import HomePage from "@/app/w/[slug]/page";
import { requireWorkspace } from "@/workspaces/access";
import {
  acceptInvite,
  cancelInvite,
  changeRole,
  leaveWorkspace,
  removeMember,
  switchWorkspace,
} from "@/workspaces/actions";
import { listMembers, listWorkspaces } from "@/workspaces/queries";
import { get, newEmail, post, sessionUser } from "../helpers/auth";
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

const NOT_FOUND = { status: 404 };
const pageProps = (slug: string) => ({
  params: Promise.resolve({ slug }),
  searchParams: Promise.resolve({}),
});

async function memberIds(person: Person, slug: string) {
  const outcome = await as(person.cookie, async () =>
    listMembers(await requireWorkspace(slug)),
  );
  if (!("result" in outcome)) throw new Error("Could not list members");
  return outcome.result;
}

describe("belonging to workspaces", () => {
  it("lets one person belong to two and switch between them", async () => {
    const person = await newPerson();
    const other = await newPerson();
    const own = await newWorkspace(person, "First Studio");
    const joined = await newWorkspace(other);
    expect(await invite(other, joined, person.email, "member")).toHaveProperty(
      "result.success",
    );
    const id = await emailedInviteId(person.email);
    await as(person.cookie, () => acceptInvite(id));

    const user = await sessionUser(person.cookie);
    const list = await listWorkspaces(user.id);
    expect(list.map(({ slug, role }) => ({ slug, role }))).toEqual([
      { slug: own, role: "owner" },
      { slug: joined, role: "member" },
    ]);

    for (const slug of [own, joined, own]) {
      expect(await as(person.cookie, () => switchWorkspace(slug))).toEqual({
        redirect: `/w/${slug}`,
      });
      // The active workspace decides where /start sends them.
      expect(await as(person.cookie, start)).toEqual({
        redirect: `/w/${slug}`,
      });
      const access = await as(person.cookie, () => requireWorkspace(slug));
      expect(access).toHaveProperty("result.workspace.slug", slug);
    }
  });

  it("gives two workspaces with the same name different addresses", async () => {
    const person = await newPerson();
    const first = await newWorkspace(person, "Same Name");
    const second = await newWorkspace(person, "Same Name");
    expect(second).not.toBe(first);
    expect(await newWorkspace(person, "राव स्टूडियो")).toMatch(/^workspace-/);
  });
});

describe("requireWorkspace", () => {
  let owner: Person;
  let outsider: Person;
  let slug: string;
  let ownerMemberId: string;
  let inviteId: string;

  beforeAll(async () => {
    [owner, outsider] = await Promise.all([newPerson(), newPerson()]);
    slug = await newWorkspace(owner);
    await newWorkspace(outsider, "Outsider Studio");
    ownerMemberId = (await memberIds(owner, slug))[0].id;
    const email = newEmail();
    await invite(owner, slug, email, "member");
    inviteId = await emailedInviteId(email);
  });

  it("treats a non-member and an unknown workspace the same", async () => {
    const notMine = await as(outsider.cookie, () => requireWorkspace(slug));
    const unknown = await as(outsider.cookie, () =>
      requireWorkspace("does-not-exist"),
    );
    expect(notMine).toEqual(NOT_FOUND);
    expect(unknown).toEqual(notMine);
  });

  it("sends signed-out people to sign in and back", async () => {
    expect(await as("", () => requireWorkspace(slug))).toEqual({
      redirect: `/sign-in?next=${encodeURIComponent(`/w/${slug}`)}`,
    });
  });

  it("keeps outsiders out of every page", async () => {
    for (const Page of [HomePage, MembersPage]) {
      expect(
        await as(owner.cookie, () => Page(pageProps(slug))),
      ).toHaveProperty("result");
      expect(await as(outsider.cookie, () => Page(pageProps(slug)))).toEqual(
        NOT_FOUND,
      );
    }
  });

  it("keeps outsiders out of every action", async () => {
    const before = await memberIds(owner, slug);
    const attempts = [
      () => switchWorkspace(slug),
      () => cancelInvite(slug, inviteId),
      () => changeRole(slug, ownerMemberId, form({ role: "member" })),
      () => removeMember(slug, ownerMemberId),
      () => leaveWorkspace(slug),
    ];
    for (const attempt of attempts) {
      expect(await as(outsider.cookie, attempt)).toEqual(NOT_FOUND);
    }
    expect(await invite(outsider, slug, newEmail(), "member")).toEqual(
      NOT_FOUND,
    );
    expect(await memberIds(owner, slug)).toEqual(before);
  });

  it("does not let an owner reach into another workspace through their own", async () => {
    const own = await newWorkspace(outsider, "Second Studio");
    expect(
      await as(outsider.cookie, () => removeMember(own, ownerMemberId)),
    ).toHaveProperty("result.error");
    expect(
      await as(outsider.cookie, () =>
        changeRole(own, ownerMemberId, form({ role: "member" })),
      ),
    ).toHaveProperty("result.error");
    expect(
      await as(outsider.cookie, () => cancelInvite(own, inviteId)),
    ).toHaveProperty("result.error");
    expect(await memberIds(owner, slug)).toMatchObject([{ role: "owner" }]);
  });

  it("removes access on the next request after someone is removed", async () => {
    const member = await newMember(owner, slug, "admin");
    const open = () => as(member.cookie, () => requireWorkspace(slug));
    expect(await open()).toHaveProperty("result.role", "admin");

    const row = (await memberIds(owner, slug)).find(
      (m) => m.email === member.email,
    )!;
    expect(
      await as(owner.cookie, () => removeMember(slug, row.id)),
    ).toHaveProperty("result.success");

    expect(await open()).toEqual(NOT_FOUND);
    expect(await invite(member, slug, newEmail(), "member")).toEqual(NOT_FOUND);
    // Still signed in, but /start no longer sends them there.
    expect(await as(member.cookie, start)).toEqual({
      redirect: "/workspaces/new",
    });
  });
});

describe("the organization plugin's own web addresses", () => {
  it("are closed, even for the owner", async () => {
    const owner = await newPerson();
    const slug = await newWorkspace(owner);
    const { cookie } = owner;
    const access = await as(cookie, () => requireWorkspace(slug));
    const organizationId = (access as { result: { workspace: { id: string } } })
      .result.workspace.id;

    for (const name of [
      "create",
      "update",
      "delete",
      "leave",
      "invite-member",
      "accept-invitation",
      "cancel-invitation",
      "remove-member",
      "update-member-role",
      "set-active",
    ]) {
      const response = await post(
        `/organization/${name}`,
        {
          organizationId,
          name: "x",
          slug: "x",
          data: { name: "x" },
          email: newEmail(),
          role: "owner",
          invitationId: "x",
          memberId: "x",
          memberIdOrEmail: owner.email,
        },
        { cookie },
      );
      expect(response.status, name).toBe(404);
    }
    for (const name of [
      "list",
      "list-members",
      "list-invitations",
      "get-full-organization",
    ]) {
      const response = await get(
        `/api/auth/organization/${name}?organizationId=${organizationId}`,
        { cookie },
      );
      expect(response.status, name).toBe(404);
    }
    expect(await memberIds(owner, slug)).toHaveLength(1);
  });
});
