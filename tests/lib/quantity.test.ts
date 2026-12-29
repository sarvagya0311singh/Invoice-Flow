import { describe, expect, it } from "vitest";
import { formatQuantity, parseQuantity } from "@/lib/quantity";

describe("quantities", () => {
  it.each([
    ["1", 1000, "1"],
    ["1.5", 1500, "1.5"],
    [" 0.001 ", 1, "0.001"],
    ["2.050", 2050, "2.05"],
    ["10", 10_000, "10"],
    // 1.005 * 1000 is 1004.9999999999999 in ordinary decimal maths.
    ["1.005", 1005, "1.005"],
    ["999999.999", 999_999_999, "999999.999"],
  ])("%j is %i thousandths", (text, milli, shown) => {
    expect(parseQuantity(text)).toBe(milli);
    expect(formatQuantity(milli)).toBe(shown);
  });

  it.each([
    "",
    "0",
    "0.000",
    "-1",
    "1.2345",
    "1.",
    ".5",
    "1,5",
    "1e3",
    "abc",
    "1000000",
  ])("refuses %j", (text) => {
    expect(parseQuantity(text)).toBeNull();
  });
});
