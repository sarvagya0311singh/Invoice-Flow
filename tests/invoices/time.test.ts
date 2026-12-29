import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { archiveClient } from "@/clients/actions";
import { withWorkspace } from "@/db/with-workspace";
import {
  addLine,
  addUnbilledTime,
  createInvoice,
  deleteDraft,
  removeLine,
  updateLine,
  updateLineDescription,
} from "@/invoices/actions";
import { getUnbilledTime } from "@/invoices/unbilled-time";
import {
  archiveProject,
  assignPerson,
  restoreProject,
  updateProject,
} from "@/projects/actions";
import { deleteEntry, stopTimer, updateEntry } from "@/time/actions";
import type { WorkspaceAccess } from "@/workspaces/access";
import { leaveWorkspace } from "@/workspaces/actions";
import {
  addTime,
  finalise,
  LINE,
  newDraft,
  readInvoice,
  readLines,
  saveSettings,
  timeForm,
  voidIt,
} from "../helpers/invoices";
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
} from "../helpers/time";
import {
  accessFor,
  form,
  newMember,
  newPerson,
  newWorkspace,
  type Person,
} from "../helpers/workspaces";

const NOTHING_ADDED = refused("nothing was added");
const ON_INVOICE = refused("on an invoice, so it cannot be changed");

let owner: Person;
let slug: string;
let access: WorkspaceAccess;

beforeAll(async () => {
  owner = await newPerson();
  slug = await newWorkspace(owner);
  access = await accessFor(owner, slug);
  await saveSettings(owner, slug, { defaultTaxRateBps: "0" });
});

const run = <T>(work: () => Promise<T>) => as(owner.cookie, work);
async function setUp(amount = "1,500") {
  const clientId = await newClient(owner, slug);
  const projectId = await newProject(owner, slug, clientId, { amount });
  return { clientId, projectId };
}
const linkCount = async (entryId: string) =>
  (
    await query<{ n: number }>(
      access,
      sql`select count(*)::int as n from invoice_time_entries
          where time_entry_id = ${entryId} and released_at is null`,
    )
  )[0].n;

