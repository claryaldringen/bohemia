-- Výprava jedna na hráče (plán 2026-12-06-groups – Úloha B9): lidé z víc vsí hráče jdou v jedné
-- výpravě. Má-li hráč víc běžících výprav (z doby výpravy za každou ves), nejstarší zůstane jeho
-- výpravou a ostatní doběhnou jako dřív (`per_village`) – index je nepočítá.
DROP INDEX "journey_player_home_active_idx";--> statement-breakpoint
ALTER TABLE "journey" ADD COLUMN "per_village" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "journey" SET "per_village" = true
WHERE "status" = 'active'
  AND "id" NOT IN (
    SELECT DISTINCT ON ("player_id") "id" FROM "journey"
    WHERE "status" = 'active'
    ORDER BY "player_id", "created_at", "id"
  );--> statement-breakpoint
CREATE UNIQUE INDEX "journey_player_active_idx" ON "journey" USING btree ("player_id") WHERE "journey"."status" = 'active' AND NOT "journey"."per_village";
