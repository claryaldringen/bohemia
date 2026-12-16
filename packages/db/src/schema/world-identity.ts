import { sql } from 'drizzle-orm';
import { check, integer, pgTable, smallint, timestamp } from 'drizzle-orm/pg-core';

/**
 * Identita světa (docs/code/world.md – Identita světa): začátek a konec světa a jeho seed, jak je
 * při prvním ostrém startu zapsal web nebo worker z `WORLD_START`, `WORLD_END` a `WORLD_SEED`.
 * Jediný řádek (`id = 1`); každý další ostrý start ho porovná s prostředím a při rozdílu odmítne
 * běžet – kostra světa, krajiny políček i dnešek závisí na všech třech.
 */
export const worldIdentity = pgTable(
  'world_identity',
  {
    id: smallint('id').primaryKey().default(1),
    startAt: timestamp('start_at', { withTimezone: true }).notNull(),
    endAt: timestamp('end_at', { withTimezone: true }).notNull(),
    seed: integer('seed').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [check('world_identity_single_row', sql`${table.id} = 1`)],
);
