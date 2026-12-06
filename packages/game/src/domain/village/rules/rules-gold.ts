// Čísla zlata (plán 6, issue #13; rešerše docs/design/research/2026-11-26-gold.md, pravidla v
// gold.md – Pravidla N, Rozhodnutí plánu 6 – návrh Clauda, oddíl dopíše Úloha 14). Zlato je zboží
// (`TRADE_GOOD_VALUES.gold`), stav nese gramy (`VillageState.gold`).

/**
 * Mince a zlato (gold.md – Mince 2,4 g zlata za 90 kg obilí, bod 1; rešerše – ražba): mince váží
 * 2,4 g zlata (Martin 27. 11. 2026: „1 mince = 2.4g zlata = 90 kg obilí“), „1:1 váhově“ – gram zlata
 * stojí 1 ÷ 2,4 mince. Za mince se zlato mění jen po celých mincích (bod 4).
 */
export const GOLD = { coinGrams: 2.4 } as const;

/**
 * Rýžování zlata (gold.md – Pravidla 1 a Rozhodnutí 4; rešerše – rýžování): měsíce, kdy teče voda
 * bez ledu (duben až říjen), gramy na muže a den z plného náplavu (výnos klesá se zbytkem – náplav
 * se zbytkem 750 g dá půl gramu) a zásoba náplavu v gramech.
 *
 * `minYieldG` – práh výnosu vyučeného za den (gold.md – Rozhodnutí 4, Martin 6. 12. 2026: „až se
 * jednoho dne prostě přestalo vyplatit těžit“): pod ním vydělá víc prací na poli – den práce na poli
 * ≈ 2,1 kg obilí (cena jídla v práci typické vsi 0,472 čd na kg obilí – diet.md, Rovnovážné
 * hospodaření; `KG_PER_MAN_DAY` v hodnotě prémiových krajin) ÷ 37,5 kg obilí za gram zlata (gold.md
 * – Mince 2,4 g zlata za 90 kg obilí) = 0,056 g. Pod prahem se nerýžuje, v náplavu zůstane 84 g.
 */
export const PANNING = {
  months: { from: 4, to: 10 },
  gPerManDay: 1,
  placerG: 1_500,
  minYieldG: 0.056,
} as const;

/**
 * Šperkař (gold.md – Pravidla 4 a Mince 2,4 g, bod 6; rešerše – zlatnictví): gramy kovu za muže
 * a den (mince do nich po `GOLD.coinGrams`) a násobek ceny.
 */
export const JEWELLER = { gPerManDay: 1.5, factor: 1.5 } as const;

/**
 * Mincovna (gold.md – Pravidla 3 a Mince 2,4 g, bod 5; rešerše – ražba): ves ji zná od roku novinky
 * `mint` (discoveries.md); gramy za muže a den – razí celé mince (200 g = 83 mincí), zbytek zlata počká.
 */
export const MINT = { gPerManDay: 200 } as const;