describe("unbilled time", () => {
  it("is one line per project and rate, rounded once", async () => {
    const { clientId, projectId } = await setUp("100.01");
    // Three times 20 minutes is one hour. Rounding each would give 100.02.
    for (let i = 0; i < 3; i++) {
      await addEntry(owner, access, { projectId, durationMinutes: "20m" });
    }
    await run(() =>
      updateProject(slug, projectId, form({ ...PROJECT, amount: "200" })),
    );
    await addEntry(owner, access, { projectId, durationMinutes: "30m" });
    // Later rate changes do not matter: the entries keep their own rate.
    await run(() =>
      updateProject(slug, projectId, form({ ...PROJECT, amount: "999" })),
    );
    const second = await newProject(owner, slug, clientId, {
      name: "Zebra",
      amount: "60",
    });
    await addEntry(owner, access, { projectId: second, durationMinutes: "1h" });

    const id = await newDraft(owner, slug, clientId);
    expect((await getUnbilledTime(access, id, "2026-12-31")).projects).toEqual([
      {
        id: projectId,
        name: "Website",
        isArchived: false,
        minutes: 90,
        amountPaise: 20_001,
      },
      {
        id: second,
        name: "Zebra",
        isArchived: false,
        minutes: 60,
        amountPaise: 6000,
      },
    ]);
    expect(await addTime(owner, access, id, [projectId])).toEqual(DONE);
    expect(
      (await readLines(access, id)).map((line) => [
        line.description,
        line.quantity_minutes,
        line.unit_price_paise,
        line.amount_paise,
      ]),
    ).toEqual([
      ["Website", 60, "10001", "10001"],
      ["Website", 30, "20000", "10000"],
    ]);
    expect(await readInvoice(access, id)).toMatchObject({
      total_paise: "20001",
    });
    const left = await getUnbilledTime(access, id, "2026-12-31");
    expect(left.projects.map((project) => project.id)).toEqual([second]);
  });

  it("includes archived projects and people who left, and nothing else", async () => {
    const { clientId, projectId } = await setUp();
    const leaver = await newMember(owner, slug, "member");
    const leaverAccess = await accessFor(leaver, slug);
    await run(() =>
      assignPerson(slug, projectId, form({ userId: leaverAccess.user.id })),
    );
    await addEntry(leaver, leaverAccess, { projectId, durationMinutes: "1h" });
    await as(leaver.cookie, () => leaveWorkspace(slug));
    // Left out: too late, not billable, another client's, and a running timer.
    await addEntry(owner, access, { projectId, workDate: "2026-12-10" });
    await addEntry(owner, access, { projectId, billable: "" });
    const other = await setUp();
    await addEntry(owner, access, { projectId: other.projectId });
    await start(owner, slug, projectId);
    const timer = await latestEntry(access);

    const id = await newDraft(owner, slug, clientId);
    const choices = async () =>
      (await getUnbilledTime(access, id, "2026-12-09")).projects;
    expect(await choices()).toMatchObject([{ id: projectId, minutes: 60 }]);
    await run(() => stopTimer(slug, timer.id, form({})));
    await run(() => archiveProject(slug, projectId));
    expect(await choices()).toMatchObject([
      { id: projectId, minutes: 60, isArchived: true },
    ]);
    expect(await addTime(owner, access, id, [projectId], "2026-12-09")).toEqual(
      DONE,
    );

    // Another client's project is refused, even with the right figures.
    const wrong = form({
      upTo: "2026-12-31",
      project: `${other.projectId}:90:225000`,
    });
    expect(await run(() => addUnbilledTime(slug, id, wrong))).toEqual(
      refused("could not be found for this client"),
    );
  });

  it("is not added when the page was out of date or tampered with", async () => {
    const { clientId, projectId } = await setUp();
    await addEntry(owner, access, { projectId });
    const id = await newDraft(owner, slug, clientId);
    const seen = await timeForm(access, id);
    await addEntry(owner, access, { projectId });
    const send = (data: FormData) => run(() => addUnbilledTime(slug, id, data));
    expect(await send(seen)).toEqual(NOTHING_ADDED);
    expect(await send(form({ upTo: "2026-12-31" }))).toEqual(
      refused("at least one"),
    );
    for (const project of ["x", `${projectId}:1`, `${projectId}:180:-1`]) {
      expect(await send(form({ upTo: "2026-12-31", project }))).toEqual(
        refused("Something is wrong"),
      );
    }
    expect(await readLines(access, id)).toEqual([]);
  });

  it("does not break the page when it is worth more than ₹10 crore", async () => {
    const { clientId, projectId } = await setUp("10,00,00,000");
    await addEntry(owner, access, { projectId, durationMinutes: "2h" });
    const id = await newDraft(owner, slug, clientId);
    expect(await getUnbilledTime(access, id, null)).toMatchObject({
      projects: [{ amountPaise: 20_000_000_000 }],
    });
    expect(await addTime(owner, access, id)).toEqual(refused("₹10 crore"));
    expect(await readLines(access, id)).toEqual([]);
  });

  it("only allows its description to change, and removing it frees it", async () => {
    const { clientId, projectId } = await setUp();
    const entry = await addEntry(owner, access, { projectId });
    const id = await newDraft(owner, slug, clientId);
    await addTime(owner, access, id);
    const [line] = await readLines(access, id);
    expect(await run(() => updateLine(slug, id, line.id, form(LINE)))).toEqual(
      refused("only its description"),
    );
    expect(
      await run(() =>
        updateLineDescription(slug, id, line.id, form({ description: "New" })),
      ),
    ).toEqual(DONE);
    expect(await readLines(access, id)).toEqual([
      { ...line, description: "New" },
    ]);
    expect(await linkCount(entry)).toBe(1);
    expect(await run(() => removeLine(slug, id, line.id))).toEqual(DONE);
    expect(await linkCount(entry)).toBe(0);
    expect(await addTime(owner, access, id)).toEqual(DONE);
  });

  it("goes on exactly one of 10 drafts that take it at once", async () => {
    const { clientId, projectId } = await setUp();
    const entries = [];
    for (let i = 0; i < 5; i++) {
      entries.push(await addEntry(owner, access, { projectId }));
    }
    const drafts: string[] = [];
    for (let i = 0; i < 10; i++) {
      drafts.push(await newDraft(owner, slug, clientId));
    }
    // Every page showed the same time before anyone pressed the button.
    const data = await timeForm(access, drafts[0]);
    const outcomes = await Promise.all(
      drafts.map((id) => run(() => addUnbilledTime(slug, id, data))),
    );
    expect(
      outcomes.filter(
        (o) => "result" in o && "success" in (o.result as object),
      ),
    ).toHaveLength(1);
    const winner = outcomes.findIndex(
      (o) => "result" in o && "success" in (o.result as object),
    );
    for (const [i, id] of drafts.entries()) {
      if (i !== winner) expect(outcomes[i]).toEqual(NOTHING_ADDED);
      const lines = await readLines(access, id);
      expect(lines).toHaveLength(i === winner ? 1 : 0);
      expect((await readInvoice(access, id)).total_paise).toBe(
        i === winner ? "1125000" : "0",
      );
    }
    for (const entry of entries) expect(await linkCount(entry)).toBe(1);
  });

  it("is refused by the unique index even if our checks are skipped", async () => {
    const { clientId, projectId } = await setUp();
    const entry = await addEntry(owner, access, { projectId });
    const id = await newDraft(owner, slug, clientId);
    await addTime(owner, access, id);
    const [line] = await readLines(access, id);
    await expect(
      query(
        access,
        sql`insert into invoice_time_entries (workspace_id, line_id, time_entry_id)
            values (${access.workspace.id}, ${line.id}, ${entry})`,
      ),
    ).rejects.toMatchObject({
      cause: { constraint: "invoice_time_entries_billed_once" },
    });
  });
});

