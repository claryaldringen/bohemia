import type { WorldCell } from './settlements';

// Ohlášený průchod vojska územím cizího rodu (docs/design/war.md – Pohyb: Průchod územím
// neutrálního rodu). Ohlášení je vzkaz rodu – které mapy, zhruba kdy; odpověď nic nezavazuje.
// Martin 7. 11. 2026: ohlášení platí jen pro jedno tažení – po jeho návratu domů (nebo rozpadu)
// skončí. Tažení se zrušila, útočí se skupinami výpravy hráče (`JourneyState`, jedna běžící na
// hráče) – ohlášení tedy platí pro jednu výpravu rodu (návrh Clauda): naváže se na výpravu, která
// běží při ohlášení, jinak čeká (`journeyId` null) na první novou výpravu rodu (`bindToJourney` –
// `announcePassage` a `journeysBindingPassages`). Konec výpravy (`phase: 'done'`) ho ukončí
// (`voidOfJourney` ve `stepJourneys`), válka mezi rody dřív (`voidBetween`).

export interface Passage {
  id: string;
  /** Rod, jehož vojsko projde. */
  fromHouseId: string;
  /** Rod, jehož územím vojsko projde. */
  toHouseId: string;
  /** Políčka světa (mapy), kudy vojsko půjde. */
  cells: WorldCell[];
  /** Zhruba kdy – herní den (jen pro hráče, platnost neomezuje). */
  etaDay: number;
  message: string;
  announcedAt: Date;
  announcedDay: number;
  /** Výprava rodu (výjezd), pro kterou ohlášení platí; null – čeká na novou výpravu rodu. */
  journeyId: string | null;
  /** Odpověď: true – věří, false – „Nevěřit“, null – bez odpovědi (věří, spící hráč nic nedělá). */
  trust: boolean | null;
  reply: string | null;
  answeredAt: Date | null;
  /** Kdy ohlášení přestalo platit (skončila jeho výprava, nebo začala válka mezi rody); null – platí. */
  voidedAt: Date | null;
}

export type NewPassage = Pick<
  Passage,
  'fromHouseId' | 'toHouseId' | 'cells' | 'etaDay' | 'message' | 'announcedAt' | 'announcedDay'
>;

/** Port repozitáře ohlášených průchodů. */
export interface PassageRepository {
  announce(input: NewPassage): Promise<Passage>;
  byId(id: string): Promise<Passage | null>;
  /**
   * Podmíněně zapíše odpověď: jen dosud nezodpovězené a platné ohlášení – ze dvou souběžných
   * odpovědí projde jedna. True při zápisu.
   */
  answer(id: string, trust: boolean, reply: string | null, at: Date): Promise<boolean>;
  /** Platná ohlášení rodu `toHouseId` bez odpovědi, nejstarší napřed (panel války). */
  openTo(toHouseId: string): Promise<Passage[]>;
  /** Výprava `journeyId` rodu `fromHouseId` převezme jeho čekající ohlášení. Vrací jejich počet. */
  bindToJourney(fromHouseId: string, journeyId: string): Promise<number>;
  /** Výprava skončila (všichni doma, nebo nikdo nežije): její ohlášení přestanou platit. */
  voidOfJourney(journeyId: string, at: Date): Promise<number>;
  /** Mezi rody začala válka: ohlášení v obou směrech přestanou platit. Vrací jejich počet. */
  voidBetween(a: string, b: string, at: Date): Promise<number>;
}
