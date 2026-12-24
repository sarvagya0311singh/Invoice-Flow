import { describe, expect, it } from "vitest";
import { formatPaise, MAX_PAISE, paiseToText, parseRupees } from "@/lib/money";

describe("reading rupees", () => {
  it.each([
    ["0", 0],
    ["1", 100],
    ["1500", 150_000],
    ["1,500.50", 150_050],
    ["1,500.5", 150_050],
    ["0.05", 5],
    ["  ₹ 1,50,000.00 ", 15_000_000],
    ["150,000", 15_000_000],
    ["1,00,00,000", 1_000_000_000],
    ["007", 700],
    // Ordinary decimal maths gets these wrong.
    ["1.15", 115],
    ["4.35", 435],
    ["10,00,00,000", MAX_PAISE],
    ["10,00,00,000.00", MAX_PAISE],
  ])("%j is %i paise", (text, paise) => {
    expect(parseRupees(text)).toBe(paise);
  });

  it.each([
    "",
    " ",
    "abc",
    "-1",
    "₹-1",
    "+1",
    "1.234",
    "1.",
    ".5",
    "1.5.0",
    "1e5",
    "1 500",
    "1,50", // could mean 1.50
    "15,00",
    ",500",
    "1,500,",
    "1,,500",
    "₹",
    "$5",
    "१५००",
    "10,00,00,000.01",
    "100000001",
    "9".repeat(400),
    "NaN",
    "Infinity",
  ])("refuses %j", (text) => {
    expect(parseRupees(text)).toBeNull();
  });
});

describe("showing rupees", () => {
  it.each([
    [0, "₹0.00"],
    [5, "₹0.05"],
    [100, "₹1.00"],
    [99_999, "₹999.99"],
    [100_000, "₹1,000.00"],
    [150_050, "₹1,500.50"],
    [15_000_000, "₹1,50,000.00"],
    [1_000_000_000, "₹1,00,00,000.00"],
    [MAX_PAISE, "₹10,00,00,000.00"],
  ])("%i paise is %s", (paise, text) => {
    expect(formatPaise(paise)).toBe(text);
  });

  it("can always be read back", () => {
    for (let paise = 0; paise <= MAX_PAISE; paise = paise * 3 + 7) {
      expect(parseRupees(paiseToText(paise))).toBe(paise);
      expect(parseRupees(formatPaise(paise))).toBe(paise);
    }
  });

  it.each([-1, 1.5, Number.NaN, 2 ** 60])("refuses %d", (paise) => {
    expect(() => formatPaise(paise)).toThrow(RangeError);
  });
});
