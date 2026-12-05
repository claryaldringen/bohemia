import { index, integer, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import type { PatrolPoint } from '@bohemia/game';
import { journey } from './journey';

// Registr hlídek (patrols.md; plán 2026-12-05-patrols – Úloha 2, `docs/code/journey.md` – Hlídky):
// body stojících hlídek výprav – co čtou karavany, výpravy na trh a poutníci podle políček světa.
// Kolo výjezdů ho srovná po každém uložení bodu (`syncJourney`), konec výpravy (`end`) body smaže.

/** Zbytek bodu hlídky mimo sloupce (`PatrolPoint` bez klíče, výpravy, domovské vsi a políčka). */
export type PatrolPointBody = Omit<PatrolPoint, 'key' | 'journeyId' | 'homeVillageId' | 'cell'>;

/**
 * Bod hlídky – stojící hlouček výpravy (`key` = `${journeyId}:${groupId}`). Zanikne s výpravou
 * (kaskáda); políčko (`cell_x`, `cell_y`) a domovská ves mají index pro čtení podle mapy a vsi.
 */
export const roadPatrol = pgTable(
  'road_patrol',
  {
    key: text('key').primaryKey(),
    journeyId: uuid('journey_id')
      .notNull()
      .references(() => journey.id, { onDelete: 'cascade' }),
    homeVillageId: text('home_village_id').notNull(),
    cellX: integer('cell_x').notNull(),
    cellY: integer('cell_y').notNull(),
    point: jsonb('point').$type<PatrolPointBody>().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('road_patrol_cell_idx').on(table.cellX, table.cellY),
    index('road_patrol_journey_idx').on(table.journeyId),
    index('road_patrol_home_village_idx').on(table.homeVillageId),
  ],
);