describe("time that is on an invoice", () => {
  const edit = (id: string, projectId: string, durationMinutes = "3h") =>
    run(() => updateEntry(slug, id, entryForm({ projectId, durationMinutes })));
  const remove = (id: string) => run(() => deleteEntry(slug, id));

  it("cannot be changed until the draft is deleted", async () => {
    const { clientId, projectId } = await setUp();
    const entry = await addEntry(owner, access, { projectId });
    const id = await newDraft(owner, slug, clientId);
    await addTime(owner, access, id);
    expect(await edit(entry, projectId)).toEqual(ON_INVOICE);
    expect(await remove(entry)).toEqual(ON_INVOICE);
    await run(() => deleteDraft(slug, id));
    expect(await edit(entry, projectId)).toEqual(DONE);
    expect(await remove(entry)).toHaveProperty("redirect");
  });

  it("is freed by voiding, and can go on a new invoice", async () => {
    const { clientId, projectId } = await setUp();
    const entry = await addEntry(owner, access, { projectId });
    const first = await newDraft(owner, slug, clientId);
    await addTime(owner, access, first);
    await finalise(owner, access, first);
    expect(await edit(entry, projectId)).toEqual(ON_INVOICE);
    expect(await remove(entry)).toEqual(ON_INVOICE);

    const sent = await readInvoice(access, first);
    const lines = await readLines(access, first);
    expect(await voidIt(owner, slug, first, "Wrong rate")).toEqual(DONE);
    expect(await readInvoice(access, first)).toMatchObject({
      status: "void",
      void_reason: "Wrong rate",
      number: sent.number,
      total_paise: sent.total_paise,
    });
    expect(await readLines(access, first)).toEqual(lines);

    // It can be changed, but the void invoice keeps its record of it.
    expect(await edit(entry, projectId, "2h")).toEqual(DONE);
    expect(await remove(entry)).toEqual(refused("changed but not deleted"));

    const second = await newDraft(owner, slug, clientId);
    expect(await addTime(owner, access, second)).toEqual(DONE);
    expect(await readLines(access, second)).toMatchObject([
      { quantity_minutes: 120 },
    ]);
    expect(await finalise(owner, access, second)).toEqual(DONE);
    expect(await linkCount(entry)).toBe(1);
    expect(await readLines(access, first)).toEqual(lines);
  });

  it("waits for an edit that has already started", async () => {
    const { clientId, projectId } = await setUp();
    const entry = await addEntry(owner, access, { projectId });
    const id = await newDraft(owner, slug, clientId);
    const data = await timeForm(access, id);
    let adding!: ReturnType<typeof run>;
    await withWorkspace(access, async (tx) => {
      await tx.execute(
        sql`update time_entries set duration_minutes = 600 where id = ${entry}`,
      );
      adding = run(() => addUnbilledTime(slug, id, data));
      await tx.execute(sql`select pg_sleep(0.3)`);
    });
    // The hours are no longer the ones on screen.
    expect(await adding).toEqual(NOTHING_ADDED);
    expect(await addTime(owner, access, id)).toEqual(DONE);
    expect(await readLines(access, id)).toMatchObject([
      { quantity_minutes: 600 },
    ]);
  });

  it("always matches its line when it is edited or deleted at the same moment", async () => {
    const { clientId, projectId } = await setUp();
    for (let round = 0; round < 12; round++) {
      const entry = await addEntry(owner, access, { projectId });
      const id = await newDraft(owner, slug, clientId);
      const data = await timeForm(access, id);
      const [added, changed] = await Promise.all([
        run(() => addUnbilledTime(slug, id, data)),
        round % 2 ? edit(entry, projectId) : remove(entry),
      ]);
      const lines = await readLines(access, id);
      if (lines.length === 1) {
        expect([added, changed]).toEqual([DONE, ON_INVOICE]);
        expect(lines[0].quantity_minutes).toBe(90);
        expect((await readEntry(access, entry)).duration_minutes).toBe(90);
      } else {
        expect(added).toEqual(NOTHING_ADDED);
        expect(changed).not.toEqual(ON_INVOICE);
        expect(await linkCount(entry)).toBe(0);
        // Leave nothing unbilled for the next round.
        if (round % 2) await remove(entry);
      }
    }
  });
});

