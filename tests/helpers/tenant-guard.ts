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
  const tableProblems = rows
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

  // Foreign key checks skip row-level security. Without workspace_id on both
  // sides, a row could point to another workspace's row.
  const { rows: links } = await db.query<{ problem: string }>(
    `select format('%s: foreign key %s must include workspace_id on both sides',
                   c.conrelid::regclass, c.conname) as problem
     from pg_constraint c
     join pg_class child on child.oid = c.conrelid
     join pg_class parent on parent.oid = c.confrelid
     where c.contype = 'f'
       and child.relnamespace = 'public'::regnamespace
       and parent.relnamespace = 'public'::regnamespace
       and not exists (
         select 1
         from unnest(c.conkey, c.confkey) as pair (child_column, parent_column)
         join pg_attribute x
           on x.attrelid = c.conrelid and x.attnum = pair.child_column
         join pg_attribute y
           on y.attrelid = c.confrelid and y.attnum = pair.parent_column
         where x.attname = 'workspace_id' and y.attname = 'workspace_id'
       )
     order by 1`,
  );
  return [...tableProblems, ...links.map((link) => link.problem)];
}
