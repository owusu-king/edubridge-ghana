-- Safer bus trips (TRN-05 to TRN-09): history that cannot be rewritten. A child's getting on is never changed; getting
-- off, matching a typed name and cancelling are each done once; a cancelled mark never changes again; nothing is
-- deleted. A trip can be finished, and reopened by a child marked on after that (the audit log keeps each time).
GRANT UPDATE (left_received_at, student_id, matched_at, matched_by_user_id, extra, cancelled_at, cancelled_by_user_id, cancel_reason, cancel_note)
  ON transport_trip_marks TO edubridge_app;
--> statement-breakpoint
GRANT UPDATE (finished_at, finished_by_user_id, alerted_at) ON transport_trips TO edubridge_app;
--> statement-breakpoint
ALTER TABLE transport_trip_marks ADD CONSTRAINT transport_trip_marks_cancel_reason
  CHECK (cancel_reason in ('wrong_child', 'mistake', 'other'));
--> statement-breakpoint
CREATE FUNCTION transport_trip_mark_history() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD.cancelled_at IS NOT NULL THEN
    RAISE EXCEPTION 'a trip mark is cancelled once, then never changed or deleted' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.left_at IS NOT NULL AND (NEW.left_at, NEW.left_by_user_id, NEW.left_received_at)
      IS DISTINCT FROM (OLD.left_at, OLD.left_by_user_id, OLD.left_received_at) THEN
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
CREATE TRIGGER transport_trip_marks_history BEFORE UPDATE OR DELETE ON transport_trip_marks
  FOR EACH ROW EXECUTE FUNCTION transport_trip_mark_history();
--> statement-breakpoint
DROP FUNCTION transport_trip_mark_left_once();
