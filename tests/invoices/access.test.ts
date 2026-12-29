import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import WorkspaceLayout from "@/app/w/[slug]/layout";
import InvoicePage from "@/app/w/[slug]/invoices/[id]/page";
import NewInvoicePage from "@/app/w/[slug]/invoices/new/page";
import InvoicesPage from "@/app/w/[slug]/invoices/page";
import HomePage from "@/app/w/[slug]/page";
import EntryPage from "@/app/w/[slug]/time/[id]/page";
import TimePage from "@/app/w/[slug]/time/page";
import * as actions from "@/invoices/actions";
import * as invoices from "@/invoices/invoices";
import { getInvoice, listInvoices } from "@/invoices/queries";
import { addUnbilledTime, getUnbilledTime } from "@/invoices/unbilled-time";
import { assignPerson } from "@/projects/actions";
import { deleteEntry, updateEntry } from "@/time/actions";
import type { WorkspaceAccess } from "@/workspaces/access";
import {
  addTime,
  finalise,
  LINE,
  newDraft,
  readEverything,
  readInvoice,
  readLines,
  readyDraft,
  saveSettings,
  timeForm,
} from "../helpers/invoices";
import { newClient, newProject } from "../helpers/projects";
import { everythingIn } from "../helpers/render";
import { as } from "../helpers/request";
import { addEntry, DONE, entryForm, query, refused } from "../helpers/time";
import {
  accessFor,
  form,
  newMember,
  newPerson,
  newWorkspace,
  type Person,
} from "../helpers/workspaces";

const NOT_FOUND = { status: 404 };
const NO_PERMISSION = refused("do not have permission");
const DETAILS = {
  discountType: "none",
  taxLabel: "GST",
  taxRateBps: "18",
  paymentTermsDays: "15",
  notes: "",
};

let owner: Person;
let admin: Person;
let member: Person;
let outsider: Person;
let slug: string;
let access: WorkspaceAccess;
let memberAccess: WorkspaceAccess;
let clientId: string;
let entry: string;
let sent: string;
let draft: string;

beforeAll(async () => {
  [owner, outsider] = await Promise.all([newPerson(), newPerson()]);
  slug = await newWorkspace(owner);
  admin = await newMember(owner, slug, "admin");
  member = await newMember(owner, slug, "member");
  access = await accessFor(owner, slug);
  memberAccess = await accessFor(member, slug);
  await saveSettings(owner, slug);
  clientId = await newClient(owner, slug);
  const projectId = await newProject(owner, slug, clientId, {
    amount: "7,654.32",
  });
  await as(owner.cookie, () =>
    assignPerson(slug, projectId, form({ userId: memberAccess.user.id })),
  );
  entry = await addEntry(member, memberAccess, {
    projectId,
    durationMinutes: "1h",
  });
  sent = await newDraft(owner, slug, clientId);
  await addTime(owner, access, sent);
  expect(await finalise(owner, access, sent)).toEqual(DONE);
  draft = await readyDraft(owner, slug, clientId);
});

const params = <T extends object>(values: T, search = {}) => ({
  params: Promise.resolve({ slug, ...values }),
  searchParams: Promise.resolve(search),
});
const pages: Record<string, () => Promise<unknown>> = {
  list: () => InvoicesPage(params({})),
  new: () => NewInvoicePage(params({})),
  draft: () => InvoicePage(params({ id: draft })),
  sent: () => InvoicePage(params({ id: sent })),
};
/** Every action, on this workspace or through another one. */
const attempts = (workspace: string, lineId: string) =>
  ({
    createInvoice: () => actions.createInvoice(workspace, form({ clientId })),
    updateDetails: () => actions.updateDetails(workspace, draft, form(DETAILS)),
    addLine: () => actions.addLine(workspace, draft, form(LINE)),
    updateLine: () => actions.updateLine(workspace, draft, lineId, form(LINE)),
    updateLineDescription: () =>
      actions.updateLineDescription(workspace, draft, lineId, form(LINE)),
    removeLine: () => actions.removeLine(workspace, draft, lineId),
    addUnbilledTime: () =>
      actions.addUnbilledTime(
        workspace,
        draft,
        form({ upTo: "2026-12-31", project: `${clientId}:1:1` }),
      ),
    deleteDraft: () => actions.deleteDraft(workspace, draft),
    finaliseInvoice: () => actions.finaliseInvoice(workspace, draft, 118_000),
    voidInvoice: () =>
      actions.voidInvoice(workspace, sent, form({ reason: "x" })),
  }) satisfies Record<keyof typeof actions, () => Promise<unknown>>;

const everyInvoice = async () => [
  await readEverything(access, draft),
  await readEverything(access, sent),
  await query(access, sql`select count(*) from invoices`),
];

