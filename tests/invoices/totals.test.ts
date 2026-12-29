import { describe, expect, it } from "vitest";
import {
  invoiceTotals,
  lineAmount,
  type InvoiceTerms,
  type LineQuantity,
} from "@/invoices/totals";
import { MAX_PAISE } from "@/lib/money";

const time = (minutes: number, unitPricePaise: number): LineQuantity => ({
  quantityMinutes: minutes,
  quantityMilli: null,
  unitPricePaise,
});
const units = (milli: number, unitPricePaise: number): LineQuantity => ({
  quantityMinutes: null,
  quantityMilli: milli,
  unitPricePaise,
});
const terms = (changes: Partial<InvoiceTerms> = {}): InvoiceTerms => ({
  discountBps: null,
  discountFixedPaise: null,
  taxRateBps: 0,
  ...changes,
});
const one = (paise: number) => [units(1000, paise)];

describe("a line", () => {
  it.each([
    ["80 minutes at ₹1,500 an hour", time(80, 150_000), 200_000],
    ["1 minute at ₹1 an hour (1.67 paise)", time(1, 100), 2],
    ["exactly half a paisa of time", time(30, 1), 1],
    ["just under half a paisa of time", time(29, 1), 0],
    ["1.5 units", units(1500, 100_050), 150_075],
    ["exactly half a paisa of units", units(500, 3), 2],
    ["just under half a paisa of units", units(499, 1), 0],
    ["the largest line", units(1000, MAX_PAISE), MAX_PAISE],
    // Price times minutes is far above what a JavaScript number holds exactly.
    ["a huge product", units(999_999_999, 9_999), 9_998_999_990],
    ["a free line", units(1000, 0), 0],
  ])("%s", (_, line, amount) => {
    expect(lineAmount(line)).toBe(amount);
  });

  it("is refused above ₹10 crore", () => {
    expect(() => lineAmount(units(1001, MAX_PAISE))).toThrow("₹10 crore");
    expect(() => lineAmount(units(999_999_999, MAX_PAISE))).toThrow();
    expect(() => lineAmount(time(61, MAX_PAISE))).toThrow("₹10 crore");
  });

  it("needs exactly one quantity", () => {
    const line = { unitPricePaise: 1, quantityMinutes: 1, quantityMilli: 1 };
    expect(() => lineAmount(line)).toThrow("exactly one");
    expect(() =>
      lineAmount({ ...line, quantityMinutes: null, quantityMilli: null }),
    ).toThrow("exactly one");
  });
});

describe("the totals", () => {
  it("are zero without lines", () => {
    expect(invoiceTotals([], terms({ taxRateBps: 1800 }))).toEqual({
      subtotalPaise: 0,
      discountPaise: 0,
      taxPaise: 0,
      totalPaise: 0,
    });
  });

  it("take the discount off before tax", () => {
    const lines = [time(80, 150_000), units(1500, 100_000)];
    expect(
      invoiceTotals(lines, terms({ discountBps: 1000, taxRateBps: 1800 })),
    ).toEqual({
      subtotalPaise: 350_000,
      discountPaise: 35_000,
      taxPaise: 56_700,
      totalPaise: 371_700,
    });
  });

  it("round each line, not only the sum", () => {
    // Each line is 0.5 paise and becomes 1. Rounding the sum would give 2.
    const lines = [time(30, 1), time(30, 1), time(30, 1)];
    expect(invoiceTotals(lines, terms()).subtotalPaise).toBe(3);
  });

  it.each([
    ["no discount", { discountBps: 0 }, 0],
    ["a 100% discount", { discountBps: 10_000 }, 1001],
    ["half a paisa of discount", { discountBps: 5000 }, 501],
    ["a fixed discount of everything", { discountFixedPaise: 1001 }, 1001],
    ["a fixed discount of nothing", { discountFixedPaise: 0 }, 0],
  ])("allow %s", (_, discount, discountPaise) => {
    const totals = invoiceTotals(one(1001), terms(discount));
    expect(totals.discountPaise).toBe(discountPaise);
    expect(totals.totalPaise).toBe(1001 - discountPaise);
  });

  it.each([
    [1815, 10_000, 1815],
    [1, 4999, 0],
    [1, 5000, 1], // exactly half a paisa
    [333, 10_001, 333],
    [10_000, 1001, 1001],
  ])("charge %i basis points on %i paise as %i", (taxRateBps, paise, tax) => {
    expect(invoiceTotals(one(paise), terms({ taxRateBps })).taxPaise).toBe(tax);
  });

  it("refuse a discount above the subtotal and a total above ₹10 crore", () => {
    expect(() =>
      invoiceTotals(one(1000), terms({ discountFixedPaise: 1001 })),
    ).toThrow("larger than the subtotal");
    const max = one(MAX_PAISE);
    expect(invoiceTotals(max, terms()).totalPaise).toBe(MAX_PAISE);
    expect(() => invoiceTotals(max, terms({ taxRateBps: 1 }))).toThrow(
      "₹10 crore",
    );
    expect(() => invoiceTotals([...max, ...one(1)], terms())).toThrow(
      "₹10 crore",
    );
  });

  it("match a separate calculation for 5,000 random invoices", () => {
    // A small repeatable random generator, so a failure can be reproduced.
    let seed = 20261228;
    const random = (max: number) => {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      return Math.floor((seed / 2 ** 32) * (max + 1));
    };
    // Written differently on purpose: whole part, then look at the remainder.
    const round = (top: bigint, bottom: bigint) => {
      const rest = top % bottom;
      return top / bottom + (rest + rest >= bottom ? BigInt(1) : BigInt(0));
    };
    let compared = 0;
    for (let i = 0; i < 5000; i++) {
      const lines = Array.from({ length: 1 + random(6) }, () =>
        random(1)
          ? time(1 + random(6000), random(5_000_000))
          : units(1 + random(100_000), random(5_000_000)),
      );
      const kind = random(2);
      const input = terms({
        discountBps: kind === 1 ? random(10_000) : null,
        discountFixedPaise: kind === 2 ? random(100_000) : null,
        taxRateBps: random(10_000),
      });

      let subtotal = BigInt(0);
      for (const line of lines) {
        const price = BigInt(line.unitPricePaise);
        subtotal +=
          line.quantityMinutes !== null
            ? round(price * BigInt(line.quantityMinutes), BigInt(60))
            : round(price * BigInt(line.quantityMilli!), BigInt(1000));
      }
      const discount =
        kind === 1
          ? round(subtotal * BigInt(input.discountBps!), BigInt(10_000))
          : BigInt(input.discountFixedPaise ?? 0);
      const tax = round(
        (subtotal - discount) * BigInt(input.taxRateBps),
        BigInt(10_000),
      );
      const total = subtotal - discount + tax;
      if (discount > subtotal || total > BigInt(MAX_PAISE)) {
        expect(() => invoiceTotals(lines, input)).toThrow();
        continue;
      }
      compared++;
      expect(invoiceTotals(lines, input)).toEqual({
        subtotalPaise: Number(subtotal),
        discountPaise: Number(discount),
        taxPaise: Number(tax),
        totalPaise: Number(total),
      });
    }
    expect(compared).toBeGreaterThan(3000);
  });
});
