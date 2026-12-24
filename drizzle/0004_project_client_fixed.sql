-- A project's client cannot change after creation. Invoices will rely on this.
CREATE FUNCTION "refuse_project_client_change"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'The client of a project cannot be changed';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "projects_client_fixed" BEFORE UPDATE ON "projects"
FOR EACH ROW WHEN (OLD."client_id" IS DISTINCT FROM NEW."client_id")
EXECUTE FUNCTION "refuse_project_client_change"();
