CREATE TABLE "road_patrol" (
	"key" text PRIMARY KEY NOT NULL,
	"journey_id" uuid NOT NULL,
	"home_village_id" text NOT NULL,
	"cell_x" integer NOT NULL,
	"cell_y" integer NOT NULL,
	"point" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "road_patrol" ADD CONSTRAINT "road_patrol_journey_id_journey_id_fk" FOREIGN KEY ("journey_id") REFERENCES "public"."journey"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "road_patrol_cell_idx" ON "road_patrol" USING btree ("cell_x","cell_y");--> statement-breakpoint
CREATE INDEX "road_patrol_journey_idx" ON "road_patrol" USING btree ("journey_id");--> statement-breakpoint
CREATE INDEX "road_patrol_home_village_idx" ON "road_patrol" USING btree ("home_village_id");