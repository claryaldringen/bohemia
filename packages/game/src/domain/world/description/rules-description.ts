// Čísla popisu světa – world-description.md (Rozhodnutí plánu 11, 12; sekci dopíše úloha 14
// plánu popisu světa). Dny cesty se tu neurčují – `typicalTravelDays` (tempo výprav, travel.md).

export const WORLD_DESCRIPTION = {
  /** Zpráva starší než tolik herních dní nese v textu rok („roku 812“). */
  staleDays: 365,
  /**
   * Ráz krajiny (`landscapeGist`): podíl lesa mapy (`dense` od, `groves` od, jinak louky)
   * a rozpětí výšek suchých políček v metrech (`hills` od, `mountains` od, jinak rovina). Generátor
   * drží les mapy v pásmu ≈ 58–66 % a rozpětí výšek ≈ 17–32 m, proto meze leží v něm: měření
   * 800 map (seedy 1, 2, 3, 20270101 × 200) dalo každou třídu na ≥ 10 % map (návrh Clauda).
   */
  gist: { forestShare: { dense: 0.635, groves: 0.595 }, reliefM: { hills: 21, mountains: 25.5 } },
} as const;
