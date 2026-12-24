import { beforeAll, describe, expect, it } from "vitest";
import ClientPage from "@/app/w/[slug]/clients/[id]/page";
import NewClientPage from "@/app/w/[slug]/clients/new/page";
import ClientsPage from "@/app/w/[slug]/clients/page";
import ProjectPage from "@/app/w/[slug]/projects/[id]/page";
import NewProjectPage from "@/app/w/[slug]/projects/new/page";
import ProjectsPage from "@/app/w/[slug]/projects/page";
import * as clientActions from "@/clients/actions";
import { getClient, listClientOptions, listClients } from "@/clients/clients";
import * as projectActions from "@/projects/actions";
import {
  getProject,
  getProjectBilling,
  listAssignedUserIds,
  listProjects,
} from "@/projects/projects";
import { acceptInvite, removeMember } from "@/workspaces/actions";
import { listMembers } from "@/workspaces/queries";
import { testPool } from "../helpers/db";
import { CLIENT, newClient, newProject, PROJECT } from "../helpers/projects";
import { everythingIn } from "../helpers/render";
import { as } from "../helpers/request";
import {
  accessFor,
  emailedInviteId,
  form,
  invite,
  newMember,
  newPerson,
  newWorkspace,
  type Person,
} from "../helpers/workspaces";

const NOT_FOUND = { status: 404 };
const DENIED = { result: { error: "You do not have permission to do that." } };
const FIRST_PAGE = { archived: false, page: 1 };

let owner: Person;
let admin: Person;
let member: Person;
let outsider: Person;
let slug: string;
let clientId: string;
let assigned: string;
let hidden: string;

const userId = async (person: Person) =>
  (await accessFor(person, slug)).user.id;
const assign = async (projectId: string, id: string, by = owner) =>
  as(by.cookie, () =>
    projectActions.assignPerson(slug, projectId, form({ userId: id })),
  );

beforeAll(async () => {
  [owner, outsider] = await Promise.all([newPerson(), newPerson()]);
  slug = await newWorkspace(owner);
  await newWorkspace(outsider, "Outsider Studio");
  admin = await newMember(owner, slug, "admin");
  member = await newMember(owner, slug, "member");
  clientId = await newClient(owner, slug);
  assigned = await newProject(owner, slug, clientId, { name: "Assigned" });
  hidden = await newProject(owner, slug, clientId, {
    name: "Hidden",
    billingType: "fixed",
    amount: "98,765.43",
  });
  expect(await assign(assigned, await userId(member))).toHaveProperty(
    "result.success",
  );
});

const params = <T extends object>(values: T) => ({
  params: Promise.resolve({ slug, ...values }),
  searchParams: Promise.resolve({}),
});
const clientPages = () => [
  () => ClientsPage(params({})),
  () => NewClientPage(params({})),
  () => ClientPage(params({ id: clientId })),
];
const projectPages = () => [
  () => ProjectsPage(params({})),
  () => ProjectPage(params({ id: assigned })),
];

/** Every action that changes something, with input that would work. */
async function allActions() {
  const person = await userId(admin);
  const client = form(CLIENT);
  const project = form({ ...PROJECT, clientId });
  return Object.entries({
    createClient: () => clientActions.createClient(slug, client),
    updateClient: () => clientActions.updateClient(slug, clientId, client),
    archiveClient: () => clientActions.archiveClient(slug, clientId),
    restoreClient: () => clientActions.restoreClient(slug, clientId),
    createProject: () => projectActions.createProject(slug, project),
    updateProject: () => projectActions.updateProject(slug, assigned, project),
    archiveProject: () => projectActions.archiveProject(slug, assigned),
    restoreProject: () => projectActions.restoreProject(slug, assigned),
    assignPerson: () =>
      projectActions.assignPerson(slug, assigned, form({ userId: person })),
    unassignPerson: () => projectActions.unassignPerson(slug, assigned, person),
  });
}

/** What an owner sees now, to prove that refused actions changed nothing. */
async function snapshot() {
  const access = await accessFor(owner, slug);
  return {
    clients: await listClients(access, FIRST_PAGE),
    client: await getClient(access, clientId),
    projects: await listProjects(access, FIRST_PAGE),
    billing: await getProjectBilling(access, assigned),
    people: await listAssignedUserIds(access, assigned),
  };
}

describe("an owner and an admin", () => {
  it("can open every page and see every project", async () => {
    for (const person of [owner, admin]) {
      for (const page of [
        ...clientPages(),
        ...projectPages(),
        () => NewProjectPage(params({})),
        () => ProjectPage(params({ id: hidden })),
      ]) {
        expect(await as(person.cookie, page)).toHaveProperty("result");
      }
      const { items } = await listProjects(
        await accessFor(person, slug),
        FIRST_PAGE,
      );
      expect(items.map((p) => p.name)).toEqual(["Assigned", "Hidden"]);
    }
  });
});

