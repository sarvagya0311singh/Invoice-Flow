import { describe, expect, it } from "vitest";
import { DEFAULT_SIGNED_IN_PATH, safeNextPath } from "@/lib/safe-next-path";

describe("safeNextPath", () => {
  it.each(["/workspaces", "/w/acme/members?page=2#top", "/invite/123"])(
    "keeps %s",
    (path) => {
      expect(safeNextPath(path)).toBe(path);
    },
  );

  it.each([
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "/\t/evil.example",
    "/.//evil.example",
    "/x/..//evil.example",
    "javascript:alert(1)",
    "workspaces",
    "",
    undefined,
    ["/workspaces", "/other"],
  ])("replaces %j with the default", (value) => {
    expect(safeNextPath(value)).toBe(DEFAULT_SIGNED_IN_PATH);
  });
});
