import {
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import type { CellGist, CellSnapshot, ReportSource } from '@bohemia/game';
import { house } from './house';

/**
 * Zprávy rodu o mapách světa (world-description.md – Pravidla: odkud rod o světě ví; plán
 * 2026-12-04 – Úloha 4): co rod o políčku zjistil a kdy – den, zdroj, snímek sídla (null = nikdo
 * tu nebydlí) a ráz krajiny (`gist_day` = den zprávy, z níž ráz je, když je starší než `day`).
 * Soukromé rodu; řádek smaže zánik rodu. Zápis jen sloučením (`WorldReportRepository.merge`).
 */
export const houseWorldReport = pgTable(
  'house_world_report',
  {
    houseId: uuid('house_id')
      .notNull()
      .references(() => house.id, { onDelete: 'cascade' }),
    gridX: integer('grid_x').notNull(),
    gridY: integer('grid_y').notNull(),
    day: integer('day').notNull(),
    source: text('source').$type<ReportSource>().notNull(),
    settlement: jsonb('settlement').$type<CellSnapshot>(),
    gist: jsonb('gist').$type<CellGist>(),
    gistDay: integer('gist_day'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.houseId, t.gridX, t.gridY] }),
    index('house_world_report_house_idx').on(t.houseId),
  ],
);
