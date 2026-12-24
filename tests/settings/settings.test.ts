import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import SettingsPage from "@/app/w/[slug]/settings/page";
import { updateSettings } from "@/settings/actions";
import { DEFAULT_SETTINGS } from "@/settings/schema";
import { getSettings } from "@/settings/settings";
import { TIME_ZONES } from "@/settings/time-zones";
import { testPool } from "../helpers/db";
import { as } from "../helpers/request";
import {
  accessFor,
  form,
  newMember,
  newPerson,
  newWorkspace,
  type Person,
} from "../helpers/workspaces";

const VALID = {
  legalName: "  Rao Design LLP ",
  address: "1 MG Road\r\nPune 411001",
  gstin: "27aapfu0939f1zv",
  timeZone: "Asia/Kolkata",
  invoicePrefix: "rao1",
  defaultTaxLabel: "GST",
  defaultTaxRateBps: "18.15",
  paymentTermsDays: "30",
};
const STORED = {
  legalName: "Rao Design LLP",
  address: "1 MG Road\nPune 411001",
  gstin: "27AAPFU0939F1ZV",
  timeZone: "Asia/Kolkata",
  invoicePrefix: "RAO1",
  defaultTaxLabel: "GST",
  defaultTaxRateBps: 1815,
  paymentTermsDays: 30,
};
const SAVED = { result: { success: "Settings saved." } };

describe("workspace settings", () => {
  let owner: Person;
  let admin: Person;
  let member: Person;
  let outsider: Person;
  let slug: string;

  beforeAll(async () => {
    [owner, outsider] = await Promise.all([newPerson(), newPerson()]);
    slug = await newWorkspace(owner);
    admin = await newMember(owner, slug, "admin");
    member = await newMember(owner, slug, "member");
  });

  const save = (person: Person, changes: Record<string, string> = {}) =>
    as(person.cookie, () =>
      updateSettings(slug, form({ ...VALID, ...changes })),
    );
  const read = async () => getSettings(await accessFor(owner, slug));
  const open = (person: Person) =>
    as(person.cookie, () =>
      SettingsPage({
        params: Promise.resolve({ slug }),
        searchParams: Promise.resolve({}),
      }),
    );

  it("shows the defaults, then what the owner and admin saved", async () => {
    expect(await read()).toEqual(DEFAULT_SETTINGS);
    expect(await save(owner)).toEqual(SAVED);
    expect(await read()).toEqual(STORED);
    expect(await save(admin, { gstin: "", paymentTermsDays: "0" })).toEqual(
      SAVED,
    );
    expect(await read()).toEqual({
      ...STORED,
      gstin: null,
      paymentTermsDays: 0,
    });
  });

  it("refuses a member, an outsider and a signed-out visitor", async () => {
    await save(owner);
    const change = { legalName: "Hacked" };
    expect(await save(member, change)).toEqual({
      result: { error: "You do not have permission to do that." },
    });
    expect(await save(outsider, change)).toEqual({ status: 404 });
    expect(await save({ email: "", cookie: "" }, change)).toHaveProperty(
      "redirect",
    );
    expect(await read()).toEqual(STORED);
  });

  it("opens the page only for the owner and admin", async () => {
    expect(await open(owner)).toHaveProperty("result");
    expect(await open(admin)).toHaveProperty("result");
    expect(await open(member)).toEqual({ status: 404 });
    expect(await open(outsider)).toEqual({ status: 404 });
  });

  it.each([
    ["legalName", "   "],
    ["legalName", "x".repeat(201)],
    ["address", ""],
    ["address", "x".repeat(501)],
    ["gstin", "27AAPFU0939F1Z"],
    ["gstin", "NOT-A-GSTIN-123"],
    ["timeZone", "Asia/Atlantis"],
    ["timeZone", ""],
    ["invoicePrefix", ""],
    ["invoicePrefix", "TOOLONG"],
    ["invoicePrefix", "A-1"],
    ["defaultTaxLabel", ""],
    ["defaultTaxRateBps", "100.01"],
    ["defaultTaxRateBps", "-1"],
    ["defaultTaxRateBps", "18.123"],
    ["paymentTermsDays", "366"],
    ["paymentTermsDays", "-1"],
    ["paymentTermsDays", "1.5"],
  ])("refuses %s = %j", async (field, value) => {
    await save(owner);
    expect(await save(owner, { [field]: value })).toHaveProperty(
      "result.error",
    );
    expect(await read()).toEqual(STORED);
  });

  it("refuses a form with missing fields", async () => {
    expect(
      await as(owner.cookie, () => updateSettings(slug, form({}))),
    ).toHaveProperty("result.error");
  });

  it("offers India's current time zone name", () => {
    expect(TIME_ZONES).toContain("Asia/Kolkata");
    expect(TIME_ZONES).not.toContain("Asia/Calcutta");
  });

  describe("database limits", () => {
    let db: Pool;

    beforeAll(() => {
      db = testPool("TEST_DATABASE_MIGRATION_URL");
    });

    afterAll(async () => {
      await db?.end();
    });

    it.each([
      ["legal_name", "''"],
      ["address", "''"],
      ["gstin", "'abc'"],
      ["time_zone", "''"],
      ["invoice_prefix", "'inv'"],
      ["invoice_prefix", "'ABCDE'"],
      ["default_tax_label", "''"],
      ["default_tax_rate_bps", "10001"],
      ["default_tax_rate_bps", "-1"],
      ["payment_terms_days", "366"],
      ["payment_terms_days", "-1"],
    ])("refuse %s = %s even without the form check", async (column, value) => {
      const { workspace } = await accessFor(owner, slug);
      await expect(
        db.query(
          `update workspace_settings set ${column} = ${value}
           where workspace_id = $1`,
          [workspace.id],
        ),
      ).rejects.toThrow(`workspace_settings_${column}_check`);
    });
  });
});
