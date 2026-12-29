import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { invoiceTimeEntries } from "@/db/schema/invoices";
import { timeEntries } from "@/db/schema/time-entries";
import { withWorkspace, type WorkspaceTx } from "@/db/with-workspace";
import { lockProjectForTime, type ProjectForTime } from "@/projects/projects";
import { getTimeZone } from "@/settings/settings";
import type { WorkspaceAccess } from "@/workspaces/access";
import { UserFacingError } from "@/workspaces/errors";
import { can } from "@/workspaces/permissions";
import type { EntryInput, TimerInput } from "./schema";
import { dayInZone, getToday } from "./work-date";

/** New time needs an active project that the person can see. */
async function lockProjectForNewTime(
  tx: WorkspaceTx,
  access: WorkspaceAccess,
  projectId: string,
) {
  const project = await lockProjectForTime(tx, access, projectId);
  if (!project?.isVisible) {
    throw new UserFacingError("That project could not be found.");
  }
  if (project.isArchived) {
    throw new UserFacingError("That project is archived. Choose another one.");
  }
  return project;
}

/**
 * The billable flag and the rate always change together. Time on a fixed-fee
 * project is never billable, because the fee already covers it.
 */
function billingFor(project: ProjectForTime, wantsBillable: boolean) {
  const billable = wantsBillable && project.billingType === "hourly";
  return { billable, ratePaise: billable ? project.ratePaise : null };
}

/** On a draft or sent invoice. Voiding or deleting the invoice frees the time. */
async function isOnInvoice(tx: WorkspaceTx, entryId: string) {
  const links = await tx.$count(
    invoiceTimeEntries,
    and(
      eq(invoiceTimeEntries.timeEntryId, entryId),
      isNull(invoiceTimeEntries.releasedAt),
    ),
  );
  return links > 0;
}

/**
 * The only place that decides whether this person may change this entry. It
 * locks the project and then the entry until the transaction ends. Always lock
 * in that order, so two requests cannot wait for each other forever.
 *
 * Adding time to an invoice locks the entries too, so an entry is either changed
 * first and billed with its new values, or billed first and refused here.
 */
async function lockEntry(
  tx: WorkspaceTx,
  access: WorkspaceAccess,
  id: string,
  purpose: "change" | "stop",
) {
  const canManage = can(access.role, "time:manage");
  const findEntry = () =>
    tx
      .select({
        projectId: timeEntries.projectId,
        userId: timeEntries.userId,
        workDate: timeEntries.workDate,
        billable: timeEntries.billable,
        ratePaise: timeEntries.ratePaise,
        isRunning: sql<boolean>`${timeEntries.durationMinutes} is null`,
        // Rounded to the nearest minute, by the database clock.
        timerMinutes: sql<number>`greatest(1, round(extract(epoch from now() - ${timeEntries.startedAt}) / 60))::int`,
        isOverlong: sql<boolean>`now() - ${timeEntries.startedAt} > interval '24 hours'`,
      })
      .from(timeEntries)
      .where(
        and(
          eq(timeEntries.id, id),
          // Someone else's entry looks the same as a missing one.
          canManage ? undefined : eq(timeEntries.userId, access.user.id),
        ),
      );
  const missing = () =>
    new UserFacingError("That time entry could not be found.");

  const [found] = await findEntry();
  if (!found) throw missing();
  const project = await lockProjectForTime(tx, access, found.projectId);
  const [entry] = await findEntry().for("update");
  if (!entry || !project) throw missing();
  if (entry.projectId !== found.projectId) {
    throw new UserFacingError("This entry has just changed. Please try again.");
  }

  // Members see this too, so it must not mention the number or an amount.
  if (purpose === "change" && (await isOnInvoice(tx, id))) {
    throw new UserFacingError(
      "This time is on an invoice, so it cannot be changed.",
    );
  }
  if (project.isArchived) {
    throw new UserFacingError(
      "This project is archived, so its time cannot be changed.",
    );
  }
  if (purpose === "stop") {
    if (!entry.isRunning) {
      throw new UserFacingError("This timer has already been stopped.");
    }
    return { entry, project };
  }
  if (entry.isRunning) {
    throw new UserFacingError("Stop this timer before changing it.");
  }
  if (!project.isVisible) {
    throw new UserFacingError(
      "You are no longer on this project, so its time cannot be changed.",
    );
  }
  return { entry, project };
}

