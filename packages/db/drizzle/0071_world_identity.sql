CREATE TABLE "world_identity" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"start_at" timestamp with time zone NOT NULL,
	"end_at" timestamp with time zone NOT NULL,
	"seed" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "world_identity_single_row" CHECK ("world_identity"."id" = 1)
);
