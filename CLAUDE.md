@AGENTS.md

# InvoiceFlow

The user is a solo developer in India, learning as they go. Claude acts as senior full-stack developer and mentor: Claude writes the code, the user reviews it. Explain key decisions simply.

The approved database schema is in `docs/schema.md`. Create each table only in the milestone that needs it.

Decisions: one tax rate per invoice. Portal clients sign in with an emailed link, in Milestone 7.

Current milestone: 6 (invoices). Part A (drafts, numbering, finalising, voiding) is built and awaiting the user's review. Do not start part B (PDFs) or Milestone 7 until asked. Milestones 1 to 5 are merged.

Notes for later milestones:

- Milestone 7: Before sending real email, limit how many invites a user and a workspace can send, including cancel and resend.
- Milestone 8: Payments add the "partially paid" and "paid" statuses, and credit notes (moved here from Milestone 6). The triggers in `drizzle/0007_invoice_locks.sql` refuse these changes to a sent invoice today, so a new migration must allow exactly what is needed.
- Milestone 11: Neon's pooled connections may refuse the '-c timezone=UTC' startup option in src/db/pool.ts. If so, set the time zone on the database roles instead.

## PRODUCT

Multi-tenant SaaS for freelancers and small agencies. Each agency has a private workspace for clients, projects, time and invoices. Its clients view and pay invoices in a portal.

Roles:

- Owner: everything, plan, delete workspace
- Admin: team, clients, projects, invoices
- Member: assigned projects, own time
- Client: portal only, own invoices

A user can belong to several workspaces.

MVP: auth and invites, clients and projects, time tracking, invoices, PDF and email, portal with UPI/card payment, reminders, dashboard, plans with limits, audit log.

Later, not now: full GST compliance, recurring invoices, expenses, multi-currency, AI drafts, public API.

## STACK

Next.js 16 App Router (`src/proxy.ts`, not `middleware.ts`), TypeScript, Tailwind, shadcn/ui, PostgreSQL, Drizzle, Better Auth with organization plugin, Razorpay test mode, react-pdf, Resend with React Email, Inngest or Trigger.dev, S3-compatible storage, Zod, Vitest, Playwright, GitHub Actions, Vercel, pnpm.

- pnpm 10.28.0, pinned in package.json.
- Pin `better-auth` and `@better-auth/drizzle-adapter` to 1.7.31, and use the matching CLI: `npx auth@1.7.31`.
- Pin `drizzle-orm@0.45.4` and `drizzle-kit@0.31.11`. The official docs now describe v1 (`pgTable.withRLS`). On 0.45 use `pgTable(...).enableRLS()` and `pgPolicy`. Do not upgrade without asking.
- Cache Components stays off. Never cache tenant data across requests.
- Check docs for the installed version before using a Next.js, Better Auth, Drizzle or Razorpay API. Say when unsure.

## RULES

### Tenant isolation

- Every tenant-owned table has `workspace_id`, RLS enabled, and a policy with USING and WITH CHECK.
- The app connects as `invoiceflow_app`, which owns no tables and cannot bypass RLS. `invoiceflow_owner` is for migrations only.
- `invoiceflow_auth` is the only runtime role that can use the `auth` schema (users, sessions, workspaces, members, invites). Only `src/auth` and `src/workspaces` may import its connection, and ESLint enforces this.
- All tenant queries go through `withWorkspace(access, (tx) => ...)` from `@/db/with-workspace`. It takes the result of `requireWorkspace`, opens a transaction and calls `set_config('app.workspace_id', id, true)`. Never set it for the session. ESLint stops feature code importing `src/db/client.ts`, `src/db/pool.ts` or `pg`.
- Create every database connection with `createPool`, which sets UTC. Better Auth's times have no time zone, so another zone would break expiry.
- Policies compare `workspace_id` with `nullif(current_setting('app.workspace_id', true), '')::uuid`. Without `nullif`, a reused connection throws an error.
- Portal transactions also set `app.client_id`, checked by a RESTRICTIVE policy.
- Tenant tables reference each other with composite foreign keys `(workspace_id, x_id)`, because foreign key checks ignore RLS.
- Take the workspace from the verified membership or portal contact, never from request input alone. Check access in server code as well as RLS.
- Every tenant table gets a test that workspace B cannot read, insert, update or delete workspace A's rows.

