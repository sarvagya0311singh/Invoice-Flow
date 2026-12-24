import { sql } from "drizzle-orm";
import {
  index,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { gstinCheck, lengthCheck } from "../checks";
import { tenantPolicy } from "../tenant";
import { organization } from "./auth";

export const clients = pgTable(
  "clients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    billingEmail: text("billing_email").notNull(),
    address: text("address"),
    gstin: text("gstin"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  // The same limits as src/clients/schema.ts, in case a bug skips that check.
  (t) => [
    unique("clients_workspace_id_id_unique").on(t.workspaceId, t.id),
    // Matches the list page: one workspace, sorted by name.
    index("clients_list_idx").on(t.workspaceId, sql`lower(${t.name})`, t.id),
    lengthCheck("clients_name_check", t.name, 1, 200),
    lengthCheck("clients_billing_email_check", t.billingEmail, 3, 254),
    lengthCheck("clients_address_check", t.address, 1, 500),
    gstinCheck("clients_gstin_check", t.gstin),
    tenantPolicy(),
  ],
).enableRLS();
