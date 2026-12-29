import { sql } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import InvoicePage from "@/app/w/[slug]/invoices/[id]/page";
import { updateClient } from "@/clients/actions";
import { withWorkspace } from "@/db/with-workspace";
import { finaliseInvoice, updateDetails } from "@/invoices/actions";
import { takeInvoiceNumber } from "@/invoices/numbering";
import { listInvoices } from "@/invoices/queries";
import { updateProject } from "@/projects/actions";
import type { WorkspaceAccess } from "@/workspaces/access";
import {
  addTime,
  finalise,
  newDraft,
  newSent,
  readEverything,
  readInvoice,
  readyDraft,
  saveSettings,
  tryAddLine,
  voidIt,
} from "../helpers/invoices";
import { CLIENT, newClient, newProject, PROJECT } from "../helpers/projects";
import { everythingIn } from "../helpers/render";
import { as } from "../helpers/request";
import { addEntry, DONE, query, refused } from "../helpers/time";
import {
  accessFor,
  form,
  newPerson,
  newWorkspace,
  type Person,
} from "../helpers/workspaces";

// Only the instant is replaced. Postgres still works out the date from it.
const clock = vi.hoisted(() => ({ at: null as string | null }));
vi.mock("@/invoices/clock", async () => {
  const { sql } = await import("drizzle-orm");
  return {
    issueInstant: () =>
      clock.at ? sql`${clock.at}::timestamptz` : sql`clock_timestamp()`,
  };
});

let owner: Person;

beforeAll(async () => {
  owner = await newPerson();
});
beforeEach(() => {
  clock.at = "2026-12-28T10:00:00Z";
});

async function studio(settings = {}) {
  const slug = await newWorkspace(owner, "Studio");
  const access = await accessFor(owner, slug);
  await saveSettings(owner, slug, settings);
  return { slug, access, clientId: await newClient(owner, slug) };
}
const numbersIn = async (access: WorkspaceAccess) =>
  (
    await query<{ number: string }>(
      access,
      sql`select number from invoices where number is not null order by number`,
    )
  ).map((row) => row.number);
const upTo = (count: number, prefix = "INV/26-27/") =>
  Array.from(
    { length: count },
    (_, i) => prefix + String(i + 1).padStart(4, "0"),
  );

describe("numbers", () => {
  it("have no gaps or duplicates when 30 people finalise at once", async () => {
    const { slug, access, clientId } = await studio();
    // Several clients, so they do not simply queue for one client's lock.
    const clients = [
      clientId,
      await newClient(owner, slug),
      await newClient(owner, slug),
    ];
    const drafts: string[] = [];
    for (let i = 0; i < 30; i++) {
      drafts.push(await readyDraft(owner, slug, clients[i % 3]));
    }
    const failed = Array.from({ length: 10 }, () =>
      withWorkspace(access, async (tx) => {
        await takeInvoiceNumber(tx, access, "INV", "2026-12-28");
        await tx.execute(sql`select pg_sleep(0.01)`);
        throw new Error("failed after taking a number");
      }).catch((error: Error) => error.message),
    );
    const outcomes = await Promise.all(
      drafts.map((id, i) =>
        // Every third one sends a wrong total, so it is refused.
        i % 3 === 0
          ? as(owner.cookie, () => finaliseInvoice(slug, id, 1))
          : finalise(owner, access, id),
      ),
    );
    expect(await Promise.all(failed)).toEqual(
      Array(10).fill("failed after taking a number"),
    );
    outcomes.forEach((outcome, i) =>
      expect(outcome).toEqual(i % 3 === 0 ? refused("has changed") : DONE),
    );
    expect(await numbersIn(access)).toEqual(upTo(20));
    // The next one carries on from there.
    await newSent(owner, access, clientId);
    expect(await numbersIn(access)).toEqual(upTo(21));
  });

  it("are counted separately in each workspace", async () => {
    const [a, b] = [await studio(), await studio()];
    const drafts = [];
    for (let i = 0; i < 5; i++) {
      for (const s of [a, b]) {
        drafts.push({ s, id: await readyDraft(owner, s.slug, s.clientId) });
      }
    }
    await Promise.all(drafts.map(({ s, id }) => finalise(owner, s.access, id)));
    expect(await numbersIn(a.access)).toEqual(upTo(5));
    expect(await numbersIn(b.access)).toEqual(upTo(5));
  });

  it("are given once when the same draft is finalised twice at once", async () => {
    const { access, slug, clientId } = await studio();
    const id = await readyDraft(owner, slug, clientId);
    const outcomes = await Promise.all([
      finalise(owner, access, id),
      finalise(owner, access, id),
    ]);
    expect(outcomes).toContainEqual(DONE);
    expect(outcomes).toContainEqual(refused("has been finalised"));
    await newSent(owner, access, clientId);
    expect(await numbersIn(access)).toEqual(upTo(2));
  });

  it("restart on 1 April in the workspace's time zone", async () => {
    const { access, clientId, slug } = await studio();
    const issue = async (at: string) => {
      clock.at = at;
      const id = await newSent(owner, access, clientId);
      const { number, issue_date, due_date } = await readInvoice(access, id);
      return [number, issue_date, due_date];
    };
    // Kolkata is 5:30 ahead of UTC, so 18:30 UTC is midnight there.
    expect(await issue("2027-03-31T18:29:59Z")).toEqual([
      "INV/26-27/0001",
      "2027-03-31",
      "2027-04-15",
    ]);
    expect(await issue("2027-03-31T18:30:00Z")).toEqual([
      "INV/27-28/0001",
      "2027-04-01",
      "2027-04-16",
    ]);
    // The same instant is still 31 March in London.
    await saveSettings(owner, slug, { timeZone: "Europe/London" });
    expect((await issue("2027-03-31T18:30:00Z"))[0]).toBe("INV/26-27/0002");
  });

  it("carry on when the prefix changes", async () => {
    const { access, slug, clientId } = await studio();
    await newSent(owner, access, clientId);
    await saveSettings(owner, slug, { invoicePrefix: "RAO" });
    await newSent(owner, access, clientId);
    expect(await numbersIn(access)).toEqual([
      "INV/26-27/0001",
      "RAO/26-27/0002",
    ]);
  });

  it("are refused when too long, without using one up", async () => {
    const { access, slug, clientId } = await studio({ invoicePrefix: "LONG" });
    await query(
      access,
      sql`insert into invoice_counters values (${access.workspace.id}, 'invoice', '26-27', 100000)`,
    );
    const id = await readyDraft(owner, slug, clientId);
    expect(await finalise(owner, access, id)).toEqual(refused("shorter"));
    expect(await readInvoice(access, id)).toMatchObject({ status: "draft" });
    await saveSettings(owner, slug, { invoicePrefix: "INV" });
    expect(await finalise(owner, access, id)).toEqual(DONE);
    expect(await numbersIn(access)).toEqual(["INV/26-27/100000"]);
  });
});

