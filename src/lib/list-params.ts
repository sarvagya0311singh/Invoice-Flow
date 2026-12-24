export const PAGE_SIZE = 50;

export type ListParams = { archived: boolean; page: number };

/** Reads ?show=archived&page=2 from the address. Anything odd means page 1. */
export function parseListParams(
  params: Record<string, string | string[] | undefined>,
): ListParams {
  const page =
    typeof params.page === "string" && /^[1-9]\d{0,5}$/.test(params.page)
      ? Number(params.page)
      : 1;
  return { archived: params.show === "archived", page };
}

/** Ask the database for one row more than a page, to see if there is another. */
export function toPage<T>(rows: T[]) {
  return { items: rows.slice(0, PAGE_SIZE), hasMore: rows.length > PAGE_SIZE };
}
