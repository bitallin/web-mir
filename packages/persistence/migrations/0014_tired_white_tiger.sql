CREATE TABLE "character_dungeon_entries" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"character_id" uuid NOT NULL,
	"dungeon_map_id" text NOT NULL,
	"period_key" text NOT NULL,
	"used" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "character_dungeon_entries_used_non_negative" CHECK ("character_dungeon_entries"."used" >= 0)
);
--> statement-breakpoint
ALTER TABLE "character_dungeon_entries" ADD CONSTRAINT "character_dungeon_entries_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "character_dungeon_entries_unique" ON "character_dungeon_entries" USING btree ("character_id","dungeon_map_id","period_key");