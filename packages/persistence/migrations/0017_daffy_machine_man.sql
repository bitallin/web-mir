ALTER TABLE "characters" ADD COLUMN "pvp_kills" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "characters" ADD COLUMN "pvp_deaths" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "characters" ADD COLUMN "honor" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "characters" ADD COLUMN "boss_kills" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "characters_realm_pvp_idx" ON "characters" USING btree ("realm_id","pvp_kills");--> statement-breakpoint
CREATE INDEX "characters_realm_boss_idx" ON "characters" USING btree ("realm_id","boss_kills");--> statement-breakpoint
ALTER TABLE "characters" ADD CONSTRAINT "characters_combat_counters_nonnegative" CHECK ("characters"."pvp_kills" >= 0 and "characters"."pvp_deaths" >= 0 and "characters"."honor" >= 0 and "characters"."boss_kills" >= 0);