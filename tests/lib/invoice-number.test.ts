import { describe, expect, it } from "vitest";
import { financialYear, formatInvoiceNumber } from "@/lib/invoice-number";

describe("financial years", () => {
  it.each([
    ["2026-04-01", "26-27"],
    ["2026-12-28", "26-27"],
    ["2027-01-01", "26-27"],
    ["2027-03-31", "26-27"],
    ["2027-04-01", "27-28"],
    ["2009-06-01", "09-10"],
    ["2099-04-01", "99-00"],
  ])("%s is in %s", (date, year) => {
    expect(financialYear(date)).toBe(year);
  });
});

describe("invoice numbers", () => {
  it.each([
    ["INV", 1, "INV/26-27/0001"],
    ["INV", 9999, "INV/26-27/9999"],
    ["INV", 10_000, "INV/26-27/10000"],
    ["A", 1, "A/26-27/0001"],
    ["ABCD", 99_999, "ABCD/26-27/99999"], // exactly 16 characters
  ])("%s and %i make %s", (prefix, value, number) => {
    expect(formatInvoiceNumber(prefix, "26-27", value)).toBe(number);
  });

  it("refuses more than 16 characters", () => {
    expect(formatInvoiceNumber("ABCD", "26-27", 100_000)).toBeNull();
  });
});
