import { CLIMB_SLOPE, length2, slopeAtWorld, type Landscape } from '../../landscape';
import { builtPiers, pierMooring } from '../boats/pier';
import { boatRoute, boatRouteS, riverNetwork, riverSpotNear } from '../boats/river-route';
import { boatsAway, villageBoats } from './boats';
import type { SmithCart } from './cart-jobs';
import { basketManDaysPerKg, dugBasketManDaysPerKg, type DugMaterial } from './smith-supply';
import { stoneCarryManDaysPerM3, type StoneCart } from '../fortification/state/quarry';
import { BOATS, CARTS, CART_JOBS, PIER, SMITH_SUPPLY, WATER_FETCHING } from '../rules';
import { STONE } from '../rules/rules-stone';
import type { BoatDrive, OreSite, StoredBoatDrive, VillageState } from '../types';

// Čluny na jednotlivé jízdy (boats.md – Vozí všechno, co vůz; plán Monoxyly a molo, Úloha 8):
// člun od mola pro uhlí k milíři, pro rudu a hlínu k jámě a pro kámen k lomu. Doma kotví u mola,
// jinde přirazí ke břehu, kam se dojde (ne pod neprůchodný svah – CLIMB_SLOPE); na březích nesou
// náklad lidé – do BOATS.bankReachM od cíle nic (jako dosah vozu), dál nošením v koších či nůších.
// Člun jede, jen když práce posádky a nošení na březích je menší než u vozu i než nošení celou
// cestou; při shodě vůz (Rozhodnutí plánu, bod 4). Prázdný člun jede jako plný (bod 5), takže
// jízda tam a zpět stojí po proudu i proti proudu stejně, ať se veze kterým směrem.

/** Tolerance proti chybám desetinných čísel. */
const EPSILON = 1e-9;
/** Délka pracovního dne v sekundách (jako jízdy vozů – cart-jobs.ts). */
const DAY_S = WATER_FETCHING.dayHours * 3600;
/**
 * Lidé jízdy kromě veslaře: vůz má na úlohu `CART_JOBS[job].crew` lidí včetně sedláka, kterého
 * u člunu nahradí BOATS.crew (u rudy a hlíny jede s člunem kovář nebo hrnčíř jako s vozem).
 */
const CART_DRIVER = 1;

