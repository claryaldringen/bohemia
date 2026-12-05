CREATE TABLE "caravan_plague" (
	"village_id" uuid PRIMARY KEY NOT NULL,
	"seen_day" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "caravan_plague" ADD CONSTRAINT "caravan_plague_village_id_village_id_fk" FOREIGN KEY ("village_id") REFERENCES "public"."village"("id") ON DELETE cascade ON UPDATE no action;