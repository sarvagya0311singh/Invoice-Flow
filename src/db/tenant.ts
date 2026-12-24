import { sql } from "drizzle-orm";
import { pgPolicy, pgRole } from "drizzle-orm/pg-core";

// Created by docker/initdb, not by migrations.
const appRole = pgRole("invoiceflow_app").existing();

// nullif matters: on a reused connection the setting is '' instead of null, and
// '' cannot be turned into a uuid. With null, no row matches.
const isCurrentWorkspace = sql`workspace_id = nullif(current_setting('app.workspace_id', true), '')::uuid`;

/**
 * The isolation policy for every tenant table. Also call .enableRLS() on the
 * table: without it, Postgres ignores the policy.
 */
export const tenantPolicy = () =>
  pgPolicy("tenant_isolation", {
    for: "all",
    to: appRole,
    using: isCurrentWorkspace, // rows it can see, change or delete
    withCheck: isCurrentWorkspace, // rows it can create or leave behind
  });
