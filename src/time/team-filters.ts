import { z } from "zod";
import { parseDate } from "@/lib/dates";
import type { TeamFilters } from "./queries";

type Params = Record<string, string | string[] | undefined>;

const parseId = (value: unknown) => z.uuid().safeParse(value).data ?? null;

/** Reads the team view's filters from the address. Ignores anything invalid. */
export function parseTeamFilters(params: Params): TeamFilters {
  return {
    userId: parseId(params.person),
    projectId: parseId(params.project),
    billable:
      params.billable === "yes"
        ? true
        : params.billable === "no"
          ? false
          : null,
    from: parseDate(params.from),
    to: parseDate(params.to),
  };
}

/** The opposite: the same filters as an address, for the page links. */
export function teamHref(base: string, filters: TeamFilters, page: number) {
  const query = new URLSearchParams();
  if (filters.userId) query.set("person", filters.userId);
  if (filters.projectId) query.set("project", filters.projectId);
  if (filters.billable !== null) {
    query.set("billable", filters.billable ? "yes" : "no");
  }
  if (filters.from) query.set("from", filters.from);
  if (filters.to) query.set("to", filters.to);
  if (page > 1) query.set("page", String(page));
  return query.size > 0 ? `${base}?${query}` : base;
}
