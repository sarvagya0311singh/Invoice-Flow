import { sql } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { withWorkspace } from "@/db/with-workspace";
import { archiveProject, updateProject } from "@/projects/actions";
import { lockProjectForTime } from "@/projects/projects";
import { DEFAULT_SETTINGS } from "@/settings/schema";
import { saveSettings } from "@/settings/settings";
import { TIME_ZONES } from "@/settings/time-zones";
import { stopTimer } from "@/time/actions";
import { dayInZone } from "@/time/work-date";
import type { WorkspaceAccess } from "@/workspaces/access";
import { newClient, newProject, PROJECT } from "../helpers/projects";
import { as } from "../helpers/request";
import {
  DONE,
  latestEntry,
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

let owner: Person;
let access: WorkspaceAccess;
let slug: string;
let clientId: string;
let projectId: string;

beforeAll(async () => {
  owner = await newPerson();
  slug = await newWorkspace(owner);
  access = await accessFor(owner, slug);
  clientId = await newClient(owner, slug);
  projectId = await newProject(owner, slug, clientId);
});

beforeEach(async () => {
  await query(access, sql`delete from time_entries`);
});

const stop = (id: string, duration = "") =>
  as(owner.cookie, () => stopTimer(slug, id, form({ duration })));

/** Starts a real timer, then pretends that it started this long ago. */
async function startedAgo(ago: string) {
  expect(await start(owner, slug, projectId)).toEqual(DONE);
  const { id } = await latestEntry(access);
  await query(
    access,
    sql`update time_entries set started_at = now() - ${ago}::interval where id = ${id}`,
  );
  return id;
}

describe("starting a timer", () => {
  it("creates exactly one when started ten times at once", async () => {
    const outcomes = await Promise.all(
      Array.from({ length: 10 }, () => start(owner, slug, projectId)),
    );
    const errors = outcomes.filter((o) => "result" in o && "error" in o.result);
    expect(errors).toEqual(Array(9).fill(refused("already have a timer")));
    expect(await query(access, sql`select * from time_entries`)).toEqual([
      expect.objectContaining({
        user_id: access.user.id,
        ended_at: null,
        duration_minutes: null,
        rate_paise: null,
        billable: true,
      }),
    ]);
  });

  it("allows one in each of two workspaces", async () => {
    const other = await newWorkspace(owner, "Second Studio");
    const otherProject = await newProject(
      owner,
      other,
      await newClient(owner, other),
    );
    expect(await start(owner, slug, projectId)).toEqual(DONE);
    expect(await start(owner, other, otherProject)).toEqual(DONE);
    // A project from the other workspace is not found.
    await query(access, sql`delete from time_entries`);
    expect(await start(owner, slug, otherProject)).toEqual(
      refused("could not be found"),
    );
  });
});

describe("stopping a timer", () => {
  it.each([
    ["1 second", 1],
    ["80 seconds", 1],
    ["95 seconds", 2],
    ["10 minutes 20 seconds", 10],
    ["10 minutes 35 seconds", 11],
    ["23 hours 59 minutes 50 seconds", 1440],
  ])("after %s saves %i minutes", async (ago, minutes) => {
    const id = await startedAgo(ago);
    // A typed duration is ignored while the timer itself can be trusted.
    expect(await stop(id, "5h")).toEqual(DONE);
    const entry = await readEntry(access, id);
    expect(entry.duration_minutes).toBe(minutes);
    expect(entry.ended_at).not.toBeNull();
  });

  it("after more than 24 hours needs the real duration", async () => {
    const id = await startedAgo("24 hours 1 minute");
    expect(await stop(id)).toEqual(refused("more than 24 hours"));
    expect(await stop(id, "90")).toEqual(refused("could mean hours"));
    expect(await stop(id, "25h")).toEqual(refused("24 hours"));
    expect((await readEntry(access, id)).duration_minutes).toBeNull();
    expect(await stop(id, "7h 30m")).toEqual(DONE);
    expect((await readEntry(access, id)).duration_minutes).toBe(450);
  });

  it("twice at the same moment saves it once", async () => {
    const id = await startedAgo("30 minutes");
    const outcomes = await Promise.all([stop(id), stop(id)]);
    expect(outcomes).toContainEqual(DONE);
    expect(outcomes).toContainEqual(refused("already been stopped"));
    expect((await readEntry(access, id)).duration_minutes).toBe(30);
  });

  it("past midnight in India keeps the day it started", async () => {
    const id = await startedAgo("1 minute");
    const [{ day }] = await query<{ day: string }>(
      access,
      sql`update time_entries
          set started_at = (date_trunc('day', now() at time zone 'Asia/Kolkata') - interval '10 minutes') at time zone 'Asia/Kolkata',
              work_date = (now() at time zone 'Asia/Kolkata')::date - 1
          where id = ${id} returning work_date::text as day`,
    );
    // The duration only matters if the test runs just before midnight in India.
    expect(await stop(id, "24h")).toEqual(DONE);
    expect((await readEntry(access, id)).work_date).toBe(day);
  });
});

describe("the work date", () => {
  it.each([
    ["2026-12-24T18:29:59Z", "Asia/Kolkata", "2026-12-24"],
    ["2026-12-24T18:30:00Z", "Asia/Kolkata", "2026-12-25"],
    ["2026-12-31T18:30:00Z", "Asia/Kolkata", "2027-01-01"],
    // Before, on and after the day New York's clocks go forward.
    ["2026-03-08T04:59:59Z", "America/New_York", "2026-03-07"],
    ["2026-03-08T05:00:00Z", "America/New_York", "2026-03-08"],
    ["2026-03-09T03:59:59Z", "America/New_York", "2026-03-08"],
    ["2026-03-09T04:00:00Z", "America/New_York", "2026-03-09"],
    // Before, on and after the day they go back.
    ["2026-11-01T03:59:59Z", "America/New_York", "2026-10-31"],
    ["2026-11-01T04:00:00Z", "America/New_York", "2026-11-01"],
    ["2026-11-02T04:59:59Z", "America/New_York", "2026-11-01"],
    ["2026-11-02T05:00:00Z", "America/New_York", "2026-11-02"],
  ])("at %s in %s is %s", async (instant, zone, day) => {
    const [row] = await query<{ day: string }>(
      access,
      sql`select ${dayInZone(sql`${instant}`, zone)}::text as day`,
    );
    expect(row.day).toBe(day);
  });

  it("follows the workspace's time zone when a timer starts", async () => {
    const settings = { ...DEFAULT_SETTINGS, legalName: "x", address: "x" };
    const days: string[] = [];
    // These two are 25 hours apart, so they are never on the same day.
    for (const timeZone of ["Pacific/Kiritimati", "Pacific/Pago_Pago"]) {
      await saveSettings(access, { ...settings, timeZone });
      expect(await start(owner, slug, projectId)).toEqual(DONE);
      const { work_date, started_at } = await latestEntry(access);
      const local = new Intl.DateTimeFormat("en-CA", { timeZone });
      expect(work_date).toBe(local.format(new Date(started_at!)));
      days.push(work_date);
      await query(access, sql`delete from time_entries`);
    }
    expect(days[0] > days[1]).toBe(true);
    await saveSettings(access, settings);
  });

  it("works for every time zone we offer", async () => {
    const known = await query<{ name: string }>(
      access,
      sql`select name from pg_timezone_names`,
    );
    const names = new Set(known.map((zone) => zone.name));
    expect(TIME_ZONES.filter((zone) => !names.has(zone))).toEqual([]);
  });
});

describe("archiving a project", () => {
  it("is refused while timers run, and says how many", async () => {
    const id = await newProject(owner, slug, clientId, { name: "Busy" });
    const admin = await newMember(owner, slug, "admin");
    const archive = () => as(owner.cookie, () => archiveProject(slug, id));
    await start(owner, slug, id);
    expect(await archive()).toEqual(refused("1 timer is running"));
    await start(admin, slug, id);
    expect(await archive()).toEqual(refused("2 timers are running"));
    for (const { id: entryId } of await query(
      access,
      sql`select * from time_entries`,
    )) {
      expect(await stop(entryId)).toEqual(DONE);
    }
    expect(await archive()).toEqual(DONE);
    expect(await start(owner, slug, id)).toEqual(refused("archived"));
  });

  it("cannot overlap with starting a timer on it", async () => {
    for (let round = 0; round < 10; round++) {
      const id = await newProject(owner, slug, clientId);
      const begin = () => start(owner, slug, id);
      const archive = () => as(owner.cookie, () => archiveProject(slug, id));
      await Promise.all(
        round % 2 ? [begin(), archive()] : [archive(), begin()],
      );
      const [state] = await query<{ archived: boolean; running: number }>(
        access,
        sql`select archived_at is not null as archived,
                   (select count(*)::int from time_entries t
                    where t.project_id = p.id) as running
            from projects p where id = ${id}`,
      );
      // Exactly one of the two won.
      expect(state.running).toBe(state.archived ? 0 : 1);
      await query(access, sql`delete from time_entries`);
    }
  });

  it("waits for a start that is already in progress", async () => {
    const id = await newProject(owner, slug, clientId);
    let archiving: Promise<unknown> | undefined;
    await withWorkspace(access, async (tx) => {
      await lockProjectForTime(tx, access, id);
      archiving = as(owner.cookie, () => archiveProject(slug, id));
      const winner = await Promise.race([
        archiving,
        new Promise((resolve) => setTimeout(resolve, 300, "still waiting")),
      ]);
      expect(winner).toBe("still waiting");
      await tx.execute(
        sql`insert into time_entries (workspace_id, project_id, user_id, work_date, started_at, billable)
            values (${access.workspace.id}, ${id}, ${access.user.id}, '2026-12-01', now(), true)`,
      );
    });
    expect(await archiving).toEqual(refused("1 timer is running"));
  });
});

describe("the rate on a stopped timer", () => {
  it("is the project's rate at the moment it stops", async () => {
    const id = await startedAgo("30 minutes");
    const data = form({ ...PROJECT, amount: "2,000" });
    await as(owner.cookie, () => updateProject(slug, projectId, data));
    expect(await stop(id)).toEqual(DONE);
    expect(await readEntry(access, id)).toMatchObject({
      billable: true,
      rate_paise: "200000",
    });
  });

  it("is empty on a fixed-fee project", async () => {
    const fixed = await newProject(owner, slug, clientId, {
      billingType: "fixed",
    });
    expect(await start(owner, slug, fixed)).toEqual(DONE);
    const { id } = await latestEntry(access);
    expect(await stop(id)).toEqual(DONE);
    expect(await readEntry(access, id)).toMatchObject({
      billable: false,
      rate_paise: null,
    });
  });
});
