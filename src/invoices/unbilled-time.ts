import "server-only";
import {
  and,
  asc,
  eq,
  inArray,
  isNotNull,
  isNull,
  lte,
  notExists,
  sql,
} from "drizzle-orm";
import { isUniqueError } from "@/db/errors";
import {
  invoiceLines,
  invoices,
  invoiceTimeEntries,
} from "@/db/schema/invoices";
import { projects } from "@/db/schema/projects";
import { timeEntries } from "@/db/schema/time-entries";
import { withWorkspace, type WorkspaceTx } from "@/db/with-workspace";
import { getToday } from "@/time/work-date";
import { assertCan, type WorkspaceAccess } from "@/workspaces/access";
import { UserFacingError } from "@/workspaces/errors";
import { lockDraft, nextPosition, saveTotals } from "./invoices";
import type { TimeInput } from "./schema";
import { lineAmount, roundedAmount } from "./totals";

/**
 * Finished, billable time up to a date that no draft or sent invoice uses. It
 * does not check the project: archived ones and people who left count too.
 */
const isUnbilled = (tx: WorkspaceTx, upTo: string) =>
  and(
    isNotNull(timeEntries.durationMinutes), // leaves out running timers
    eq(timeEntries.billable, true),
    lte(timeEntries.workDate, upTo),
    notExists(
      tx
        .select({ one: sql`1` })
        .from(invoiceTimeEntries)
        .where(
          and(
            eq(invoiceTimeEntries.workspaceId, timeEntries.workspaceId),
            eq(invoiceTimeEntries.timeEntryId, timeEntries.id),
            isNull(invoiceTimeEntries.releasedAt),
          ),
        ),
    ),
  );

/** One future line: the time on a project that was saved with the same rate. */
type RateGroup = { projectId: string; ratePaise: number; minutes: number };

const toLine = (group: RateGroup) => ({
  quantityMinutes: group.minutes,
  quantityMilli: null,
  unitPricePaise: group.ratePaise,
});

/** What one project would add to the invoice, over all its rates. */
function projectTotals(groups: RateGroup[], projectId: string) {
  const own = groups.filter((group) => group.projectId === projectId);
  return {
    minutes: own.reduce((sum, group) => sum + group.minutes, 0),
    amountPaise: own.reduce(
      (sum, group) => sum + roundedAmount(toLine(group)),
      0,
    ),
  };
}

/** The choices on a draft's page: each project with its hours and amount. */
export function getUnbilledTime(
  access: WorkspaceAccess,
  invoiceId: string,
  wantedDate: string | null,
) {
  assertCan(access, "invoices:manage");
  return withWorkspace(access, async (tx) => {
    const upTo = wantedDate ?? (await getToday(tx));
    const rows = await tx
      .select({
        projectId: projects.id,
        name: projects.name,
        isArchived: sql<boolean>`${projects.archivedAt} is not null`,
        ratePaise: sql<number>`${timeEntries.ratePaise}`.mapWith(Number),
        minutes: sql<number>`sum(${timeEntries.durationMinutes})::int`,
      })
      .from(invoices)
      .innerJoin(
        projects,
        and(
          eq(projects.workspaceId, invoices.workspaceId),
          eq(projects.clientId, invoices.clientId),
        ),
      )
      .innerJoin(
        timeEntries,
        and(
          eq(timeEntries.workspaceId, projects.workspaceId),
          eq(timeEntries.projectId, projects.id),
        ),
      )
      .where(and(eq(invoices.id, invoiceId), isUnbilled(tx, upTo)))
      .groupBy(projects.id, timeEntries.ratePaise)
      .orderBy(asc(sql`lower(${projects.name})`), asc(projects.id));
    const byId = new Map(rows.map((row) => [row.projectId, row]));
    return {
      upTo,
      projects: [...byId.values()].map(({ projectId, name, isArchived }) => ({
        id: projectId,
        name,
        isArchived,
        ...projectTotals(rows, projectId),
      })),
    };
  });
}

/** Adds one line per project and rate, or nothing at all. */
export async function addUnbilledTime(
  access: WorkspaceAccess,
  invoiceId: string,
  input: TimeInput,
) {
  assertCan(access, "invoices:manage");
  try {
    await withWorkspace(access, async (tx) => {
      const { clientId } = await lockDraft(tx, invoiceId);
      const ids = [...new Set(input.projects.map((p) => p.projectId))];
      // The same shared lock that logging time takes.
      const locked = await tx
        .select({ id: projects.id, name: projects.name })
        .from(projects)
        .where(and(inArray(projects.id, ids), eq(projects.clientId, clientId)))
        .orderBy(asc(projects.id))
        .for("share");
      if (locked.length !== ids.length) {
        throw new UserFacingError(
          "That project could not be found for this client.",
        );
      }
      // Waits for anyone editing this time, then uses what they saved.
      const entries = await tx
        .select({
          id: timeEntries.id,
          projectId: timeEntries.projectId,
          minutes: sql<number>`${timeEntries.durationMinutes}`,
          ratePaise: sql<number>`${timeEntries.ratePaise}`.mapWith(Number),
        })
        .from(timeEntries)
        .where(
          and(inArray(timeEntries.projectId, ids), isUnbilled(tx, input.upTo)),
        )
        .orderBy(asc(timeEntries.id))
        .for("update");

      const groups = new Map<string, RateGroup & { entryIds: string[] }>();
      for (const { id, projectId, minutes, ratePaise } of entries) {
        const key = `${projectId}:${ratePaise}`;
        const group = groups.get(key) ?? {
          projectId,
          ratePaise,
          minutes: 0,
          entryIds: [],
        };
        group.minutes += minutes;
        group.entryIds.push(id);
        groups.set(key, group);
      }
      const all = [...groups.values()];

      for (const seen of input.projects) {
        const now = projectTotals(all, seen.projectId);
        if (
          now.minutes === 0 ||
          now.minutes !== seen.minutes ||
          now.amountPaise !== seen.amountPaise
        ) {
          throw changedError();
        }
      }

      const names = new Map(locked.map(({ id, name }) => [id, name]));
      const order = new Map(ids.map((id, index) => [id, index]));
      all.sort(
        (a, b) =>
          order.get(a.projectId)! - order.get(b.projectId)! ||
          a.ratePaise - b.ratePaise,
      );
      let position = await nextPosition(tx, invoiceId);
      for (const group of all) {
        const [line] = await tx
          .insert(invoiceLines)
          .values({
            workspaceId: access.workspace.id,
            invoiceId,
            position: position++,
            description: names.get(group.projectId)!,
            ...toLine(group),
            amountPaise: lineAmount(toLine(group)),
          })
          .returning({ id: invoiceLines.id });
        // One array parameter, because there can be thousands of entries.
        await tx.execute(
          sql`insert into ${invoiceTimeEntries} (workspace_id, line_id, time_entry_id)
              select ${access.workspace.id}::uuid, ${line.id}::uuid, entry_id
              from unnest(${sql.param(group.entryIds)}::uuid[]) as entry_id`,
        );
      }
      await saveTotals(tx, invoiceId);
    });
  } catch (error) {
    // Another invoice took some of it first. The database refuses the second
    // one, and the whole transaction is undone.
    if (isUniqueError(error, "invoice_time_entries_billed_once")) {
      throw changedError();
    }
    throw error;
  }
}

const changedError = () =>
  new UserFacingError(
    "This time has changed or is already on another invoice, so nothing was added. Refresh the page, check the hours and try again.",
  );