### How to add a tenant table

1. Define it in its own file in `src/db/schema` and export it from `index.ts`.
2. Add `workspace_id uuid not null`, plus `unique (workspace_id, id)` if other tables will reference it.
3. Reference other tenant tables with `(workspace_id, x_id)`, and `auth.organization` with `onDelete: "restrict"`.
4. Add `tenantPolicy()` from `src/db/tenant.ts` to the table, and call `.enableRLS()` on it.
5. Add CHECK constraints for the limits, and the same limits in Zod.
6. Run `pnpm db:generate --name <name>`, read the SQL, then run `pnpm db:migrate` and `pnpm db:migrate:test`.
7. Query it only through `withWorkspace`.
8. Add the table to the list in `tests/tenant/isolation.test.ts`. The shared tests then check that B cannot read, insert, update, delete or move its rows.
9. Run `pnpm test`. `tests/tenant/guard.test.ts` fails if any protection is missing. A table with no workspace must be explained in the allowlist in `tests/helpers/tenant-guard.ts`.

### Money

- Integer paise only, columns ending `_paise`. Tax rates in basis points (18% = 1800).
- Read and show amounts only with `src/lib/money.ts` (`parseRupees`, `formatPaise`). It works on digits as text, never decimals. The largest amount is ₹10 crore, so money columns are `bigint`.
- Only the server calculates totals. Round half up, once per line, once for discount, once for tax. Order: lines, subtotal, discount, tax on the discounted amount, total.

### Invoices

- Numbers are assigned when finalising, in the same transaction, from `invoice_counters` by `takeInvoiceNumber`. Drafts have none. Never reuse a number. The series is "invoice", not the prefix, so a new prefix does not restart the count.
- Finalising sets the status "sent". Nothing is emailed yet, and the pages say so. Title it "Invoice", not "Tax invoice".
- Every change to a draft starts with `lockDraft` and ends with `saveTotals`, in one transaction (`src/invoices/invoices.ts`).
- Only `src/invoices/totals.ts` works out amounts. Totals and hours sent by the browser are only compared with ours, to catch a page that is out of date.
- Lock order everywhere: client, invoice, project, time entries (sorted by id). Skip what you do not need, but never go backwards. Finalising also locks the settings and then the counter, after the invoice. It reads today's date only after locking the settings, so numbers and dates stay in the same order.
- Sent invoices are immutable and hold snapshots. Pages show the snapshots, never the live details. Correct by voiding, or by credit note from Milestone 8. Triggers in `drizzle/0007_invoice_locks.sql` enforce this.
- A time entry can never be billed twice: a unique index on `invoice_time_entries` where `released_at` is null. Voiding sets `released_at`, which frees the time. Freed time can be changed, but not deleted, because the void invoice keeps its record of it.
- Members never see invoices. They may be told that their time is on an invoice, but never the number or an amount.
- "Overdue" is calculated, never stored.

### Payments

- Flow A (client pays agency) and Flow B (agency pays InvoiceFlow) share no tables, webhook routes, secrets or code.
- Webhooks: verify the signature on the raw body, store the event under a unique event ID, reply fast, process in the background. Handlers must be safe to run twice and in any order. The browser never marks anything paid.

### Permissions and safety

- Check roles and plan limits on the server in every action and route. `proxy.ts` is for redirects, not authorization.
- Secrets live in `.env`. Never commit, print or log them. Razorpay test keys only.
- Ask the user before anything destructive: dropping tables, deleting Docker volumes, `git reset --hard`, force push, deleting files Claude did not create.
- Never edit a merged migration. Add a new one.

### Clients and projects

- Row-level security separates workspaces, not people inside one. `onlyVisible` in `src/projects/projects.ts` is the only place that decides which projects a person sees. The list, the page and the project choices all use it through `findVisibleProjects`.
- Members never receive money, contact details or client ids, even in hidden page data. Keep those fields out of `findVisibleProjects`. Functions that return them call `assertCan` first.
- A page that only some roles may open calls `requireWorkspacePage(slug, permission)`, which shows "not found" to everyone else.
- Archiving a client, creating or restoring a project under it, and creating or finalising an invoice for it all call `lockClient` first, so they cannot overlap. A client with draft invoices cannot be archived.
- Archived clients and projects are read-only until restored. A project's client never changes, and a database trigger enforces it.

