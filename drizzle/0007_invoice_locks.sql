-- A sent invoice cannot be changed, even by a bug in our own code.
--
-- These triggers run AFTER each row changes. An error still undoes the whole
-- statement, but row-level security and foreign keys are checked first.
-- They only run for real changes: an update that changes nothing is harmless.

-- The status of an invoice, or null if it no longer exists. The shared lock
-- waits for anyone finalising it, so nothing can be added at the last moment.
CREATE FUNCTION "locked_invoice_status"(p_workspace uuid, p_invoice uuid) RETURNS text LANGUAGE sql VOLATILE AS $$
  SELECT status FROM public.invoices
  WHERE workspace_id = p_workspace AND id = p_invoice
  FOR SHARE;
$$;
--> statement-breakpoint
CREATE FUNCTION "protect_invoice"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  allowed public.invoices;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION 'Only a draft invoice can be deleted';
    END IF;
    RETURN NULL;
  END IF;

  IF OLD.status = 'draft' THEN
    IF NEW.status = 'void' THEN
      RAISE EXCEPTION 'A draft invoice cannot be voided';
    END IF;
    IF NEW.client_id <> OLD.client_id THEN
      RAISE EXCEPTION 'The client of an invoice cannot be changed';
    END IF;
    RETURN NULL;
  END IF;

  -- Start from the old row and copy only what voiding may change. Comparing the
  -- whole row means a column added later is protected without editing this.
  allowed := OLD;
  allowed.status := NEW.status;
  allowed.voided_at := NEW.voided_at;
  allowed.void_reason := NEW.void_reason;
  allowed.updated_at := NEW.updated_at;
  IF OLD.status <> 'sent' OR NEW.status <> 'void' OR NEW IS DISTINCT FROM allowed THEN
    RAISE EXCEPTION 'A % invoice cannot be changed', OLD.status;
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION "protect_invoice_line"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  current_status text;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    current_status := public.locked_invoice_status(OLD.workspace_id, OLD.invoice_id);
    -- Null means the invoice itself is being deleted, so it was a draft.
    IF current_status <> 'draft' THEN
      RAISE EXCEPTION 'The lines of a % invoice cannot be changed', current_status;
    END IF;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    current_status := public.locked_invoice_status(NEW.workspace_id, NEW.invoice_id);
    IF current_status <> 'draft' THEN
      RAISE EXCEPTION 'The lines of a % invoice cannot be changed', current_status;
    END IF;
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION "protect_invoice_time_entry"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  link public.invoice_time_entries;
  allowed public.invoice_time_entries;
  current_status text;
BEGIN
  IF TG_OP = 'INSERT' THEN link := NEW; ELSE link := OLD; END IF;
  SELECT public.locked_invoice_status(l.workspace_id, l.invoice_id) INTO current_status
  FROM public.invoice_lines l
  WHERE l.workspace_id = link.workspace_id AND l.id = link.line_id;

  IF TG_OP = 'UPDATE' THEN
    allowed := OLD;
    allowed.released_at := NEW.released_at;
    IF OLD.released_at IS NOT NULL OR NEW.released_at IS NULL
       OR NEW IS DISTINCT FROM allowed
       OR current_status IS DISTINCT FROM 'void' THEN
      RAISE EXCEPTION 'Invoiced time can only be released, once, by voiding';
    END IF;
    RETURN NULL;
  END IF;

  -- Null means the line itself is being deleted, and its own trigger checks that.
  IF current_status <> 'draft' THEN
    RAISE EXCEPTION 'The time on a % invoice cannot be changed', current_status;
  END IF;
  IF TG_OP = 'INSERT' AND NEW.released_at IS NOT NULL THEN
    RAISE EXCEPTION 'Time cannot be added as already released';
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "invoices_protect_update" AFTER UPDATE ON "invoices"
FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*) EXECUTE FUNCTION "protect_invoice"();
--> statement-breakpoint
CREATE TRIGGER "invoices_protect_delete" AFTER DELETE ON "invoices"
FOR EACH ROW EXECUTE FUNCTION "protect_invoice"();
--> statement-breakpoint
CREATE TRIGGER "invoice_lines_protect_update" AFTER UPDATE ON "invoice_lines"
FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*) EXECUTE FUNCTION "protect_invoice_line"();
--> statement-breakpoint
CREATE TRIGGER "invoice_lines_protect_insert_delete" AFTER INSERT OR DELETE ON "invoice_lines"
FOR EACH ROW EXECUTE FUNCTION "protect_invoice_line"();
--> statement-breakpoint
CREATE TRIGGER "invoice_time_entries_protect_update" AFTER UPDATE ON "invoice_time_entries"
FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*) EXECUTE FUNCTION "protect_invoice_time_entry"();
--> statement-breakpoint
CREATE TRIGGER "invoice_time_entries_protect_insert_delete" AFTER INSERT OR DELETE ON "invoice_time_entries"
FOR EACH ROW EXECUTE FUNCTION "protect_invoice_time_entry"();
