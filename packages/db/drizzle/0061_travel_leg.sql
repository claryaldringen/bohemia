CREATE TABLE "travel_leg" (
	"key" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"home_village_id" uuid NOT NULL,
	"expedition_id" integer,
	"maps" jsonb NOT NULL,
	"party" jsonb NOT NULL,
	"start_md" integer NOT NULL,
	"end_md" integer NOT NULL,
	"min_x" integer NOT NULL,
	"max_x" integer NOT NULL,
	"min_y" integer NOT NULL,
	"max_y" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "travel_leg" ADD CONSTRAINT "travel_leg_home_village_id_village_id_fk" FOREIGN KEY ("home_village_id") REFERENCES "public"."village"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "travel_leg_end_idx" ON "travel_leg" USING btree ("end_md");