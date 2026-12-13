// Čísla pravidel novinek světa – jediné místo (docs/design/discoveries.md).

import { FAITH } from '../village/rules/rules-faith';

/** Novinka světa – věc, kterou vsi neumějí od začátku a poznají ji, až k nim dorazí. */
export type Discovery =
  | 'wattleHouse'
  | 'logHouse'
  | 'cribWall'
  | 'woodenBridge'
  | 'chamberWall'
  | 'vineyard'
  | 'mint'
  | 'threeField'
  | 'deepGold'
  | 'stoneBridge'
  | 'stoneManor'
  | 'rychta';

/**
 * Prostřední rok vzniku novinky (discoveries.md – Novinky): polovina světů ji má dřív, polovina
 * později. Dřívější pevné roky (log-house.md, fortifications.md, wine.md, gold.md, christianity.md –
 * trojpolí, bridges.md; Martin 4. 12. 2026: „Hlubinné zlato dej od roku 1100“). Ves bez údaje
 * o novinkách (testy, kalibrace) zná novinku od tohoto roku.
 */
export const DISCOVERY_YEARS: Readonly<Record<Discovery, number>> = {
  // log-house.md – Dům s vypletenými stěnami (Martin 14. 11. 2026: „Nadzemní dům s vypletenými
  // stěnami může být od roku 750“) – vypletený dům a nadzemní dílny
  wattleHouse: 750,
  // fortifications.md – Druhy hradeb: roštová hradba
  cribWall: 790,
  // log-house.md – Dům (Martin 12. 11. 2026: „měl by být dostupný cca od roku 800“) – srub,
  // nadzemní dílny a dvorec
  logHouse: 800,
  // bridges.md (Martin 4. 12. 2026) – dřevěný most (mechanika mostu zatím není)
  woodenBridge: 800,
  // fortifications.md – Druhy hradeb: komorová hradba
  chamberWall: 830,
  // wine.md – Kdy víno přijde (Martin 3. 12. 2026: „850“)
  vineyard: 850,
  // gold.md – Pravidla 3: mincovna
  mint: 950,
  // fields.md – Přílohová soustava do vzniku trojpolí (Martin 10. 11. 2026: „Od roku 1100 výš bude
  // možnost přejít na trojpolní systém“), christianity.md – Co křest rodu umožní: jen pokřtěný rod;
  // mechanika zatím není
  threeField: 1150,
  // gold.md, premium-landscapes.md (Martin 4. 12. 2026: „Hlubinné zlato dej od roku 1100“) – těžba
  // zatím není, rok jen do kalibrace krajiny
  deepGold: 1100,
  // bridges.md (Martin 4. 12. 2026) – kamenný most (mechanika mostu zatím není)
  stoneBridge: 1130,
  // manor.md – Druhy dvorce: kamenný dvorec (zdivo na obrysu srubového dvorce)
  stoneManor: 950,
  // manor.md – Druhy dvorce: rychta (jiné jméno a vzhled srubového dvorce; Martin 13. 12. 2026)
  rychta: 1200,
};

/** Novinky v pevném pořadí (tabulka návrhu – podle prostředního roku). */
export const DISCOVERIES: readonly Discovery[] = [
  'wattleHouse',
  'cribWall',
  'logHouse',
  'woodenBridge',
  'chamberWall',
  'vineyard',
  'mint',
  'threeField',
  'deepGold',
  'stoneBridge',
  // nové novinky na konci, aby se nehnul zlatý otisk vsi (seed novinky je z jejího jména)
  'stoneManor',
  'rychta',
];

/**
 * Návaznost novinek (discoveries.md – Návaznost; Martin 4. 12. 2026: „ano“): pokročilejší novinka
 * mapě nepřijde dřív než ta, na kterou navazuje. Předchůdce je vždy dřív v `DISCOVERIES`.
 */
export const DISCOVERY_PREREQUISITE: Readonly<Partial<Record<Discovery, Discovery>>> = {
  // srub, nadzemní dílny a dvorec po vypleteném domě (log-house.md)
  logHouse: 'wattleHouse',
  // komorová hradba po roštové (fortifications.md)
  chamberWall: 'cribWall',
  // kamenný most po dřevěném (bridges.md)
  stoneBridge: 'woodenBridge',
};

export const DISCOVERY = {
  /**
   * Roční šance vzniku `p(t) = a × (e^(k × t) − 1)`, t = roky od začátku křivky (discoveries.md –
   * Vznik): stejná křivka jako objev křesťanství (christianity.md – Objev, `FAITH.discovery`).
   */
  a: FAITH.discovery.a,
  k: FAITH.discovery.k,
  /**
   * Prostřední rok křivky: v roce t = 299 je los padlý poprvé u poloviny světů (spočteno z `a`, `k`;
   * hlídá test). Rok vzniku = `DISCOVERY_YEARS` − 299 + t.
   */
  medianT: 299,
  /**
   * Políčko vzniku leží nejvýš tolik políček (8 směrů) od sídla prvního hráče (`SEAT_CELL`) – nejstarší
   * a nejhustěji osídlená část světa (discoveries.md – Kde novinka vznikne; návrh Clauda).
   */
  originRadius: 6,
  /** Novinka se rozšíří o jedno políčko (i úhlopříčně) za rok (Martin 4. 12. 2026). */
  yearsPerCell: 1,
} as const;
