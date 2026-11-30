CREATE TABLE "auction_bids" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"listing_id" uuid NOT NULL,
	"bidder_character_id" uuid NOT NULL,
	"amount" integer NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "auction_bids_amount_check" CHECK ("auction_bids"."amount" > 0),
	CONSTRAINT "auction_bids_status_check" CHECK ("auction_bids"."status" IN ('active', 'outbid', 'won', 'cancelled'))
);
--> statement-breakpoint
ALTER TABLE "auction_bids" ADD CONSTRAINT "auction_bids_listing_id_auction_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."auction_listings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auction_bids" ADD CONSTRAINT "auction_bids_bidder_character_id_characters_id_fk" FOREIGN KEY ("bidder_character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "auction_bids_active_listing_unique" ON "auction_bids" USING btree ("listing_id") WHERE "auction_bids"."status" = 'active';--> statement-breakpoint
CREATE INDEX "auction_bids_listing_idx" ON "auction_bids" USING btree ("listing_id","created_at");--> statement-breakpoint
CREATE INDEX "auction_bids_bidder_idx" ON "auction_bids" USING btree ("bidder_character_id","created_at");