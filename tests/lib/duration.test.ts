import { describe, expect, it } from "vitest";
import { formatDuration, MAX_MINUTES, parseDuration } from "@/lib/duration";

describe("reading durations", () => {
  it.each([
    ["1:30", 90],
    ["01:05", 65],
    ["0:01", 1],
    ["24:00", MAX_MINUTES],
    ["1h 30m", 90],
    ["1h30m", 90],
    ["1 h 5 m", 65],
    [" 1H 30M ", 90],
    ["2h", 120],
    ["24h", MAX_MINUTES],
    ["0h 45m", 45],
    ["90m", 90],
    ["1 m", 1],
    ["1440m", MAX_MINUTES],
    ["1.5h", 90],
    ["0.25h", 15],
    ["1.05h", 63],
    // Ordinary decimal maths is not exact for these.
    ["1.1h", 66],
    ["2.3h", 138],
    ["1.500h", 90],
    ["0.35h", 21],
  ])("%j is %i minutes", (text, minutes) => {
    expect(parseDuration(text)).toEqual({ minutes });
  });

  it.each(["90", "1", "1.5", "0", " 8 ", "1,5"])(
    "asks for h or m after %j",
    (text) => {
      expect(parseDuration(text)).toEqual({
        error: expect.stringContaining("could mean hours or minutes"),
      });
    },
  );

  it.each(["1.33h", "0.01h", "1.333333h"])(
    "refuses %j, which is not a whole number of minutes",
    (text) => {
      expect(parseDuration(text)).toEqual({
        error: expect.stringContaining("whole number of minutes"),
      });
    },
  );

  it.each(["0m", "0h", "0:00", "0.0h", "24:01", "24h 1m", "1441m", "9999h"])(
    "refuses %j, which is out of range",
    (text) => {
      expect(parseDuration(text)).toEqual({
        error: expect.stringContaining("1 minute to 24 hours"),
      });
    },
  );

  it.each([
    "",
    "abc",
    "-1h",
    "-30m",
    "1:60",
    "1:5",
    "1:30:00",
    "1h 60m",
    "1h 90m",
    "30m 1h",
    "1.5h 30m",
    "1.5m",
    "1,5h",
    "1..5h",
    ".5h",
    "1.h",
    "1e2m",
    "h",
    "1h 30",
    "१h",
    "9".repeat(400) + "h",
  ])("refuses %j", (text) => {
    expect(parseDuration(text)).toEqual({
      error: expect.stringContaining("Enter a time such as"),
    });
  });
});

describe("showing durations", () => {
  it.each([
    [0, "0m"],
    [45, "45m"],
    [60, "1h"],
    [90, "1h 30m"],
    [3_605, "60h 5m"],
  ])("%i minutes is %s", (minutes, text) => {
    expect(formatDuration(minutes)).toBe(text);
  });

  it("can always be read back", () => {
    for (let minutes = 1; minutes <= MAX_MINUTES; minutes++) {
      expect(parseDuration(formatDuration(minutes))).toEqual({ minutes });
    }
  });
});