### Time tracking

- `duration_minutes` is what we bill. `started_at` and `ended_at` are only a record of the timer.
- `lockEntry` in `src/time/entries.ts` is the only place that decides whether a person may change or stop an entry. Every change goes through it. It refuses time that is on a draft or sent invoice.
- `lockProjectForTime` takes a shared lock, so many people can log time at once, but archiving, editing the project and unassigning people wait.
- The rate is copied onto the entry when it is saved. Only moving the entry to another project, or making it billable again, copies a new one. Billable and rate always change together, through `billingFor`.
- No time page selects `rate_paise`, for any role. Only the invoice code does, for people with `invoices:manage`.
- An hourly project with billable time cannot become fixed-fee.
- Work out timer lengths and "today" in Postgres, never with the browser's clock. Members get the time zone from `getTimeZone`, never the other settings.
- Read and show durations only with `src/lib/duration.ts`, and calendar dates with `src/lib/dates.ts`.
- Time stays after someone leaves the workspace. Look up names only for ids that come from this workspace's entries.

### Login

- Login forms call `/api/auth/*` from the browser. Rate limits do not apply to `auth.api` calls made on the server.
- `src/auth/config.ts` must not import `server-only`, because the CLI and tests load it. App code imports `@/auth/server` or `@/auth/session`.
- Every signed-in page checks the session itself with `requireSession`.
- Sign-up and password reset must not reveal whether an email has an account. Send emails in the background so response times do not reveal it either.
- Pass every "where to go next" value through `safeNextPath`.
- Never hand-edit `src/db/schema/auth.ts`. Change the config, then run `npx auth@1.7.31 generate --config src/auth/config.ts --output src/db/schema/auth.ts --yes` and `pnpm db:generate`.
- Emails go through `EmailSender`. In development they are written to `.outbox/`. Escape user text in HTML. Never log links or tokens.

### Workspace access

- The workspace comes from the URL, `/w/[slug]`. The session's active workspace only decides where `/start` sends people. Never authorize with it.
- Every workspace page, server action and route calls `requireWorkspace(slug, permission?)` from `src/workspaces/access.ts`, pages as well as layouts. A non-member gets the same "not found" as an unknown workspace.
- `src/workspaces/permissions.ts` is the only place that says what each role may do. Hiding a button is never the check.
- Functions that read or change workspace data take the result of `requireWorkspace`, not a workspace id.
- Every function in a `"use server"` file is a public endpoint: validate its input and check access inside it.
- Member changes go through `src/workspaces/members.ts`, which locks the workspace so it always keeps an owner. Do not use the organization plugin's own functions for this: they have a race.
- The organization plugin's HTTP endpoints are closed in `src/auth/config.ts`. Keep them closed.

### How we work

- One milestone at a time, one branch per feature: short plan, tests for risky parts, code, user review, merge. When done, summarise how it works. Push back on extra scope.

## COMMANDS

| Command                             | What it does                                                                        |
| ----------------------------------- | ----------------------------------------------------------------------------------- |
| `pnpm dev`                          | Start the development server                                                        |
| `pnpm build`                        | Production build                                                                    |
| `pnpm start`                        | Run the production build                                                            |
| `pnpm db:up`                        | Start PostgreSQL in Docker and wait until it is healthy                             |
| `pnpm db:roles`                     | Create or update the `invoiceflow_auth` role on an existing database                |
| `pnpm db:generate`                  | Generate a migration from `src/db/schema`                                           |
| `pnpm db:migrate`                   | Apply migrations as `invoiceflow_owner`                                             |
| `pnpm db:migrate:test`              | Apply migrations to the test database. Run before `pnpm test` after a new migration |
| `pnpm test`                         | Run all tests once (needs the database running)                                     |
| `pnpm typecheck`                    | Generate Next.js route types, then check TypeScript                                 |
| `pnpm lint`                         | Run ESLint                                                                          |
| `pnpm format` / `pnpm format:check` | Fix / check formatting                                                              |
