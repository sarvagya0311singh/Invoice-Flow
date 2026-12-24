import { describe, expect, it } from "vitest";
import { bpsToPercent, percentToBps } from "@/lib/tax-rate";

describe("tax rates", () => {
  it.each([
    ["0", 0],
    ["18", 1800],
    ["18.5", 1850],
    ["18.05", 1805],
    // Ordinary decimal maths gets this one wrong.
    ["18.15", 1815],
    [" 5 ", 500],
    ["100", 10000],
  ])("reads %j as %i basis points", (percent, bps) => {
    expect(percentToBps(percent)).toBe(bps);
  });

  it.each(["", "-1", "100.01", "101", "18.123", "18.", ".5", "1e1", "18%"])(
    "refuses %j",
    (percent) => {
      expect(percentToBps(percent)).toBeNull();
    },
  );

  it("turns every possible rate into text and back", () => {
    for (let bps = 0; bps <= 10_000; bps++) {
      expect(percentToBps(bpsToPercent(bps))).toBe(bps);
    }
    expect([0, 5, 50, 1800, 1850].map(bpsToPercent)).toEqual([
      "0",
      "0.05",
      "0.5",
      "18",
      "18.5",
    ]);
  });
});
