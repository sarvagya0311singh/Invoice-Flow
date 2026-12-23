CREATE TABLE "workspace_settings" (
	"workspace_id" uuid PRIMARY KEY NOT NULL,
	"legal_name" text NOT NULL,
	"address" text NOT NULL,
	"gstin" text,
	"time_zone" text DEFAULT 'Asia/Kolkata' NOT NULL,
	"invoice_prefix" text DEFAULT 'INV' NOT NULL,
	"default_tax_label" text DEFAULT 'GST' NOT NULL,
	"default_tax_rate_bps" integer DEFAULT 0 NOT NULL,
	"payment_terms_days" integer DEFAULT 15 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workspace_settings_legal_name_check" CHECK (char_length("workspace_settings"."legal_name") between 1 and 200),
	CONSTRAINT "workspace_settings_address_check" CHECK (char_length("workspace_settings"."address") between 1 and 500),
	CONSTRAINT "workspace_settings_gstin_check" CHECK ("workspace_settings"."gstin" ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
	CONSTRAINT "workspace_settings_time_zone_check" CHECK (char_length("workspace_settings"."time_zone") between 1 and 64),
	CONSTRAINT "workspace_settings_invoice_prefix_check" CHECK ("workspace_settings"."invoice_prefix" ~ '^[A-Z0-9]{1,4}$'),
	CONSTRAINT "workspace_settings_default_tax_label_check" CHECK (char_length("workspace_settings"."default_tax_label") between 1 and 30),
	CONSTRAINT "workspace_settings_default_tax_rate_bps_check" CHECK ("workspace_settings"."default_tax_rate_bps" between 0 and 10000),
	CONSTRAINT "workspace_settings_payment_terms_days_check" CHECK ("workspace_settings"."payment_terms_days" between 0 and 365)
);
--> statement-breakpoint
ALTER TABLE "workspace_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "workspace_settings" ADD CONSTRAINT "workspace_settings_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "auth"."organization"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "workspace_settings" AS PERMISSIVE FOR ALL TO "invoiceflow_app" USING (workspace_id = nullif(current_setting('app.workspace_id', true), '')::uuid) WITH CHECK (workspace_id = nullif(current_setting('app.workspace_id', true), '')::uuid);