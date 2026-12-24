import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import WorkspaceLayout from "@/app/w/[slug]/layout";
import EntryPage from "@/app/w/[slug]/time/[id]/page";
import TimePage from "@/app/w/[slug]/time/page";
import TeamPage from "@/app/w/[slug]/time/team/page";
import {
  archiveProject,
  assignPerson,
  restoreProject,
  unassignPerson,
} from "@/projects/actions";
import { getSettings, getTimeZone } from "@/settings/settings";
import { withWorkspace } from "@/db/with-workspace";
import {
  createEntry,
  deleteEntry,
  startTimer,
  stopTimer,
  updateEntry,
} from "@/time/actions";
import { getTeamTime, type TeamFilters } from "@/time/queries";
import type { WorkspaceAccess } from "@/workspaces/access";
import { leaveWorkspace } from "@/workspaces/actions";
import { getUserNames } from "@/workspaces/queries";
import { newClient, newProject } from "../helpers/projects";
import { everythingIn } from "../helpers/render";
import { as } from "../helpers/request";
import {
  addEntry,
  DONE,
  entryForm,
  latestEntry,
  MISSING,
  query,
  readEntry,
  refused,
  start,
} from "../helpers/time";
import {
  accessFor,
  form,
  newMember,
  newPerson,
  newWorkspace,
  type Person,
} from "../helpers/workspaces";

const NOT_FOUND = { status: 404 };
const NO_FILTERS: TeamFilters = {
  userId: null,
  projectId: null,
  billable: null,
  from: null,
  to: null,
};

let owner: Person;
let admin: Person;
let member: Person;
let colleague: Person;
let outsider: Person;
let slug: string;
let ownerAccess: WorkspaceAccess;
let memberAccess: WorkspaceAccess;
let colleagueAccess: WorkspaceAccess;
let clientId: string;
let projectId: string;
let hidden: string;
let ownerEntry: string;

const assign = (person: WorkspaceAccess, project = projectId) =>
  as(owner.cookie, () =>
    assignPerson(slug, project, form({ userId: person.user.id })),
  );
const unassign = (person: WorkspaceAccess, project = projectId) =>
  as(owner.cookie, () => unassignPerson(slug, project, person.user.id));

beforeAll(async () => {
  [owner, outsider] = await Promise.all([newPerson(), newPerson()]);
  slug = await newWorkspace(owner);
  await newWorkspace(outsider, "Outsider Studio");
  admin = await newMember(owner, slug, "admin");
  member = await newMember(owner, slug, "member");
  colleague = await newMember(owner, slug, "member");
  ownerAccess = await accessFor(owner, slug);
  memberAccess = await accessFor(member, slug);
  colleagueAccess = await accessFor(colleague, slug);
  clientId = await newClient(owner, slug);
  projectId = await newProject(owner, slug, clientId, { amount: "7,654.32" });
  hidden = await newProject(owner, slug, clientId, { name: "Hidden project" });
  await assign(memberAccess);
  await assign(colleagueAccess);
  ownerEntry = await addEntry(owner, ownerAccess, {
    projectId,
    note: "Owner secret note",
  });
});

const params = <T extends object>(values: T, search = {}) => ({
  params: Promise.resolve({ slug, ...values }),
  searchParams: Promise.resolve(search),
});
const edit = (person: Person, id: string, project = projectId) =>
  as(person.cookie, () =>
    updateEntry(slug, id, entryForm({ projectId: project, note: "edited" })),
  );
const remove = (person: Person, id: string) =>
  as(person.cookie, () => deleteEntry(slug, id));
const stop = (person: Person, id: string) =>
  as(person.cookie, () => stopTimer(slug, id, form({})));
const openEntry = (person: Person, id: string) =>
  as(person.cookie, () => EntryPage(params({ id })));

