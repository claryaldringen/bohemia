import { index, integer, jsonb, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import type { TravelLegMap, TravelParty } from '@bohemia/game';
import { village } from './village';

// Registr cest (travel.md – Pravidla 4 Scéna; plán 2026-12-05-travel-tempo – Úloha 5,
// `docs/code/world.md` – Tempo cest – registr cest): nohy cest po zemi mezi vsemi s okny map. Scéna
// mapy se ptá, kdo mapou právě jde (`TravelRepository.onCell`), skončené nohy smaže úklid (`prune`).

/**
 * Noha cesty – klíč `<cesta>:there|back`, mapy s okny (`maps`, absolutní tisíciny dne) a posádka.
 * `start_md` / `end_md` – začátek a konec nohy, `min_x` … `max_y` – obdélník jejích map: dotaz
 * scény jimi předvybere, přesné okno mapy pozná kód. Zanikne s domovskou vsí.
 */
export const travelLeg = pgTable(
  'travel_leg',
  {
    key: text('key').primaryKey(),
    kind: text('kind').notNull(),
    homeVillageId: uuid('home_village_id')
      .notNull()
      .references(() => village.id, { onDelete: 'cascade' }),
    expeditionId: integer('expedition_id'),
    maps: jsonb('maps').$type<TravelLegMap[]>().notNull(),
    party: jsonb('party').$type<TravelParty>().notNull(),
    startMd: integer('start_md').notNull(),
    endMd: integer('end_md').notNull(),
    minX: integer('min_x').notNull(),
    maxX: integer('max_x').notNull(),
    minY: integer('min_y').notNull(),
    maxY: integer('max_y').notNull(),
  },
  (t) => [index('travel_leg_end_idx').on(t.endMd)],
);
