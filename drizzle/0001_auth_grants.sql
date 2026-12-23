CREATE UNIQUE INDEX "member_organization_user_unique" ON "auth"."member" ("organization_id", "user_id");
--> statement-breakpoint
GRANT USAGE ON SCHEMA "auth" TO invoiceflow_auth;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA "auth" TO invoiceflow_auth;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA "auth" GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO invoiceflow_auth;
