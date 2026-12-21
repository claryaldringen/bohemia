// Kniha (web-ui.md – Kniha): Upozornění, Kronika, Svět, Rod, Vazalové a Válka v jednom panelu se
// záložkami. Martin 8. 12. 2026: „Teď máme ikonku pro kroniku, svět a upozornění. Pojďme to sloučit
// do jedné knihy se záložkami“; 9. 12. 2026: „Do té knihy přidej i rod a vazaly a upozornění dej
// na 1. místo“; 12. 12. 2026 chtěl do knihy i panel války jako další záložku. Výběr záložky po
// kliku na knihu a rozdělení záložky „Rod a vazalové“ na Rod a Vazalové (family-tree.md – Záložky
// knihy) jsou návrh Clauda. 13. 12. 2026 přibyla záložka Doména (přebytek vlastních vsí rodu):
// „A takovou tu hospodářskou statistiku vyhoď z vazalů a udělej na ni samostatnou stránku doména.“
// 21. 12. 2026 přibyla poslední záložka Kontakt: „Udělej do knihy další záložku, kde bude kontaktní
// formulář“.

/** Záložka knihy v pořadí zleva. */
export type BookTab =
  'notices' | 'chronicle' | 'world' | 'house' | 'vassals' | 'domain' | 'war' | 'contact';

export const BOOK_TABS: readonly BookTab[] = [
  'notices',
  'chronicle',
  'world',
  'house',
  'vassals',
  'domain',
  'war',
  'contact',
];

/** Název záložky do popisku a titulku knihy. */
export const BOOK_TAB_NAMES: Readonly<Record<BookTab, string>> = {
  notices: 'Upozornění',
  chronicle: 'Kronika',
  world: 'Svět',
  house: 'Rod',
  vassals: 'Vazalové',
  domain: 'Doména',
  war: 'Válka',
  contact: 'Kontakt',
};

/**
 * Které záložky kniha má: kronika jen u živé vsi; svět u živé vsi hráče (ne u správce) a
 * `blocked` je důvod, proč je zašedlý (odříznutá krajina). Upozornění, Rod, Vazalové, Válku a Kontakt má
 * kniha vždy (prapor rodu i oštěpy války byly v liště vždy, i před založením vsi).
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
 * Záložka po kliku na knihu: nepřečtená upozornění; jinak Vazalové s čekajícími věcmi rodu
 * (pečeť – jednání, odvody, spory na tahu hráče); jinak naposledy otevřená; nejde-li otevřít (svět
 * zašedl, ves vymřela) nebo kniha ještě otevřená nebyla, první otevíratelná zleva.
 */
export function bookTabOnOpen({
  unread,
  waiting,
  last,
  tabs,
}: {
  unread: number;
  /** Čekající věci rodu (`HouseView.waiting`). */
  waiting: number;
  /** Naposledy otevřená záložka; null – kniha ještě otevřená nebyla. */
  last: BookTab | null;
  tabs: BookTabs;
}): BookTab {
  if (unread > 0) return 'notices';
  if (waiting > 0) return 'vassals';
  if (last !== null && bookTabUsable(last, tabs)) return last;
  return BOOK_TABS.find((tab) => bookTabUsable(tab, tabs)) ?? 'notices';
}
