export const DEFAULT_SIGNED_IN_PATH = "/workspaces";

/**
 * Returns `next` only if it is a path inside this site, otherwise the default.
 * Stops links like /sign-in?next=https://evil.example from sending people away.
 */
export function safeNextPath(next: unknown): string {
  // Browsers treat "\" like "/" and drop tabs and newlines, so refuse them all.
  if (typeof next !== "string" || !/^\/(?!\/)[^\\\u0000-\u001f]*$/.test(next)) {
    return DEFAULT_SIGNED_IN_PATH;
  }
  const base = "http://internal.invalid";
  if (!URL.canParse(next, base)) return DEFAULT_SIGNED_IN_PATH;
  const url = new URL(next, base);
  // "/.//evil.example" only becomes "//evil.example" once it is normalised.
  if (url.origin !== base || url.pathname.startsWith("//")) {
    return DEFAULT_SIGNED_IN_PATH;
  }
  return url.pathname + url.search + url.hash;
}
