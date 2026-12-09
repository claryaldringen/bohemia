// Čísla kostry světa – jediné místo (world-skeleton.md – Řeky, Stezky, Body na okraji, Hustota
// a stejné podmínky). Hustotu kostry (Otevřené otázky 2) mění jen tato čísla. Graf kostry
// (`world`) se po ostrém spuštění nesmí změnit – změna čísel řek nebo stezek pak znamená novou verzi.

export const SKELETON = {
  /**
   * Řeky – odvodnění nad maskou světa (world-skeleton.md – Hranice po horách, Rozhodnutí plánu 4;
   * Výsledky měření hranice). Doladěno měřením kostry (plán hranice, Úloha 8 – návrh Clauda).
   */
  river: {
    /** Počet průlomů, kudy voda odtéká z kotliny ven: [nejméně, nejvíc]. */
    outlets: [1, 3],
    /** Vlna pomalého šumu údolí v mapách – řeky na desítky map sledují levná údolí. */
    valleyWavelength: 12,
    /**
     * Cena vstupu na mapu uvnitř je 1 až `costSpread` podle šumu údolí – velký rozdíl ceny stahuje
     * řeky do údolí, takže se slévají a netečou souběžně vedle sebe.
     */
    costSpread: 16,
    /** Cena vstupu na horskou mapu – hory odtékají dovnitř kotliny, kromě okolí průlomu. */
    mountainCost: 30,
    /**
     * Povodí (počet map, které do políčka odtékají, i ono samo), od kterého políčkem teče řeka –
     * řeka teče ≈ 11 % map uvnitř (seedy 1, 2, 3, 500 001, 20 270 101: 10,4–11,7 %).
     */
    minUpstream: 75,
    /**
     * Šířka řeky v metrech podle povodí: [od povodí, šířka] (landscape.md – Typy vody, 25–45 m).
     * Povodí je přesné, bez stropu; prahy podle změřeného rozdělení – šířky 25–40 m po ≈ 17 % map
     * s řekou, 45 m ≈ 30 % (world-skeleton.md – Výsledky měření hranice).
     */
    widths: [
      [75, 25],
      [97, 30],
      [137, 35],
      [230, 40],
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
    /**
     * Bod stezky na hranici světa (hrana přechodu brány a první hory) leží na políčku
     * `gateMargin` … 127 − `gateMargin` podél strany – průlom průsmyku brány stojí na straně hor
     * a potřebuje masiv po obou stranách (`MOUNTAIN_PASS.cornerGapCells`, hlídá test); v rohu
     * kotliny (hory i na sousední straně přechodu) od toho rohu aspoň stopu stěny
     * (`MOUNTAIN_WALL.footprintCells` – `gatePortRange` v `slice.ts`). Návrh Clauda 9. 12. 2026
     * (technika; world-skeleton.md – Body na okraji, plán 2026-12-09-mountain-border, otázka 3):
     * u rohu se průlom na straně hor nevešel a naproti horám ves.
     */
    gateMargin: 30,
  },
  /** Místo sídla hráče (world-skeleton.md – Hustota a stejné podmínky). */
  seat: {
    /** O kolik prstenců dál než první vhodný smí `placeSeat` hledat typ kostry. */
    slackRings: 1,
  },
  /** Verze grafu kostry – nese ji každý výřez (`SkeletonSlice.world`). */
  world: 1,
} as const;