describe("finalising", () => {
  it("needs a line, a total, saved settings and the total on screen", async () => {
    const slug = await newWorkspace(owner, "New Studio");
    const access = await accessFor(owner, slug);
    const clientId = await newClient(owner, slug);
    const id = await newDraft(owner, slug, clientId);
    expect(await finalise(owner, access, id)).toEqual(refused("one line"));
    await tryAddLine(owner, slug, id, { unitPricePaise: "0" });
    expect(await finalise(owner, access, id)).toEqual(refused("above zero"));
    await tryAddLine(owner, slug, id);
    expect(await finalise(owner, access, id)).toEqual(refused("Settings"));
    await saveSettings(owner, slug);
    expect(
      await as(owner.cookie, () => finaliseInvoice(slug, id, 99_999)),
    ).toEqual(refused("₹1,000.00"));
    for (const total of ["100000", 1.5, null, undefined]) {
      expect(
        await as(owner.cookie, () =>
          finaliseInvoice(slug, id, total as number),
        ),
      ).toHaveProperty("result.error");
    }
    expect(await numbersIn(access)).toEqual([]);
    expect(await finalise(owner, access, id)).toEqual(DONE);
    expect(await finalise(owner, access, id)).toEqual(refused("finalised"));
  });

  it("saves copies that later changes do not touch", async () => {
    const { access, slug, clientId } = await studio();
    const projectId = await newProject(owner, slug, clientId, {
      amount: "1,500",
    });
    await addEntry(owner, access, { projectId, durationMinutes: "1h 20m" });
    const id = await newDraft(owner, slug, clientId);
    expect(await addTime(owner, access, id)).toEqual(DONE);
    expect(await finalise(owner, access, id)).toEqual(DONE);
    const before = await readEverything(access, id);
    expect(before.invoice).toMatchObject({
      status: "sent",
      number: "INV/26-27/0001",
      issue_date: "2026-12-28",
      due_date: "2027-01-12",
      subtotal_paise: "200000",
      total_paise: "236000",
      seller_snapshot: {
        legalName: "Rao Design LLP",
        address: "1 MG Road\nPune 411001",
        gstin: "27AAPFU0939F1ZV",
      },
      client_snapshot: {
        name: "Mehta Traders",
        billingEmail: "accounts@mehta.example.test",
        address: "12 Secret Street\nPune",
        gstin: "27AAPFU0939F1ZV",
      },
    });

    await saveSettings(owner, slug, {
      legalName: "New Seller Name",
      defaultTaxRateBps: "5",
      paymentTermsDays: "90",
    });
    const change = { name: "New Client Name", billingEmail: "new@x.test" };
    expect(
      await as(owner.cookie, () =>
        updateClient(slug, clientId, form({ ...CLIENT, ...change })),
      ),
    ).toEqual(DONE);
    expect(
      await as(owner.cookie, () =>
        updateProject(
          slug,
          projectId,
          form({ ...PROJECT, name: "New Project Name", amount: "9,999" }),
        ),
      ),
    ).toEqual(DONE);

    expect(await readEverything(access, id)).toEqual(before);
    const page = await as(owner.cookie, async () =>
      everythingIn(
        await InvoicePage({
          params: Promise.resolve({ slug, id }),
          searchParams: Promise.resolve({}),
        }),
      ),
    );
    if (!("result" in page)) throw new Error("The page did not open");
    expect(page.result).toContain("Mehta Traders");
    expect(page.result).toContain("Rao Design LLP");
    expect(page.result).toContain("₹2,360.00");
    expect(page.result).toContain("Nothing has been emailed");
    expect(page.result).not.toMatch(/New (Client|Seller|Project) Name/);
    const { items } = await listInvoices(access, { status: "all", page: 1 });
    expect(items[0].clientName).toBe("Mehta Traders");
  });
});

