// Čísla popisu světa – world-description.md (Rozhodnutí plánu 11, 12; sekci dopíše úloha 14
// plánu popisu světa). Dny cesty se tu neurčují – mapy × `MARKET.daysPerCell`.

export const WORLD_DESCRIPTION = {
  /** Zpráva starší než tolik herních dní nese v textu rok („roku 812“). */
  staleDays: 365,
  /**
   * Ráz krajiny (`landscapeGist`): podíl lesa mapy (`dense` od, `groves` od, jinak louky)
   * a rozpětí výšek v metrech (`hills` od, `mountains` od, jinak rovina) – meze změří úloha 12.
   */
  gist: { forestShare: { dense: 0.5, groves: 0.15 }, reliefM: { hills: 25, mountains: 80 } },
} as const;
