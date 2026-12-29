import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { archiveClient, restoreClient } from "@/clients/actions";
import { lockClient } from "@/clients/clients";
import { clients } from "@/db/schema/clients";
import { withWorkspace } from "@/db/with-workspace";
import {
  createInvoice,
  deleteDraft,
  removeLine,
  updateDetails,
  updateLine,
} from "@/invoices/actions";
import type { WorkspaceAccess } from "@/workspaces/access";
import {
  LINE,
  newDraft,
  newSent,
  readInvoice,
  readLines,
  readyDraft,
  saveSettings,
  tryAddLine,
  voidIt,
} from "../helpers/invoices";
import { newClient } from "../helpers/projects";
import { as } from "../helpers/request";
import { DONE, MISSING, query, refused } from "../helpers/time";
import {
  accessFor,
  form,
  newPerson,
  newWorkspace,
  type Person,
} from "../helpers/workspaces";

let owner: Person;
let slug: string;
let access: WorkspaceAccess;
let clientId: string;

beforeAll(async () => {
  owner = await newPerson();
  slug = await newWorkspace(owner);
  access = await accessFor(owner, slug);
  await saveSettings(owner, slug, { defaultTaxRateBps: "0" });
  clientId = await newClient(owner, slug);
});

const run = <T>(work: () => Promise<T>) => as(owner.cookie, work);

describe("lines typed by hand", () => {
  it("can be added, edited and removed, and the total follows", async () => {
    const id = await newDraft(owner, slug, clientId);
    const total = async () => (await readInvoice(access, id)).total_paise;
    expect(
      await tryAddLine(owner, slug, id, {
        quantityMilli: "1.5",
        unitPricePaise: "1,000.50",
      }),
    ).toEqual(DONE);
    expect(await total()).toBe("150075");
    await tryAddLine(owner, slug, id, { description: "Second" });
    expect(await total()).toBe("250075");

    const [first, second] = await readLines(access, id);
    expect(second).toMatchObject({ description: "Second", position: 2 });
    expect(
      await run(() =>
        updateLine(slug, id, first.id, form({ ...LINE, quantityMilli: "2" })),
      ),
    ).toEqual(DONE);
    expect(await total()).toBe("300000");
    expect(await run(() => removeLine(slug, id, second.id))).toEqual(DONE);
    expect(await total()).toBe("200000");
  });

  it("are refused when invalid, and nothing changes", async () => {
    const id = await readyDraft(owner, slug, clientId);
    const before = await readLines(access, id);
    for (const changes of [
      { description: " " },
      { description: "x".repeat(501) },
      { quantityMilli: "0" },
      { quantityMilli: "1.2345" },
      { quantityMilli: "-1" },
      { unitPricePaise: "abc" },
      { unitPricePaise: "10,00,00,000.01" },
      { quantityMilli: "2", unitPricePaise: "10,00,00,000" },
      // Allowed as a line, but it takes the total over ₹10 crore.
      { unitPricePaise: "10,00,00,000" },
    ]) {
      expect(await tryAddLine(owner, slug, id, changes)).toHaveProperty(
        "result.error",
      );
    }
    expect(await readLines(access, id)).toEqual(before);
  });

  it("can only be changed through their own invoice", async () => {
    const [mine, other] = [
      await readyDraft(owner, slug, clientId),
      await readyDraft(owner, slug, clientId),
    ];
    const [line] = await readLines(access, other);
    expect(await run(() => removeLine(slug, mine, line.id))).toEqual(MISSING);
    expect(
      await run(() => updateLine(slug, mine, line.id, form(LINE))),
    ).toEqual(MISSING);
  });

  it("cannot be removed while a fixed discount needs them", async () => {
    const id = await readyDraft(owner, slug, clientId);
    const details = {
      discountType: "fixed",
      discountValue: "500",
      taxLabel: "GST",
      taxRateBps: "0",
      paymentTermsDays: "15",
      notes: "",
    };
    expect(await run(() => updateDetails(slug, id, form(details)))).toEqual(
      DONE,
    );
    const [line] = await readLines(access, id);
    expect(await run(() => removeLine(slug, id, line.id))).toEqual(
      refused("discount is larger"),
    );
    expect(await readLines(access, id)).toHaveLength(1);
  });

  it("keep the total right when many are added at once", async () => {
    const id = await newDraft(owner, slug, clientId);
    await Promise.all(
      Array.from({ length: 10 }, () => tryAddLine(owner, slug, id)),
    );
    expect((await readInvoice(access, id)).total_paise).toBe("1000000");
    expect((await readLines(access, id)).map((line) => line.position)).toEqual(
      Array.from({ length: 10 }, (_, i) => i + 1),
    );
  });
});