describe("the list", () => {
  it("works out overdue from today, and pages by 50", async () => {
    const { access, slug, clientId } = await studio({ paymentTermsDays: "0" });
    // Today in Kolkata, by the real clock. Due today is not overdue yet.
    clock.at = null;
    const dueToday = await newSent(owner, access, clientId);
    clock.at = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
    const late = await newSent(owner, access, clientId);
    const voided = await newSent(owner, access, clientId);
    expect(await voidIt(owner, slug, voided)).toEqual(DONE);
    const draft = await newDraft(owner, slug, clientId);
    const ids = async (
      status: Parameters<typeof listInvoices>[1]["status"],
      page = 1,
    ) => (await listInvoices(access, { status, page })).items.map((i) => i.id);

    expect(await ids("all")).toEqual([draft, voided, late, dueToday]);
    expect(await ids("draft")).toEqual([draft]);
    expect(await ids("sent")).toEqual([late, dueToday]);
    expect(await ids("overdue")).toEqual([late]);
    expect(await ids("void")).toEqual([voided]);

    await query(
      access,
      sql`insert into invoices (workspace_id, client_id, payment_terms_days, tax_label, tax_rate_bps)
          select ${access.workspace.id}, ${clientId}, 15, 'GST', 0 from generate_series(1, 50)`,
    );
    const first = await listInvoices(access, { status: "all", page: 1 });
    expect(first.items).toHaveLength(50);
    expect(first.hasMore).toBe(true);
    expect(await ids("all", 2)).toHaveLength(4);
  });
});

describe("details on a draft", () => {
  it("start from the settings and can be changed", async () => {
    const { access, slug, clientId } = await studio();
    const id = await readyDraft(owner, slug, clientId);
    expect(await readInvoice(access, id)).toMatchObject({
      tax_label: "GST",
      tax_rate_bps: 1800,
      payment_terms_days: 15,
      total_paise: "118000",
    });
    const details = {
      discountType: "percent",
      discountValue: "12.5",
      taxLabel: "IGST",
      taxRateBps: "5",
      paymentTermsDays: "30",
      notes: "Thank you\r\nPay by UPI",
    };
    const save = (changes = {}) =>
      as(owner.cookie, () =>
        updateDetails(slug, id, form({ ...details, ...changes })),
      );
    expect(await save()).toEqual(DONE);
    expect(await readInvoice(access, id)).toMatchObject({
      discount_bps: 1250,
      discount_fixed_paise: null,
      discount_paise: "12500",
      tax_paise: "4375",
      total_paise: "91875",
      notes: "Thank you\nPay by UPI",
    });
    expect(
      await save({ discountType: "fixed", discountValue: "1,000.01" }),
    ).toEqual(refused("larger than the subtotal"));
    expect(
      await save({ discountType: "fixed", discountValue: "1,000" }),
    ).toEqual(DONE);
    expect(await readInvoice(access, id)).toMatchObject({
      discount_bps: null,
      discount_fixed_paise: "100000",
      total_paise: "0",
    });
    const before = await readInvoice(access, id);
    for (const changes of [
      { discountType: "percent", discountValue: "100.01" },
      { discountType: "fixed", discountValue: "-5" },
      { discountType: "other" },
      { taxRateBps: "101" },
      { paymentTermsDays: "366" },
      { taxLabel: "" },
      { notes: "x".repeat(1001) },
    ]) {
      expect(await save(changes)).toHaveProperty("result.error");
    }
    expect(await readInvoice(access, id)).toEqual(before);
    expect(await save({ discountType: "none" })).toEqual(DONE);
    expect(await finalise(owner, access, id)).toEqual(DONE);
    expect(await save()).toEqual(refused("finalised"));
  });
});
