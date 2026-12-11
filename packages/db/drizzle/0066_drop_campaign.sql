DROP TABLE "campaign" CASCADE;--> statement-breakpoint
DROP TABLE "campaign_checkpoint" CASCADE;--> statement-breakpoint
DROP TABLE "campaign_intent" CASCADE;--> statement-breakpoint
DROP FUNCTION IF EXISTS campaign_change_notify();--> statement-breakpoint
DROP FUNCTION IF EXISTS campaign_checkpoint_change_notify();
