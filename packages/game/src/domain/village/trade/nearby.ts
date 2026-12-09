// Okolí vsi (markets.md – Rozhodnutí plánu 3, bod 1): snímek vsí na 8 sousedních mapách přijde
// událostí schránky `nearby` v pevné dny (zapíše ho dopočet – `application/nearby.ts`), další
// ho celý nahradí. Simulace nezná ostatní vsi ani své id – cíle výprav vesničanů a správce bere jen
// odsud, takže rozhodnutí zůstane uvnitř dne a nezávisí na kouscích dopočtu. O řemeslech sousedů
// ví ves jen ze zpráv na pivo (`news` – Rozhodnutí plánu 3, bod 2). Do vsí, o jejichž moru ves ví
// (zprávy vsi – `plagueKnownIn`), lidé sami nejdou – cíle berou z `travelNearby` (plán nákaz 2026-12-04,
// Rozhodnutí plánu 10).
import { TRAVEL_MAP_MILLI_DAYS } from '../../world/travel-tempo';
import { plagueKnownIn } from '../disasters/plague-news';
import type {
  ChronicleEvent,
  Craft,
  MarketTarget,
  NearbyVillage,
  VillageNearby,
  VillageState,
} from '../types';

/**
 * Událost schránky `nearby`: snímek nahradí starý celý, den je den události (schránka mohla zápis
 * posunout na nejbližší nespočtený den). Kronika nic. Mutuje stav jako kroky dne.
 */
export function applyNearby(
  state: VillageState,
  day: number,
  nearby: VillageNearby,
): ChronicleEvent[] {
  state.nearby = { ...structuredClone(nearby), day };
  return [];
}

/**
 * Mapy cesty k vsi okolí pro úseky výpravy (`marketTargetStages`): `cells` a přejezd mapy vsi
 * (`NearbyVillage.crossing`) jako poslední z `crossings` – mapy mezi (okolí jsou sousední mapy,
 * žádné) typické; bez přejezdu jen `cells`.
 */
export function nearbyLeg(village: NearbyVillage): Pick<MarketTarget, 'cells' | 'crossings'> {
  if (village.crossing === undefined) return { cells: village.cells };
  const between = Math.max(0, village.cells - 1);
  return {
    cells: village.cells,
    crossings: [...new Array<number>(between).fill(TRAVEL_MAP_MILLI_DAYS), village.crossing],
  };
}

/**
 * Cíl výpravy na trh do vsi okolí `villageId` – domovská ves ze `self`, řeka k ní (`river` – výprava
 * smí jet člunem) a přejezd mapy vsi (`crossings` – `nearbyLeg`) z okolí; mimo okolí null.
 */
export function nearbyTarget(state: VillageState, villageId: string): MarketTarget | null {
  const nearby = state.nearby;
  const village = nearby?.villages.find((v) => v.villageId === villageId);
  if (!nearby || !village) return null;
  const leg = nearbyLeg(village);
  return {
    villageId: village.villageId,
    name: village.name,
    cells: village.cells,
    firstStep: village.firstStep,
    homeVillageId: nearby.self.villageId,
    homeName: nearby.self.name,
    ...(village.river ? { river: { ...village.river } } : {}),
    ...(leg.crossings ? { crossings: leg.crossings } : {}),
  };
}

/**
 * Vsi okolí, kam lidé vsi sami jdou (vesničané, kovář, sňatky, správce; plán nákaz 2026-12-04,
 * Rozhodnutí plánu 10; Martin 4. 12. 2026 – Otázka 2: „ok“ – vesničané sami jen nejezdí tam, kde
 * o moru vědí): okolí bez vsí, o jejichž moru ves ví (`plagueKnownIn` – zprávy vsi, news.md – Mor,
 * bod 3), v pořadí okolí. Ves bez zpráv – týž
 * seznam okolí; bez okolí prázdný.
 */
export function travelNearby(state: VillageState): readonly NearbyVillage[] {
  const villages = state.nearby?.villages ?? [];
  if (!state.tidings) return villages;
  return villages.filter((v) => !plagueKnownIn(state, v.villageId));
}

/** Nejbližší ves okolí, kam lidé sami jdou (první z `travelNearby`); bez okolí null. */
export function nearestNearby(state: VillageState): NearbyVillage | null {
  return travelNearby(state)[0] ?? null;
}

/**
 * Nejbližší ves okolí, kam lidé sami jdou (`travelNearby`), o jejímž řemeslníkovi `craft` ves ví ze
 * zprávy na pivo (`news`, `report.crafts`), kromě vsí, které `skip` vynechá (vesničané – ves, která
 * zakázku nevzala, a jde se k další; Rozhodnutí plánu 3, bod 6); bez okolí nebo bez takové zprávy
 * null.
 */
export function nearestWith(
  state: VillageState,
  craft: Craft,
  skip?: (village: NearbyVillage) => boolean,
): NearbyVillage | null {
  const news = state.news ?? [];
  const known = (village: NearbyVillage): boolean =>
    !skip?.(village) &&
    news.some((n) => n.villageId === village.villageId && n.report.crafts.includes(craft));
  return travelNearby(state).find(known) ?? null;
}
