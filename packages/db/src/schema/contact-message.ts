import { bigserial, index, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { user } from './auth';

/**
 * Zprávy provozovateli hry z kontaktního formuláře v knize (web-ui.md – Kniha, Záložka Kontakt).
 * Odesílatel je přihlášený hráč; e-mail a jméno si provozovatel dohledá z účtu
 * (`npm run contact-log`). Není to herní mechanika – služba webu mimo hexagon.
 */
export const contactMessage = pgTable(
  'contact_message',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    playerId: text('player_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('contact_message_player_idx').on(table.playerId, table.createdAt)],
);
