import { length2, type Landscape, type ObstacleLayer } from '../../landscape';
import { builtPiers } from '../boats/pier';
import { boatRouteS, riverNetwork } from '../boats/river-route';
import { boatDrive, boatPiersKey } from './boat-jobs';
import { NO_HAUL, fellingSpots, type CartAccess, type HaulPlan, type HaulSpot } from './carts';
import { BOATS, CARTS, TEAM_TRAVEL } from '../rules';
import type { BoatDrive, BoatReach, ConstructionWood, LogBoatReach, VillageState } from '../types';

// Čluny ve svozu (boats.md – Vozí všechno, co vůz; plán Monoxyly a molo, Úloha 9): snopy, seno,
// jablka, osivo a klády. Člun od mola převezme nošení na dílech úlohy u řeky – do
// BOATS.bankReachM od přistání (klády do CARTS.dragM – vlečou se k břehu jako k vozu) –, kam
// nedojede vůz (vozy mají přednost). Za den převezme tolik nošení jako vůz (CARTS.carrierManDays)
// krát poměr nákladu a poměr rychlosti tam a zpět k tempu volů; s ním jede BOATS.crew veslař
// a od mola k cíli (humno, dvorec, staveniště) nesou lidé – díl cesty od místa k cíli vzdušně
// (návrh Clauda: nošení je úměrné vzdálenosti). Člun bere místo, jen když ušetří práci: veslař
// a nošení od mola stojí méně než nošení, které převezme.

/** Tolerance proti chybám desetinných čísel. */
const EPSILON = 1e-9;

/** Kam náklad z místa svozu patří (humno, dvorec, staveniště) – od mola ho nesou lidé. */
export type HaulDest = (spot: { x: number; z: number }) => { x: number; z: number };

/**
 * Kolik nošení člun za den převezme na jízdě `drive` (čd): jako vůz CARTS.carrierManDays nosičů ×
 * poměr nákladu (BOATS.loadKg ÷ dvoukolák) × poměr rychlosti tam a zpět k tempu volů
 * (TEAM_TRAVEL.speedMps). Jízda bez metrů po řece nic.
 */
export function boatCarrierManDays(drive: Pick<BoatDrive, 'downM' | 'upM'>): number {
  const m = drive.downM + drive.upM;
  const s = boatRouteS(drive);
  if (m <= EPSILON || s <= EPSILON) return 0;
  const load = BOATS.loadKg / CARTS.loadKg['two-wheel'];
  return (CARTS.carrierManDays * load * (m / s)) / TEAM_TRAVEL.speedMps;
}

/**
 * Počítá ves, co by čluny ve svozu ušetřily? Jen s hotovým molem v provozu a s řekou sítě na mapě
 * (rok člunů – boats.md, Kolik člunů); ves bez mola simuluje jako dřív.
 */
export function boatHaulsOn(
  state: Pick<VillageState, 'piers'>,
  landscape: Landscape | null,
): landscape is Landscape {
  return landscape !== null && builtPiers(state).length > 0 && riverNetwork(landscape) !== null;
}

/** Úspora na čd nošení, které člun převezme (`bankShare` nesou lidé od mola, veslař na den). */
function savingPerManDay(carrierManDays: number, bankShare: number): number {
  return carrierManDays > EPSILON ? 1 - bankShare - BOATS.crew / carrierManDays : 0;
}

/**
 * Dosah člunu na místech svozu `spots` (null = místo bez polohy – člun ho nebere): místo do
 * `reachM` od přistání u řeky sítě mola, kam nedojede vůz (`cartAccess` do `cartReachM`; null = ves
 * bez vozů – nebere se ohled), kde člun ušetří práci (`savingPerManDay`). Váhy míst jako u vozu
 * (`CartReach`); body přistání po skupinách – přistání u nejtěžšího místa skupiny. Vrací dosah
 * a příznaky míst.
 */
