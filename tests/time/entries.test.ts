import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { addDays } from "@/lib/dates";
import { updateProject } from "@/projects/actions";
import {
  createEntry,
  deleteEntry,
  stopTimer,
  updateEntry,
} from "@/time/actions";
import type { WorkspaceAccess } from "@/workspaces/access";
import { newClient, newProject, PROJECT } from "../helpers/projects";
import { as } from "../helpers/request";
import {
  addEntry,
  DONE,
  entryForm,
  latestEntry,
  query,
  readEntry,
  refused,
  start,
  type EntryForm,
} from "../helpers/time";
import {
  accessFor,
  form,
  newPerson,
  newWorkspace,
  type Person,
} from "../helpers/workspaces";

let owner: Person;
let access: WorkspaceAccess;
let slug: string;
let clientId: string;
let hourly: string; // 1,000 an hour
let other: string; // 3,000 an hour
let fixed: string;

beforeAll(async () => {
  owner = await newPerson();
  slug = await newWorkspace(owner);
  access = await accessFor(owner, slug);
  clientId = await newClient(owner, slug);
  hourly = await newProject(owner, slug, clientId, { amount: "1,000" });
  other = await newProject(owner, slug, clientId, { amount: "3,000" });
  fixed = await newProject(owner, slug, clientId, { billingType: "fixed" });
});

const setRate = (projectId: string, amount: string) =>
  as(owner.cookie, () =>
    updateProject(slug, projectId, form({ ...PROJECT, amount })),
  );
const edit = (id: string, values: Partial<EntryForm>) =>
  as(owner.cookie, () => updateEntry(slug, id, entryForm(values)));
const billing = async (id: string) => {
  const { billable, rate_paise } = await readEntry(access, id);
  return [billable, rate_paise === null ? null : Number(rate_paise)];
};

describe("the rate on an entry", () => {
  it("is copied when the entry is saved", async () => {
    const add = (projectId: string, billable: string) =>
      addEntry(owner, access, { projectId, billable });
    expect(await billing(await add(hourly, "on"))).toEqual([true, 100_000]);
    expect(await billing(await add(hourly, ""))).toEqual([false, null]);
    // Never billable, even if the browser says so.
    expect(await billing(await add(fixed, "on"))).toEqual([false, null]);
  });

  it("does not change when the project's rate changes", async () => {
    const projectId = await newProject(owner, slug, clientId, {
      amount: "1,000",
    });
    const id = await addEntry(owner, access, { projectId });
    expect(await setRate(projectId, "9,000")).toEqual(DONE);
    expect(await billing(id)).toEqual([true, 100_000]);

    // Nor when only the note, date or duration changes.
    for (const change of [
      { note: "Fixed the header" },
      { workDate: "2026-11-30" },
      { durationMinutes: "2h" },
    ]) {
      expect(await edit(id, { projectId, ...change })).toEqual(DONE);
      expect(await billing(id)).toEqual([true, 100_000]);
    }

    // Making it not billable and then billable again copies the new rate.
    expect(await edit(id, { projectId, billable: "" })).toEqual(DONE);
    expect(await billing(id)).toEqual([false, null]);
    expect(await edit(id, { projectId })).toEqual(DONE);
    expect(await billing(id)).toEqual([true, 900_000]);
  });

  it("follows the project when the entry moves", async () => {
    const id = await addEntry(owner, access, { projectId: hourly });
    expect(await edit(id, { projectId: other })).toEqual(DONE);
    expect(await billing(id)).toEqual([true, 300_000]);
    expect(await edit(id, { projectId: fixed })).toEqual(DONE);
    expect(await billing(id)).toEqual([false, null]);
    expect(await edit(id, { projectId: hourly })).toEqual(DONE);
    expect(await billing(id)).toEqual([true, 100_000]);
    expect(await edit(id, { projectId: other, billable: "" })).toEqual(DONE);
    expect(await billing(id)).toEqual([false, null]);
  });

  it("keeps a project with billable time hourly", async () => {
    const projectId = await newProject(owner, slug, clientId);
    const makeFixed = () =>
      as(owner.cookie, () =>
        updateProject(
          slug,
          projectId,
          form({ ...PROJECT, billingType: "fixed" }),
        ),
      );
    const id = await addEntry(owner, access, { projectId });
    expect(await makeFixed()).toEqual(refused("must stay hourly"));
    expect(await edit(id, { projectId, billable: "" })).toEqual(DONE);
    expect(await makeFixed()).toEqual(DONE);
  });
});

