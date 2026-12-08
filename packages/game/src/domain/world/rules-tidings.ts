// Čísla pravidel zpráv – jediné místo (docs/design/news.md – Čísla).

export const TIDINGS = {
  /**
   * Jak dlouho platí zpráva o přepadení karavany a vydrží stopy (news.md – Čísla; Martin 8. 12.
   * 2026: „Ano, rok“) – herní dny od dne přepadení.
   */
  raidDays: 365,
  /**
   * Zpráva o moru bez novější zprávy o téže vsi se zapomene (news.md – Čísla, otázka 5; Martin
   * 8. 12. 2026: „Ano, souhlasím“) – herní dny od dne pozorování.
   */
  plagueDays: 365,
  /** Ves na mapě přepadení se ho dozví druhý den (news.md – Čísla) – dny po přepadení. */
  sameMapDays: 1,
  /** Kolik zpráv o přepadení ves drží – nejnovější (news.md – Čísla; technický strop, ne pravidlo hry). */
  maxRaids: 50,
} as const;
