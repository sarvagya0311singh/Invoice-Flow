import "server-only";
import { sql, type SQL } from "drizzle-orm";
import type { WorkspaceTx } from "@/db/with-workspace";
import { getTimeZone } from "@/settings/settings";

/** The calendar day of an instant in a time zone, worked out by Postgres. */
export const dayInZone = (instant: SQL, timeZone: string) =>
  sql<string>`((${instant})::timestamptz at time zone ${timeZone}::text)::date`;

/** Today in the workspace's time zone, by the database clock. */
export async function getToday(tx: WorkspaceTx): Promise<string> {
  const timeZone = await getTimeZone(tx);
  const { rows } = await tx.execute<{ today: string }>(
    sql`select ${dayInZone(sql`now()`, timeZone)}::text as today`,
  );
  return rows[0].today;
}
