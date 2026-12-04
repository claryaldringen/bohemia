import { integer, jsonb, pgTable, primaryKey, smallint, text } from 'drizzle-orm/pg-core';
import type { MerchantCaravan } from '@bohemia/game';

// Svět dálkových karavan kupců (markets.md – Mýto a cesty karavan; plán mostů 2026-12-04 –
// Úloha 5, `docs/code/village-trade.md` – Karavany kupců – svět). Krok světa (`stepCaravans`) ho
// čte a ukládá v jedné transakci (`createCaravanRepository`).

/**
 * Karavana na cestě – klíč `caravan:<rok vjezdu>:<i>` a celý stav (plán, poloha, čas). Karavana,
 * která svět opustila, se smaže.
 */
export const merchantCaravan = pgTable('merchant_caravan', {
  key: text('key').primaryKey(),
  body: jsonb('body').$type<MerchantCaravan>().notNull(),
});

/**
 * Stav světa karavan – jeden řádek (`id` = 1): den, do kterého je svět spočtený, a den prvního
 * kroku (`started_day` – od něj vsi dostávají kupce ze schránky, Rozhodnutí plánu 11). Krok zamyká
 * řádek při uložení – souběžný krok, který načetl starší den, nic nezapíše.
 */
export const caravanWorld = pgTable('caravan_world', {
  id: smallint('id').primaryKey(),
  day: integer('day').notNull(),
  startedDay: integer('started_day').notNull(),
});

/**
 * Mýto mapy, jak ho kupci znají (Martin 4. 12. 2026: „Ano“ na „všichni kupci si ho řeknou“) –
 * naposled zaplacené, nebo to, kvůli kterému se karavana otočila; `seen_day` – den, kdy ho karavana
 * na mapě poznala. Mapa zdarma řádek nemá.
 */
export const caravanToll = pgTable(
  'caravan_toll',
  {
    x: integer('x').notNull(),
    y: integer('y').notNull(),
    coins: integer('coins').notNull(),
    seenDay: integer('seen_day').notNull(),
  },
  (table) => [primaryKey({ columns: [table.x, table.y] })],
);
