export const PAGE_SIZE = 50;

export type ListParams = { archived: boolean; page: number };

/** Reads ?page=2 from the address. Anything odd means page 1. */
export const parsePage = (value: unknown) =>
  typeof value === "string" && /^[1-9]\d{0,5}$/.test(value) ? Number(value) : 1;

/** Reads ?show=archived&page=2 from the address. */
export function parseListParams(
  params: Record<string, string | string[] | undefined>,
): ListParams {
  return {
    archived: params.show === "archived",
    page: parsePage(params.page),
  };
}

/** Ask the database for one row more than a page, to see if there is another. */
export function toPage<T>(rows: T[]) {
  return { items: rows.slice(0, PAGE_SIZE), hasMore: rows.length > PAGE_SIZE };
}
