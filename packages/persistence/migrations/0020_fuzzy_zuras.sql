CREATE TABLE "auction_listings" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"realm_id" uuid NOT NULL,
	"seller_character_id" uuid NOT NULL,
	"item_instance_id" uuid,
	"item_template_id" text NOT NULL,
	"item_quantity" integer NOT NULL,
	"item_enhancement_level" integer DEFAULT 0 NOT NULL,
	"price" integer NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"buyer_character_id" uuid,
	"tax" integer DEFAULT 0 NOT NULL,
	"proceeds" integer DEFAULT 0 NOT NULL,
	"sold_at" timestamp with time zone,
	"claimed_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "auction_listings_price_check" CHECK ("auction_listings"."price" > 0),
	CONSTRAINT "auction_listings_quantity_check" CHECK ("auction_listings"."item_quantity" > 0),
	CONSTRAINT "auction_listings_enhancement_check" CHECK ("auction_listings"."item_enhancement_level" >= 0 AND "auction_listings"."item_enhancement_level" <= 10),
	CONSTRAINT "auction_listings_status_check" CHECK ("auction_listings"."status" IN ('active', 'sold', 'cancelled', 'expired')),
	CONSTRAINT "auction_listings_tax_check" CHECK ("auction_listings"."tax" >= 0 AND "auction_listings"."proceeds" >= 0)
);
--> statement-breakpoint
ALTER TABLE "item_instances" DROP CONSTRAINT "item_instances_placement_check";--> statement-breakpoint
ALTER TABLE "auction_listings" ADD CONSTRAINT "auction_listings_realm_id_realms_id_fk" FOREIGN KEY ("realm_id") REFERENCES "public"."realms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auction_listings" ADD CONSTRAINT "auction_listings_seller_character_id_characters_id_fk" FOREIGN KEY ("seller_character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auction_listings" ADD CONSTRAINT "auction_listings_item_instance_id_item_instances_id_fk" FOREIGN KEY ("item_instance_id") REFERENCES "public"."item_instances"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auction_listings" ADD CONSTRAINT "auction_listings_buyer_character_id_characters_id_fk" FOREIGN KEY ("buyer_character_id") REFERENCES "public"."characters"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "auction_listings_active_item_unique" ON "auction_listings" USING btree ("item_instance_id") WHERE "auction_listings"."status" = 'active';--> statement-breakpoint
CREATE INDEX "auction_listings_realm_status_idx" ON "auction_listings" USING btree ("realm_id","status","created_at");--> statement-breakpoint
CREATE INDEX "auction_listings_seller_idx" ON "auction_listings" USING btree ("seller_character_id","created_at");--> statement-breakpoint
ALTER TABLE "item_instances" ADD CONSTRAINT "item_instances_placement_check" CHECK ((
        ("item_instances"."container" = 'inventory' AND "item_instances"."character_id" IS NOT NULL
          AND "item_instances"."slot_index" IS NOT NULL AND "item_instances"."equip_slot" IS NULL)
        OR ("item_instances"."container" = 'equipment' AND "item_instances"."character_id" IS NOT NULL
          AND "item_instances"."equip_slot" IS NOT NULL AND "item_instances"."slot_index" IS NULL)
        OR ("item_instances"."container" = 'ground' AND "item_instances"."character_id" IS NULL
          AND "item_instances"."slot_index" IS NULL AND "item_instances"."equip_slot" IS NULL)
        OR ("item_instances"."container" = 'auction' AND "item_instances"."character_id" IS NOT NULL
          AND "item_instances"."slot_index" IS NULL AND "item_instances"."equip_slot" IS NULL)
      ));