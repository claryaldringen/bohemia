CREATE TABLE "house_lord" (
	"house_id" uuid NOT NULL,
	"from_day" integer NOT NULL,
	"to_day" integer,
	"name" text,
	"lord_village_id" uuid NOT NULL,
	"lord_person_id" integer NOT NULL,
	CONSTRAINT "house_lord_house_id_from_day_lord_village_id_lord_person_id_pk" PRIMARY KEY("house_id","from_day","lord_village_id","lord_person_id")
);
--> statement-breakpoint
ALTER TABLE "house_lord" ADD CONSTRAINT "house_lord_house_id_house_id_fk" FOREIGN KEY ("house_id") REFERENCES "public"."house"("id") ON DELETE cascade ON UPDATE no action;