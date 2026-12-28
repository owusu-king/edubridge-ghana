ALTER TABLE "transport_trip_marks" DROP CONSTRAINT "transport_trip_marks_left";
--> statement-breakpoint
ALTER TABLE "transport_trip_marks" DROP CONSTRAINT "transport_trip_marks_trip_id_student_id_pk";
--> statement-breakpoint
ALTER TABLE "transport_trip_marks" ALTER COLUMN "student_id" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "transport_settings" ADD COLUMN "morning_finish_by" text DEFAULT '09:00';
--> statement-breakpoint
ALTER TABLE "transport_settings" ADD COLUMN "afternoon_finish_by" text DEFAULT '18:00';
--> statement-breakpoint
ALTER TABLE "transport_trip_marks" ADD COLUMN "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL;
--> statement-breakpoint
ALTER TABLE "transport_trip_marks" ADD COLUMN "rider_name" text;
--> statement-breakpoint
ALTER TABLE "transport_trip_marks" ADD COLUMN "matched_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "transport_trip_marks" ADD COLUMN "matched_by_user_id" uuid;
--> statement-breakpoint
ALTER TABLE "transport_trip_marks" ADD COLUMN "extra" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "transport_trip_marks" ADD COLUMN "received_at" timestamp with time zone DEFAULT now() NOT NULL;
--> statement-breakpoint
ALTER TABLE "transport_trip_marks" ADD COLUMN "left_received_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "transport_trip_marks" ADD COLUMN "cancelled_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "transport_trip_marks" ADD COLUMN "cancelled_by_user_id" uuid;
--> statement-breakpoint
ALTER TABLE "transport_trip_marks" ADD COLUMN "cancel_reason" text;
--> statement-breakpoint
ALTER TABLE "transport_trip_marks" ADD COLUMN "cancel_note" text;
--> statement-breakpoint
ALTER TABLE "transport_trip_marks" ADD COLUMN "carried_from_id" uuid;
--> statement-breakpoint
ALTER TABLE "transport_trips" ADD COLUMN "finished_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "transport_trips" ADD COLUMN "finished_by_user_id" uuid;
--> statement-breakpoint
ALTER TABLE "transport_trips" ADD COLUMN "alerted_at" timestamp with time zone;
--> statement-breakpoint
-- Marks made before now were sent as they were made. The old "marked once" trigger is replaced in the next migration;
-- row security is lifted for the owner only while the times are filled in.
DROP TRIGGER transport_trip_marks_left_once ON transport_trip_marks;
--> statement-breakpoint
ALTER TABLE transport_trip_marks NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
UPDATE transport_trip_marks SET received_at = boarded_at, left_received_at = left_at;
--> statement-breakpoint
ALTER TABLE transport_trip_marks FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "transport_trip_marks" ADD CONSTRAINT "transport_trip_marks_matched_by_user_id_users_id_fk" FOREIGN KEY ("matched_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "transport_trip_marks" ADD CONSTRAINT "transport_trip_marks_cancelled_by_user_id_users_id_fk" FOREIGN KEY ("cancelled_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "transport_trip_marks" ADD CONSTRAINT "transport_trip_marks_tenant_id_unique" UNIQUE("tenant_id","id");
--> statement-breakpoint
ALTER TABLE "transport_trip_marks" ADD CONSTRAINT "transport_trip_marks_carried_fk" FOREIGN KEY ("tenant_id","carried_from_id") REFERENCES "public"."transport_trip_marks"("tenant_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "transport_trips" ADD CONSTRAINT "transport_trips_finished_by_user_id_users_id_fk" FOREIGN KEY ("finished_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "transport_trip_marks_one_open" ON "transport_trip_marks" USING btree ("trip_id","student_id") WHERE "transport_trip_marks"."cancelled_at" is null;
--> statement-breakpoint
CREATE INDEX "transport_trip_marks_trip_idx" ON "transport_trip_marks" USING btree ("tenant_id","trip_id");
--> statement-breakpoint
ALTER TABLE "transport_settings" ADD CONSTRAINT "transport_settings_finish_by" CHECK (("transport_settings"."morning_finish_by" is null or "transport_settings"."morning_finish_by" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') and ("transport_settings"."afternoon_finish_by" is null or "transport_settings"."afternoon_finish_by" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'));
--> statement-breakpoint
ALTER TABLE "transport_trip_marks" ADD CONSTRAINT "transport_trip_marks_rider" CHECK (("transport_trip_marks"."student_id" is not null or "transport_trip_marks"."rider_name" is not null) and coalesce(char_length("transport_trip_marks"."rider_name"), 1) between 1 and 120);
--> statement-breakpoint
ALTER TABLE "transport_trip_marks" ADD CONSTRAINT "transport_trip_marks_matched" CHECK (("transport_trip_marks"."matched_at" is null) = ("transport_trip_marks"."matched_by_user_id" is null) and ("transport_trip_marks"."matched_at" is null or ("transport_trip_marks"."student_id" is not null and "transport_trip_marks"."rider_name" is not null)));
--> statement-breakpoint
ALTER TABLE "transport_trip_marks" ADD CONSTRAINT "transport_trip_marks_cancelled" CHECK (("transport_trip_marks"."cancelled_at" is null) = ("transport_trip_marks"."cancelled_by_user_id" is null) and ("transport_trip_marks"."cancelled_at" is null) = ("transport_trip_marks"."cancel_reason" is null) and ("transport_trip_marks"."cancel_note" is null or ("transport_trip_marks"."cancelled_at" is not null and char_length("transport_trip_marks"."cancel_note") between 1 and 200)));
--> statement-breakpoint
ALTER TABLE "transport_trip_marks" ADD CONSTRAINT "transport_trip_marks_left" CHECK (("transport_trip_marks"."left_at" is null) = ("transport_trip_marks"."left_by_user_id" is null) and ("transport_trip_marks"."left_at" is null) = ("transport_trip_marks"."left_received_at" is null));
--> statement-breakpoint
ALTER TABLE "transport_trips" ADD CONSTRAINT "transport_trips_finished" CHECK (("transport_trips"."finished_at" is null) = ("transport_trips"."finished_by_user_id" is null));
