CREATE TABLE "journey_hold_cell" (
	"journey_id" uuid NOT NULL,
	"x" integer NOT NULL,
	"y" integer NOT NULL,
	"through" integer,
	CONSTRAINT "journey_hold_cell_journey_id_x_y_pk" PRIMARY KEY("journey_id","x","y")
);
--> statement-breakpoint
CREATE TABLE "journey_hold_village" (
	"journey_id" uuid NOT NULL,
	"village_id" uuid NOT NULL,
	"alarmed" boolean NOT NULL,
	"day" integer,
	CONSTRAINT "journey_hold_village_journey_id_village_id_pk" PRIMARY KEY("journey_id","village_id")
);
--> statement-breakpoint
ALTER TABLE "journey_hold_cell" ADD CONSTRAINT "journey_hold_cell_journey_id_journey_checkpoint_journey_id_fk" FOREIGN KEY ("journey_id") REFERENCES "public"."journey_checkpoint"("journey_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journey_hold_village" ADD CONSTRAINT "journey_hold_village_journey_id_journey_checkpoint_journey_id_fk" FOREIGN KEY ("journey_id") REFERENCES "public"."journey_checkpoint"("journey_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "journey_hold_cell_xy_idx" ON "journey_hold_cell" USING btree ("x","y");--> statement-breakpoint
CREATE INDEX "journey_hold_village_idx" ON "journey_hold_village" USING btree ("village_id");--> statement-breakpoint
-- Bariéra ves × výprava v tabulkách (docs/code/war.md – Bariéra dopočtu): řádky jedné výpravy
-- přepočítá z bodu a stavu výpravy stejnými výrazy, jakými je dřív `village-holds.ts` počítal při
-- každém čtení ze stavu všech výprav. Výprava, která nic nedrží (není aktivní ani nemá nedoručené
-- události), řádky nemá. Mění jen řádky, které se změnily – bod se ukládá každý takt.
-- Souběh: bod se čte `FOR SHARE` – zápis bodu (drží jeho řádek) a změna `status` výpravy (trigger
-- tu čeká na zápis bodu, nebo zápis bodu na ni) se vystřídají a pozdější z nich přepočítá řádky
-- z obou nových hodnot. Zápis bodu řádek výpravy nezamyká – smazání výpravy ani předání hráče na
-- něj nečeká.
CREATE OR REPLACE FUNCTION journey_hold_refresh(jid uuid) RETURNS void AS $$
DECLARE
  is_active boolean;
  st jsonb;
  ob jsonb;
  alarm jsonb;
  thr int;
BEGIN
  SELECT cp.state, cp.outbox INTO st, ob FROM journey_checkpoint cp WHERE cp.journey_id = jid FOR SHARE;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  SELECT j.status = 'active' INTO is_active FROM journey j WHERE j.id = jid;
  IF NOT (coalesce(is_active, false) OR ob IS NOT NULL) THEN
    DELETE FROM journey_hold_cell WHERE journey_id = jid;
    DELETE FROM journey_hold_village WHERE journey_id = jid;
    RETURN;
  END IF;
  alarm := coalesce(st->'alarm', '{}'::jsonb);
  thr := coalesce((st->>'throughDay')::int, (st->>'day')::int - 1);

  -- políčka skupin a běžících poslů (drží vsi na políčku a políčko od něj)
  WITH fresh AS (
    SELECT DISTINCT (g->'cell'->>'x')::int AS x, (g->'cell'->>'y')::int AS y
    FROM jsonb_array_elements(
      coalesce(st->'groups', '[]'::jsonb)
      || coalesce(
        jsonb_path_query_array(alarm, '$.messengers[*] ? (@.status == "running")'),
        '[]'::jsonb
      )
    ) g
  ), gone AS (
    DELETE FROM journey_hold_cell h
    WHERE h.journey_id = jid
      AND NOT EXISTS (SELECT 1 FROM fresh f WHERE f.x = h.x AND f.y = h.y)
  )
  INSERT INTO journey_hold_cell (journey_id, x, y, through)
  SELECT jid, f.x, f.y, thr FROM fresh f WHERE f.x IS NOT NULL AND f.y IS NOT NULL
  ON CONFLICT (journey_id, x, y) DO UPDATE SET through = EXCLUDED.through
    WHERE journey_hold_cell.through IS DISTINCT FROM EXCLUDED.through;

  -- vsi ve varování, kandidáti hradišť, hradiště uprchlíků, domov a cíle nájezdů běžící výpravy
  -- (jen uuid) a nedoručené události do vsí (id v kanonickém tvaru – dřív se porovnávalo jako text)
  WITH warned AS (
    SELECT DISTINCT a.id::uuid AS village_id
    FROM jsonb_array_elements_text(
      jsonb_path_query_array(alarm, '$.villages[*].villageId')
      || jsonb_path_query_array(alarm, '$.villages[*].hosts[*]')
      || jsonb_path_query_array(alarm, '$.flights[*].hostVillageId')
      || CASE WHEN st->>'phase' = 'done' THEN '[]'::jsonb
              ELSE jsonb_build_array(st->'home'->'villageId')
                   || jsonb_path_query_array(st, '$.homes.*.villageId')
                   || jsonb_path_query_array(st, '$.raids[*].target.villageId') END
    ) a(id)
    WHERE a.id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  ), events AS (
    -- den bez čísla jako dřív `Number(null)` = 0
    SELECT (e->>'villageId')::uuid AS village_id, min(coalesce((e->>'day')::int, 0) - 1) AS day
    FROM jsonb_array_elements(coalesce(ob->'villageEvents', '[]'::jsonb)) e
    WHERE e->>'villageId' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    GROUP BY 1
  ), fresh AS (
    SELECT coalesce(w.village_id, e.village_id) AS village_id,
           w.village_id IS NOT NULL AS alarmed,
           least(CASE WHEN w.village_id IS NOT NULL THEN thr END, e.day) AS day
    FROM warned w FULL JOIN events e ON e.village_id = w.village_id
  ), gone AS (
    DELETE FROM journey_hold_village h
    WHERE h.journey_id = jid
      AND NOT EXISTS (SELECT 1 FROM fresh f WHERE f.village_id = h.village_id)
  )
  INSERT INTO journey_hold_village (journey_id, village_id, alarmed, day)
  SELECT jid, f.village_id, f.alarmed, f.day FROM fresh f
  ON CONFLICT (journey_id, village_id) DO UPDATE SET alarmed = EXCLUDED.alarmed, day = EXCLUDED.day
    WHERE (journey_hold_village.alarmed, journey_hold_village.day)
          IS DISTINCT FROM (EXCLUDED.alarmed, EXCLUDED.day);
END $$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION journey_hold_checkpoint() RETURNS trigger AS $$
BEGIN
  PERFORM journey_hold_refresh(NEW.journey_id);
  RETURN NULL;
END $$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER journey_hold_checkpoint AFTER INSERT OR UPDATE OF state, outbox ON journey_checkpoint
  FOR EACH ROW EXECUTE FUNCTION journey_hold_checkpoint();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION journey_hold_status() RETURNS trigger AS $$
BEGIN
  PERFORM journey_hold_refresh(NEW.id);
  RETURN NULL;
END $$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER journey_hold_status AFTER UPDATE OF status ON journey
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION journey_hold_status();
--> statement-breakpoint
-- Doplnění už běžících výprav: triggery už stojí a migrace běží v jedné transakci – zápis bodu, který
-- doběhl před nimi, tenhle přepočet vidí, každý pozdější přepočítá trigger.
SELECT journey_hold_refresh(cp.journey_id)
FROM journey_checkpoint cp
JOIN journey j ON j.id = cp.journey_id
WHERE j.status = 'active' OR cp.outbox IS NOT NULL;