describe("doing everything at once", () => {
  it("never deadlocks, and never bills time twice", async () => {
    const { clientId, projectId } = await setUp();
    const second = await newProject(owner, slug, clientId, { name: "Second" });
    const move = (id: string, to: string) =>
      run(() => updateEntry(slug, id, entryForm({ projectId: to })));
    for (let round = 0; round < 5; round++) {
      const entries: string[] = [];
      for (const project of [projectId, second, projectId, second]) {
        entries.push(await addEntry(owner, access, { projectId: project }));
      }
      const [toVoid, toFinalise, ...drafts] = [
        await newDraft(owner, slug, clientId),
        await newDraft(owner, slug, clientId),
        await newDraft(owner, slug, clientId),
        await newDraft(owner, slug, clientId),
      ];
      await addTime(owner, access, toVoid);
      await finalise(owner, access, toVoid);
      await run(() => addLine(slug, toFinalise, form(LINE)));
      await addEntry(owner, access, { projectId });
      await addEntry(owner, access, { projectId: second });

      const outcomes = await Promise.all([
        voidIt(owner, slug, toVoid),
        finalise(owner, access, toFinalise),
        ...drafts.map((id) => addTime(owner, access, id)),
        move(entries[0], second),
        move(entries[1], projectId),
        run(() => archiveProject(slug, second)),
        run(() => archiveClient(slug, clientId)),
        run(() => updateProject(slug, projectId, form(PROJECT))),
        run(() => createInvoice(slug, form({ clientId }))),
        run(() => restoreProject(slug, second)),
      ]);
      // A deadlock would show up as a crash instead of a clear answer.
      for (const outcome of outcomes) {
        expect(outcome).not.toHaveProperty("crash");
      }
      await run(() => restoreProject(slug, second));
      const twice = await query(
        access,
        sql`select time_entry_id from invoice_time_entries
            where released_at is null group by 1 having count(*) > 1`,
      );
      expect(twice).toEqual([]);
    }
  });
});
