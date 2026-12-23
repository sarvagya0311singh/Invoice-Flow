import { randomBytes } from "node:crypto";

/** "Rao & Co. Design" becomes "rao-co-design". Can be empty, e.g. for Hindi. */
export function slugify(name: string) {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 40)
    .replace(/^-|-$/g, "");
}

export function withRandomSuffix(slug: string) {
  return `${slug || "workspace"}-${randomBytes(3).toString("hex")}`;
}
