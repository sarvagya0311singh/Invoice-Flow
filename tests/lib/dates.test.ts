import { describe, expect, it } from "vitest";
import { addDays, mondayOf, parseDate } from "@/lib/dates";

describe("dates", () => {
  it("accepts only real dates", () => {
    for (const date of ["2026-12-24", "2028-02-29", "2000-01-01"]) {
      expect(parseDate(date)).toBe(date);
    }
    for (const value of [
      "2026-02-29",
      "2026-13-01",
      "2026-1-1",
      "24-12-2026",
      "1999-12-31",
      "2026-12-24T00:00",
      "",
      null,
      undefined,
      ["2026-12-24"],
    ]) {
      expect(parseDate(value)).toBeNull();
    }
  });

  it("starts weeks on Monday", () => {
    expect(mondayOf("2026-12-21")).toBe("2026-12-21"); // Monday
    expect(mondayOf("2026-12-27")).toBe("2026-12-21"); // Sunday
    expect(mondayOf("2027-01-01")).toBe("2026-12-28");
  });

  it("adds days across months, years and leap days", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
});
