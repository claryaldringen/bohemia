// Typy stavu vsi – Trasy (paths.md – Kdy se trasy počítají a co se ukládá).
// Rozcestník je `types.ts`; tento soubor jen drží část typů.

/**
 * Proč se trasou chodí: pro vodu, pro dřevo, za prací, na návštěvu (hřbitov, posvátná místa),
 * k sousedům, se stády na pastvu.
 */
export type RoutePurpose = 'water' | 'wood' | 'work' | 'visit' | 'neighbour' | 'herd';

/**
 * Trasy vsi (building-paths.md – Chůze po síti, pravidlo 7): den a otisk mapy chůze
 * (`VillageState.walkLayoutKey`), pro který platí vzdálenosti práce, otisk obsazenosti a návštěvy
 * staveb. Trasy domácností se neukládají – chodí se po síti cest a posledním kusem, který se dá
 * kdykoli spočítat z mapy (plán cest ke stavbám, Úloha 13; vsi uložené s trasami je zahodí převod
 * `walk-network`).
 */
export interface VillageRoutes {
  day: number;
  key: string;
  /**
   * Otisk obsazenosti (`routePlacesKey` – obydlené domácnosti, ohrady se zvířaty, otevřené jámy),
   * podle které jsou návštěvy staveb spočítané. Změna jen přepočte návštěvy (Martin 31. 10. 2026 –
   * paths.md, Stálé trasy, pravidlo 5). Chybí u tras uložených dřív.
   */
  placesKey?: string;
  /**
   * Dosah návštěv (`villageReach`) z přepočtu při změně otisku mapy: klíč stavby → id obydlí, jejichž
   * dveře k vchodu stavby dojdou po síti a posledním kusem (váha v ustálené vsi aspoň `MIN_TRIP`);
   * obsazenost a 1. den v měsíci návštěvy jen převáží – nic se nehledá (jako dřív uložené trasy).
   * Seřazený po klíči. Chybí u vsi převedené z tras (dosah dopočte další převážení).
   */
  reach?: [string, number[]][];
  /**
   * Cesty za den ke stavbám (setiny, celé číslo) po klíči stavby (`cemetery:<id>`, `pen:<id>`,
   * `idol:<id>`, `shrine:<id>` – abandonment.md, Opuštěné stavby): součet vah domácností, které ke
   * vchodu stavby dojdou (`villageVisits`); seřazené podle klíče. Sčet cest je přičítá do
   * `VillageRoads.visits` (`accrueVisits`). Chybí = žádné.
   */
  visits?: [string, number][];
}
