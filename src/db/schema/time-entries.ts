import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { MAX_PAISE } from "../../lib/money";
import { lengthCheck } from "../checks";
import { tenantPolicy } from "../tenant";
import { organization, user } from "./auth";
import { projects } from "./projects";

export const timeEntries = pgTable(
  "time_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "restrict" }),
    projectId: uuid("project_id").notNull(),
    // The user, not the membership: time stays after someone leaves.
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    /** The day in the workspace's time zone. */
    workDate: date("work_date", { mode: "string" }).notNull(),
    // Only a record of the timer. duration_minutes is what we bill.
    startedAt: timestamp("started_at", { withTimezone: true }),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    /** Null while the timer runs. */
    durationMinutes: integer("duration_minutes"),
    billable: boolean("billable").notNull(),
    /** Copied from the project when the time is saved. Never sent to pages. */
    ratePaise: bigint("rate_paise", { mode: "number" }),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("time_entries_workspace_id_id_unique").on(t.workspaceId, t.id),
    foreignKey({
      name: "time_entries_project_fk",
      columns: [t.workspaceId, t.projectId],
      foreignColumns: [projects.workspaceId, projects.id],
    }).onDelete("restrict"),
    uniqueIndex("time_entries_one_running_timer")
      .on(t.workspaceId, t.userId)
      .where(sql`${t.durationMinutes} is null`),
    index("time_entries_week_idx").on(t.workspaceId, t.userId, t.workDate),
    index("time_entries_team_idx").on(t.workspaceId, t.workDate, t.createdAt),
    index("time_entries_project_idx").on(t.workspaceId, t.projectId),
    // Either a running timer or a finished entry, and nothing in between.
    check(
      "time_entries_state_check",
      sql`(${t.durationMinutes} is null and ${t.startedAt} is not null and ${t.endedAt} is null and ${t.ratePaise} is null)
        or (${t.durationMinutes} is not null and ${t.durationMinutes} between 1 and 1440 and (${t.startedAt} is null) = (${t.endedAt} is null) and (${t.ratePaise} is not null) = ${t.billable})`,
    ),
    check("time_entries_order_check", sql`${t.endedAt} >= ${t.startedAt}`),
    check(
      "time_entries_rate_check",
      sql`${t.ratePaise} between 1 and ${sql.raw(`${MAX_PAISE}`)}`,
    ),
    lengthCheck("time_entries_note_check", t.note, 1, 500),
    tenantPolicy(),
  ],
).enableRLS();
