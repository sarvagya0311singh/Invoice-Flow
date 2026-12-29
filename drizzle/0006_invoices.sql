CREATE TABLE "invoice_counters" (
	"workspace_id" uuid NOT NULL,
	"series" text NOT NULL,
	"financial_year" text NOT NULL,
	"next_value" integer NOT NULL,
	CONSTRAINT "invoice_counters_pk" PRIMARY KEY("workspace_id","series","financial_year"),
	CONSTRAINT "invoice_counters_series_check" CHECK (char_length("invoice_counters"."series") between 1 and 30),
	CONSTRAINT "invoice_counters_financial_year_check" CHECK ("invoice_counters"."financial_year" ~ '^[0-9]{2}-[0-9]{2}$'),
	CONSTRAINT "invoice_counters_next_value_check" CHECK ("invoice_counters"."next_value" >= 1)
);
--> statement-breakpoint
ALTER TABLE "invoice_counters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "invoice_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"invoice_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"description" text NOT NULL,
	"quantity_minutes" integer,
	"quantity_milli" integer,
	"unit_price_paise" bigint NOT NULL,
	"amount_paise" bigint NOT NULL,
	CONSTRAINT "invoice_lines_workspace_id_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "invoice_lines_quantity_check" CHECK (num_nonnulls("invoice_lines"."quantity_minutes", "invoice_lines"."quantity_milli") = 1 and coalesce("invoice_lines"."quantity_minutes", "invoice_lines"."quantity_milli") > 0),
	CONSTRAINT "invoice_lines_unit_price_check" CHECK ("invoice_lines"."unit_price_paise" between 0 and 10000000000),
	CONSTRAINT "invoice_lines_amount_check" CHECK ("invoice_lines"."amount_paise" between 0 and 10000000000),
	CONSTRAINT "invoice_lines_description_check" CHECK (char_length("invoice_lines"."description") between 1 and 500)
);
--> statement-breakpoint
ALTER TABLE "invoice_lines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "invoice_time_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"line_id" uuid NOT NULL,
	"time_entry_id" uuid NOT NULL,
	"released_at" timestamp with time zone,
	CONSTRAINT "invoice_time_entries_workspace_id_id_unique" UNIQUE("workspace_id","id")
);
--> statement-breakpoint
ALTER TABLE "invoice_time_entries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"number" text,
	"issue_date" date,
	"due_date" date,
	"payment_terms_days" integer NOT NULL,
	"notes" text,
	"discount_bps" integer,
	"discount_fixed_paise" bigint,
	"tax_label" text NOT NULL,
	"tax_rate_bps" integer NOT NULL,
	"subtotal_paise" bigint DEFAULT 0 NOT NULL,
	"discount_paise" bigint DEFAULT 0 NOT NULL,
	"tax_paise" bigint DEFAULT 0 NOT NULL,
	"total_paise" bigint DEFAULT 0 NOT NULL,
	"seller_snapshot" jsonb,
	"client_snapshot" jsonb,
	"sent_at" timestamp with time zone,
	"voided_at" timestamp with time zone,
	"void_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoices_workspace_id_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "invoices_number_unique" UNIQUE("workspace_id","number"),
	CONSTRAINT "invoices_state_check" CHECK (("invoices"."status" = 'draft' and num_nonnulls("invoices"."number", "invoices"."issue_date", "invoices"."due_date", "invoices"."seller_snapshot", "invoices"."client_snapshot", "invoices"."sent_at") = 0)
        or ("invoices"."status" in ('sent', 'void') and num_nulls("invoices"."number", "invoices"."issue_date", "invoices"."due_date", "invoices"."seller_snapshot", "invoices"."client_snapshot", "invoices"."sent_at") = 0)),
	CONSTRAINT "invoices_void_check" CHECK (("invoices"."status" = 'void') = ("invoices"."voided_at" is not null) and ("invoices"."status" = 'void') = ("invoices"."void_reason" is not null)),
	CONSTRAINT "invoices_discount_input_check" CHECK (num_nonnulls("invoices"."discount_bps", "invoices"."discount_fixed_paise") <= 1),
	CONSTRAINT "invoices_discount_bps_check" CHECK ("invoices"."discount_bps" between 0 and 10000),
	CONSTRAINT "invoices_discount_fixed_check" CHECK ("invoices"."discount_fixed_paise" between 0 and 10000000000),
	CONSTRAINT "invoices_totals_check" CHECK ("invoices"."subtotal_paise" >= 0 and "invoices"."discount_paise" between 0 and "invoices"."subtotal_paise" and "invoices"."tax_paise" >= 0
        and "invoices"."total_paise" = "invoices"."subtotal_paise" - "invoices"."discount_paise" + "invoices"."tax_paise" and "invoices"."total_paise" <= 10000000000),
	CONSTRAINT "invoices_tax_rate_check" CHECK ("invoices"."tax_rate_bps" between 0 and 10000),
	CONSTRAINT "invoices_payment_terms_check" CHECK ("invoices"."payment_terms_days" between 0 and 365),
	CONSTRAINT "invoices_number_check" CHECK (char_length("invoices"."number") between 1 and 16),
	CONSTRAINT "invoices_tax_label_check" CHECK (char_length("invoices"."tax_label") between 1 and 30),
	CONSTRAINT "invoices_notes_check" CHECK (char_length("invoices"."notes") between 1 and 1000),
	CONSTRAINT "invoices_void_reason_check" CHECK (char_length("invoices"."void_reason") between 1 and 500)
);
--> statement-breakpoint
ALTER TABLE "invoices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "invoice_counters" ADD CONSTRAINT "invoice_counters_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "auth"."organization"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_invoice_fk" FOREIGN KEY ("workspace_id","invoice_id") REFERENCES "public"."invoices"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_time_entries" ADD CONSTRAINT "invoice_time_entries_line_fk" FOREIGN KEY ("workspace_id","line_id") REFERENCES "public"."invoice_lines"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_time_entries" ADD CONSTRAINT "invoice_time_entries_time_entry_fk" FOREIGN KEY ("workspace_id","time_entry_id") REFERENCES "public"."time_entries"("workspace_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "auth"."organization"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_client_fk" FOREIGN KEY ("workspace_id","client_id") REFERENCES "public"."clients"("workspace_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "invoice_lines_invoice_idx" ON "invoice_lines" USING btree ("workspace_id","invoice_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "invoice_time_entries_billed_once" ON "invoice_time_entries" USING btree ("workspace_id","time_entry_id") WHERE "invoice_time_entries"."released_at" is null;--> statement-breakpoint
CREATE INDEX "invoice_time_entries_line_idx" ON "invoice_time_entries" USING btree ("workspace_id","line_id");--> statement-breakpoint
CREATE INDEX "invoice_time_entries_time_idx" ON "invoice_time_entries" USING btree ("workspace_id","time_entry_id");--> statement-breakpoint
CREATE INDEX "invoices_client_idx" ON "invoices" USING btree ("workspace_id","client_id");--> statement-breakpoint
CREATE INDEX "invoices_list_idx" ON "invoices" USING btree ("workspace_id","created_at","id");--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "invoice_counters" AS PERMISSIVE FOR ALL TO "invoiceflow_app" USING (workspace_id = nullif(current_setting('app.workspace_id', true), '')::uuid) WITH CHECK (workspace_id = nullif(current_setting('app.workspace_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "invoice_lines" AS PERMISSIVE FOR ALL TO "invoiceflow_app" USING (workspace_id = nullif(current_setting('app.workspace_id', true), '')::uuid) WITH CHECK (workspace_id = nullif(current_setting('app.workspace_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "invoice_time_entries" AS PERMISSIVE FOR ALL TO "invoiceflow_app" USING (workspace_id = nullif(current_setting('app.workspace_id', true), '')::uuid) WITH CHECK (workspace_id = nullif(current_setting('app.workspace_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "invoices" AS PERMISSIVE FOR ALL TO "invoiceflow_app" USING (workspace_id = nullif(current_setting('app.workspace_id', true), '')::uuid) WITH CHECK (workspace_id = nullif(current_setting('app.workspace_id', true), '')::uuid);