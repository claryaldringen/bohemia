// Čísla kostry světa – jediné místo (world-skeleton.md – Řeky, Stezky, Body na okraji, Hustota
// a stejné podmínky). Hustotu kostry (Otevřené otázky 2) mění jen tato čísla. Graf kostry
// (`world`) se po ostrém spuštění nesmí změnit – změna čísel řek nebo stezek pak znamená novou verzi.

export const SKELETON = {
  /**
   * Řeky – odvodnění nad maskou světa (world-skeleton.md – Hranice po horách, Rozhodnutí plánu 4;
   * Řeky – odvodnění po políčkách). Výchozí odhad – doladí měření kostry (plán hranice, Úloha 8).
   */
  river: {
    /** Počet průlomů, kudy voda odtéká z kotliny ven: [nejméně, nejvíc]. */
    outlets: [1, 3],
    /** Vlna pomalého šumu údolí v mapách – řeky na desítky map sledují levná údolí. */
    valleyWavelength: 12,
    /** Cena vstupu na mapu uvnitř je 1 až `costSpread` podle šumu údolí. */
    costSpread: 6,
    /** Cena vstupu na horskou mapu – hory odtékají dovnitř kotliny, kromě okolí průlomu. */
    mountainCost: 30,
    /**
     * Povodí (počet map, které do políčka odtékají, i ono samo), od kterého políčkem teče řeka –
     * řeka teče ≈ 11 % map uvnitř (seedy 1, 2, 3, 500 001, 20 270 101: 10,6–11,3 %).
     */
    minUpstream: 60,
    /**
     * Šířka řeky v metrech podle povodí: [od povodí, šířka] (landscape.md – Typy vody, 25–45 m).
     * Povodí je přesné, bez stropu; prahy podle změřeného rozdělení – šířky 25–40 m po ≈ 17 % map
     * s řekou, 45 m ≈ 30 % (world-skeleton.md – Řeky – odvodnění po políčkách).
     */
    widths: [
      [60, 25],
      [85, 30],
      [120, 35],
      [210, 40],
      [500, 45],
    ],
  },
  /** Stezky – síť uzlů v blocích (world-skeleton.md – Stezky – síť uzlů). */
  trail: {
    /** Strana bloku v mapách – v každém bloku jeden uzel. */
    block: 20,
    /** Uzel leží aspoň tolik map od kraje bloku. */
    nodeMargin: 5,
    /** Pravděpodobnost spojení se sousedním uzlem na východě a na severu. */
    edgeShare: 0.7,
  },
  /** Body na okraji mapy (world-skeleton.md – Body na okraji). */
  port: {
    /** Bod leží na políčku `margin` … 127 − `margin` podél strany (aspoň 360 m od rohu). */
    margin: 24,
    /** Bod stezky je na hraně s řekou aspoň tolik políček od bodu řeky. */
    trailGap: 16,
  },
  /** Místo sídla hráče (world-skeleton.md – Hustota a stejné podmínky). */
  seat: {
    /** O kolik prstenců dál než první vhodný smí `placeSeat` hledat typ kostry. */
    slackRings: 1,
  },
  /** Verze grafu kostry – nese ji každý výřez (`SkeletonSlice.world`). */
  world: 1,
} as const;
