ALTER TABLE "mail_messages" DROP CONSTRAINT "mail_messages_sender_check";--> statement-breakpoint
ALTER TABLE "mail_messages" ADD COLUMN "sender_character_id" uuid;--> statement-breakpoint
ALTER TABLE "mail_messages" ADD CONSTRAINT "mail_messages_sender_character_id_characters_id_fk" FOREIGN KEY ("sender_character_id") REFERENCES "public"."characters"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mail_messages_sender_character_idx" ON "mail_messages" USING btree ("sender_character_id") WHERE "mail_messages"."sender_character_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "mail_messages" ADD CONSTRAINT "mail_messages_sender_check" CHECK ("mail_messages"."sender" IN ('system', 'auction', 'player'));