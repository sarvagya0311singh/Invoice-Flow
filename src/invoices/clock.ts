import "server-only";
import { sql } from "drizzle-orm";

/**
 * The moment an invoice is issued, by the database clock. Not now(), which is
 * when the transaction began: it may have waited for a lock past midnight.
 * Tests replace this file to try other dates.
 */
export const issueInstant = () => sql`clock_timestamp()`;
