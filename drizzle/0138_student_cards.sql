CREATE TABLE "student_cards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"code" text NOT NULL,
	"issued_by_user_id" uuid NOT NULL,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"printed_at" timestamp with time zone,
	"blocked_at" timestamp with time zone,
	"blocked_by_user_id" uuid,
	"block_reason" text,
	"block_note" text,
	CONSTRAINT "student_cards_code_unique" UNIQUE("tenant_id","code"),
	CONSTRAINT "student_cards_code" CHECK ("student_cards"."code" ~ '^[A-Za-z0-9_-]{22}$'),
	CONSTRAINT "student_cards_blocked" CHECK (("student_cards"."blocked_at" is null) = ("student_cards"."blocked_by_user_id" is null) and ("student_cards"."blocked_at" is null) = ("student_cards"."block_reason" is null)),
	CONSTRAINT "student_cards_note" CHECK ("student_cards"."block_note" is null or ("student_cards"."blocked_at" is not null and char_length("student_cards"."block_note") between 1 and 200))
);
--> statement-breakpoint
ALTER TABLE "student_cards" ADD CONSTRAINT "student_cards_issued_by_user_id_users_id_fk" FOREIGN KEY ("issued_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_cards" ADD CONSTRAINT "student_cards_blocked_by_user_id_users_id_fk" FOREIGN KEY ("blocked_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_cards" ADD CONSTRAINT "student_cards_tenant_id_student_id_students_tenant_id_id_fk" FOREIGN KEY ("tenant_id","student_id") REFERENCES "public"."students"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "student_cards_one_working" ON "student_cards" USING btree ("tenant_id","student_id") WHERE "student_cards"."blocked_at" is null;--> statement-breakpoint
CREATE INDEX "student_cards_student_idx" ON "student_cards" USING btree ("tenant_id","student_id");