describe("manual entries", () => {
  it("store the date, duration and note, without timer times", async () => {
    const id = await addEntry(owner, access, {
      projectId: hourly,
      note: "  Two\r\nlines ",
    });
    expect(await readEntry(access, id)).toMatchObject({
      user_id: access.user.id,
      work_date: "2026-12-01",
      duration_minutes: 90,
      note: "Two\nlines",
      started_at: null,
      ended_at: null,
    });
  });

  it("cannot be in the future, by the workspace's calendar", async () => {
    const [{ today }] = await query<{ today: string }>(
      access,
      sql`select (now() at time zone 'Asia/Kolkata')::date::text as today`,
    );
    const add = (workDate: string) =>
      as(owner.cookie, () =>
        createEntry(slug, entryForm({ projectId: hourly, workDate })),
      );
    expect(await add(today)).toEqual(DONE);
    const { id } = await latestEntry(access);
    expect(await add(addDays(today, 1))).toEqual(refused("in the future"));
    expect(
      await edit(id, { projectId: hourly, workDate: addDays(today, 1) }),
    ).toEqual(refused("in the future"));
  });

  it.each([
    ["projectId", ""],
    ["projectId", "not-an-id"],
    ["workDate", ""],
    ["workDate", "2026-02-30"],
    ["durationMinutes", ""],
    ["durationMinutes", "90"],
    ["durationMinutes", "0m"],
    ["durationMinutes", "25h"],
    ["durationMinutes", "1.33h"],
    ["note", "x".repeat(501)],
  ])("refuse %s = %j", async (field, value) => {
    const data = entryForm({ projectId: hourly, [field]: value });
    expect(
      await as(owner.cookie, () => createEntry(slug, data)),
    ).toHaveProperty("result.error");
  });
});

describe("editing and deleting", () => {
  it("leaves the timer's own record alone", async () => {
    await start(owner, slug, hourly);
    const { id } = await latestEntry(access);
    expect(await edit(id, { projectId: hourly })).toEqual(
      refused("Stop this timer"),
    );
    expect(await as(owner.cookie, () => deleteEntry(slug, id))).toEqual(
      refused("Stop this timer"),
    );

    await as(owner.cookie, () => stopTimer(slug, id, form({})));
    const before = await readEntry(access, id);
    expect(
      await edit(id, { projectId: hourly, durationMinutes: "3h" }),
    ).toEqual(DONE);
    expect(await readEntry(access, id)).toMatchObject({
      duration_minutes: 180,
      started_at: before.started_at,
      ended_at: before.ended_at,
    });
  });

  it("removes the entry", async () => {
    const id = await addEntry(owner, access, { projectId: hourly });
    const remove = () => as(owner.cookie, () => deleteEntry(slug, id));
    expect(await remove()).toEqual({ redirect: `/w/${slug}/time` });
    expect(await readEntry(access, id)).toBeUndefined();
    expect(await remove()).toEqual(refused("could not be found"));
  });
});

describe("the database", () => {
  it.each([
    ["a finished timer without an end", "now(), null, 5, false, null"],
    ["an end without a start", "null, now(), 5, false, null"],
    ["a running timer with a rate", "now(), null, null, true, 100"],
    ["a running timer without a start", "null, null, null, false, null"],
    ["a running timer with an end", "now(), now(), null, false, null"],
    ["billable time without a rate", "null, null, 5, true, null"],
    ["unbillable time with a rate", "null, null, 5, false, 100"],
    ["no minutes", "null, null, 0, false, null"],
    ["more than a day", "null, null, 1441, false, null"],
  ])("refuses %s", async (_, values) => {
    await expect(
      query(
        access,
        sql`insert into time_entries
              (workspace_id, project_id, user_id, work_date,
               started_at, ended_at, duration_minutes, billable, rate_paise)
            values (${access.workspace.id}, ${hourly}, ${access.user.id},
                    '2026-12-01', ${sql.raw(values)})`,
      ),
    ).rejects.toMatchObject({
      cause: { constraint: "time_entries_state_check" },
    });
  });
});
