-- Student ID cards (SID): tenant isolation, and history that cannot be rewritten. A card is put in a print file for
-- the first time once and blocked once; its student and code never change, a blocked card never changes again, and
-- nothing is deleted.
GRANT SELECT, INSERT ON student_cards TO edubridge_app;
--> statement-breakpoint
GRANT UPDATE (printed_at, blocked_at, blocked_by_user_id, block_reason, block_note) ON student_cards TO edubridge_app;
--> statement-breakpoint
ALTER TABLE student_cards ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE student_cards FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY student_cards_tenant ON student_cards
  USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());
--> statement-breakpoint
ALTER TABLE student_cards ADD CONSTRAINT student_cards_block_reason
  CHECK (block_reason in ('lost', 'stolen', 'damaged', 'details', 'other'));
--> statement-breakpoint
CREATE FUNCTION student_card_block_once() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD.blocked_at IS NOT NULL THEN
    RAISE EXCEPTION 'a card is blocked once, then never changed or deleted' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.printed_at IS NOT NULL AND NEW.printed_at IS DISTINCT FROM OLD.printed_at THEN
    RAISE EXCEPTION 'a card is first printed once' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER student_cards_block_once BEFORE UPDATE OR DELETE ON student_cards
  FOR EACH ROW EXECUTE FUNCTION student_card_block_once();
