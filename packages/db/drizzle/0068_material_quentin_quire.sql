DROP INDEX "settlement_grid_idx";--> statement-breakpoint
DROP INDEX "settlement_local_idx";--> statement-breakpoint
ALTER TABLE "settlement" ADD COLUMN "map_settlement_id" uuid;--> statement-breakpoint
ALTER TABLE "settlement" ADD CONSTRAINT "settlement_map_settlement_id_settlement_id_fk" FOREIGN KEY ("map_settlement_id") REFERENCES "public"."settlement"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "settlement_map_uq" ON "settlement" USING btree ("map_settlement_id") WHERE "settlement"."archived_at" IS NULL AND "settlement"."map_settlement_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "settlement_grid_idx" ON "settlement" USING btree ("grid_x","grid_y") WHERE "settlement"."archived_at" IS NULL AND "settlement"."map_settlement_id" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "settlement_local_idx" ON "settlement" USING btree ("owner_id","local_x","local_y") WHERE "settlement"."archived_at" IS NULL AND "settlement"."map_settlement_id" IS NULL;