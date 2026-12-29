import "server-only";
import {
  and,
  asc,
  between,
  desc,
  eq,
  gte,
  isNotNull,
  isNull,
  lte,
  sql,
} from "drizzle-orm";
import { clients } from "@/db/schema/clients";
import { invoiceTimeEntries } from "@/db/schema/invoices";
import { projects } from "@/db/schema/projects";
import { timeEntries } from "@/db/schema/time-entries";
import { withWorkspace, type WorkspaceTx } from "@/db/with-workspace";
import { addDays } from "@/lib/dates";
import { PAGE_SIZE, toPage } from "@/lib/list-params";
import { listProjectOptions, onlyVisible } from "@/projects/projects";
import { getTimeZone } from "@/settings/settings";
import { assertCan, type WorkspaceAccess } from "@/workspaces/access";
import { can } from "@/workspaces/permissions";
import { getUserNames } from "@/workspaces/queries";
import { getToday } from "./work-date";

// No query here selects rate_paise, for any role. Pages show time, not money.

const entryFields = {
  id: timeEntries.id,
  workDate: timeEntries.workDate,
  durationMinutes: sql<number>`${timeEntries.durationMinutes}`,
  billable: timeEntries.billable,
  note: timeEntries.note,
  projectName: projects.name,
  clientName: clients.name,
};

const onProject = and(
  eq(projects.workspaceId, timeEntries.workspaceId),
  eq(projects.id, timeEntries.projectId),
);
const onClient = and(
  eq(clients.workspaceId, projects.workspaceId),
  eq(clients.id, projects.clientId),
);

const totalMinutes = sql<number>`coalesce(sum(${timeEntries.durationMinutes}), 0)::int`;
const billableMinutes = sql<number>`coalesce(sum(${timeEntries.durationMinutes}) filter (where ${timeEntries.billable}), 0)::int`;

/** The signed-in person's own running timer, and projects they can start on. */
export function getTimerBar(access: WorkspaceAccess) {
  return withWorkspace(access, async (tx) => {
    const [running] = await tx
      .select({
        id: timeEntries.id,
        projectName: projects.name,
        note: timeEntries.note,
        startedAt: timeEntries.startedAt,
      })
      .from(timeEntries)
      .innerJoin(projects, onProject)
      .where(
        and(
          eq(timeEntries.userId, access.user.id),
          isNull(timeEntries.durationMinutes),
        ),
      );
    return {
      running,
      timeZone: await getTimeZone(tx),
      projects: await listProjectOptions(tx, access),
    };
  });
}

/** The signed-in person's own finished time for seven days from `monday`. */
export function getWeek(
  access: WorkspaceAccess,
  mondayFor: (today: string) => string,
) {
  return withWorkspace(access, async (tx) => {
    const today = await getToday(tx);
    const monday = mondayFor(today);
    const entries = await tx
      .select(entryFields)
      .from(timeEntries)
      .innerJoin(projects, onProject)
      .innerJoin(clients, onClient)
      .where(
        and(
          eq(timeEntries.userId, access.user.id),
          isNotNull(timeEntries.durationMinutes),
          between(timeEntries.workDate, monday, addDays(monday, 6)),
        ),
      )
      .orderBy(asc(timeEntries.workDate), asc(timeEntries.createdAt));
    return {
      today,
      monday,
      entries,
      projects: await listProjectOptions(tx, access),
    };
  });
}

// Whether an invoice uses the entry, and nothing about that invoice.
const isOnInvoice = sql<boolean>`exists (
  select 1 from ${invoiceTimeEntries}
  where ${invoiceTimeEntries.workspaceId} = ${timeEntries.workspaceId}
    and ${invoiceTimeEntries.timeEntryId} = ${timeEntries.id}
    and ${invoiceTimeEntries.releasedAt} is null)`;
const wasOnInvoice = sql<boolean>`exists (
  select 1 from ${invoiceTimeEntries}
  where ${invoiceTimeEntries.workspaceId} = ${timeEntries.workspaceId}
    and ${invoiceTimeEntries.timeEntryId} = ${timeEntries.id})`;