/** Na centimetry. */
function cm(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Čluny vsi dnes doma u mola – jízdy je berou (mutuje se jako flotila vozů). */
export interface BoatsToday {
  left: number;
}

/**
 * Čluny, které dnes můžou jet (boats.md): jen ve vsi s hotovým molem v provozu a s řekou sítě na
 * mapě, bez člunů na výpravě (`boatsAway` – výpravy, které už vyrazily). Bez krajiny nic.
 */
export function boatsToday(
  state: VillageState,
  day: number,
  landscape: Landscape | null,
): BoatsToday {
  const boats = villageBoats(state).length;
  if (boats === 0 || !landscape || builtPiers(state).length === 0) return { left: 0 };
  if (!riverNetwork(landscape)) return { left: 0 };
  return { left: Math.max(0, boats - boatsAway(state, day).size) };
}

/** Mola v provozu jako klíč uložené jízdy a dosahu člunu (id čárkou). */
export function boatPiersKey(state: Pick<VillageState, 'piers'>): string {
  return builtPiers(state)
    .map((p) => p.id)
    .join(',');
}

/**
 * Jízda člunu od mola k místu `target` a zpět (Rozhodnutí plánu, body 2–3): přistane u místa
 * řeky sítě nejblíž cíli, kam se dojde (`riverSpotNear` – jinak další nejbližší). Vyjede od mola
 * nejbližšího cíli ve vsi `dest` (kam náklad patří – návrh Clauda, ať se náklad nenosí od
 * vzdálenějšího mola), při shodě od mola s nejrychlejší jízdou, pak od dřívějšího; molo, odkud
 * se k místu nedopluje, se přeskočí. Nošení u cíle nad BOATS.bankReachM od přistání a od mola
 * (pevný konec na břehu) k `dest`. null = molo není v provozu, mapa nemá řeku nebo místo a molo
 * nejsou na řece téže sítě.
 */
export function boatDrive(
  state: Pick<VillageState, 'piers'>,
  landscape: Landscape,
  target: { x: number; z: number },
  dest: { x: number; z: number },
): BoatDrive | null {
  const net = riverNetwork(landscape);
  const piers = builtPiers(state);
  if (!net || piers.length === 0) return null;
  const land = (x: number, z: number): boolean => slopeAtWorld(landscape, x, z) <= CLIMB_SLOPE;
  const at = riverSpotNear(net, target.x, target.z, Infinity, land);
  if (!at) return null;
  let best: {
    toDest: number;
    s: number;
    pierId: number;
    downM: number;
    upM: number;
  } | null = null;
  for (const pier of piers) {
    const toDest = length2(dest.x - pier.position.x, dest.z - pier.position.z);
    if (best && toDest > best.toDest + EPSILON) continue;
    const mooring = pierMooring(pier.position);
    const home = riverSpotNear(net, mooring.x, mooring.z, PIER.lengthM);
    if (!home) continue;
    const there = boatRoute(net, home, at);
    const back = there ? boatRoute(net, at, home) : null;
    if (!there || !back) continue;
    const downM = there.downM + back.downM;
    const upM = there.upM + back.upM;
    const s = boatRouteS({ downM, upM });
    if (best && toDest > best.toDest - EPSILON && s >= best.s - EPSILON) continue;
    best = { toDest, s, pierId: pier.id, downM, upM };
  }
  if (!best) return null;
  return {
    pierId: best.pierId,
    downM: cm(best.downM),
    upM: cm(best.upM),
    carryFromM: cm(Math.max(0, at.bankM - BOATS.bankReachM)),
    carryToM: cm(Math.max(0, best.toDest - BOATS.bankReachM)),
    x: cm(at.bankX),
    z: cm(at.bankZ),
  };
}

/**
 * Uložená jízda člunu (`CharcoalKiln.boat`, `OreSite.boat`, `Construction.stoneBoat`): uložená
 * platí, dokud se nezmění mola v provozu; jinak se spočítá (`boatDrive`). Vrací záznam k uložení.
 */
export function storedBoatDrive(
  state: Pick<VillageState, 'piers'>,
  landscape: Landscape,
  stored: StoredBoatDrive | undefined,
  target: { x: number; z: number },
  dest: { x: number; z: number },
): StoredBoatDrive {
  const piers = boatPiersKey(state);
  if (stored?.piers === piers) return stored;
  return { piers, drive: boatDrive(state, landscape, target, dest) };
}

/** Jedna jízda člunu tam a zpět (s) se zastávkami `stopS` (naložení a složení jako u vozu). */
export function boatTripSeconds(drive: Pick<BoatDrive, 'downM' | 'upM'>, stopS: number): number {
  return boatRouteS(drive) + stopS;
}

/** Práce posádky člunu (`crew` lidí – bez údaje BOATS.crew) na jednu jízdu tam a zpět (čd). */
export function boatTripManDays(
  drive: Pick<BoatDrive, 'downM' | 'upM'>,
  stopS: number,
  crew: number = BOATS.crew,
): number {
  return (crew * boatTripSeconds(drive, stopS)) / DAY_S;
}

/** Kolik jízd člun za den zvládne – co se vejde do dne, nejvýš CARTS.loadsPerCartDay (jako vůz). */
export function boatTripsPerDay(drive: Pick<BoatDrive, 'downM' | 'upM'>, stopS: number): number {
  return Math.min(CARTS.loadsPerCartDay, DAY_S / Math.max(1, boatTripSeconds(drive, stopS)));
}

/** Nošení na obou březích na jednotku nákladu (`carry` – práce na vzdálenost; do dosahu nic). */
function bankCarry(drive: BoatDrive, carry: (m: number) => number): number {
  const at = (m: number): number => (m > EPSILON ? carry(m) : 0);
  return at(drive.carryFromM) + at(drive.carryToM);
}

/** Náklad člunu proti dvoukoláku (boats.md – Náklad jako vůz). */
function boatLoadRatio(): number {
  return BOATS.loadKg / CARTS.loadKg['two-wheel'];
}

/**
 * Člun pro uhlí od milíře ke kováři (jako `kilnCartOffer`): veslař z práce vsi, uhlíř nakládá,
 * kovář skládá; nošení v koších na březích jde s veslařem z práce vsi. Jede, jen když práce na kg
 * je menší než odnos (`footPerKg`); jinak (nebo kam nedopluje) null.
 */
export function kilnBoatOffer(drive: BoatDrive | null, footPerKg: number): SmithCart | null {
  if (!drive) return null;
  const job = CART_JOBS.charcoal;
  const loadKg = job.loadKg * boatLoadRatio();
  const crew = BOATS.crew + job.crew - CART_DRIVER;
  const perKg =
    boatTripManDays(drive, job.stopS, crew) / loadKg +
    bankCarry(drive, (m) => basketManDaysPerKg(m, SMITH_SUPPLY.basketKg.charcoal));
  if (perKg + EPSILON >= footPerKg) return null;
  return {
    manDaysPerKg: perKg,
    riderManDaysPerKg: 0,
    maxKg: loadKg * boatTripsPerDay(drive, job.stopS),
    x: drive.x,
    z: drive.z,
  };
}

/**
 * Člun pro rudu nebo hlínu z hromady u jámy (jako `oreCartOffer`): veslař z práce vsi a kovář
 * (hrnčíř) z práce dílny; nošení na březích z práce vsi. Jede, jen když práce obou na kg je menší
 * než nošení v koších (`footPerKg`); jinak null.
 */
export function oreBoatOffer(
  drive: BoatDrive | null,
  footPerKg: number,
  material: DugMaterial = 'ore',
): SmithCart | null {
  if (!drive) return null;
  const job = CART_JOBS[material];
  const loadKg = BOATS.loadKg;
  const trip = boatTripManDays(drive, job.stopS, 1) / loadKg;
  const crew = BOATS.crew + job.crew - CART_DRIVER;
  const carry = bankCarry(drive, (m) => dugBasketManDaysPerKg(material, m));
  if (trip * crew + carry + EPSILON >= footPerKg) return null;
  return {
    manDaysPerKg: trip * (crew - 1) + carry,
    riderManDaysPerKg: trip,
    maxKg: loadKg * boatTripsPerDay(drive, job.stopS),
    x: drive.x,
    z: drive.z,
  };
}

/** Nabídka člunu s kamenem (jako `stoneCartOffer`) – s příznakem člunu. */
export type StoneBoatOffer = Pick<
  StoneCart,
  'maxM3' | 'crewPerM3' | 'carryPerM3' | 'breakPerM3' | 'loadM3'
> & { boat: true };

/**
 * Člun s kamenem z lomu (jako `stoneCartOffer`): veslař a nošení v nůších na březích (od lomu
 * k přistání a od mola ke stavbě) na m³ proti nošení celou cestou (`carryPerM3`); lámání
 * (`breakPerM3`) člun nenahradí. Jede, jen když ušetří; jinak null.
 */
export function stoneBoatOffer(
  drive: BoatDrive | null,
  carryPerM3: number,
  breakPerM3: number = STONE.quarryManDaysPerM3,
): StoneBoatOffer | null {
  if (!drive) return null;
  const job = CART_JOBS.stone;
  const loadM3 = BOATS.loadKg / STONE.carry.kgPerM3;
  const crew = BOATS.crew + job.crew - CART_DRIVER;
  const crewPerM3 =
    boatTripManDays(drive, job.stopS, crew) / loadM3 + bankCarry(drive, stoneCarryManDaysPerM3);
  if (crewPerM3 + EPSILON >= carryPerM3) return null;
  return {
    maxM3: loadM3 * boatTripsPerDay(drive, job.stopS),
    crewPerM3,
    carryPerM3,
    breakPerM3,
    loadM3,
    boat: true,
  };
}

/**
 * Vyhraje člun? Jen když jeho práce na jednotku nákladu je menší než u vozu (`cart` – null = vůz
 * nejede); při shodě vůz (Rozhodnutí plánu, bod 4 – nošení → vůz → člun).
 */
export function boatBeatsCart(boat: number, cart: number | null): boolean {
  return cart === null || boat + EPSILON < cart;
}

/**
 * Dávka rudy (hlíny) na celý člun (jako dávka na vůz – `cartBatch`): ves má dnes člun doma
 * u mola (`boatsToday`) a jízda od mola k jámě ušetří práci proti nošení v koších – BOATS.loadKg;
 * jinak null. Jízda se uloží u rudiště (`OreSite.boat`).
 */
export function oreBoatBatch(
  state: VillageState,
  day: number,
  landscape: Landscape | null,
  dest: { x: number; z: number },
  site: OreSite,
  material: DugMaterial,
): number | null {
  if (!landscape || boatsToday(state, day, landscape).left <= 0) return null;
  site.boat = storedBoatDrive(state, landscape, site.boat, site, dest);
  const footPerKg = dugBasketManDaysPerKg(material, site.walkM);
  return oreBoatOffer(site.boat.drive, footPerKg, material) ? BOATS.loadKg : null;
}
