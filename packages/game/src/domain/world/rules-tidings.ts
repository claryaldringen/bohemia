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
  /**
   * Kolem místa přepadení – kdo projde do této vzdálenosti (m) od místa boje, stopy uvidí
   * (news.md – Přepadení karavany, bod 2, a Čísla; Martin 8. 12. 2026): karavana a další nositelé
   * cestou po mapě, ves, když tam někdo z jejích lidí je (doma, při práci, cestou k ní).
   */
  traceReachM: 150,
  /** Kolik zpráv o přepadení ves drží – nejnovější (news.md – Čísla; technický strop, ne pravidlo hry). */
  maxRaids: 50,
} as const;
