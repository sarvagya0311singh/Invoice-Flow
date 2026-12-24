import type { ClientBase, Pool } from "pg";

/**
 * Tables in "public" that do not belong to a workspace, such as webhook events
 * or plans. Adding a name here turns off the isolation check for that table, so
 * explain why next to it.
 */
export const TABLES_WITHOUT_WORKSPACE: string[] = [];

type Row = {
  name: string;
  is_table: boolean;
  has_workspace_id: boolean;
  has_rls: boolean;
  has_app_policy: boolean;
  has_public_policy: boolean;
  has_loose_policy: boolean;
};

/** Asks Postgres itself what protects each table, and lists what is missing. */
export async function findTenantProblems(
  db: ClientBase | Pool,
  allowlist = TABLES_WITHOUT_WORKSPACE,
): Promise<string[]> {
  const { rows } = await db.query<Row>(
    `with policy as (
       select p.polrelid,
              p.polpermissive,
              0 = any (p.polroles) as for_public,
              to_regrole('invoiceflow_app')::oid = any (p.polroles) as for_app,
              pg_get_expr(p.polqual, p.polrelid) as using_expr,
              pg_get_expr(p.polwithcheck, p.polrelid) as check_expr
       from pg_policy p
     )
     select c.relname as name,
            c.relkind in ('r', 'p') as is_table,
            exists (
              select 1 from pg_attribute a
              where a.attrelid = c.oid and a.attname = 'workspace_id'
                and a.attnotnull and not a.attisdropped
            ) as has_workspace_id,
            c.relrowsecurity as has_rls,
            exists (
              select 1 from policy p
              where p.polrelid = c.oid and p.for_app and p.polpermissive
                and p.using_expr is not null and p.check_expr is not null
            ) as has_app_policy,
            exists (
              select 1 from policy p where p.polrelid = c.oid and p.for_public
            ) as has_public_policy,
            exists (
              select 1 from policy p
              where p.polrelid = c.oid and p.for_app and p.polpermissive
                and (p.using_expr not like '%app.workspace_id%'
                  or p.check_expr not like '%app.workspace_id%')
            ) as has_loose_policy
     from pg_class c
     where c.relnamespace = 'public'::regnamespace
       and c.relkind in ('r', 'p', 'v', 'm', 'f')
     order by c.relname`,
  );
  return rows
    .filter((row) => !allowlist.includes(row.name))
    .flatMap((row) => {
      // Views run as their owner by default, which skips row-level security.
      if (!row.is_table) return [`${row.name}: is not a plain table`];
      const problems = [
        !row.has_workspace_id && "needs a NOT NULL workspace_id",
        !row.has_rls && "needs row-level security enabled",
        !row.has_app_policy &&
          "needs a policy for invoiceflow_app with USING and WITH CHECK",
        row.has_public_policy && "has a policy for PUBLIC",
        row.has_loose_policy && "has a policy that ignores app.workspace_id",
      ];
      return problems
        .filter((p) => p !== false)
        .map((p) => `${row.name}: ${p}`);
    });
}
