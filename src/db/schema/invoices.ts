import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { MAX_PAISE } from "../../lib/money";
import { lengthCheck } from "../checks";
import { tenantPolicy } from "../tenant";
import { organization } from "./auth";
import { clients } from "./clients";
import { timeEntries } from "./time-entries";

// Triggers in migration 0007 stop any change to a sent invoice, its lines and
// its time links, except voiding. Read that file before changing these tables.

export const INVOICE_STATUSES = ["draft", "sent", "void"] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

/** Copies made when the invoice is finalised, so later edits cannot change it. */
export type SellerSnapshot = {
  legalName: string;
  address: string;
  gstin: string | null;
};
export type ClientSnapshot = {
  name: string;
  billingEmail: string;
  address: string | null;
  gstin: string | null;
};

const maxPaise = sql.raw(`${MAX_PAISE}`);
const paise = (name: string) => bigint(name, { mode: "number" });

export const invoices = pgTable(
  "invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "restrict" }),
    // Never changes after creation: a trigger refuses it.
    clientId: uuid("client_id").notNull(),
    status: text("status", { enum: INVOICE_STATUSES })
      .notNull()
      .default("draft"),
    /** Null while a draft. Assigned once, when the invoice is finalised. */
    number: text("number"),
    issueDate: date("issue_date", { mode: "string" }),
    dueDate: date("due_date", { mode: "string" }),
    paymentTermsDays: integer("payment_terms_days").notNull(),
    notes: text("notes"),
    // What the person typed: a percentage, a fixed amount, or neither.
    discountBps: integer("discount_bps"),
    discountFixedPaise: paise("discount_fixed_paise"),
    taxLabel: text("tax_label").notNull(),
    taxRateBps: integer("tax_rate_bps").notNull(),
    // Only src/invoices/totals.ts works these out.
    subtotalPaise: paise("subtotal_paise").notNull().default(0),
    discountPaise: paise("discount_paise").notNull().default(0),
    taxPaise: paise("tax_paise").notNull().default(0),
    totalPaise: paise("total_paise").notNull().default(0),
    sellerSnapshot: jsonb("seller_snapshot").$type<SellerSnapshot>(),
    clientSnapshot: jsonb("client_snapshot").$type<ClientSnapshot>(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidReason: text("void_reason"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  // The same limits as src/invoices/schema.ts, in case a bug skips that check.
  (t) => [
    unique("invoices_workspace_id_id_unique").on(t.workspaceId, t.id),
    unique("invoices_number_unique").on(t.workspaceId, t.number),
    foreignKey({
      name: "invoices_client_fk",
      columns: [t.workspaceId, t.clientId],
      foreignColumns: [clients.workspaceId, clients.id],
    }).onDelete("restrict"),
    index("invoices_client_idx").on(t.workspaceId, t.clientId),
    index("invoices_list_idx").on(t.workspaceId, t.createdAt, t.id),
    check(
      "invoices_state_check",
      sql`(${t.status} = 'draft' and num_nonnulls(${t.number}, ${t.issueDate}, ${t.dueDate}, ${t.sellerSnapshot}, ${t.clientSnapshot}, ${t.sentAt}) = 0)
        or (${t.status} in ('sent', 'void') and num_nulls(${t.number}, ${t.issueDate}, ${t.dueDate}, ${t.sellerSnapshot}, ${t.clientSnapshot}, ${t.sentAt}) = 0)`,
    ),
    check(
      "invoices_void_check",
      sql`(${t.status} = 'void') = (${t.voidedAt} is not null) and (${t.status} = 'void') = (${t.voidReason} is not null)`,
    ),
    check(
      "invoices_discount_input_check",
      sql`num_nonnulls(${t.discountBps}, ${t.discountFixedPaise}) <= 1`,
    ),
    check(
      "invoices_discount_bps_check",
      sql`${t.discountBps} between 0 and 10000`,
    ),
    check(
      "invoices_discount_fixed_check",
      sql`${t.discountFixedPaise} between 0 and ${maxPaise}`,
    ),
    check(
      "invoices_totals_check",
      sql`${t.subtotalPaise} >= 0 and ${t.discountPaise} between 0 and ${t.subtotalPaise} and ${t.taxPaise} >= 0
        and ${t.totalPaise} = ${t.subtotalPaise} - ${t.discountPaise} + ${t.taxPaise} and ${t.totalPaise} <= ${maxPaise}`,
    ),
    check("invoices_tax_rate_check", sql`${t.taxRateBps} between 0 and 10000`),
    check(
      "invoices_payment_terms_check",
      sql`${t.paymentTermsDays} between 0 and 365`,
    ),
    lengthCheck("invoices_number_check", t.number, 1, 16),
    lengthCheck("invoices_tax_label_check", t.taxLabel, 1, 30),
    lengthCheck("invoices_notes_check", t.notes, 1, 1000),
    lengthCheck("invoices_void_reason_check", t.voidReason, 1, 500),
    tenantPolicy(),
  ],
).enableRLS();

export const invoiceLines = pgTable(
  "invoice_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    invoiceId: uuid("invoice_id").notNull(),
    position: integer("position").notNull(),
    description: text("description").notNull(),
    /** Set on lines made from tracked time. The price is then per hour. */
    quantityMinutes: integer("quantity_minutes"),
    /** Set on lines typed by hand, in thousandths: 1500 is 1.5. */
    quantityMilli: integer("quantity_milli"),
    unitPricePaise: paise("unit_price_paise").notNull(),
    amountPaise: paise("amount_paise").notNull(),
  },
  (t) => [
    unique("invoice_lines_workspace_id_id_unique").on(t.workspaceId, t.id),
    foreignKey({
      name: "invoice_lines_invoice_fk",
      columns: [t.workspaceId, t.invoiceId],
      foreignColumns: [invoices.workspaceId, invoices.id],
    }).onDelete("cascade"),
    index("invoice_lines_invoice_idx").on(
      t.workspaceId,
      t.invoiceId,
      t.position,
    ),
    check(
      "invoice_lines_quantity_check",
      sql`num_nonnulls(${t.quantityMinutes}, ${t.quantityMilli}) = 1 and coalesce(${t.quantityMinutes}, ${t.quantityMilli}) > 0`,
    ),
    check(
      "invoice_lines_unit_price_check",
      sql`${t.unitPricePaise} between 0 and ${maxPaise}`,
    ),
    check(
      "invoice_lines_amount_check",
      sql`${t.amountPaise} between 0 and ${maxPaise}`,
    ),
    lengthCheck("invoice_lines_description_check", t.description, 1, 500),
    tenantPolicy(),
  ],
).enableRLS();

/** Which time entries a line bills. */
export const invoiceTimeEntries = pgTable(
  "invoice_time_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    lineId: uuid("line_id").notNull(),
    timeEntryId: uuid("time_entry_id").notNull(),
    /** Set when the invoice is voided. The time can then be billed again. */
    releasedAt: timestamp("released_at", { withTimezone: true }),
  },
  (t) => [
    unique("invoice_time_entries_workspace_id_id_unique").on(
      t.workspaceId,
      t.id,
    ),
    foreignKey({
      name: "invoice_time_entries_line_fk",
      columns: [t.workspaceId, t.lineId],
      foreignColumns: [invoiceLines.workspaceId, invoiceLines.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "invoice_time_entries_time_entry_fk",
      columns: [t.workspaceId, t.timeEntryId],
      foreignColumns: [timeEntries.workspaceId, timeEntries.id],
    }).onDelete("restrict"),
    // This is what stops the same time being billed twice.
    uniqueIndex("invoice_time_entries_billed_once")
      .on(t.workspaceId, t.timeEntryId)
      .where(sql`${t.releasedAt} is null`),
    index("invoice_time_entries_line_idx").on(t.workspaceId, t.lineId),
    index("invoice_time_entries_time_idx").on(t.workspaceId, t.timeEntryId),
    tenantPolicy(),
  ],
).enableRLS();

/** The next number for each series and financial year. */
export const invoiceCounters = pgTable(
  "invoice_counters",
  {
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "restrict" }),
    /** What is being numbered, such as "invoice". Not the prefix. */
    series: text("series").notNull(),
    /** Such as "26-27". */
    financialYear: text("financial_year").notNull(),
    nextValue: integer("next_value").notNull(),
  },
  (t) => [
    primaryKey({
      name: "invoice_counters_pk",
      columns: [t.workspaceId, t.series, t.financialYear],
    }),
    lengthCheck("invoice_counters_series_check", t.series, 1, 30),
    check(
      "invoice_counters_financial_year_check",
      sql`${t.financialYear} ~ '^[0-9]{2}-[0-9]{2}$'`,
    ),
    check("invoice_counters_next_value_check", sql`${t.nextValue} >= 1`),
    tenantPolicy(),
  ],
).enableRLS();