describe("invoice pages", () => {
  it("open for the owner and admin only", async () => {
    for (const [, open] of Object.entries(pages)) {
      expect(await as(owner.cookie, open)).toHaveProperty("result");
      expect(await as(admin.cookie, open)).toHaveProperty("result");
      expect(await as(member.cookie, open)).toEqual(NOT_FOUND);
      expect(await as(outsider.cookie, open)).toEqual(NOT_FOUND);
      expect(await as("", open)).toHaveProperty("redirect");
    }
  });

  it("show not found for ids that do not exist here", async () => {
    for (const id of ["abc", crypto.randomUUID()]) {
      expect(await as(owner.cookie, () => InvoicePage(params({ id })))).toEqual(
        NOT_FOUND,
      );
    }
  });

  it("show a draft as a draft, and everything a manager needs", async () => {
    const page = await as(owner.cookie, async () =>
      everythingIn(await InvoicePage(params({ id: draft }))),
    );
    if (!("result" in page)) throw new Error("The page did not open");
    for (const text of [
      "Draft",
      "gets its number when you finalise",
      "₹1,180.00",
      "Finalise invoice",
      "Nothing is emailed",
      "Running timers",
    ]) {
      expect(page.result).toContain(text);
    }
    expect(page.result).not.toContain("Tax invoice");
    expect(page.result).not.toContain("INV/");
  });
});

describe("invoice actions", () => {
  it("refuse members, outsiders and signed-out visitors", async () => {
    const [line] = await readLines(access, draft);
    const before = await everyInvoice();
    const own = await newWorkspace(outsider, "Outsider Studio");
    for (const attempt of Object.values(attempts(slug, line.id))) {
      expect(await as(member.cookie, attempt)).toEqual(NO_PERMISSION);
      expect(await as(outsider.cookie, attempt)).toEqual(NOT_FOUND);
      expect(await as("", attempt)).toHaveProperty("redirect");
    }
    // Nor by going through a workspace of their own.
    for (const attempt of Object.values(attempts(own, line.id))) {
      expect(await as(outsider.cookie, attempt)).toEqual(
        refused("could not be found"),
      );
    }
    expect(await everyInvoice()).toEqual(before);
  });

  it("work for an admin", async () => {
    const id = await readyDraft(admin, slug, clientId);
    expect(await finalise(admin, access, id)).toEqual(DONE);
  });

  it("are also refused below the actions", async () => {
    const input = { description: "x", quantityMilli: 1, unitPricePaise: 1 };
    for (const call of [
      () => listInvoices(memberAccess, { status: "all", page: 1 }),
      () => getInvoice(memberAccess, sent),
      () => getUnbilledTime(memberAccess, draft, null),
      () =>
        addUnbilledTime(memberAccess, draft, {
          upTo: "2026-12-31",
          projects: [],
        }),
      () => invoices.createInvoice(memberAccess, clientId),
      () => invoices.addLine(memberAccess, draft, input),
      () => invoices.updateLine(memberAccess, draft, draft, input),
      () => invoices.updateLineDescription(memberAccess, draft, draft, input),
      () => invoices.removeLine(memberAccess, draft, draft),
      () => invoices.deleteDraft(memberAccess, draft),
      () => invoices.finaliseInvoice(memberAccess, draft, 1),
      () => invoices.voidInvoice(memberAccess, sent, "x"),
    ]) {
      await expect((async () => call())()).rejects.toThrow("permission");
    }
  });
});

describe("a member whose time is on an invoice", () => {
  it("is told so, without the number or any amount", async () => {
    const { number } = await readInvoice(access, sent);
    const { project_id } = (
      await query<{ project_id: string }>(
        access,
        sql`select project_id from time_entries where id = ${entry}`,
      )
    )[0];
    const seen: string[] = [];
    for (const open of [
      () => EntryPage(params({ id: entry })),
      () => TimePage(params({}, { week: "2026-12-01" })),
      () => HomePage(params({})),
      () => WorkspaceLayout({ ...params({}), children: null }),
    ]) {
      const page = await as(member.cookie, async () =>
        everythingIn(await open()),
      );
      if (!("result" in page)) throw new Error("The page did not open");
      seen.push(page.result);
    }
    for (const attempt of [
      () => updateEntry(slug, entry, entryForm({ projectId: project_id })),
      () => deleteEntry(slug, entry),
    ]) {
      const outcome = await as(member.cookie, attempt);
      expect(outcome).toEqual(refused("This time is on an invoice"));
      seen.push(JSON.stringify(outcome));
    }
    const text = seen.join("\n");
    expect(text).toContain("This time is on an invoice");
    for (const secret of [
      number!,
      "INV/",
      "7,654.32",
      "765432",
      "paise",
      "₹",
      "/invoices",
      sent,
      draft,
      clientId,
    ]) {
      expect(text).not.toContain(secret);
    }
    // The same search does find them for the owner, so the search works.
    const page = await as(owner.cookie, async () =>
      everythingIn(await InvoicePage(params({ id: sent }))),
    );
    expect(page).toHaveProperty("result", expect.stringContaining(number!));
    expect(page).toHaveProperty("result", expect.stringContaining("7,654.32"));
    expect(await timeForm(access, draft)).toBeInstanceOf(FormData);
  });
});