describe("a member", () => {
  it("can log, edit and delete their own time", async () => {
    const id = await addEntry(member, memberAccess, { projectId });
    expect(await openEntry(member, id)).toHaveProperty("result");
    expect(await edit(member, id)).toEqual(DONE);
    expect(await remove(member, id)).toEqual({ redirect: `/w/${slug}/time` });
    expect(await start(member, slug, projectId)).toEqual(DONE);
    expect(await stop(member, (await latestEntry(memberAccess)).id)).toEqual(
      DONE,
    );
  });

  it("cannot use a project they are not on", async () => {
    const id = await addEntry(member, memberAccess, { projectId });
    expect(await start(member, slug, hidden)).toEqual(MISSING);
    expect(
      await as(member.cookie, () =>
        createEntry(slug, entryForm({ projectId: hidden })),
      ),
    ).toEqual(MISSING);
    expect(await edit(member, id, hidden)).toEqual(MISSING);
  });

  it("cannot tell someone else's entry from a missing one", async () => {
    await start(colleague, slug, projectId);
    const running = (await latestEntry(colleagueAccess)).id;
    const before = await query(ownerAccess, sql`select * from time_entries`);
    for (const id of [ownerEntry, running, crypto.randomUUID()]) {
      expect(await openEntry(member, id)).toEqual(NOT_FOUND);
      expect(await edit(member, id)).toEqual(MISSING);
      expect(await remove(member, id)).toEqual(MISSING);
      expect(await stop(member, id)).toEqual(MISSING);
    }
    expect(await query(ownerAccess, sql`select * from time_entries`)).toEqual(
      before,
    );
    await stop(colleague, running);
  });

  it("cannot open the team view or use its queries", async () => {
    expect(await as(member.cookie, () => TeamPage(params({})))).toEqual(
      NOT_FOUND,
    );
    for (const query of [
      () => getTeamTime(memberAccess, NO_FILTERS, 1),
      () => getUserNames(memberAccess, [ownerAccess.user.id]),
      () => getSettings(memberAccess),
    ]) {
      await expect(query()).rejects.toThrow("permission");
    }
    // They do get the time zone, and nothing else.
    expect(await withWorkspace(memberAccess, (tx) => getTimeZone(tx))).toBe(
      "Asia/Kolkata",
    );
  });

  it("never receives a rate or someone else's time in a page", async () => {
    const id = await addEntry(member, memberAccess, {
      projectId,
      note: "My own note",
    });
    const pagesFor = async (person: Person) => {
      const pages = await Promise.all(
        [
          () => TimePage(params({}, { week: "2026-12-01" })),
          () => EntryPage(params({ id })),
          () => WorkspaceLayout({ ...params({}), children: null }),
        ].map((page) =>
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
    // Once with the start form in the header, and once with a running timer.
    const idle = await pagesFor(member);
    await start(member, slug, projectId);
    const seen = idle + (await pagesFor(member));
    await stop(member, (await latestEntry(memberAccess)).id);

    expect(seen).toContain("My own note");
    expect(seen).toContain("Start timer");
    expect(seen).toContain("startedAt");
    for (const secret of [
      "7,654.32",
      "765432",
      "7654",
      "rate",
      "Owner secret note",
      "Hidden project",
      ownerEntry,
      hidden,
      clientId,
    ]) {
      expect(seen.toLowerCase()).not.toContain(secret.toLowerCase());
    }
    // The same search does find the owner's own things, so the search works.
    const ownerSees = await pagesFor(owner);
    expect(ownerSees).toContain("Owner secret note");
    expect(ownerSees).toContain("Hidden project");
  });

  it("keeps old time read-only after being unassigned", async () => {
    const id = await addEntry(colleague, colleagueAccess, {
      projectId,
      note: "Old work",
    });
    await start(colleague, slug, projectId);
    const running = (await latestEntry(colleagueAccess)).id;
    expect(await unassign(colleagueAccess)).toEqual(DONE);

    const week = await as(colleague.cookie, async () =>
      everythingIn(await TimePage(params({}, { week: "2026-12-01" }))),
    );
    expect(week).toHaveProperty("result", expect.stringContaining("Old work"));
    const page = await as(colleague.cookie, async () =>
      everythingIn(await EntryPage(params({ id }))),
    );
    expect(page).toHaveProperty("result", expect.stringContaining("read-only"));

    expect(await edit(colleague, id)).toEqual(refused("no longer on this"));
    expect(await remove(colleague, id)).toEqual(refused("no longer on this"));
    expect(await start(colleague, slug, projectId)).toEqual(MISSING);
    // They can still stop their own timer, and it still gets the rate.
    expect(await stop(colleague, running)).toEqual(DONE);
    expect(await readEntry(ownerAccess, running)).toMatchObject({
      billable: true,
      rate_paise: "765432",
    });
    await assign(colleagueAccess);
  });
});

describe("an owner and an admin", () => {
  it("can edit and delete anyone's time and stop anyone's timer", async () => {
    for (const person of [owner, admin]) {
      const id = await addEntry(member, memberAccess, { projectId });
      expect(await openEntry(person, id)).toHaveProperty("result");
      expect(await edit(person, id)).toEqual(DONE);
      // It still belongs to the member.
      expect(await readEntry(ownerAccess, id)).toMatchObject({
        note: "edited",
        user_id: memberAccess.user.id,
      });
      expect(await remove(person, id)).toEqual({
        redirect: `/w/${slug}/time/team`,
      });
      await start(member, slug, projectId);
      const running = (await latestEntry(memberAccess)).id;
      expect(await edit(person, running)).toEqual(refused("Stop this timer"));
      expect(await stop(person, running)).toEqual(DONE);
    }
  });

  it("cannot change time on an archived project either", async () => {
    const id = await newProject(owner, slug, clientId, { name: "Done" });
    await assign(memberAccess, id);
    const entry = await addEntry(member, memberAccess, { projectId: id });
    await as(owner.cookie, () => archiveProject(slug, id));
    for (const person of [owner, admin, member]) {
      expect(await openEntry(person, entry)).toHaveProperty("result");
      expect(await edit(person, entry)).toEqual(refused("is archived"));
      expect(await remove(person, entry)).toEqual(refused("is archived"));
    }
    await as(owner.cookie, () => restoreProject(slug, id));
    expect(await edit(member, entry, id)).toEqual(DONE);
  });
});

describe("outsiders and signed-out visitors", () => {
  it("cannot open any page or use any action", async () => {
    const entry = entryForm({ projectId });
    const before = await query(ownerAccess, sql`select * from time_entries`);
    for (const attempt of [
      () => TimePage(params({})),
      () => TeamPage(params({})),
      () => EntryPage(params({ id: ownerEntry })),
      () => startTimer(slug, form({ projectId, note: "" })),
      () => stopTimer(slug, ownerEntry, form({})),
      () => createEntry(slug, entry),
      () => updateEntry(slug, ownerEntry, entry),
      () => deleteEntry(slug, ownerEntry),
    ] as (() => Promise<unknown>)[]) {
      expect(await as(outsider.cookie, attempt)).toEqual(NOT_FOUND);
      expect(await as("", attempt)).toHaveProperty("redirect");
    }
    // Nor by going through a workspace of their own.
    const own = await newWorkspace(outsider, "Second Studio");
    for (const attempt of [
      () => startTimer(own, form({ projectId, note: "" })),
      () => createEntry(own, entry),
      () => updateEntry(own, ownerEntry, entry),
      () => deleteEntry(own, ownerEntry),
      () => stopTimer(own, ownerEntry, form({})),
    ]) {
      expect(await as(outsider.cookie, attempt)).toEqual(MISSING);
    }
    expect(await query(ownerAccess, sql`select * from time_entries`)).toEqual(
      before,
    );
  });
});

describe("the team view", () => {
  it("keeps the time and name of someone who left", async () => {
    const leaver = await newMember(owner, slug, "member");
    const { user } = await accessFor(leaver, slug);
    const leaverAccess = await accessFor(leaver, slug);
    await assign(leaverAccess);
    const id = await addEntry(leaver, leaverAccess, { projectId });
    await start(leaver, slug, projectId);
    await as(leaver.cookie, () => leaveWorkspace(slug));

    const filters = { ...NO_FILTERS, userId: user.id };
    const team = await getTeamTime(ownerAccess, filters, 1);
    expect(team.finished.items.map((entry) => entry.id)).toEqual([id]);
    expect(team.running).toHaveLength(1);
    expect(team.people.get(user.id)).toEqual({
      name: user.name,
      hasLeft: true,
    });
    expect(team.people.get(ownerAccess.user.id)?.hasLeft).toBe(false);
    // The admin has no time here, so their name was not looked up.
    const { user: adminUser } = await accessFor(admin, slug);
    expect(team.people.has(adminUser.id)).toBe(false);

    const page = await as(owner.cookie, async () =>
      everythingIn(await TeamPage(params({}))),
    );
    expect(page).toHaveProperty(
      "result",
      expect.stringContaining(`${user.name} (left)`),
    );
    // An owner can finish the timer and correct the time they left behind.
    expect(await stop(owner, team.running[0].id)).toEqual(DONE);
    expect(await edit(owner, id)).toEqual(DONE);
  });

  it("adds up all matching time, not only the current page", async () => {
    const person = await newPerson();
    const own = await newWorkspace(person, "Totals");
    const access = await accessFor(person, own);
    const client = await newClient(person, own);
    const first = await newProject(person, own, client, { name: "First" });
    const second = await newProject(person, own, client, { name: "Second" });
    // 60 entries of 10 minutes over 60 days. Every third one is not billable.
    await query(
      access,
      sql`insert into time_entries
            (workspace_id, project_id, user_id, work_date, duration_minutes, billable, rate_paise)
          select ${access.workspace.id},
                 case when n % 2 = 0 then ${first}::uuid else ${second}::uuid end,
                 ${access.user.id}, date '2026-01-01' + n, 10, n % 3 <> 0,
                 case when n % 3 <> 0 then 100 end
          from generate_series(0, 59) n`,
    );
    const team = (filters: Partial<TeamFilters>, page = 1) =>
      getTeamTime(access, { ...NO_FILTERS, ...filters }, page);

    const pageOne = await team({});
    expect(pageOne.finished.items).toHaveLength(50);
    expect(pageOne.finished.hasMore).toBe(true);
    expect(pageOne.finished.items[0].workDate).toBe("2026-03-01");
    const pageTwo = await team({}, 2);
    expect(pageTwo.finished.items).toHaveLength(10);
    expect(pageTwo.finished.hasMore).toBe(false);
    for (const { totals } of [pageOne, pageTwo]) {
      expect(totals).toEqual({ total: 600, billable: 400 });
    }

    expect((await team({ projectId: first })).totals).toEqual({
      total: 300,
      billable: 200,
    });
    expect((await team({ billable: false })).totals).toEqual({
      total: 200,
      billable: 0,
    });
    // Both ends of the range are included.
    expect(
      (await team({ from: "2026-01-02", to: "2026-01-04" })).totals,
    ).toEqual({ total: 30, billable: 20 });
    expect((await team({ userId: ownerAccess.user.id })).totals.total).toBe(0);
    // No rate, even for the owner: pages about time do not need it.
    expect(JSON.stringify([pageOne, pageTwo])).not.toMatch(/rate|paise/i);
  });
});
