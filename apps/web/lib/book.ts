// Kniha (web-ui.md – Kniha): Kronika, Svět a Upozornění v jednom panelu se záložkami. Martin
// 8. 12. 2026: „Teď máme ikonku pro kroniku, svět a upozornění. Pojďme to sloučit do jedné knihy
// se záložkami“. Výběr záložky po kliku na knihu je návrh Clauda.

/** Záložka knihy v pořadí zleva. */
export type BookTab = 'chronicle' | 'world' | 'notices';

export const BOOK_TABS: readonly BookTab[] = ['chronicle', 'world', 'notices'];

/** Název záložky do popisku a titulku knihy. */
export const BOOK_TAB_NAMES: Readonly<Record<BookTab, string>> = {
  chronicle: 'Kronika',
  world: 'Svět',
  notices: 'Upozornění',
};

/**
 * Které záložky kniha má: kronika jen u živé vsi; svět u živé vsi hráče (ne u správce) a
 * `blocked` je důvod, proč je zašedlý (odříznutá krajina). Upozornění má kniha vždy.
 */
export interface BookTabs {
  chronicle: boolean;
  world: { blocked: string | null } | null;
}

/** Jde záložku otevřít – je v knize a není zašedlá? */
export function bookTabUsable(tab: BookTab, tabs: BookTabs): boolean {
  if (tab === 'chronicle') return tabs.chronicle;
  if (tab === 'world') return tabs.world !== null && tabs.world.blocked === null;
  return true;
}

/**
 * Záložka po kliku na knihu: nepřečtená upozornění, jinak naposledy otevřená; nejde-li otevřít
 * (svět zašedl, ves vymřela), první otevíratelná zleva.
 */
export function bookTabOnOpen({
  unread,
  last,
  tabs,
}: {
  unread: number;
  last: BookTab;
  tabs: BookTabs;
}): BookTab {
  if (unread > 0) return 'notices';
  if (bookTabUsable(last, tabs)) return last;
  return BOOK_TABS.find((tab) => bookTabUsable(tab, tabs)) ?? 'notices';
}
