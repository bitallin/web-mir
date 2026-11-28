CREATE INDEX "characters_realm_level_idx" ON "characters" USING btree ("realm_id","level","exp");--> statement-breakpoint
CREATE INDEX "wallets_balance_idx" ON "wallets" USING btree ("balance");