export function boatReachOf(
  state: VillageState,
  landscape: Landscape,
  spots: readonly (HaulSpot | null)[],
  dest: HaulDest,
  cartAccess: CartAccess | null,
  reach: { reachM: number; cartReachM: number },
): { reach: BoatReach; flags: boolean[] } {
  const flags = spots.map(() => false);
  const asked = spots.flatMap((spot, k) => (spot ? [{ spot, k }] : []));
  const lengths = cartAccess
    ? cartAccess(
        state,
        asked.map(({ spot }) => ({ x: spot.x, z: spot.z, reachM: reach.cartReachM })),
      )
    : [];
  let total = 0;
  let reached = 0;
  let carrier = 0;
  let bank = 0;
  const groups = new Map<string, { weight: number; top: number; x: number; z: number }>();
  asked.forEach(({ spot, k }, q) => {
    total += spot.weight;
    // kam dojede vůz, vozí vozy (mají přednost)
    if (cartAccess && lengths[q] !== null && lengths[q] !== undefined) return;
    const to = dest(spot);
    const walkM = length2(spot.x - to.x, spot.z - to.z);
    if (walkM <= EPSILON) return;
    const drive = boatDrive(state, landscape, spot, to);
    if (!drive || drive.carryFromM > reach.reachM - BOATS.bankReachM + EPSILON) return;
    const cap = boatCarrierManDays(drive);
    const share = Math.min(1, drive.carryToM / walkM);
    if (savingPerManDay(cap, share) <= EPSILON) return;
    flags[k] = true;
    reached += spot.weight;
    carrier += cap * spot.weight;
    bank += share * spot.weight;
    const g = groups.get(spot.group) ?? { weight: 0, top: -1, x: drive.x, z: drive.z };
    g.weight += spot.weight;
    if (spot.weight > g.top) {
      g.top = spot.weight;
      g.x = drive.x;
      g.z = drive.z;
    }
    groups.set(spot.group, g);
  });
  const w = reached > EPSILON ? reached : 1;
  return {
    reach: {
      piers: boatPiersKey(state),
      carts: cartAccess !== null,
      share: total > EPSILON ? reached / total : 0,
      carrierManDays: carrier / w,
      bankShare: bank / w,
      points: [...groups.values()].map((g) => ({ x: g.x, z: g.z, weight: g.weight / w })),
    },
    flags,
  };
}

/** Platí uložený dosah člunu? Jen pro tatáž mola v provozu a tentýž ohled na vozy. */
export function boatReachValid(
  state: Pick<VillageState, 'piers'>,
  stored: BoatReach | undefined,
  carts: boolean,
): stored is BoatReach {
  return stored !== undefined && stored.piers === boatPiersKey(state) && stored.carts === carts;
}

/**
 * Kam člun s kládami stavby dojede (`LogBoatReach`): ke stromům do CARTS.dragM od přistání
 * (kládu k břehu vlečou lidé jako k vozu), kam nedojede vůz. Stromy bez polohy (ves bez vrstvy
 * překážek) ne. Cíl = staveniště `dest`.
 */
export function logsBoatReach(
  state: VillageState,
  wood: Pick<ConstructionWood, 'fell'>,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
  cartAccess: CartAccess | null,
  dest: { x: number; z: number },
): LogBoatReach {
  const at = obstacles ? fellingSpots(wood, obstacles) : wood.fell.map(() => null);
  const spots = at.map((p, k): HaulSpot | null =>
    p ? { ...p, weight: wood.fell[k]!.cost, group: 'logs' } : null,
  );
  const { reach, flags } = boatReachOf(state, landscape, spots, () => dest, cartAccess, {
    reachM: CARTS.dragM,
    cartReachM: CARTS.dragM,
  });
  return { ...reach, trees: flags };
}

/**
 * Svoz čluny na úlohu, kde je `available` čd nošení v dosahu člunu (`reach`): člun za den převezme
 * `reach.carrierManDays` nošení; práce (`crew`) je veslař BOATS.crew poměrně k nákladu a nošení od
 * mola k cíli (`reach.bankShare` převzatého). Nejvýš `boats` člunů; bez úspory nic.
 */
export function boatHaulPlan(
  available: number,
  boats: number,
  reach: Pick<BoatReach, 'carrierManDays' | 'bankShare'>,
): HaulPlan {
  const cap = reach.carrierManDays;
  if (available <= EPSILON || boats <= 0 || savingPerManDay(cap, reach.bankShare) <= EPSILON) {
    return NO_HAUL;
  }
  const work = Math.min(available, boats * cap);
  const crew = work * (BOATS.crew / cap + reach.bankShare);
  const used = Math.min(boats, Math.ceil(work / cap - EPSILON));
  return { work, crew, carts: 0, boats: used, boatWork: work, boatCrew: crew };
}

/** Svoz vozy (`cart`) a k němu čluny (`boat`) na téže úloze – jeden plán. */
export function withBoats(cart: HaulPlan, boat: HaulPlan): HaulPlan {
  if (!boat.boats) return cart;
  return {
    ...cart,
    work: cart.work + boat.work,
    crew: cart.crew + boat.crew,
    boats: boat.boats,
    boatWork: boat.boatWork ?? boat.work,
    boatCrew: boat.boatCrew ?? boat.crew,
  };
}

/**
 * Co by dnes ušetřily čluny ve svozu (boats.md – Zbytek podle vozů, Kolik člunů; jako nošení, kam
 * dojede vůz – `taskCarryDemand`): nošení `carried` (čd) v dosahu člunu po plných dnech člunu –
 * jedna položka = úspora jednoho člunu (čd).
 */
export function boatHaulSavings(
  carried: number,
  reach: Pick<BoatReach, 'carrierManDays' | 'bankShare'>,
): number[] {
  const cap = reach.carrierManDays;
  const per = savingPerManDay(cap, reach.bankShare);
  if (carried <= EPSILON || per <= EPSILON) return [];
  const out: number[] = [];
  for (let left = carried; left > EPSILON; left -= cap) out.push(Math.min(left, cap) * per);
  return out;
}