/** One entry for its page. Members can only find their own. */
export async function getEntry(access: WorkspaceAccess, id: string) {
  const canManage = can(access.role, "time:manage");
  const result = await withWorkspace(access, async (tx) => {
    const [entry] = await tx
      .select({
        ...entryFields,
        projectId: timeEntries.projectId,
        userId: timeEntries.userId,
        isRunning: sql<boolean>`${timeEntries.durationMinutes} is null`,
        isOnInvoice,
        wasOnInvoice,
        // Only decides what the page shows. lockEntry makes the real decision.
        canChange: sql<boolean>`(${timeEntries.durationMinutes} is not null
          and ${projects.archivedAt} is null
          and not ${isOnInvoice}
          and ${onlyVisible(tx, access) ?? sql`true`})`,
      })
      .from(timeEntries)
      .innerJoin(projects, onProject)
      .innerJoin(clients, onClient)
      .where(
        and(
          eq(timeEntries.id, id),
          canManage ? undefined : eq(timeEntries.userId, access.user.id),
        ),
      );
    if (!entry) return null;
    return {
      entry,
      today: await getToday(tx),
      projects: entry.canChange ? await listProjectOptions(tx, access) : [],
    };
  });
  if (!result) return null;
  const { userId, ...entry } = result.entry;
  const isOwn = userId === access.user.id;
  const names = isOwn ? null : await getUserNames(access, [userId]);
  return { ...result, entry, personName: names?.get(userId)?.name ?? null };
}

export type TeamFilters = {
  userId: string | null;
  projectId: string | null;
  billable: boolean | null;
  from: string | null;
  to: string | null;
};

const matches = (filters: TeamFilters) =>
  and(
    filters.userId ? eq(timeEntries.userId, filters.userId) : undefined,
    filters.projectId
      ? eq(timeEntries.projectId, filters.projectId)
      : undefined,
  );

const finishedMatches = (filters: TeamFilters) =>
  and(
    isNotNull(timeEntries.durationMinutes),
    matches(filters),
    filters.billable === null
      ? undefined
      : eq(timeEntries.billable, filters.billable),
    filters.from ? gte(timeEntries.workDate, filters.from) : undefined,
    filters.to ? lte(timeEntries.workDate, filters.to) : undefined,
  );

const listFinished = (tx: WorkspaceTx, filters: TeamFilters, page: number) =>
  tx
    .select({ ...entryFields, userId: timeEntries.userId })
    .from(timeEntries)
    .innerJoin(projects, onProject)
    .innerJoin(clients, onClient)
    .where(finishedMatches(filters))
    .orderBy(
      desc(timeEntries.workDate),
      desc(timeEntries.createdAt),
      desc(timeEntries.id),
    )
    .limit(PAGE_SIZE + 1)
    .offset((page - 1) * PAGE_SIZE);

/** Everyone's time, for owners and admins. */
export async function getTeamTime(
  access: WorkspaceAccess,
  filters: TeamFilters,
  page: number,
) {
  assertCan(access, "time:manage");
  const data = await withWorkspace(access, async (tx) => {
    const [totals] = await tx
      .select({ total: totalMinutes, billable: billableMinutes })
      .from(timeEntries)
      .where(finishedMatches(filters));
    return {
      totals,
      finished: toPage(await listFinished(tx, filters, page)),
      running: await tx
        .select({
          id: timeEntries.id,
          userId: timeEntries.userId,
          projectName: projects.name,
          clientName: clients.name,
          note: timeEntries.note,
          minutes: sql<number>`floor(extract(epoch from now() - ${timeEntries.startedAt}) / 60)::int`,
          isOverlong: sql<boolean>`now() - ${timeEntries.startedAt} > interval '24 hours'`,
        })
        .from(timeEntries)
        .innerJoin(projects, onProject)
        .innerJoin(clients, onClient)
        .where(and(isNull(timeEntries.durationMinutes), matches(filters)))
        .orderBy(asc(timeEntries.startedAt)),
      // Filter choices: only people and projects that have time here.
      userIds: await tx
        .selectDistinct({ id: timeEntries.userId })
        .from(timeEntries),
      projects: await tx
        .selectDistinct({ id: projects.id, name: projects.name })
        .from(timeEntries)
        .innerJoin(projects, onProject)
        .orderBy(asc(projects.name)),
    };
  });
  // Names live in the auth schema, so they come from its own connection. The
  // ids come from this workspace's entries, so nobody else is looked up.
  const people = await getUserNames(
    access,
    data.userIds.map((row) => row.id),
  );
  return { ...data, people };
}
