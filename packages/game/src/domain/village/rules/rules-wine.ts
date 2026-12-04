// Víno a vinice (docs/design/wine.md; plán docs/superpowers/plans/2026-12-03-wine.md).
// Čísla pravidel – každé s odkazem na sekci návrhu, nebo na „Rozhodnutí plánu, bod N“.

import type { WindowSegment } from './rules-fields';

/**
 * Vinice (wine.md – Pravidla). Jakmile ves zná novinku `vineyard` (prostřední rok 850 –
 * discoveries.md, `DISCOVERY_YEARS`), vysadí si hráč vinici po čtvercích jako sad; čtverec na svahu
 * ke slunci dá dvojnásobnou úrodu. Roční práce 115 čd/ha (130 na svahu ke slunci).
 */
export const VINEYARD = {
  /** Člověkodny na ha výsadby (wine.md – Vinice jako stavba – Výsadba). */
  plantingPerHa: 200,
  /** Péče za rok na ha: řez 15 + kůly 15 + okopávka 70 (Rozhodnutí plánu, bod 2). */
  carePerHa: 100,
  /** Vinobraní a odnos 12 + lisování 3 při plné úrodě (Rozhodnutí plánu, bod 2). */
  vintagePerHa: 15,
  /** Díl práce vinobraní, který je odnos hroznů a převezme ho vůz či člun (Rozhodnutí plánu, bod 10). */
  vintageCarryShare: 0.25,
  /** Plná úroda na ha v litrech vína – 6 hl/ha (wine.md – Práce a úroda – Úroda). */
  fullYieldLPerHa: 600,
  /** Násobek úrody na svahu ke slunci (Martin 2. 12. 2026: dvojnásobný výnos na jižním svahu). */
  sunFactor: 2,
  /** Podíl plné úrody podle roku vinice (1–4; od 5. roku 1) – wine.md – Růst. */
  yieldByYear: [0, 0, 1 / 3, 2 / 3],
  /** Svah ke slunci: sklon od 5 % a spád nejvýš 45° od směru ke slunci (wine.md – Jižní svah). */
  sunSlope: { minSlope: 0.05, minCos: Math.SQRT1_2 },
} as const;

/**
 * Okna prací vinice – měsíce od–do včetně (wine.md – Práce a úroda): výsadba duben–květen, péče
 * březen–srpen, vinobraní září–říjen (před setím ozimu – Martin: „ano“).
 */
export const VINEYARD_WINDOWS: Record<'planting' | 'care' | 'vintage', readonly WindowSegment[]> = {
  planting: [[4, 5]],
  care: [[3, 8]],
  vintage: [[9, 10]],
};

/** Víno ve vsi (wine.md – K čemu víno je; Rozhodnutí plánu, bod 7). */
export const WINE = {
  /** Přijímání – litry za rok na kostel s knězem (wine.md – Přijímání). */
  communionLPerYear: 10,
  /** Příděl l na dospělého denně: šlechta, vesničané, otroci (Martin 3. 12. 2026 – pije hlavně nobilita). */
  ration: { noble: 0.5, free: 0.1, slave: 0.05 },
  /** Energie vína v kg obilí na litr (wine.md – Rešerše – Energie). */
  energyPerL: 0.16,
  /** Štěstí z vína každému, kdo dnes pil – jako med (wine.md – Spokojenost). */
  happiness: 2,
} as const;