async function refuseFutureDate(tx: WorkspaceTx, workDate: string) {
  if (workDate > (await getToday(tx))) {
    throw new UserFacingError("The date cannot be in the future.");
  }
}

export function startTimer(access: WorkspaceAccess, input: TimerInput) {
  return withWorkspace(access, async (tx) => {
    const project = await lockProjectForNewTime(tx, access, input.projectId);
    const timeZone = await getTimeZone(tx);
    const started = await tx
      .insert(timeEntries)
      .values({
        ...input,
        workspaceId: access.workspace.id,
        userId: access.user.id,
        startedAt: sql`now()`,
        workDate: dayInZone(sql`now()`, timeZone),
        billable: project.billingType === "hourly",
      })
      // A unique index allows one running timer per person, even if two tabs
      // start one at the same moment.
      .onConflictDoNothing()
      .returning({ id: timeEntries.id });
    if (started.length === 0) {
      throw new UserFacingError(
        "You already have a timer running. Stop it before starting another.",
      );
    }
  });
}

/** `realMinutes` is only used when the timer ran for more than 24 hours. */
export function stopTimer(
  access: WorkspaceAccess,
  id: string,
  realMinutes: number | null,
) {
  return withWorkspace(access, async (tx) => {
    const { entry, project } = await lockEntry(tx, access, id, "stop");
    const durationMinutes = entry.isOverlong ? realMinutes : entry.timerMinutes;
    if (durationMinutes === null) {
      throw new UserFacingError(
        "This timer has run for more than 24 hours. Enter the time you really worked.",
      );
    }
    await tx
      .update(timeEntries)
      .set({
        endedAt: sql`greatest(now(), ${timeEntries.startedAt})`,
        durationMinutes,
        ...billingFor(project, entry.billable),
        updatedAt: sql`now()`,
      })
      .where(eq(timeEntries.id, id));
  });
}

export function createEntry(access: WorkspaceAccess, input: EntryInput) {
  return withWorkspace(access, async (tx) => {
    const project = await lockProjectForNewTime(tx, access, input.projectId);
    await refuseFutureDate(tx, input.workDate);
    await tx.insert(timeEntries).values({
      ...input,
      ...billingFor(project, input.billable),
      workspaceId: access.workspace.id,
      userId: access.user.id,
    });
  });
}

export function updateEntry(
  access: WorkspaceAccess,
  id: string,
  input: EntryInput,
) {
  return withWorkspace(access, async (tx) => {
    const { entry, project } = await lockEntry(tx, access, id, "change");
    const isMoving = input.projectId !== entry.projectId;
    const target = isMoving
      ? await lockProjectForNewTime(tx, access, input.projectId)
      : project;
    if (input.workDate !== entry.workDate) {
      await refuseFutureDate(tx, input.workDate);
    }
    // Keep the saved rate, unless the project changed or the entry was not
    // billable before. A later rate change must not alter saved time.
    const billing =
      !isMoving && entry.billable && input.billable
        ? { billable: true, ratePaise: entry.ratePaise }
        : billingFor(target, input.billable);
    await tx
      .update(timeEntries)
      .set({ ...input, ...billing, updatedAt: sql`now()` })
      .where(eq(timeEntries.id, id));
  });
}

/** Returns whether it was the person's own entry. */
export function deleteEntry(access: WorkspaceAccess, id: string) {
  return withWorkspace(access, async (tx) => {
    const { entry } = await lockEntry(tx, access, id, "change");
    // A void invoice keeps its record of the time it billed.
    const wasInvoiced = await tx.$count(
      invoiceTimeEntries,
      eq(invoiceTimeEntries.timeEntryId, id),
    );
    if (wasInvoiced > 0) {
      throw new UserFacingError(
        "This time was on an invoice that is now void, so it can be changed but not deleted.",
      );
    }
    await tx.delete(timeEntries).where(eq(timeEntries.id, id));
    return entry.userId === access.user.id;
  });
}
