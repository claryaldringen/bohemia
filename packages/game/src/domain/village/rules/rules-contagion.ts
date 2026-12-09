// Nákazy a sarančata – čísla pravidel (disasters.md – Nákazy a sarančata; Martin 4. 12. 2026:
// „Pojďme udělat dobytčí mor, lidský mor i sarančata“, otázky 1–5 schválené, 6–8 čekají – platí
// doporučení). „Rozhodnutí plánu, bod N“ = plán 2026-12-04-plagues.md, ostatní návrh Clauda.

import type { MonthDay } from './rules-disasters';

/** Okno dnů v roce – od a do včetně (přílet sarančat, líhně). */
export interface DayWindow {
  from: MonthDay;
  to: MonthDay;
}

/** Dobytčí mor (disasters.md – Dobytčí mor). */
export const CATTLE_PLAGUE = {
  /** Mapa zažije dobytčí mor v průměru jednou za tolik let (Martin 4. 12. 2026 – Otázka 4: „ok“). */
  mapYears: 40,
  /** Vlna jde mapu za den všemi směry (disasters.md – Dobytčí mor, Vlna). */
  mapsPerDay: 1,
  /** Mapa je zamořená tolik dní od příchodu vlny (disasters.md – Dobytčí mor). */
  infestedDays: 60,
  /** Pasoucí se ohrada se nakazí v den ze seedu v prvních tolika dnech zamoření (tamtéž). */
  infectWithinDays: 30,
  /** Nakažená ohrada nakazí ohrady skotu do tolika metrů (tamtéž – kusy se dotýkají přes plot). */
  penSpreadM: 50,
  /** Podíl kusů nakažené ohrady, který uhyne (Martin 4. 12. 2026 – Otázka 4: „ok“). */
  deathShare: 0.8,
  /** Úhyn rovnoměrně po tolik dní – 3 týdny (disasters.md – Dobytčí mor, Úhyn). */
  deathDays: 21,
  /** Vesničané nechají skot na seně o tolik dní dřív, než vlna dorazí (Rozhodnutí plánu, bod 6). */
  warnDays: 1,
  /**
   * Poloměr vlny v mapách od vstupu na kružnici rámce (Rozhodnutí plánu, bod 4; od 9. 12. 2026
   * rámec 115 map – disasters.md, Rozhodnutí plánu nákaz bod 4): některé vlny místní, některé
   * přejdou celý svět (průměr světa ≈ 200 map). Doladěno testem četnosti – návrh Clauda.
   */
  radiusMaps: { min: 20, max: 220 },
  /**
   * Poloměr = min + (max − min) × los^radiusSkew – malé vlny častěji, takže okraj světa (kam
   * dosáhnou i malé vlny od blízké hranice) a střed (jen velké vlny) zažijí mor stejně často
   * (od 9. 12. 2026 střed 1 : 38, hranice 100 map od středu 1 : 41, okraj rámce 1 : 44 let).
   * Doladěno testem četnosti – návrh Clauda.
   */
  radiusSkew: 2,
  /**
   * Vln do světa za rok v průměru (celá část jistě, zbytek s tou šancí): mapa uvnitř hranice
   * pak zažije dobytčí mor v průměru jednou za `mapYears` let. Doladěno testem četnosti – návrh
   * Clauda (≈ jedna vlna za 11,5 roku, průměrná vlna zamoří ≈ 29 % map uvnitř hranice; do 9. 12.
   * 2026 0,0711 – vlny vstupovaly z kruhu 100 map, z rámce 115 map jich do vnitřku dosáhne méně).
   */
  wavesPerYear: 0.0868,
} as const;

