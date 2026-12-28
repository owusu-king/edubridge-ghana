ALTER TABLE "student_cards" ADD COLUMN "chip_written_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "student_cards" ADD COLUMN "chip_written_by_user_id" uuid;
--> statement-breakpoint
ALTER TABLE "student_cards" ADD COLUMN "chip_locked_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "transport_trip_marks" ADD COLUMN "boarded_method" text DEFAULT 'name' NOT NULL;
--> statement-breakpoint
ALTER TABLE "transport_trip_marks" ADD COLUMN "boarded_card_id" uuid;
--> statement-breakpoint
ALTER TABLE "transport_trip_marks" ADD COLUMN "left_method" text;
--> statement-breakpoint
ALTER TABLE "transport_trip_marks" ADD COLUMN "left_card_id" uuid;
--> statement-breakpoint
ALTER TABLE "student_cards" ADD CONSTRAINT "student_cards_chip_written_by_user_id_users_id_fk" FOREIGN KEY ("chip_written_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "student_cards" ADD CONSTRAINT "student_cards_student_id_unique" UNIQUE("tenant_id","student_id","id");
--> statement-breakpoint
ALTER TABLE "transport_trip_marks" ADD CONSTRAINT "transport_trip_marks_boarded_card_fk" FOREIGN KEY ("tenant_id","student_id","boarded_card_id") REFERENCES "public"."student_cards"("tenant_id","student_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "transport_trip_marks" ADD CONSTRAINT "transport_trip_marks_left_card_fk" FOREIGN KEY ("tenant_id","student_id","left_card_id") REFERENCES "public"."student_cards"("tenant_id","student_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "student_cards" ADD CONSTRAINT "student_cards_chip" CHECK (("student_cards"."chip_written_at" is null) = ("student_cards"."chip_written_by_user_id" is null) and ("student_cards"."chip_locked_at" is null or "student_cards"."chip_written_at" is not null));
--> statement-breakpoint
-- Marks made so far were made by name. Their history trigger refuses changes to cancelled marks, so it is off for this
-- one update, as is row-level security (no school is chosen during a migration).
ALTER TABLE "transport_trip_marks" DISABLE TRIGGER transport_trip_marks_history;
--> statement-breakpoint
ALTER TABLE "transport_trip_marks" NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
UPDATE "transport_trip_marks" SET "left_method" = 'name' WHERE "left_at" IS NOT NULL;
--> statement-breakpoint
ALTER TABLE "transport_trip_marks" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "transport_trip_marks" ENABLE TRIGGER transport_trip_marks_history;
--> statement-breakpoint
ALTER TABLE "transport_trip_marks" ADD CONSTRAINT "transport_trip_marks_method" CHECK (("transport_trip_marks"."boarded_method" = 'name') = ("transport_trip_marks"."boarded_card_id" is null) and ("transport_trip_marks"."left_method" is null) = ("transport_trip_marks"."left_at" is null) and (coalesce("transport_trip_marks"."left_method", 'name') = 'name') = ("transport_trip_marks"."left_card_id" is null) and ("transport_trip_marks"."student_id" is not null or ("transport_trip_marks"."boarded_card_id" is null and "transport_trip_marks"."left_card_id" is null)));
