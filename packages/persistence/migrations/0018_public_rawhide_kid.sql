CREATE TABLE "pvp_kill_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"killer_id" uuid NOT NULL,
	"victim_id" uuid NOT NULL,
	"death_id" uuid NOT NULL,
	"honor_awarded" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pvp_kill_events_honor_nonnegative" CHECK ("pvp_kill_events"."honor_awarded" >= 0)
);
--> statement-breakpoint
ALTER TABLE "pvp_kill_events" ADD CONSTRAINT "pvp_kill_events_killer_id_characters_id_fk" FOREIGN KEY ("killer_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pvp_kill_events" ADD CONSTRAINT "pvp_kill_events_victim_id_characters_id_fk" FOREIGN KEY ("victim_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "pvp_kill_events_death_unique" ON "pvp_kill_events" USING btree ("death_id");--> statement-breakpoint
CREATE INDEX "pvp_kill_events_pair_idx" ON "pvp_kill_events" USING btree ("killer_id","victim_id","created_at");