CREATE TABLE "mail_attachments" (
	"mail_message_id" uuid NOT NULL,
	"item_instance_id" uuid NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "mail_attachments_mail_message_id_position_pk" PRIMARY KEY("mail_message_id","position"),
	CONSTRAINT "mail_attachments_position_check" CHECK ("mail_attachments"."position" >= 0 AND "mail_attachments"."position" <= 7)
);
--> statement-breakpoint
CREATE TABLE "mail_messages" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"recipient_character_id" uuid NOT NULL,
	"sender" text DEFAULT 'system' NOT NULL,
	"sender_name" text NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"gold" integer DEFAULT 0 NOT NULL,
	"source_listing_id" uuid,
	"read_at" timestamp with time zone,
	"claimed_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mail_messages_gold_check" CHECK ("mail_messages"."gold" >= 0 AND "mail_messages"."gold" <= 1000000),
	CONSTRAINT "mail_messages_sender_check" CHECK ("mail_messages"."sender" IN ('system', 'auction'))
);
--> statement-breakpoint
ALTER TABLE "item_instances" DROP CONSTRAINT "item_instances_placement_check";--> statement-breakpoint
ALTER TABLE "mail_attachments" ADD CONSTRAINT "mail_attachments_mail_message_id_mail_messages_id_fk" FOREIGN KEY ("mail_message_id") REFERENCES "public"."mail_messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mail_attachments" ADD CONSTRAINT "mail_attachments_item_instance_id_item_instances_id_fk" FOREIGN KEY ("item_instance_id") REFERENCES "public"."item_instances"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mail_messages" ADD CONSTRAINT "mail_messages_recipient_character_id_characters_id_fk" FOREIGN KEY ("recipient_character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mail_messages" ADD CONSTRAINT "mail_messages_source_listing_id_auction_listings_id_fk" FOREIGN KEY ("source_listing_id") REFERENCES "public"."auction_listings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "mail_attachments_item_unique" ON "mail_attachments" USING btree ("item_instance_id");--> statement-breakpoint
CREATE UNIQUE INDEX "mail_messages_source_listing_unique" ON "mail_messages" USING btree ("source_listing_id") WHERE "mail_messages"."source_listing_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "mail_messages_recipient_idx" ON "mail_messages" USING btree ("recipient_character_id","deleted_at","created_at");--> statement-breakpoint
ALTER TABLE "item_instances" ADD CONSTRAINT "item_instances_placement_check" CHECK ((
        ("item_instances"."container" = 'inventory' AND "item_instances"."character_id" IS NOT NULL
          AND "item_instances"."slot_index" IS NOT NULL AND "item_instances"."equip_slot" IS NULL)
        OR ("item_instances"."container" = 'equipment' AND "item_instances"."character_id" IS NOT NULL
          AND "item_instances"."equip_slot" IS NOT NULL AND "item_instances"."slot_index" IS NULL)
        OR ("item_instances"."container" = 'ground' AND "item_instances"."character_id" IS NULL
          AND "item_instances"."slot_index" IS NULL AND "item_instances"."equip_slot" IS NULL)
        OR ("item_instances"."container" = 'auction' AND "item_instances"."character_id" IS NOT NULL
          AND "item_instances"."slot_index" IS NULL AND "item_instances"."equip_slot" IS NULL)
        OR ("item_instances"."container" = 'mail' AND "item_instances"."character_id" IS NOT NULL
          AND "item_instances"."slot_index" IS NULL AND "item_instances"."equip_slot" IS NULL)
      ));