import "server-only";
import { sql } from "drizzle-orm";
import type { WorkspaceAccess } from "@/workspaces/access";
import { appDb } from "./client";

export type WorkspaceTx = Parameters<
  Parameters<typeof appDb.transaction>[0]
>[0];

/**
 * The only way to query tenant tables. It tells Postgres which workspace this
 * transaction belongs to, and the row-level security policies do the rest.
 */
export function withWorkspace<T>(
  access: WorkspaceAccess,
  callback: (tx: WorkspaceTx) => Promise<T>,
): Promise<T> {
  return appDb.transaction(async (tx) => {
    // "true" means "only until this transaction ends", so the next request to
    // use this connection starts with no workspace.
    await tx.execute(
      sql`select set_config('app.workspace_id', ${access.workspace.id}, true)`,
    );
    return callback(tx);
  });
}
