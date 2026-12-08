import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  index,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import type { CampaignOutbox, JourneyIntentBody, JourneyState } from '@bohemia/game';
import { user } from './auth';

/**
 * Výprava (expeditions.md; plán 2026-11-14 – Úloha 4). `status` = `active`, dokud výprava
 * neskončí (`done`); celý stav je v kontrolním bodu. Hráč má nejvýš jednu běžící výpravu – lidé
 * z víc jeho vsí jdou v ní (plán 2026-12-06-groups – Úloha B9) – hlídá částečný unikátní index,
 * i při souběžných požadavcích. `home_village_id` = `state.home.villageId` (zapíše adaptér při
 * založení). `per_village` – starší výprava z doby výpravy za každou ves (migrace
 * `0062_journey_per_player` ji označí, má-li hráč víc běžících): doběhne a index ji nepočítá.
 */
export const journey = pgTable(
  'journey',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    playerId: text('player_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    homeVillageId: text('home_village_id').notNull(),
    status: text('status').$type<'active' | 'done'>().notNull().default('active'),
    perVillage: boolean('per_village').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    index('journey_status_idx').on(table.status),
    uniqueIndex('journey_player_active_idx')
      .on(table.playerId)
      .where(sql`${table.status} = 'active' AND NOT ${table.perVillage}`),
  ],
);

/** Kontrolní bod výjezdu – stejný význam jako `campaign_checkpoint` (včetně `outbox`). */
export const journeyCheckpoint = pgTable(
  'journey_checkpoint',
  {
    journeyId: uuid('journey_id')
      .primaryKey()
      .references(() => journey.id, { onDelete: 'cascade' }),
    tick: bigint('tick', { mode: 'number' }).notNull(),
    state: jsonb('state').$type<JourneyState>().notNull(),
    outbox: jsonb('outbox').$type<CampaignOutbox>(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Body s nedoručenými událostmi (bariéra ves × výjezd – `village-holds.ts`).
    index('journey_checkpoint_outbox_idx')
      .on(table.journeyId)
      .where(sql`${table.outbox} IS NOT NULL`),
  ],
);

/** Rozkaz hráče s taktem, ve kterém platí – jako `campaign_intent`. */
export const journeyIntent = pgTable(
  'journey_intent',
  {
    seq: serial('seq').primaryKey(),
    journeyId: uuid('journey_id')
      .notNull()
      .references(() => journey.id, { onDelete: 'cascade' }),
    tick: bigint('tick', { mode: 'number' }).notNull(),
    byPlayer: text('by_player').notNull(),
    body: jsonb('body').$type<JourneyIntentBody>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('journey_intent_tick_idx').on(table.journeyId, table.tick, table.seq)],
);
