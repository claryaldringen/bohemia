// Dobývání budov – tabulky, co která budova drží (návrh: docs/design/building-capture.md – Co se
// vyplení, NPC velitel). Žádné nové číslo, jen přiřazení zboží a surovin budovám; změna volby
// (např. suroviny dílny) je jedno místo tady.

import type { Craft, CraftRaw, TradeGood } from '../types';

export const CAPTURE: {
  /** Zboží, které drží dílna řemesla (výrobky; sdílená zásoba vsi se dělí mezi dílny řemesla). */
  craftGoods: Readonly<Record<Craft, readonly TradeGood[]>>;
  /**
   * Suroviny dílny, které nejsou zboží; řemeslo bez záznamu žádné nemá. Suroviny se odvážejí
   * obchodem (Martin 13. 12. 2026: „to se přece teď řeší tím obchodem“).
   */
  craftRaw: Readonly<Partial<Record<Craft, readonly (keyof CraftRaw)[]>>>;
  /** Zboží dvorce navíc k jídlu (building-capture.md – Co se vyplení: mince a zbroj vsi). */
  manorGoods: readonly TradeGood[];
  /** Pořadí, v jakém NPC velitel vybírá budovy k odvozu zásob (building-capture.md – NPC velitel). */
  npcOrder: readonly ('church' | 'workshop' | 'manor' | 'dwelling')[];
} = {
  craftGoods: {
    potter: ['pottery'],
    smith: ['ironBars', 'charcoal', 'tools'],
    burner: ['charcoal'],
    carpenter: ['woodTools'],
    panner: ['gold'],
    jeweller: ['gold'],
    minter: ['gold'],
    bowyer: ['bows', 'arrowBundles'],
  },
  craftRaw: {
    potter: ['clayKg'],
    smith: ['oreKg', 'bloomKg'],
    bowyer: ['arrowheads'],
    carpenter: ['timber'],
  },
  manorGoods: ['coins', 'swords', 'mailShirts', 'helmets'],
  npcOrder: ['church', 'manor', 'workshop', 'dwelling'],
};
