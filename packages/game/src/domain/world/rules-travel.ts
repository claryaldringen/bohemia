// Čísla tempa cest mezi vsemi – jediné místo pro karavany, obchodní výpravy na trh, zásilky,
// stěhování a posly (travel.md – Pravidla 1; Martin 5. 12. 2026: „zpomal je na tempo výprav“). Výpočet
// je `travelMilliDays` (travel-tempo.ts).
import { CELL_SIZE_M, LANDSCAPE_SIZE } from '../landscape/types';
import { ROAD_WALK } from '../village/rules/rules-roads';
import { WAR } from '../war/rules-war';

export const TRAVEL = {
  /**
   * Tempo pochodu (m/s skutečného času) – pěší výprava hráče (`WAR.pace.metersPerSecond`,
   * lord-control.md – Pohyb); vozy a dobytek jdou krokem pěších (Martin: „stejným tempem“).
   */
  marchMetersPerSecond: WAR.pace.metersPerSecond,
  /**
   * Násobek tempa po cestě a stezce podle druhu cesty – jako výprava po cestě (`ROAD_WALK.speed`:
   * vyšlapaná 1,5, upravená a vozová 1,7); mimo cestu (louka) 1.
   */
  roadPace: ROAD_WALK.speed,
  /**
   * Délka cesty přes mapu po stezce, když ji krajina nedá (m; návrh Clauda): strana mapy
   * (`LANDSCAPE_SIZE` × `CELL_SIZE_M` – 1 920 m) × 1,22 – průměrná osa stezky (`caravanMapPath`) proti
   * straně mapy na 200 mapách spojení grafu karavan světa 1 (měření 5. 12. 2026: průměr 1,22, medián
   * 1,18, p90 1,42). Průměr, ne medián – cesta je součet mnoha map.
   */
  mapCrossM: Math.round(LANDSCAPE_SIZE * CELL_SIZE_M * 1.22),
  /**
   * Kolikrát rychleji než pochod výpravy jde posel – dotaz na kováře a na partnera, zpráva o hotové
   * zakázce (travel.md – Pravidla 1): návrh Clauda – posel běží (Martin 6. 12. 2026:
   * „předpokládejme, že posel běží“), běh ≈ dvojnásobek svižné chůze. Jde po týchž úsecích map.
   */
  messengerSpeedup: 2,
  /**
   * Sníh (travel.md – Pravidla 1, sníh; Martin 7. 12. 2026: „Ano“): úsek cesty, který na mapu vstoupí
   * v zimě (prosinec až únor – zima tažení, `isMarchWinter`), trvá ÷ tento násobek – jedno číslo
   * s vojskem a vojvodou (`WAR.snowPace` – war.md, Zima; lord-control.md, Pohyb).
   */
  snowPace: WAR.snowPace,
} as const;