/** Mor (disasters.md – Mor). */
export const PLAGUE = {
  /** Šance vlny moru do celého světa za rok (Martin 4. 12. 2026 – Otázka 1: „každých zhruba 100 let“). */
  waveChance: 1 / 100,
  /** Nakažená je každá čtvrtá karavana, která v roce vlny vjede (Otázka 3: „ok“). */
  caravanShare: 0.25,
  /** Skupina lidí nese mor tolik dní od nákazy (disasters.md – Mor; Dubrovník 1377). */
  carryDays: 30,
  /** Z nemocné domácnosti se nakazí domácnost do tolika metrů (střed obydlí) s šancí `nearChance`. */
  nearM: 30,
  /** disasters.md – Mor, Ve vsi: do 30 m s šancí 50 %. */
  nearChance: 0.5,
  /** Ostatní domácnosti ve vsi – setkání v práci (tamtéž; Rozhodnutí plánu, bod 8 – knoflík kalibrace). */
  farChance: 0.1,
  /** V nemocné domácnosti zemře každý s touto šancí bez ohledu na věk (tamtéž). */
  deathChance: 0.35,
  /** Domácnost je nemocná tolik dní a nepracuje (tamtéž). */
  sickDays: 14,
  /** Zpráva o moru dojde do vsí do tolika map (Martin 4. 12. 2026 – Otázka 2: „ok“). */
  newsMaps: 3,
  /** Správce otevře ves, kterou zavřel, po tolika dnech bez zprávy a bez moru (Rozhodnutí plánu, bod 12). */
  reopenDays: 30,
} as const;

/** Sarančata (disasters.md – Sarančata). */
export const LOCUSTS = {
  /** Šance náletu do světa za rok (Martin 4. 12. 2026 – Otázka 5: „ok“ – jednou za ≈ 50 let). */
  worldChance: 1 / 50,
  /** Na mapu roj sedne s touto šancí, jinde přeletí – mapa jednou za ≈ 150 let (tamtéž). */
  landChance: 1 / 3,
  /** Roj táhne světem tolik map za den (disasters.md – Sarančata, Nálet). */
  mapsPerDay: 10,
  /** Přílet na každou mapu – mezi polovinou července a polovinou září (tamtéž; 1338, 1340). */
  arrival: { from: { month: 7, day: 15 }, to: { month: 9, day: 15 } } satisfies DayWindow,
  /** Roj sežere úrodu za tolik dní od sednutí (disasters.md – Sarančata, Za 2 dny sežere). */
  eatDays: 2,
  /** Podíl, který roj sežere: nesklizené obilí, louky (seno, otava), pastva, ovoce a hrozny (tamtéž). */
  loss: { grain: 0.8, meadow: 0.8, pasture: 0.8, fruit: 0.5 },
  /**
   * Pastva sežraná „do konce sezóny“ (tamtéž) – do 31. 10. roku náletu, 1. 11. začíná porážka
   * a zimní krmení senem (plán 2026-12-04-plagues.md – Úloha 5).
   */
  pastureUntil: { month: 10, day: 31 } satisfies MonthDay,
  /** Líhně další rok (disasters.md – Sarančata, Líhně – návrh Clauda, čeká na Martina – Otázka 6). */
  hatch: {
    /** Líhnou se v květnu a červnu. */
    window: { from: { month: 5, day: 1 }, to: { month: 6, day: 30 } } satisfies DayWindow,
    /** Škoda nevybitých líhní na zeleném obilí, loukách a pastvě. */
    loss: 0.6,
    /** Vybití – člověkodní na hektar polí a luk vsi. */
    workPerHa: 1,
    /** Slepice sezobou líhně na dílech do tolika metrů od obydlí (bavorské vsi 1338). */
    chickenM: 100,
    /** Tam násobek škody – poloviční. */
    chickenFactor: 0.5,
    /**
     * Co se nevybije, v červenci vzlétne a na téže mapě sedne znovu (disasters.md – Sarančata, Kolik
     * let) – den sednutí ze seedu vsi (každá ves mapy svou cestou – Rozhodnutí plánu, bod 14).
     */
    relaunch: { from: { month: 7, day: 1 }, to: { month: 7, day: 31 } } satisfies DayWindow,
  },
  /** Nejvýš tolik let za sebou od prvního náletu (1338–1341 – Otázka 6, čeká na Martina). */
  maxYears: 3,
} as const;
