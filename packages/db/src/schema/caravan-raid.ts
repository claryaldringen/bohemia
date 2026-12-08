import { index, integer, jsonb, pgTable, text } from 'drizzle-orm/pg-core';
import type { CaravanRefugee } from '@bohemia/game';

// Stopy přepadení karavan (news.md – Přepadení karavany; plán zpráv 2026-12-08 – Úloha 4;
// `docs/code/news.md` – Přepadení): mapa a den přepadení karavany `key`, místo boje na mapě
// (`at_x`, `at_z` v celých m – stopy vidí jen ten, kdo projde do 150 m; u starších stop null)
// a uprchlý kupec, který jde do nejbližší vsi. Krok světa karavan (`stepCaravans`) je zapisuje v transakci `saveDay`
// (`createCaravanRepository`) a stopy starší než rok (`TIDINGS.raidDays`) maže.

export const caravanRaid = pgTable(
  'caravan_raid',
  {
    key: text('key').primaryKey(),
    x: integer('x').notNull(),
    y: integer('y').notNull(),
    day: integer('day').notNull(),
    atX: integer('at_x'),
    atZ: integer('at_z'),
    refugee: jsonb('refugee').$type<CaravanRefugee>(),
  },
  (t) => [index('caravan_raid_day_idx').on(t.day)],
);