describe("a member", () => {
  it("sees only assigned projects, with only the safe fields", async () => {
    const access = await accessFor(member, slug);
    const project = {
      id: assigned,
      name: "Assigned",
      clientName: CLIENT.name,
      billingType: "hourly",
      isArchived: false,
    };
    // toEqual fails if any other field is present.
    expect(await listProjects(access, FIRST_PAGE)).toEqual({
      items: [project],
      hasMore: false,
    });
    expect(await getProject(access, assigned)).toEqual(project);
  });

  it("cannot tell an unassigned project from a missing one", async () => {
    const access = await accessFor(member, slug);
    expect(await getProject(access, hidden)).toBeUndefined();
    for (const id of [hidden, crypto.randomUUID(), "not-an-id"]) {
      expect(
        await as(member.cookie, () => ProjectPage(params({ id }))),
      ).toEqual(NOT_FOUND);
    }
  });

  it("never receives money or contact details in a page", async () => {
    const secrets = [
      "1,234.56",
      "123456",
      "98,765.43",
      "9876543",
      CLIENT.billingEmail,
      "Secret Street",
      CLIENT.gstin.toUpperCase(),
      clientId,
      hidden,
      "Hidden",
    ];
    const contents = async (person: Person) => {
      const pages = await Promise.all(
        projectPages().map((page) =>
          as(person.cookie, async () => everythingIn(await page())),
        ),
      );
      return pages
        .map((page) => {
          if (!("result" in page)) throw new Error("The page did not open");
          return page.result;
        })
        .join("\n");
    };
    const seen = await contents(member);
    expect(seen).toContain("Assigned");
    for (const secret of secrets) expect(seen).not.toContain(secret);
    // The same search does find them for the owner, so the search works.
    const ownerSees = await contents(owner);
    for (const secret of ["1,234.56", clientId, hidden, "Hidden"]) {
      expect(ownerSees).toContain(secret);
    }
  });

  it("cannot open the clients pages or the new project page", async () => {
    for (const page of [...clientPages(), () => NewProjectPage(params({}))]) {
      expect(await as(member.cookie, page)).toEqual(NOT_FOUND);
    }
  });

  it("is refused by every action and every sensitive query", async () => {
    const before = await snapshot();
    for (const [name, action] of await allActions()) {
      expect(await as(member.cookie, action), name).toEqual(DENIED);
    }
    const access = await accessFor(member, slug);
    for (const query of [
      () => listClients(access, FIRST_PAGE),
      () => listClientOptions(access),
      () => getClient(access, clientId),
      () => getProjectBilling(access, assigned),
      () => listAssignedUserIds(access, assigned),
    ]) {
      await expect((async () => query())()).rejects.toThrow("permission");
    }
    expect(await snapshot()).toEqual(before);
  });
});

describe("outsiders and signed-out visitors", () => {
  it("cannot open any page or use any action", async () => {
    const before = await snapshot();
    const everything: (() => Promise<unknown>)[] = [
      ...clientPages(),
      ...projectPages(),
      () => NewProjectPage(params({})),
      ...(await allActions()).map(([, action]) => action),
    ];
    for (const attempt of everything) {
      expect(await as(outsider.cookie, attempt)).toEqual(NOT_FOUND);
      expect(await as("", attempt)).toEqual({
        redirect: `/sign-in?next=${encodeURIComponent(`/w/${slug}`)}`,
      });
    }
    expect(await snapshot()).toEqual(before);
  });

  it("cannot use their own workspace to reach into another", async () => {
    const own = await newWorkspace(outsider, "Second Studio");
    const project = form({ ...PROJECT, clientId });
    const person = form({ userId: await userId(member) });
    const before = await snapshot();
    for (const attempt of [
      () => clientActions.updateClient(own, clientId, form(CLIENT)),
      () => clientActions.archiveClient(own, clientId),
      () => projectActions.createProject(own, project),
      () => projectActions.updateProject(own, assigned, project),
      () => projectActions.archiveProject(own, assigned),
      () => projectActions.assignPerson(own, assigned, person),
    ]) {
      expect(await as(outsider.cookie, attempt)).toEqual({
        result: { error: expect.stringContaining("could not be found") },
      });
    }
    expect(await snapshot()).toEqual(before);
  });
});

describe("assignments", () => {
  it("refuse someone who is not in the workspace", async () => {
    const { user } = await accessFor(
      outsider,
      await newWorkspace(outsider, "Third Studio"),
    );
    for (const id of [user.id, crypto.randomUUID()]) {
      expect(await assign(assigned, id)).toEqual({
        result: { error: "That person is not in this workspace." },
      });
    }
  });

  it("can be repeated and removed", async () => {
    const id = await userId(admin);
    expect(await assign(hidden, id)).toHaveProperty("result.success");
    expect(await assign(hidden, id)).toHaveProperty("result.success");
    const access = await accessFor(owner, slug);
    expect(await listAssignedUserIds(access, hidden)).toEqual(new Set([id]));
    await as(owner.cookie, () =>
      projectActions.unassignPerson(slug, hidden, id),
    );
    expect(await listAssignedUserIds(access, hidden)).toEqual(new Set());
  });

  it("disappear when someone leaves, and do not return with them", async () => {
    const person = await newMember(owner, slug, "member");
    const id = await userId(person);
    await assign(assigned, id);
    const access = await accessFor(owner, slug);
    expect(await listAssignedUserIds(access, assigned)).toContain(id);

    const row = (await listMembers(access)).find((m) => m.userId === id)!;
    await as(owner.cookie, () => removeMember(slug, row.id));
    expect(await listAssignedUserIds(access, assigned)).not.toContain(id);

    const oldInvite = await emailedInviteId(person.email);
    await invite(owner, slug, person.email, "member");
    const db = testPool("TEST_DATABASE_AUTH_URL");
    const { rows } = await db.query(
      "select id from auth.invitation where email = $1 and id <> $2",
      [person.email, oldInvite],
    );
    await db.end();
    expect(await as(person.cookie, () => acceptInvite(rows[0].id))).toEqual({
      redirect: `/w/${slug}`,
    });
    expect(
      await listProjects(await accessFor(person, slug), FIRST_PAGE),
    ).toEqual({ items: [], hasMore: false });
  });
});
