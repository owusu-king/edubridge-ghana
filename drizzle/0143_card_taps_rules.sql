-- Card taps (TAP-04, TAP-06, TAP-07). How a child was marked off is set once, with the time; how they were marked on is
-- never changed. A card's code can be written to an NFC card again (the first one may be lost before it is used), but
-- not once the card is blocked, and locking is recorded once.
GRANT UPDATE (left_method, left_card_id) ON transport_trip_marks TO edubridge_app;
--> statement-breakpoint
GRANT UPDATE (chip_written_at, chip_written_by_user_id, chip_locked_at) ON student_cards TO edubridge_app;
--> statement-breakpoint
ALTER TABLE transport_trip_marks ADD CONSTRAINT transport_trip_marks_method_values
  CHECK (boarded_method in ('name', 'qr', 'nfc') and left_method in ('name', 'qr', 'nfc'));
--> statement-breakpoint
CREATE OR REPLACE FUNCTION transport_trip_mark_history() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD.cancelled_at IS NOT NULL THEN
    RAISE EXCEPTION 'a trip mark is cancelled once, then never changed or deleted' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.left_at IS NOT NULL
      AND (NEW.left_at, NEW.left_by_user_id, NEW.left_received_at, NEW.left_method, NEW.left_card_id)
      IS DISTINCT FROM (OLD.left_at, OLD.left_by_user_id, OLD.left_received_at, OLD.left_method, OLD.left_card_id) THEN
    RAISE EXCEPTION 'getting off is marked once' USING ERRCODE = 'check_violation';
  END IF;
  IF (NEW.student_id, NEW.matched_at, NEW.matched_by_user_id, NEW.extra)
      IS DISTINCT FROM (OLD.student_id, OLD.matched_at, OLD.matched_by_user_id, OLD.extra)
      AND (OLD.student_id IS NOT NULL OR NEW.student_id IS NULL OR NEW.matched_at IS NULL) THEN
    RAISE EXCEPTION 'a typed name is matched to a student once' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION student_card_block_once() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD.blocked_at IS NOT NULL THEN
    RAISE EXCEPTION 'a card is blocked once, then never changed or deleted' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.printed_at IS NOT NULL AND NEW.printed_at IS DISTINCT FROM OLD.printed_at THEN
    RAISE EXCEPTION 'a card is first printed once' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.chip_written_at IS NOT NULL AND NEW.chip_written_at IS NULL THEN
    RAISE EXCEPTION 'writing a card is not undone' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
