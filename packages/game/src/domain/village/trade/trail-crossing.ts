// Čas přejezdu stezky kostry přes mapu (markets.md – Mýto a cesty karavan, plán mostů, mýta
// a karavan – Rozhodnutí plánu 2; Martin 7. 12. 2026 – dnešní den na políčko platí pro vyšlapanou
// cestu, Martin 8. a 20. 12. 2026 – na mapě se vsí jede karavana s vozy rychlostmi ve vsi). Souhrn
// vsi nese poměr k vyšlapané cestě, krok světa karavan z něj spočítá čas na mapě.
import { CART_ROUTES, ROAD_WALK } from '../rules';
import { cartRoadSpeed } from '../paths/cart';
import { roadLengthM } from '../paths/roads';
import { roadTreeSpeed, roadWalkSpeed } from '../paths/walk-speed';
import { standingBridges } from '../bridges/bridge';
import { bridgeFootprint } from '../bridges/bridge-footprint';
import { hitAlongRoad } from '../paths/roads-form';
import { pointInPolygon } from '../placement/polygon';
import { roadBridged } from '../types/types-roads';
import type { Road, RoadGrade, VillageState } from '../types';
import type { MapTravelFacts } from '../../world/travel-tempo';

/** Tisícin dne na vyšlapané cestě (celý den na políčko). */
const MILLI = 1000;

/** Čas (m po louce) úseku osy `road` při stupni `grade`; brod vozu stojí vždy stejně, pěšímu jen bez lávky. */
function roadTime(road: Road, grade: RoadGrade, mode: 'cart' | 'walk', trodden: boolean): number {
  const length = roadLengthM(road);
  const wet = road.ground?.wet ?? [];
  const fords = road.ground?.fords ?? [];
  // vyšlapaná srovnávací cesta je bez stromů, příznaku vozové a lávky
  const unbridged = trodden ? false : road.unbridged === true;
  const cart = !trodden && road.cart === true;
  const trees = trodden ? 0 : roadTreeSpeed(road.lined);
  let dry: number;
  let wetSpeed: number;
  if (mode === 'cart') {
    dry = cartRoadSpeed(grade, cart, false, trees, unbridged);
    wetSpeed = cartRoadSpeed(grade, cart, true, 0, unbridged);
  } else {
    dry = roadWalkSpeed(grade, false, trees, unbridged);
    wetSpeed = roadWalkSpeed(grade, true, 0, unbridged);
  }
  let wetM = 0;
  for (const [a, b] of wet) wetM += Math.max(0, Math.min(b, length) - Math.max(a, 0));
  let time = (length - wetM) / dry + wetM / wetSpeed;
  const bridged = !trodden && roadBridged({ grade, unbridged });
  const fordTime =
    mode === 'cart'
      ? CART_ROUTES.fordCost * CART_ROUTES.widthM
      : bridged
        ? 0
        : ROAD_WALK.fordExtraM;
  time += fords.length * fordTime;
  return time;
}

/**
 * Čas přejezdu stezky kostry přes mapu v tisícinách dne (1000 = vyšlapaná, Rozhodnutí plánu 2);
 * ves bez stezky kostry null. Čas všech hotových úseků stezek vsi se stupni cest (`Road.grade`,
 * mokřina a brody z `Road.ground`, hať a lávka podle stupně) dělený časem téže osy celé vyšlapané.
 * Karavana jede s vozy (`cart`), vojsko a lidé pěšky (`walk`).
 */
export function trailCrossingMilliDays(
  state: Pick<VillageState, 'trails' | 'roads'>,
  mode: 'cart' | 'walk',
): number | null {
  const roadIds = new Set<number>();
  for (const trail of state.trails ?? []) {
    if (trail.builtDay === null) continue;
    for (const piece of trail.pieces) roadIds.add(piece.roadId);
  }
  let actual = 0;
  let base = 0;
  for (const road of state.roads?.roads ?? []) {
    if (!roadIds.has(road.id)) continue;
    actual += roadTime(road, road.grade, mode, false);
    base += roadTime(road, 'trodden', mode, true);
  }
  if (base <= 0) return null;
  return Math.round((MILLI * actual) / base);
}

/**
 * Délka stezky kostry přes mapu vsi (m) pro čas karavany (markets.md – Dálkové karavany, Tempo
 * výprav; návrh Clauda): karavana vjede po jedné hotové stezce ke dvorci a vyjede po jiné – dvakrát
 * průměrná délka hotových stezek (`Trail.lengthM`, od dvorce ke kraji mapy), celé metry; ves bez
 * hotové stezky null.
 */
export function trailCrossingLengthM(state: Pick<VillageState, 'trails'>): number | null {
  const built = (state.trails ?? []).filter((t) => t.builtDay !== null);
  if (built.length === 0) return null;
  const sum = built.reduce((total, t) => total + t.lengthM, 0);
  return Math.round((2 * sum) / built.length);
}

/**
 * Fakta domovské mapy vsi pro čas cesty (travel.md – Pravidla 1; plán 2026-12-05-travel-tempo –
 * Úloha 1): čas stezky kostry pěšky k vyšlapané (`trailCrossingMilliDays` – `walk`) a délka stezky
 * přes mapu (`trailCrossingLengthM`). Ves bez hotové stezky kostry null – přejezd mapy pak
 * typický (`villageCrossingMilliDays`). Totéž nese souhrn vsi v `caravanFacts`.
 */
export function villageTravelFacts(
  state: Pick<VillageState, 'trails' | 'roads'>,
): MapTravelFacts | null {
  const milliDays = trailCrossingMilliDays(state, 'walk');
  if (milliDays === null) return null;
  const trailM = trailCrossingLengthM(state);
  return trailM === null ? { milliDays } : { milliDays, trailM };
}

/**
 * Stojí každý brod osy stezky kostry na mapě pod stojícím mostem (bridges.md; plán mostů, mýta
 * a karavan – Úloha 10; Martin 22. 12. 2026 – řeka i potok)? Brod je pod mostem, když jeho bod na
 * ose leží v půdorysu stojícího mostu. Ves bez hotové stezky, bez brodů na ose nebo bez mostu
 * false (souhrn beze změny).
 */
export function trailFordsBridged(
  state: Pick<VillageState, 'trails' | 'roads' | 'bridges'>,
): boolean {
  const shapes = standingBridges(state).map((b) => bridgeFootprint(b.ends));
  const roads = state.roads;
  if (shapes.length === 0 || roads === undefined) return false;
  const roadIds = new Set<number>();
  for (const trail of state.trails ?? []) {
    if (trail.builtDay === null) continue;
    for (const piece of trail.pieces) roadIds.add(piece.roadId);
  }
  let fords = 0;
  for (const road of roads.roads) {
    if (!roadIds.has(road.id)) continue;
    for (const ford of road.ground?.fords ?? []) {
      fords++;
      const { point } = hitAlongRoad(roads, road, ford);
      const at: [number, number] = [point.x, point.z];
      if (!shapes.some((shape) => pointInPolygon(at, shape))) return false;
    }
  }
  return fords > 0;
}