describe("a sent invoice", () => {
  it("refuses every action except voiding, which needs a reason", async () => {
    const id = await newSent(owner, access, clientId);
    const [line] = await readLines(access, id);
    expect(await tryAddLine(owner, slug, id)).toEqual(refused("finalised"));
    expect(await run(() => updateLine(slug, id, line.id, form(LINE)))).toEqual(
      refused("finalised"),
    );
    expect(await run(() => removeLine(slug, id, line.id))).toEqual(
      refused("finalised"),
    );
    expect(await run(() => deleteDraft(slug, id))).toEqual(
      refused("finalised"),
    );
    expect(await voidIt(owner, slug, id, "  ")).toEqual(refused("reason"));
    expect(await voidIt(owner, slug, id, "Wrong client")).toEqual(DONE);
    expect(await voidIt(owner, slug, id)).toEqual(refused("already void"));
    const draft = await newDraft(owner, slug, clientId);
    expect(await voidIt(owner, slug, draft)).toEqual(refused("still a draft"));
  });
});

describe("clients and drafts", () => {
  it("an archived client cannot get an invoice", async () => {
    const id = await newClient(owner, slug);
    const draft = await newDraft(owner, slug, id);
    expect(await run(() => archiveClient(slug, id))).toEqual(
      refused("draft invoices first (1)"),
    );
    expect(await run(() => deleteDraft(slug, draft))).toEqual({
      redirect: `/w/${slug}/invoices`,
    });
    expect(await run(() => archiveClient(slug, id))).toEqual(DONE);
    const create = () => run(() => createInvoice(slug, form({ clientId: id })));
    expect(await create()).toEqual(refused("archived"));
    await run(() => restoreClient(slug, id));
    expect(await create()).toHaveProperty("redirect");
  });

  it("creating a draft waits for a client that is being archived", async () => {
    const id = await newClient(owner, slug);
    let creating!: ReturnType<typeof run>;
    await withWorkspace(access, async (tx) => {
      await lockClient(tx, id);
      creating = run(() => createInvoice(slug, form({ clientId: id })));
      // Time for it to reach the lock.
      await tx.execute(sql`select pg_sleep(0.3)`);
      await tx
        .update(clients)
        .set({ archivedAt: sql`now()` })
        .where(sql`id = ${id}`);
    });
    expect(await creating).toEqual(refused("archived"));
  });

  it("archiving and creating at once never leaves a draft behind", async () => {
    for (let round = 0; round < 8; round++) {
      const id = await newClient(owner, slug);
      const [archived, created] = await Promise.all([
        run(() => archiveClient(slug, id)),
        run(() => createInvoice(slug, form({ clientId: id }))),
      ]);
      const [state] = await query<{ archived: boolean; drafts: number }>(
        access,
        sql`select archived_at is not null as archived,
                   (select count(*)::int from invoices where client_id = ${id}) as drafts
            from clients where id = ${id}`,
      );
      if (state.archived) {
        expect([archived, created]).toEqual([DONE, refused("archived")]);
        expect(state.drafts).toBe(0);
      } else {
        expect(archived).toEqual(refused("draft invoices"));
        expect(state.drafts).toBe(1);
      }
    }
  });
});
