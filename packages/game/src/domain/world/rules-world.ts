// Čísla pravidel mapy světa – jediné místo (vassalage.md – Místo na mapě světa, Doprava a cílová ves).

export const WORLD = {
  /** Nezávislý nováček: aspoň tolik políček od map ostatních hráčů (vassalage.md – Místo na mapě světa). */
  independentGap: 3,
  /** Pozvaný: aspoň tolik políček od map ostatních hráčů, sousední zůstávají sousedům (tamtéž). */
  invitedGap: 2,
  /**
   * Pojistka hledání místa s podmínkou políčka (suchá políčka, místo kostry – world-skeleton.md –
   * Hustota a stejné podmínky): nejvýš tolik prstenců za posledním obsazeným políčkem. Suchých map
   * je ≈ 4 z 5, takže se hledání v praxi zastaví o pár prstenců dál.
   */
  searchRings: 64,
  /**
   * Ves syna jen na suché mapě, nebo na stezce bez řeky (world-skeleton.md – Otevřené otázky 3;
   * markets.md – Rozhodnutí plánu 4, bod 11): když políčkem ve směru odchodu vede řeka kostry, ves
   * vznikne na nejbližším políčku bez ní nejvýš tolik prstenců od něj.
   */
  sonDryRings: 2,
} as const;

/**
 * Hranice světa (world-skeleton.md – Hranice světa, Hranice po horách): hráči bydlí uvnitř
 * kotliny kolem políčka (0, 0), kterou uzavírá pás horských map; za horami jsou cizí země, odkud
 * přijíždějí karavany branami (hraničními průsmyky). Martin 4. 12. 2026: „Zatím a“ (svět je
 * ohraničený), 9. 12. 2026: „Ano hranoci po horách“ – tvar a čísla jsou návrh Clauda (Hranice po
 * horách – Rozhodnutí plánu 1–3, 12).
 */
export const WORLD_BORDER = {
  /**
   * Poloměr dřívější kruhové hranice (`x² + y² ≤ radiusMaps²`) – platí, dokud volající nepřejdou
   * na masku světa (`world-mask.ts`).
   */
  radiusMaps: 100,
  /**
   * Vzdálenost hranice od středu podle směru: `r(θ) = meanMaps + swingMaps · (2n(θ) − 1)`,
   * oříznutá na `minMaps`–`maxMaps` (Rozhodnutí plánu 1 – uvnitř ≈ 31 000 map).
   */
  radius: { meanMaps: 100, swingMaps: 15, minMaps: 85, maxMaps: 115 },
  /** Uzly periodického šumu poloměru po obvodu (hrubá vlna). */
  radiusKnots: 10,
  /** Uzly druhé oktávy šumu poloměru (drobné výběžky a zátoky). */
  detailKnots: 24,
  /** Podíl druhé oktávy v šumu poloměru: `n = (1 − detailShare) · n₁ + detailShare · n₂`. */
  detailShare: 0.3,
  /** Šířka pásu hor v mapách (4-vzdálenost od vnitřku) – nejméně a nejvíc (Rozhodnutí plánu 2). */
  mountainMaps: [2, 5],
  /** Uzly periodického šumu šířky pásu hor po obvodu – šířka se mění pomalu. */
  mountainKnots: 8,
  /**
   * Rámec vln nákaz – kruh o největším poloměru vnitřku (`radius.maxMaps`); stav vsi nese jen
   * seed nákaz, ne seed světa (Rozhodnutí plánu 12).
   */
  frameMaps: 115,
} as const;

/** Nabídka pánů nováčkovi (newcomers.md – Nabídka pánů). */
export const NEWCOMERS = {
  /** Kolik rodů smí nováček vybrat. */
  maxChoices: 5,
  /** Týden na odpověď: skutečné dny od první žádosti. */
  waitDays: 7,
} as const;

/** Pozvánkové kódy (vassalage.md – Čísla). */
export const INVITES = {
  /** Nevyužité kódy najednou: nezrušené, nevyužité a ještě platné. */
  maxUnused: 3,
  /** Platnost kódu ve skutečných dnech od vydání. */
  validDays: 14,
  /** Pozvaný „začal hrát“ po tolika různých skutečných dnech ve hře (úloha 1.9). */
  playedDays: 3,
} as const;

/** Uspání vsí nečinných hráčů (absence.md – Zátěž serveru). */
export const ABSENCE = {
  /**
   * Hráč, který nehraje déle než tolik skutečných dnů, má vsi uspané: worker je průběžně
   * nepočítá a dopočítají se, až se jich něco dotkne (Martin 8. 11. 2026: „A“; 3 dny – návrh Clauda).
   */
  sleepDays: 3,
} as const;
