CREATE TABLE "caravan_raid" (
	"key" text PRIMARY KEY NOT NULL,
	"x" integer NOT NULL,
	"y" integer NOT NULL,
	"day" integer NOT NULL,
	"refugee" jsonb
);
--> statement-breakpoint
CREATE INDEX "caravan_raid_day_idx" ON "caravan_raid" USING btree ("day");