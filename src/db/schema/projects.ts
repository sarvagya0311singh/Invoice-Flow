import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  foreignKey,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { MAX_PAISE } from "../../lib/money";
import { lengthCheck } from "../checks";
import { tenantPolicy } from "../tenant";
import { member, organization } from "./auth";
import { clients } from "./clients";

export const BILLING_TYPES = ["hourly", "fixed"] as const;
export type BillingType = (typeof BILLING_TYPES)[number];

const maxPaise = sql.raw(`${MAX_PAISE}`);

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "restrict" }),
    // Never changes after creation: a trigger in migration 0004 refuses it.
    clientId: uuid("client_id").notNull(),
    name: text("name").notNull(),
    billingType: text("billing_type", { enum: BILLING_TYPES }).notNull(),
    // bigint, because ₹10 crore in paise does not fit in a normal integer.
    ratePaise: bigint("rate_paise", { mode: "number" }),
    fixedFeePaise: bigint("fixed_fee_paise", { mode: "number" }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  // The same limits as src/projects/schema.ts, in case a bug skips that check.
  (t) => [
    unique("projects_workspace_id_id_unique").on(t.workspaceId, t.id),
    foreignKey({
      name: "projects_client_fk",
      columns: [t.workspaceId, t.clientId],
      foreignColumns: [clients.workspaceId, clients.id],
    }).onDelete("restrict"),
    index("projects_client_idx").on(t.workspaceId, t.clientId),
    index("projects_list_idx").on(t.workspaceId, sql`lower(${t.name})`, t.id),
    lengthCheck("projects_name_check", t.name, 1, 200),
    check(
      "projects_billing_check",
      sql`(${t.billingType} = 'hourly' and ${t.ratePaise} is not null and ${t.ratePaise} between 1 and ${maxPaise} and ${t.fixedFeePaise} is null)
        or (${t.billingType} = 'fixed' and ${t.fixedFeePaise} is not null and ${t.fixedFeePaise} between 1 and ${maxPaise} and ${t.ratePaise} is null)`,
    ),
    tenantPolicy(),
  ],
).enableRLS();

export const projectMembers = pgTable(
  "project_members",
  {
    workspaceId: uuid("workspace_id").notNull(),
    projectId: uuid("project_id").notNull(),
    userId: uuid("user_id").notNull(),
  },
  (t) => [
    primaryKey({
      name: "project_members_pk",
      columns: [t.workspaceId, t.projectId, t.userId],
    }),
    foreignKey({
      name: "project_members_project_fk",
      columns: [t.workspaceId, t.projectId],
      foreignColumns: [projects.workspaceId, projects.id],
    }).onDelete("restrict"),
    // Only people in the workspace can be assigned. Leaving it removes them.
    foreignKey({
      name: "project_members_member_fk",
      columns: [t.workspaceId, t.userId],
      foreignColumns: [member.organizationId, member.userId],
    }).onDelete("cascade"),
    index("project_members_user_idx").on(t.workspaceId, t.userId),
    tenantPolicy(),
  ],
).enableRLS();
