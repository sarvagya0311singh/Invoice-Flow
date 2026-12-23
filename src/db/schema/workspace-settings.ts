import { sql } from "drizzle-orm";
import {
  check,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { tenantPolicy } from "../tenant";
import { organization } from "./auth";

export const workspaceSettings = pgTable(
  "workspace_settings",
  {
    workspaceId: uuid("workspace_id")
      .primaryKey()
      .references(() => organization.id, { onDelete: "restrict" }),
    legalName: text("legal_name").notNull(),
    address: text("address").notNull(),
    gstin: text("gstin"),
    timeZone: text("time_zone").notNull().default("Asia/Kolkata"),
    invoicePrefix: text("invoice_prefix").notNull().default("INV"),
    defaultTaxLabel: text("default_tax_label").notNull().default("GST"),
    defaultTaxRateBps: integer("default_tax_rate_bps").notNull().default(0),
    paymentTermsDays: integer("payment_terms_days").notNull().default(15),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  // The same limits as src/settings/schema.ts, in case a bug skips that check.
  (t) => [
    check(
      "workspace_settings_legal_name_check",
      sql`char_length(${t.legalName}) between 1 and 200`,
    ),
    check(
      "workspace_settings_address_check",
      sql`char_length(${t.address}) between 1 and 500`,
    ),
    check(
      "workspace_settings_gstin_check",
      sql`${t.gstin} ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'`,
    ),
    check(
      "workspace_settings_time_zone_check",
      sql`char_length(${t.timeZone}) between 1 and 64`,
    ),
    check(
      "workspace_settings_invoice_prefix_check",
      sql`${t.invoicePrefix} ~ '^[A-Z0-9]{1,4}$'`,
    ),
    check(
      "workspace_settings_default_tax_label_check",
      sql`char_length(${t.defaultTaxLabel}) between 1 and 30`,
    ),
    check(
      "workspace_settings_default_tax_rate_bps_check",
      sql`${t.defaultTaxRateBps} between 0 and 10000`,
    ),
    check(
      "workspace_settings_payment_terms_days_check",
      sql`${t.paymentTermsDays} between 0 and 365`,
    ),
    tenantPolicy(),
  ],
).enableRLS();
