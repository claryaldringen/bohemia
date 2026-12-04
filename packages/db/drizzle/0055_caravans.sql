CREATE TABLE "caravan_toll" (
	"x" integer NOT NULL,
	"y" integer NOT NULL,
	"coins" integer NOT NULL,
	"seen_day" integer NOT NULL,
	CONSTRAINT "caravan_toll_x_y_pk" PRIMARY KEY("x","y")
);
--> statement-breakpoint
CREATE TABLE "caravan_world" (
	"id" smallint PRIMARY KEY NOT NULL,
	"day" integer NOT NULL,
	"started_day" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "merchant_caravan" (
	"key" text PRIMARY KEY NOT NULL,
	"body" jsonb NOT NULL
);
