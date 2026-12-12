CREATE TABLE "house_lord" (
	"house_id" uuid NOT NULL,
	"from_day" integer NOT NULL,
	"to_day" integer,
	"name" text,
	CONSTRAINT "house_lord_house_id_from_day_pk" PRIMARY KEY("house_id","from_day")
);
--> statement-breakpoint
ALTER TABLE "house_lord" ADD CONSTRAINT "house_lord_house_id_house_id_fk" FOREIGN KEY ("house_id") REFERENCES "public"."house"("id") ON DELETE cascade ON UPDATE no action;