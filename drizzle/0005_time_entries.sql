CREATE TABLE "time_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"work_date" date NOT NULL,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"duration_minutes" integer,
	"billable" boolean NOT NULL,
	"rate_paise" bigint,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "time_entries_workspace_id_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "time_entries_state_check" CHECK (("time_entries"."duration_minutes" is null and "time_entries"."started_at" is not null and "time_entries"."ended_at" is null and "time_entries"."rate_paise" is null)
        or ("time_entries"."duration_minutes" is not null and "time_entries"."duration_minutes" between 1 and 1440 and ("time_entries"."started_at" is null) = ("time_entries"."ended_at" is null) and ("time_entries"."rate_paise" is not null) = "time_entries"."billable")),
	CONSTRAINT "time_entries_order_check" CHECK ("time_entries"."ended_at" >= "time_entries"."started_at"),
	CONSTRAINT "time_entries_rate_check" CHECK ("time_entries"."rate_paise" between 1 and 10000000000),
	CONSTRAINT "time_entries_note_check" CHECK (char_length("time_entries"."note") between 1 and 500)
);
--> statement-breakpoint
ALTER TABLE "time_entries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "auth"."organization"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_project_fk" FOREIGN KEY ("workspace_id","project_id") REFERENCES "public"."projects"("workspace_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "time_entries_one_running_timer" ON "time_entries" USING btree ("workspace_id","user_id") WHERE "time_entries"."duration_minutes" is null;--> statement-breakpoint
CREATE INDEX "time_entries_week_idx" ON "time_entries" USING btree ("workspace_id","user_id","work_date");--> statement-breakpoint
CREATE INDEX "time_entries_team_idx" ON "time_entries" USING btree ("workspace_id","work_date","created_at");--> statement-breakpoint
CREATE INDEX "time_entries_project_idx" ON "time_entries" USING btree ("workspace_id","project_id");--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "time_entries" AS PERMISSIVE FOR ALL TO "invoiceflow_app" USING (workspace_id = nullif(current_setting('app.workspace_id', true), '')::uuid) WITH CHECK (workspace_id = nullif(current_setting('app.workspace_id', true), '')::uuid);