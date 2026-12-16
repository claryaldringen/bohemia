import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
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

/**
 * Bariéra ves × výprava (docs/code/war.md – Bariéra dopočtu): políčka, na kterých výprava stojí
 * (skupiny a běžící poslové), a den, do kterého je spočítaná (`through` = `throughDay`, jinak
 * `day − 1`). Řádky má jen výprava, která něco drží (`status = 'active'`, nebo nedoručené události
 * v `outbox`). Píše je jen trigger `journey_hold_refresh` (migrace 0070) ve stejné transakci jako
 * zápis bodu nebo stavu výpravy – každou cestou zápisu (repozitář, e2e pomocníci). Ves se k políčku
 * přiřadí až při čtení – sídlo se může přesunout a nová ves vzniknout i u stojící skupiny.
 */
export const journeyHoldCell = pgTable(
  'journey_hold_cell',
  {
    journeyId: uuid('journey_id')
      .notNull()
      .references(() => journeyCheckpoint.journeyId, { onDelete: 'cascade' }),
    x: integer('x').notNull(),
    y: integer('y').notNull(),
    through: integer('through'),
  },
  (table) => [
    primaryKey({ columns: [table.journeyId, table.x, table.y] }),
    index('journey_hold_cell_xy_idx').on(table.x, table.y),
  ],
);

/**
 * Bariéra ves × výprava – vsi, které výprava drží bez ohledu na vzdálenost: varování (`alarmed` –
 * ves ve varování, kandidát hradiště, hradiště skupiny uprchlíků, domov a cíl nájezdu běžící
 * výpravy) a nedoručené události do vsi. `day` = nejmenší z `through` (jen `alarmed`) a dnů
 * událostí − 1; null – ves jen jde přednostně. Píše ji trigger jako `journey_hold_cell`.
 */
export const journeyHoldVillage = pgTable(
  'journey_hold_village',
  {
    journeyId: uuid('journey_id')
      .notNull()
      .references(() => journeyCheckpoint.journeyId, { onDelete: 'cascade' }),
    villageId: uuid('village_id').notNull(),
    alarmed: boolean('alarmed').notNull(),
    day: integer('day'),
  },
  (table) => [
    primaryKey({ columns: [table.journeyId, table.villageId] }),
    index('journey_hold_village_idx').on(table.villageId),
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
