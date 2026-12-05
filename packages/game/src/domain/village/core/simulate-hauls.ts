// Svoz a jízdy vozů – svoz úrody, sena a klád, úlohy vozů (uhlí, ruda, hlína, voda, osivo).
import { length2, type Landscape, type ObstacleLayer } from '../../landscape';
import {
  CART_KINDS,
  NO_HAUL,
  addHaulTrips,
  cropHaulSpots,
  mowingHaulSpots,
  orchardHaulSpots,
  cartOrigin,
  cropCartReach,
  fellingHaulable,
  fleetCarts,
  fleetHaulPlan,
  haulAvailable,
  haulPlan,
  logsCartReach,
  mowingCartReach,
  orchardCartReach,
  sowingCartReach,
  vineyardCartReach,
  vineyardHaulSpots,
  takeCart,
  type CartAccess,
  type CartFleet,
  type HaulPlan,
  type HaulSpot,
} from '../crafts/carts';
import {
  boatHaulPlan,
  boatHaulSavings,
  boatReachOf,
  boatReachValid,
  logsBoatReach,
  withBoats,
  type HaulDest,
} from '../crafts/boat-hauls';
import { threshingFloorHaulPoints } from '../fields/threshing-floors';
import {
  kilnCartDrive,
  kilnCartOffer,
  oreCartDrive,
  oreCartOffer,
  stoneCartDrive,
  stoneCartOffer,
  waterCartDrive,
  waterCartPlan,
  type CartDrives,
  type SmithCart,
  type WaterCartPlan,
} from '../crafts/cart-jobs';
import {
  boatBeatsCart,
  boatPiersKey,
  kilnBoatOffer,
  oreBoatOffer,
  stoneBoatOffer,
  storedBoatDrive,
  type BoatsToday,
} from '../crafts/boat-jobs';
import {
  basketManDaysPerKg,
  findKiln,
  dugBasketManDaysPerKg,
  occupiedSmiths,
  type CharcoalDelivery,
  type DugMaterial,
} from '../crafts/smith-supply';
import { occupiedWorkshops, type WorkshopDay } from '../crafts/crafts';
import { type HouseholdWater } from './labor';
import { type HaulWork } from './labor-report';
import { harvestCarryShare } from './productivity';
import {
  BOATS,
  CARTS,
  CART_DEMAND,
  CART_JOBS,
  CHURCH_WORK_CRAFT,
  SMITH_SUPPLY,
  ORCHARD,
  VINEYARD,
} from '../rules';
import type {
  BoatDrive,
  BoatReach,
  CartKind,
  LogBoatReach,
  CartReach,
  CartTripLog,
  Construction,
  CraftCoverage,
  MasonCraft,
  Quarry,
  StoredBoatDrive,
  VillageState,
  WorkshopActivity,
} from '../types';
import { masonryJobOf, masonryQuarryLeft, mastersPresent } from '../buildings/church-build';
import {
  constructionStoneBreak,
  constructionStoneCarry,
  constructionStoneWork,
  quarryBreakManDaysPerM3,
  stoneCarryManDaysPerM3,
  villageQuarries,
  type StoneCart,
} from '../fortification/state/quarry';
import { logArrivalPoint } from '../forest/log-piles';
import { woodFellingCost } from '../forest/wood';
import { constructionNeed, foundingIndex, invest } from './simulate-build';
import { DayTask, EPSILON } from './simulate-plan';

/**
 * Podíl práce úlohy, kam dojede čtyřkolák (ne na zoraný díl, širší oblouk), z té, kam dojede dvoukolák
 * (0–1; wagons.md – Co se vozí a na čem).
 */
export function roadShare(
  reach: Pick<CartReach, 'share'>,
  reach4: Pick<CartReach, 'share'> | null,
): number {
  if (!reach4 || reach.share <= 1e-9) return 0;
  return Math.min(1, reach4.share / reach.share);
}

/**
 * Svoz vozy na úlohy dne (wagons.md – Vůz; mutuje `tasks`, `hauls` a flotilu): vozy jedou na úlohy
 * v pořadí dne – odnos snopů (podíl odnosu na sklizni), svoz sena (CARTS.haulShare.hay), jablek
 * a hroznů (VINEYARD.vintageCarryShare) tam, kam dojedou; čtyřkoláky napřed podél pevných cest
 * (`access4`), dvoukoláky na zbytek (`fleetHaulPlan` – levnější vůz pro každou práci). Úloha pak
 * chce o převzaté nošení méně práce a o honáky a nakladače víc.
 */
export function planTaskHauls(
  state: VillageState,
  tasks: DayTask[],
  hauls: Map<DayTask, HaulPlan>,
  fleet: CartFleet,
  access: CartAccess,
  access4: CartAccess | null,
  coverage: CraftCoverage,
  landscape: Landscape | null,
  day: number,
): void {
  const carry = harvestCarryShare(coverage.tools);
  for (const task of tasks) {
    const four = access4 ? fleetCarts(fleet, 'four-wheel') : 0;
    if (four + fleetCarts(fleet, 'two-wheel') <= 0) break;
    let available = 0;
    let road = 0;
    // kam vůz dojede, se spočítá při prvním svozu úlohy a uloží u ní (vozová síť – carts.ts)
    if (task.field?.name === 'harvest') {
      const work = task.field.work;
      work.cartReach ??= cropCartReach(state, work, landscape, access);
      const share = carry * work.cartReach.share;
      available = haulAvailable(work.required.harvest, task.remaining, work.hauled ?? 0, share);
      if (four > 0 && access4) {
        work.cartReach4 ??= cropCartReach(state, work, landscape, access4);
        road = available * roadShare(work.cartReach, work.cartReach4);
      }
    } else if (task.name === 'mow' && state.hay?.mowing) {
      const mowing = state.hay.mowing;
      mowing.cartReach ??= mowingCartReach(state, mowing, landscape, access);
      const share = CARTS.haulShare.hay * mowing.cartReach.share;
      available = haulAvailable(mowing.required, task.remaining, mowing.hauled ?? 0, share);
      if (four > 0 && access4) {
        mowing.cartReach4 ??= mowingCartReach(state, mowing, landscape, access4);
        road = available * roadShare(mowing.cartReach, mowing.cartReach4);
      }
    } else if (task.name === 'orchard-harvest' && state.orchardWork?.task === 'harvest') {
      // jablka ze sadu do vsi (orchard.md – Jablka vozem) – odnos v koších převezme vůz
      const apples = state.orchardWork;
      apples.cartReach ??= orchardCartReach(state, landscape, access);
      const share = ORCHARD.harvestCarryShare * apples.cartReach.share;
      available = haulAvailable(apples.required, task.remaining, apples.hauled ?? 0, share);
      if (four > 0 && access4) {
        apples.cartReach4 ??= orchardCartReach(state, landscape, access4);
        road = available * roadShare(apples.cartReach, apples.cartReach4);
      }
    } else if (task.name === 'vintage' && state.vineyardWork?.task === 'vintage') {
      // hrozny z vinic do vsi (wine.md – Převoz; Rozhodnutí plánu, bod 10) – odnos převezme vůz
      const grapes = state.vineyardWork;
      grapes.cartReach ??= vineyardCartReach(state, landscape, access, day);
      const share = VINEYARD.vintageCarryShare * grapes.cartReach.share;
      available = haulAvailable(grapes.required, task.remaining, grapes.hauled ?? 0, share);
      if (four > 0 && access4) {
        grapes.cartReach4 ??= vineyardCartReach(state, landscape, access4, day);
        road = available * roadShare(grapes.cartReach, grapes.cartReach4);
      }
    } else {
      continue;
    }
    const haul = fleetHaulPlan(available, road, fleet);
    if (haul.carts === 0) continue;
    hauls.set(task, haul);
    task.remaining = task.remaining - haul.work + haul.crew;
  }
}

/**
 * Stavba, na kterou dnes vůz může vozit klády, a kolik dovozu smí převzít (čd) – z toho u stromů,
 * kam dojede čtyřkolák (`road`).
 */
export interface LogHaul {
  c: Construction;
  haulable: number;
  road: number;
}

/**
 * Stavby, na které dnes vozy můžou vozit klády (wagons.md – Vůz): CARTS.haulShare.logs
 * zbývajícího kácení a dovozu u stromů, ke kterým vůz dojede, v pořadí staveb; čtyřkolák ke
 * stromům, ke kterým dojede (`access4` – klády dlouhé, výhodnější čtyřkolákem). Dosah se spočítá
 * jednou za stavbu, při prvním svozu klád (mutuje – `ConstructionWood.cartReach`, `cartReach4`).
 */
export function logHaulCandidates(
  state: VillageState,
  day: number,
  access: CartAccess,
  access4: CartAccess | null,
  landscape: Landscape | null,
  obstacles: ObstacleLayer | null,
): LogHaul[] {
  const founding = foundingIndex(state);
  return state.constructions.flatMap((c) => {
    if (!c.wood || c.done + 1e-9 >= woodFellingCost(c.wood)) return [];
    if (constructionNeed(state, c, day, founding) <= 0) return [];
    // ke kterým stromům vůz dojede – jednou za stavbu, při prvním svozu klád
    c.wood.cartReach ??= logsCartReach(state, c.wood, landscape, obstacles, access);
    const reach = fellingHaulable(c, c.wood.cartReach.trees);
    const haulable = haulAvailable(
      reach.total,
      reach.remaining,
      c.wood.hauled ?? 0,
      CARTS.haulShare.logs,
    );
    if (haulable <= 0) return [];
    let road = 0;
    if (access4) {
      c.wood.cartReach4 ??= logsCartReach(state, c.wood, landscape, obstacles, access4);
      const reach4 = fellingHaulable(c, c.wood.cartReach4.trees);
      road =
        reach.remaining > 1e-9 ? haulable * Math.min(1, reach4.remaining / reach.remaining) : 0;
    }
    return [{ c, haulable, road }];
  });
}

/** Svoz klád na stavby `candidates` z flotily (`fleetHaulPlan` – čtyřkoláky u cest napřed). */
export function logHaulPlan(candidates: readonly LogHaul[], fleet: CartFleet): HaulPlan {
  return fleetHaulPlan(
    candidates.reduce((sum, x) => sum + x.haulable, 0),
    candidates.reduce((sum, x) => sum + x.road, 0),
    fleet,
  );
}

/**
 * Klády ke stavbám vozem (wagons.md – Vůz): vozy plánu `plan` (`logHaulPlan`) převezmou dovoz
 * u staveb `candidates` stavbu po stavbě; honáci a nakladači jdou ze společné práce (když nestačí,
 * vozy převezmou poměrně méně). Mutuje stav (postup staveb – kácení jako u společné práce); bez
 * práce null.
 */
export function haulLogs(
  state: VillageState,
  day: number,
  common: number,
  plan: HaulPlan,
  candidates: readonly LogHaul[],
  log?: CartTripLog,
): HaulWork | null {
  if (common <= 0 || plan.carts === 0) return null;
  const founding = foundingIndex(state);
  const scale = plan.crew > common ? common / plan.crew : 1;
  let left = plan.work * scale;
  const fourShare = plan.work > 1e-9 ? (plan.fourWork ?? 0) / plan.work : 0;
  const trees: number[] = [];
  for (const { c, haulable } of candidates) {
    if (left <= 0) break;
    const work = Math.min(left, haulable);
    const wood = c.wood!;
    for (const t of wood.fell.slice(wood.felled, wood.felled + 3)) {
      if (t.id !== null && !trees.includes(t.id)) trees.push(t.id);
    }
    invest(state, day, c, work, false, founding);
    wood.hauled = (wood.hauled ?? 0) + work;
    if (wood.cartReach4 && fourShare > 0) {
      addHaulTrips(state, wood.cartReach4, work * fourShare, 'four-wheel', log);
    }
    if (wood.cartReach)
      addHaulTrips(state, wood.cartReach, work * (1 - fourShare), 'two-wheel', log);
    left -= work;
  }
  return {
    job: 'logs',
    manDays: plan.crew * scale,
    carts: plan.carts,
    ...(plan.four ? { four: plan.four } : {}),
    trees,
  };
}

/** Vůz se sedlákem pro uhlí od milíře ke kováři (crafts.md – Uhlí a ruda kováře). */
export interface CharcoalCartJob {
  burnerId: number;
  /** Id milíře (crafts.md – Milíř u skácených buků). */
  kilnId?: number;
  smithId: number;
  /** Milíř (m). */
  at: { x: number; z: number };
  /** Kolik uhlí vůz přiveze (kg) a práce sedláka (čd – ze společné práce). */
  kg: number;
  manDays: number;
  /** Kde trasa vozu u milíře končí (m – jízdy do ročního provozu cest). */
  x: number;
  z: number;
  /** Který vůz jede (čtyřkolák k lesnímu milíři po cestě); u člunu dvoukolák (náklad jako on). */
  kind: CartKind;
  /** Uhlí veze člun místo vozu (boats.md); u vozu chybí. */
  boat?: true;
}

/** Vůz se sedlákem pro rudu z rudiště do kovárny (crafts.md – Uhlí a ruda kováře). */
export interface OreCartJob {
  smithId: number;
  /** Rudiště (m). */
  site: { x: number; z: number };
  /**
   * Kolik rudy vůz přiveze (kg), práce sedláka (čd – ze společné práce) a kováře, který jede
   * s ním (čd – z práce dílny).
   */
  kg: number;
  manDays: number;
  riderManDays: number;
  /** Kde trasa vozu u rudiště končí (m). */
  x: number;
  z: number;
  /** Rudu (hlínu) veze člun místo vozu (boats.md); u vozu chybí. */
  boat?: true;
}

/** Co vozy dnes vozí mimo svoz a klády (wagons.md – Co vozy vozí) – i čluny (boats.md). */
export interface CartJobsDay {
  /** Kolik vozů jede (uhlí, ruda, osivo, voda) – bez člunů. */
  carts: number;
  /** Uhlí od milířů ke kovářům. */
  charcoal: CharcoalCartJob[];
  /** Ruda z rudišť do kováren. */
  ore: OreCartJob[];
  /** Hlína z hlinišť k hrnčířům (crafts.md – Hlína hrnčíře; `smithId` = dílna hrnčíře). */
  clay: OreCartJob[];
  /** Voda v sudech; bez ní null. */
  water: WaterCartPlan | null;
  /** Vozy s kamenem z lomu na stavby (fortifications.md – Kámen, Nošení kamene a vůz). */
  stone: StoneCart[];
}

export const NO_CART_JOBS: CartJobsDay = {
  carts: 0,
  charcoal: [],
  ore: [],
  clay: [],
  water: null,
  stone: [],
};

/**
 * Jízdy vozů, které nesvážejí úrodu, seno ani klády (wagons.md – Co vozy vozí; mutuje `tasks`,
 * `hauls` a flotilu jako svoz): v pořadí CART_JOBS.order – uhlí z milíře do kovárny tam, kde ho
 * dnes uhlíř vytahal (`deliveries`; jízda k milíři se uloží u milíře), ruda z hromady u jámy dávky
 * na celý vůz (jízda k rudišti se uloží u rudiště – crafts.md, Uhlí a ruda kováře), osivo na pole
 * (`planSeedHauls`), voda v sudech (`waterCartPlan`; břeh se uloží ve stavu), kámen z lomu na
 * stavby (`planStoneCarts`). Vůz jede jen tam, kam dojede, a jen když ušetří práci (uhlí proti
 * odnosu na tyči – stejná práce jako nošení v koších, ruda proti nošení v koších kovářovou
 * domácností, kámen proti nošení v nůších).
 * Uhlí a vodu veze levnější vůz (wagons.md – Co se vozí a na čem): čtyřkolák, když dojede po
 * pevné cestě a za kg stojí míň práce; ruda a osivo jen dvoukolákem.
 * Čluny doma u mola (`boats` – boats.md, Vozí všechno, co vůz) berou uhlí, rudu, hlínu a kámen,
 * kde vyjdou levněji než vůz i nošení (při shodě vůz – `boatBeatsCart`); jízda člunu se uloží
 * u milíře, rudiště a stavby (`storedBoatDrive`). Bez člunů jako dřív; bez `access` (ves bez vozu)
 * jen čluny.
 */
export function planCartJobs(
  state: VillageState,
  input: {
    fleet: CartFleet;
    tasks: DayTask[];
    hauls: Map<DayTask, HaulPlan>;
    access: CartAccess | null;
    landscape: Landscape | null;
    drives: () => CartDrives | null;
    drives4: () => CartDrives | null;
    deliveries: readonly CharcoalDelivery[];
    resting: ReadonlyMap<number, WorkshopActivity>;
    water: readonly HouseholdWater[];
    boats?: BoatsToday;
  },
): CartJobsDay {
  // ves bez vozu (bez dosahu vozů) – jen čluny
  const fleet = input.access ? input.fleet : { 'two-wheel': 0, 'four-wheel': 0, oxen: 0 };
  const boats = input.boats ?? { left: 0 };
  const landscape = input.landscape;
  const anyCart = (): boolean =>
    fleetCarts(fleet, 'two-wheel') + fleetCarts(fleet, 'four-wheel') > 0;
  const any = (): boolean => anyCart() || boats.left > 0;
  if (!any()) return NO_CART_JOBS;
  let used = 0;
  const charcoal: CharcoalCartJob[] = [];
  const dug: Record<DugMaterial, OreCartJob[]> = { ore: [], clay: [] };
  let water: WaterCartPlan | null = null;
  let stone: StoneCart[] = [];
  for (const job of CART_JOBS.order) {
    if (!any()) break;
    if (job === 'charcoal') {
      for (const d of input.deliveries) {
        if (!any()) break;
        const kiln = findKiln(
          state.dwellings.find((x) => x.id === d.burnerId),
          d.kilnId,
        );
        if (!kiln) continue;
        const footPerKg = basketManDaysPerKg(d.walkM, SMITH_SUPPLY.basketKg.charcoal);
        const offers: { kind: CartKind; offer: SmithCart }[] = [];
        const all = fleetCarts(fleet, 'two-wheel') > 0 ? input.drives() : null;
        if (all) {
          if (kiln.cart === undefined) kiln.cart = kilnCartDrive(state, d.at, all);
          const offer = kilnCartOffer(kiln.cart, footPerKg);
          if (offer) offers.push({ kind: 'two-wheel', offer });
        }
        const all4 = fleetCarts(fleet, 'four-wheel') > 0 ? input.drives4() : null;
        if (all4) {
          if (kiln.cart4 === undefined) kiln.cart4 = kilnCartDrive(state, d.at, all4);
          const offer = kilnCartOffer(kiln.cart4, footPerKg, 'four-wheel');
          if (offer) offers.push({ kind: 'four-wheel', offer });
        }
        // levnější vůz – méně práce sedláka na kg (při shodě dvoukolák)
        const best = offers.sort((a, b) => a.offer.manDaysPerKg - b.offer.manDaysPerKg)[0];
        // člun od mola k milíři (boats.md) – uhlí složí u mola, ke kovárně ho donesou
        const smith =
          boats.left > 0 && landscape ? state.dwellings.find((x) => x.id === d.smithId) : undefined;
        if (landscape && smith) {
          kiln.boat = storedBoatDrive(state, landscape, kiln.boat, d.at, smith.position);
          const boat = kilnBoatOffer(kiln.boat.drive, footPerKg);
          if (boat && boatBeatsCart(boat.manDaysPerKg, best?.offer.manDaysPerKg ?? null)) {
            const kg = Math.min(d.kg, boat.maxKg);
            charcoal.push({
              burnerId: d.burnerId,
              ...(d.kilnId !== undefined ? { kilnId: d.kilnId } : {}),
              smithId: d.smithId,
              at: d.at,
              kg,
              manDays: kg * boat.manDaysPerKg,
              x: boat.x,
              z: boat.z,
              kind: 'two-wheel',
              boat: true,
            });
            boats.left--;
            continue;
          }
        }
        if (!best) continue;
        const kg = Math.min(d.kg, best.offer.maxKg);
        charcoal.push({
          burnerId: d.burnerId,
          ...(d.kilnId !== undefined ? { kilnId: d.kilnId } : {}),
          smithId: d.smithId,
          at: d.at,
          kg,
          manDays: kg * best.offer.manDaysPerKg,
          x: best.offer.x,
          z: best.offer.z,
          kind: best.kind,
        });
        takeCart(fleet, best.kind);
        used++;
      }
    } else if (job === 'ore' || job === 'clay') {
      // ruda kovářům a hlína hrnčířům (crafts.md – Uhlí a ruda kováře, Hlína hrnčíře)
      const dwellings = job === 'ore' ? occupiedSmiths(state) : occupiedWorkshops(state, 'potter');
      for (const smith of dwellings) {
        const carts = fleetCarts(fleet, 'two-wheel') > 0;
        if (!carts && boats.left <= 0) break;
        if (input.resting.has(smith.id)) continue;
        const workshop = smith.workshop!;
        const batch = job === 'ore' ? workshop.oreBatch : workshop.clayBatch;
        const site = job === 'ore' ? workshop.oreSite : workshop.claySite;
        if (!batch?.cart || !site || batch.dug + EPSILON < batch.kg || batch.heap <= EPSILON) {
          continue;
        }
        const footPerKg = dugBasketManDaysPerKg(job, site.walkM);
        let cart: SmithCart | null = null;
        const all = carts ? input.drives() : null;
        if (all) {
          if (site.cart === undefined) site.cart = oreCartDrive(state, site, all, job);
          cart = oreCartOffer(site.cart, footPerKg, job);
        }
        // člun od mola k jámě (boats.md) – kovář (hrnčíř) jede s ním jako s vozem
        let boat: SmithCart | null = null;
        if (boats.left > 0 && landscape) {
          site.boat = storedBoatDrive(state, landscape, site.boat, site, smith.position);
          boat = oreBoatOffer(site.boat.drive, footPerKg, job);
        }
        const perKg = (o: SmithCart): number => o.manDaysPerKg + o.riderManDaysPerKg;
        const byBoat = boat !== null && boatBeatsCart(perKg(boat), cart ? perKg(cart) : null);
        const offer = byBoat ? boat : cart;
        if (!offer) continue;
        const kg = Math.min(batch.heap, offer.maxKg);
        dug[job].push({
          smithId: smith.id,
          site: { x: site.x, z: site.z },
          kg,
          manDays: kg * offer.manDaysPerKg,
          riderManDays: kg * offer.riderManDaysPerKg,
          x: offer.x,
          z: offer.z,
          ...(byBoat ? { boat: true as const } : {}),
        });
        if (byBoat) {
          boats.left--;
        } else {
          takeCart(fleet, 'two-wheel');
          used++;
        }
      }
    } else if (job === 'seed') {
      const two = fleetCarts(fleet, 'two-wheel');
      if (two > 0 && input.access) {
        const left = planSeedHauls(state, input.tasks, input.hauls, two, input.access, landscape);
        takeCart(fleet, 'two-wheel', two - left);
        used += two - left;
      }
      // osivo člunem na díly, kam vůz nedojede (boats.md – Vozí všechno, co vůz)
      if (boats.left > 0 && landscape) {
        planSeedBoats(state, input.tasks, input.hauls, boats, input.access, landscape);
      }
    } else if (job === 'water') {
      water = bestWaterPlan(state, fleet, input);
      if (water) {
        takeCart(fleet, water.kind, water.carts);
        used += water.carts;
      }
    } else {
      stone = planStoneCarts(state, fleet, input.drives, boats, landscape);
      used += stone.filter((c) => !c.boat).length;
    }
  }
  return { carts: used, charcoal, ...dug, water, stone };
}

/**
 * Stavba, pro kterou dnes láme lom, a odkud kam se kámen nosí (fortifications.md – Kámen, Nošení
 * kamene a vůz): kostel s mistry na lámání a se zbytkem lámání, zakázka do zásoby (k hromadě u cesty
 * u dvorce – `logArrivalPoint`) a nedostavěná hradba s kamenem z lomu (`fortStone`). Lom musí stát;
 * jinak null. Nošení z plochy lomu na m³ (`carryPerM3`) nahradí vůz, lámání a nošení bloků na
 * plochu (`breakPerM3`) ne.
 */
function stoneSource(
  state: VillageState,
  c: Construction,
  masters: () => ReadonlySet<MasonCraft>,
): {
  quarry: Quarry;
  to: { x: number; z: number };
  carryPerM3: number;
  breakPerM3: number;
} | null {
  const quarryOf = (id: number): Quarry | null =>
    villageQuarries(state).find((q) => q.outcropId === id) ?? null;
  // kostel a kamenný most (zděné stavby huti – bridges.md, Cena)
  const job = masonryJobOf(c);
  if (job) {
    const { site } = job;
    const m = masters();
    if (!c.position || !m.has('builder') || !m.has(CHURCH_WORK_CRAFT.quarry)) return null;
    if (masonryQuarryLeft(job) <= EPSILON) return null;
    const quarry = quarryOf(site.quarryId);
    return quarry
      ? {
          quarry,
          to: c.position,
          carryPerM3: stoneCarryManDaysPerM3(site.quarryDistanceM),
          breakPerM3: quarryBreakManDaysPerM3(site.quarryRockM),
        }
      : null;
  }
  if (c.done + EPSILON >= c.cost) return null;
  const work = constructionStoneWork(c);
  if (!work || work.share <= 0) return null;
  const quarry = quarryOf(work.outcropId);
  if (!quarry) return null;
  const to = c.kind === 'quarrying' ? logArrivalPoint(state) : c.fortStone?.at;
  const breakPerM3 = constructionStoneBreak(c, quarry);
  return to ? { quarry, to, carryPerM3: constructionStoneCarry(c, breakPerM3), breakPerM3 } : null;
}

/**
 * Vozy s kamenem z lomu na stavby (wagons.md – Co vozy vozí, bod 5; mutuje flotilu): stavbám
 * v pořadí staveb, pro které dnes láme lom (`stoneSource`), po jednom dvoukoláku, dokud nějaký
 * zbývá – jen když posádka stojí méně práce než nošení v nůších (`stoneCartOffer`). Jízda z lomu
 * ke stavbě se spočítá jednou a uloží u stavby (`Construction.stoneCart`). Kolik vůz uveze, se
 * rozhodne až při práci stavby (`invest` – nejvýš to, co se ten den nalámalo).
 * Člun doma u mola (`boats` – boats.md) veze kámen od lomu k molu, kde vyjde levněji než vůz
 * i nošení (při shodě vůz); jízda se uloží u stavby (`Construction.stoneBoat`).
 */
export function planStoneCarts(
  state: VillageState,
  fleet: CartFleet,
  drives: () => CartDrives | null,
  boats: BoatsToday = { left: 0 },
  landscape: Landscape | null = null,
): StoneCart[] {
  const carts: StoneCart[] = [];
  let masters: ReadonlySet<MasonCraft> | null = null;
  const mastersOf = (): ReadonlySet<MasonCraft> => (masters ??= mastersPresent(state));
  for (const c of state.constructions) {
    const cart = fleetCarts(fleet, 'two-wheel') > 0;
    if (!cart && boats.left <= 0) break;
    const source = stoneSource(state, c, mastersOf);
    if (!source) continue;
    const all = cart ? drives() : null;
    if (cart && !all && boats.left <= 0) break;
    let offer: ReturnType<typeof stoneCartOffer> = null;
    if (all) {
      if (c.stoneCart === undefined)
        c.stoneCart = stoneCartDrive(state, source.quarry, source.to, all);
      offer = stoneCartOffer(c.stoneCart, source.carryPerM3, source.breakPerM3);
    }
    if (boats.left > 0 && landscape) {
      c.stoneBoat = storedBoatDrive(state, landscape, c.stoneBoat, source.quarry, source.to);
      const boat = stoneBoatOffer(c.stoneBoat.drive, source.carryPerM3, source.breakPerM3);
      if (boat && boatBeatsCart(boat.crewPerM3, offer?.crewPerM3 ?? null)) {
        carts.push({ constructionId: c.id, outcropId: source.quarry.outcropId, ...boat });
        boats.left--;
        continue;
      }
    }
    if (!offer) continue;
    carts.push({ constructionId: c.id, outcropId: source.quarry.outcropId, ...offer });
    takeCart(fleet, 'two-wheel');
  }
  return carts;
}

/**
 * Voda v sudech z flotily `fleet` (wagons.md – Co vozy vozí; flotilu nemění): ten druh vozů, který
 * ušetří víc (úspora chůze s vědry − posádka); břeh se uloží ve stavu (`waterCartDrive`). Nic
 * neušetří – null. Týž výběr pro vozy se zbylými voly (`planCartJobs`) i pro pár od rádla ráno
 * (`morningWaterPlan`).
 */
export function bestWaterPlan(
  state: VillageState,
  fleet: Readonly<CartFleet>,
  input: {
    landscape: Landscape | null;
    drives: () => CartDrives | null;
    drives4: () => CartDrives | null;
    water: readonly HouseholdWater[];
  },
): WaterCartPlan | null {
  const plans: WaterCartPlan[] = [];
  for (const kind of CART_KINDS) {
    const carts = fleetCarts(fleet, kind);
    const all = carts > 0 ? (kind === 'four-wheel' ? input.drives4() : input.drives()) : null;
    if (!all) continue;
    const plan = waterCartPlan(
      input.water,
      carts,
      waterCartDrive(state, input.landscape, all, kind),
      kind,
    );
    if (plan) plans.push(plan);
  }
  return plans.sort((a, b) => b.saved - b.crew - (a.saved - a.crew))[0] ?? null;
}

/** Vozy pro uhlí, rudu a hlínu, na které dnes zbyl sedlák ze společné práce. */
export interface SmithCartsDay {
  charcoal: CharcoalCartJob[];
  ore: OreCartJob[];
  clay: OreCartJob[];
  /** Práce sedláků celkem (čd – z práce vsi). */
  manDays: number;
}

/**
 * Sedláci pro vozy s uhlím a rudou (crafts.md – Uhlí a ruda kováře; Martin: „přiveze uhlí sedlák
 * s vozem (a odečte se jeho práce)“): z práce vsi, která na sedláky dnes zbyla (`carting` –
 * rozdělení práce dne), v pořadí přednosti – vůz, na jehož sedláka práce nezbyla, nejede (uhlí
 * a rudu pak donesou pěšky).
 */
export function paySmithCarts(jobs: CartJobsDay, carting: number): SmithCartsDay {
  let left = Math.max(0, carting);
  const charcoal = jobs.charcoal.filter((c) => {
    if (c.manDays > left + EPSILON) return false;
    left -= c.manDays;
    return true;
  });
  const pay = (o: OreCartJob): boolean => {
    if (o.manDays > left + EPSILON) return false;
    left -= o.manDays;
    return true;
  };
  const ore = jobs.ore.filter(pay);
  const clay = jobs.clay.filter(pay);
  return { charcoal, ore, clay, manDays: Math.max(0, carting) - left };
}

/** Nošení, kam dojede vůz: podél pevných cest (i čtyřkolák) a jinam (jen dvoukolák) – čd. */
export interface CarriedToday {
  road: number;
  other: number;
}

/** Nošení `carried` čd, z něj podíl `road`, kam dojede i čtyřkolák. */
export function carried(carried: number, road: number): CarriedToday {
  if (carried <= 1e-9) return { road: 0, other: 0 };
  const r = carried * Math.max(0, Math.min(1, road));
  return { road: r, other: carried - r };
}

/**
 * Nošení, které dnes na úloze proběhlo (wagons.md – Kolik vozů ves chce): úloha postoupila
 * o `amount` čd a jeho podíl je nošení tam, kam vůz dojede – odnos snopů při sklizni, svoz sena při
 * seči, jablek a hroznů, osivo při setí (jako svoz – `planTaskHauls`, `planSeedHauls`); kromě osiva
 * i díl podél pevných cest, kam dojede čtyřkolák (`roadAccess`; osivo jen dvoukolákem). Dosah vozu
 * se u úlohy spočítá a uloží jako při svozu.
 */
export function taskCarryDemand(
  state: VillageState,
  task: DayTask,
  amount: number,
  access: CartAccess,
  roadAccess: CartAccess | null,
  coverage: CraftCoverage,
  landscape: Landscape | null,
  day: number,
): CarriedToday {
  if (amount <= 1e-9) return { road: 0, other: 0 };
  if (task.field?.name === 'harvest') {
    const work = task.field.work;
    work.cartReach ??= cropCartReach(state, work, landscape, access);
    if (roadAccess) work.cartReach4 ??= cropCartReach(state, work, landscape, roadAccess);
    return carried(
      amount * harvestCarryShare(coverage.tools) * work.cartReach.share,
      roadAccess ? roadShare(work.cartReach, work.cartReach4 ?? null) : 0,
    );
  }
  if (task.field?.name === 'sow') {
    const work = task.field.work;
    work.seedReach ??= sowingCartReach(state, work, landscape, access);
    return carried(amount * CART_JOBS.seed.carryShare * work.seedReach.share, 0);
  }
  if (task.name === 'mow' && state.hay?.mowing) {
    const mowing = state.hay.mowing;
    mowing.cartReach ??= mowingCartReach(state, mowing, landscape, access);
    if (roadAccess) mowing.cartReach4 ??= mowingCartReach(state, mowing, landscape, roadAccess);
    return carried(
      amount * CARTS.haulShare.hay * mowing.cartReach.share,
      roadAccess ? roadShare(mowing.cartReach, mowing.cartReach4 ?? null) : 0,
    );
  }
  if (task.name === 'orchard-harvest' && state.orchardWork?.task === 'harvest') {
    const apples = state.orchardWork;
    apples.cartReach ??= orchardCartReach(state, landscape, access);
    if (roadAccess) apples.cartReach4 ??= orchardCartReach(state, landscape, roadAccess);
    return carried(
      amount * ORCHARD.harvestCarryShare * apples.cartReach.share,
      roadAccess ? roadShare(apples.cartReach, apples.cartReach4 ?? null) : 0,
    );
  }
  if (task.name === 'vintage' && state.vineyardWork?.task === 'vintage') {
    const grapes = state.vineyardWork;
    grapes.cartReach ??= vineyardCartReach(state, landscape, access, day);
    if (roadAccess) grapes.cartReach4 ??= vineyardCartReach(state, landscape, roadAccess, day);
    return carried(
      amount * VINEYARD.vintageCarryShare * grapes.cartReach.share,
      roadAccess ? roadShare(grapes.cartReach, grapes.cartReach4 ?? null) : 0,
    );
  }
  return { road: 0, other: 0 };
}

/**
 * Kácení a dovoz klád stavby, které zbývá u stromů, kam vůz dojede, a z toho u stromů, kam dojede
 * čtyřkolák (čd po stavbách; dosah se spočítá a uloží jako při svozu klád – `logHaulCandidates`).
 */
export function reachableFelling(
  state: VillageState,
  day: number,
  access: CartAccess,
  roadAccess: CartAccess | null,
  landscape: Landscape | null,
  obstacles: ObstacleLayer | null,
): Map<Construction, { remaining: number; road: number }> {
  const out = new Map<Construction, { remaining: number; road: number }>();
  const founding = foundingIndex(state);
  for (const c of state.constructions) {
    if (!c.wood || c.done + 1e-9 >= woodFellingCost(c.wood)) continue;
    if (constructionNeed(state, c, day, founding) <= 0) continue;
    c.wood.cartReach ??= logsCartReach(state, c.wood, landscape, obstacles, access);
    if (roadAccess) {
      c.wood.cartReach4 ??= logsCartReach(state, c.wood, landscape, obstacles, roadAccess);
    }
    out.set(c, {
      remaining: fellingHaulable(c, c.wood.cartReach.trees).remaining,
      road: c.wood.cartReach4 ? fellingHaulable(c, c.wood.cartReach4.trees).remaining : 0,
    });
  }
  return out;
}

/**
 * Klády, které se dnes u stromů, kam vůz dojede, skácely a odvezly (wagons.md – Kolik vozů ves
 * chce): CARTS.haulShare.logs dnešního kácení a dovozu (`before` – co u staveb zbývalo ráno,
 * `reachableFelling`), z toho u stromů, ke kterým dojede i čtyřkolák.
 */
export function logsDemand(
  before: ReadonlyMap<Construction, { remaining: number; road: number }>,
): CarriedToday {
  let felled = 0;
  let road = 0;
  for (const [c, was] of before) {
    const reach = c.wood?.cartReach?.trees;
    const after = reach ? fellingHaulable(c, reach).remaining : 0;
    felled += Math.max(0, was.remaining - after);
    const reach4 = c.wood?.cartReach4?.trees;
    const after4 = reach4 ? fellingHaulable(c, reach4).remaining : 0;
    road += Math.max(0, was.road - after4);
  }
  const share = CARTS.haulShare.logs;
  return { road: road * share, other: Math.max(0, felled - road) * share };
}

/**
 * Jízda člunu ke stejnému místu, kterou ves zná (uložená pro tatáž mola v provozu – `boatJobsDemand`,
 * `boatOreDemand`), když ves čluny má; jinak null (poptávka po vozech jako bez člunů).
 */
function knownBoatDrive(
  state: VillageState,
  stored: StoredBoatDrive | undefined,
): BoatDrive | null {
  if ((state.boats?.length ?? 0) === 0 || !stored) return null;
  return stored.piers === boatPiersKey(state) ? stored.drive : null;
}

/**
 * Práce na jednotku bez vozu (poptávka po vozech): nošení, nebo člun, který ves má a veze levněji
 * (null = člun nejede) – vůz pak ušetří jen to, co člun ne (boats.md – Zbytek podle vozů; návrh
 * Clauda, Úloha 14: jinak by ves chtěla vůz na jízdy, které veze člun). Zrcadlo `withoutBoat`.
 */
function withoutCart(foot: number, boat: number | null): number {
  return boat === null ? foot : Math.min(foot, boat);
}

/**
 * Jízdy pro rudu a hlínu, kdyby vozů bylo dost (wagons.md – Kolik vozů ves chce): ruda a hlína,
 * kterou dnes kovárny a hrnčíři odnesli z rudiště či hliniště v koších nebo přivezli vozem
 * (`workshops` – nošení a jízdy), proti jízdě se sedlákem a řemeslníkem (`oreCartOffer` – jízda
 * k místu se uloží u něj); úspory vozů po plných dnech jízd (čd).
 */
export function oreDemand(
  state: VillageState,
  workshops: readonly WorkshopDay[],
  drives: () => CartDrives | null,
): number[] {
  const savings: number[] = [];
  for (const w of workshops) {
    const material: DugMaterial = w.craft === 'potter' ? 'clay' : 'ore';
    const fetch = (w.fetch ?? []).filter((f) => f.target.kind === material);
    if (fetch.length === 0) continue;
    const workshop = state.dwellings.find((d) => d.id === w.dwellingId)?.workshop;
    const site = material === 'clay' ? workshop?.claySite : workshop?.oreSite;
    const all = drives();
    if (!site || !all) continue;
    if (site.cart === undefined) site.cart = oreCartDrive(state, site, all, material);
    const footPerKg = dugBasketManDaysPerKg(material, site.walkM);
    const offer = oreCartOffer(site.cart, footPerKg, material);
    if (!offer) continue;
    let kg = 0;
    for (const f of fetch) {
      kg += f.cart ? f.manDays / offer.riderManDaysPerKg : f.manDays / footPerKg;
    }
    const boat = oreBoatOffer(knownBoatDrive(state, site.boat), footPerKg, material);
    const perKg =
      withoutCart(footPerKg, boat ? boat.manDaysPerKg + boat.riderManDaysPerKg : null) -
      offer.manDaysPerKg -
      offer.riderManDaysPerKg;
    if (boat && perKg <= EPSILON) continue;
    for (; kg > EPSILON; kg -= offer.maxKg) savings.push(Math.min(kg, offer.maxKg) * perKg);
  }
  return savings;
}

/**
 * Jízdy s kamenem z lomu, kdyby vozů bylo dost (wagons.md – Kolik vozů ves chce): stejné stavby
 * a nabídky jako skutečné vozy (`planStoneCarts` – kostel, hradba s kamenem z lomu, zakázka do
 * zásoby), jeden dvoukolák na stavbu; úspora vozu za den = nejvýš `maxM3` × (nošení − posádka)
 * na m³ (čd). Jízda se spočítá jednou a uloží u stavby (`Construction.stoneCart`).
 */
export function stoneDemand(state: VillageState, drives: () => CartDrives | null): number[] {
  const savings: number[] = [];
  let masters: ReadonlySet<MasonCraft> | null = null;
  const mastersOf = (): ReadonlySet<MasonCraft> => (masters ??= mastersPresent(state));
  for (const c of state.constructions) {
    const source = stoneSource(state, c, mastersOf);
    if (!source) continue;
    const all = drives();
    if (!all) break;
    if (c.stoneCart === undefined)
      c.stoneCart = stoneCartDrive(state, source.quarry, source.to, all);
    const offer = stoneCartOffer(c.stoneCart, source.carryPerM3, source.breakPerM3);
    if (!offer) continue;
    const drive = knownBoatDrive(state, c.stoneBoat);
    const boat = stoneBoatOffer(drive, source.carryPerM3, source.breakPerM3);
    const perM3 = withoutCart(offer.carryPerM3, boat?.crewPerM3 ?? null) - offer.crewPerM3;
    if (!boat || perM3 > EPSILON) savings.push(offer.maxM3 * perM3);
  }
  return savings;
}

/**
 * Jízdy pro uhlí a vodu, kdyby vozů bylo dost (wagons.md – Kolik vozů ves chce): stejné nabídky
 * jako skutečné vozy (`planCartJobs` – uhlí z milířů, odkud ho dnes do kovárny nosí, proti nošení
 * v koších, voda v sudech s CART_DEMAND.probeCarts vozy); úspory jednotlivých vozů (čd). Jízda
 * k vodě je poslední známá (`VillageState.waterCart`) – přepočet vozové sítě po každé změně
 * rozložení vsi by stál víc než celý odhad; znovu se hledá, jen když jízdu ves ještě nemá nebo se
 * ohrada volů přestěhovala.
 */
export function jobsDemand(
  state: VillageState,
  input: {
    landscape: Landscape | null;
    deliveries: readonly CharcoalDelivery[];
    drives: () => CartDrives | null;
    water: readonly HouseholdWater[];
  },
): number[] {
  const savings: number[] = [];
  for (const d of input.deliveries) {
    const kiln = findKiln(
      state.dwellings.find((x) => x.id === d.burnerId),
      d.kilnId,
    );
    const all = input.drives();
    if (!kiln || !all) continue;
    if (kiln.cart === undefined) kiln.cart = kilnCartDrive(state, d.at, all);
    const footPerKg = basketManDaysPerKg(d.walkM, SMITH_SUPPLY.basketKg.charcoal);
    const offer = kilnCartOffer(kiln.cart, footPerKg);
    if (!offer) continue;
    const boat = kilnBoatOffer(knownBoatDrive(state, kiln.boat), footPerKg);
    const perKg = withoutCart(footPerKg, boat?.manDaysPerKg ?? null) - offer.manDaysPerKg;
    if (!boat || perKg > EPSILON) savings.push(Math.min(d.kg, offer.maxKg) * perKg);
  }
  savings.push(...stoneDemand(state, input.drives));
  const origin = cartOrigin(state);
  const known = state.waterCart;
  const all = input.drives();
  const drive =
    known && origin && known.key.endsWith(`|${origin.x},${origin.z}`)
      ? known.drive
      : all
        ? waterCartDrive(state, input.landscape, all)
        : null;
  const water = waterCartPlan(input.water, CART_DEMAND.probeCarts, drive);
  if (water) {
    const each = (water.saved - water.crew) / water.carts;
    for (let k = 0; k < water.carts; k++) savings.push(each);
  }
  return savings;
}

// --- kolik člunů ves chce ---------------------------------------------------------------------

/** Práce na jednotku bez člunu: nošení, nebo vůz, kam dojede (null = nejede). */
function withoutBoat(foot: number, cart: number | null): number {
  return cart === null ? foot : Math.min(foot, cart);
}

/**
 * Jízdy pro uhlí a kámen, kdyby člunů bylo dost (boats.md – Zbytek podle vozů, Kolik člunů; jako
 * `jobsDemand`): uhlí z milířů, odkud ho dnes do kovárny nosí, a kámen z lomu pro stavby, pro
 * které dnes láme lom – úspora člunu proti tomu, co ves dělá bez něj (nošení, nebo vůz, když ho
 * ves má a jeho jízdu už zná – uložená jízda vozu se tu nepočítá), po jednom člunu na jízdu (čd).
 * Jízdy člunu se uloží jako u skutečných člunů.
 */
export function boatJobsDemand(
  state: VillageState,
  input: { landscape: Landscape; deliveries: readonly CharcoalDelivery[] },
): number[] {
  const savings: number[] = [];
  const { landscape } = input;
  const carts = (state.carts?.length ?? 0) > 0;
  for (const d of input.deliveries) {
    const kiln = findKiln(
      state.dwellings.find((x) => x.id === d.burnerId),
      d.kilnId,
    );
    const smith = state.dwellings.find((x) => x.id === d.smithId);
    if (!kiln || !smith) continue;
    kiln.boat = storedBoatDrive(state, landscape, kiln.boat, d.at, smith.position);
    const footPerKg = basketManDaysPerKg(d.walkM, SMITH_SUPPLY.basketKg.charcoal);
    const boat = kilnBoatOffer(kiln.boat.drive, footPerKg);
    if (!boat) continue;
    const cart = carts ? kilnCartOffer(kiln.cart ?? null, footPerKg) : null;
    const perKg = withoutBoat(footPerKg, cart?.manDaysPerKg ?? null) - boat.manDaysPerKg;
    if (perKg > EPSILON) savings.push(Math.min(d.kg, boat.maxKg) * perKg);
  }
  let masters: ReadonlySet<MasonCraft> | null = null;
  const mastersOf = (): ReadonlySet<MasonCraft> => (masters ??= mastersPresent(state));
  for (const c of state.constructions) {
    const source = stoneSource(state, c, mastersOf);
    if (!source) continue;
    c.stoneBoat = storedBoatDrive(state, landscape, c.stoneBoat, source.quarry, source.to);
    const boat = stoneBoatOffer(c.stoneBoat.drive, source.carryPerM3, source.breakPerM3);
    if (!boat) continue;
    const cart = carts
      ? stoneCartOffer(c.stoneCart ?? null, source.carryPerM3, source.breakPerM3)
      : null;
    const perM3 = withoutBoat(source.carryPerM3, cart?.crewPerM3 ?? null) - boat.crewPerM3;
    if (perM3 > EPSILON) savings.push(boat.maxM3 * perM3);
  }
  return savings;
}

/**
 * Jízdy pro rudu a hlínu, kdyby člunů bylo dost (jako `oreDemand`): ruda a hlína, kterou dnes
 * dílny odnesly v koších nebo přivezly vozem či člunem (`carried` – jízdy dne), proti člunu od
 * mola k jámě; úspora proti nošení, nebo vozu, když ho ves má a jeho jízdu zná, po plných dnech
 * jízd (čd).
 */
export function boatOreDemand(
  state: VillageState,
  workshops: readonly WorkshopDay[],
  carried: Pick<SmithCartsDay, 'ore' | 'clay'>,
  landscape: Landscape,
): number[] {
  const savings: number[] = [];
  const carts = (state.carts?.length ?? 0) > 0;
  for (const w of workshops) {
    const material: DugMaterial = w.craft === 'potter' ? 'clay' : 'ore';
    const fetch = (w.fetch ?? []).filter((f) => f.target.kind === material);
    if (fetch.length === 0) continue;
    const smith = state.dwellings.find((d) => d.id === w.dwellingId);
    const site = material === 'clay' ? smith?.workshop?.claySite : smith?.workshop?.oreSite;
    if (!smith || !site) continue;
    site.boat = storedBoatDrive(state, landscape, site.boat, site, smith.position);
    const footPerKg = dugBasketManDaysPerKg(material, site.walkM);
    const boat = oreBoatOffer(site.boat.drive, footPerKg, material);
    if (!boat) continue;
    const cart = carts ? oreCartOffer(site.cart ?? null, footPerKg, material) : null;
    let kg = 0;
    for (const f of fetch) if (!f.cart) kg += f.manDays / footPerKg;
    for (const o of carried[material]) if (o.smithId === w.dwellingId) kg += o.kg;
    const total = (o: SmithCart): number => o.manDaysPerKg + o.riderManDaysPerKg;
    const perKg = withoutBoat(footPerKg, cart ? total(cart) : null) - total(boat);
    if (perKg <= EPSILON) continue;
    for (; kg > EPSILON; kg -= boat.maxKg) savings.push(Math.min(kg, boat.maxKg) * perKg);
  }
  return savings;
}

/**
 * Osivo na pole vozem (wagons.md – Co vozy vozí; mutuje `tasks` a `hauls` jako svoz): na setí dne
 * převezmou vozy nošení osiva – CART_JOBS.seed.carryShare setí na dílech, kam vůz s osivem dojede
 * (dosah se spočítá při prvním odvozu osiva a uloží u plodiny – `CropWork.seedReach`). Úloha pak
 * chce o převzaté nošení méně práce a o honáky a nakladače víc. Vrátí, kolik vozů zbylo.
 */
export function planSeedHauls(
  state: VillageState,
  tasks: DayTask[],
  hauls: Map<DayTask, HaulPlan>,
  carts: number,
  access: CartAccess,
  landscape: Landscape | null,
): number {
  let left = carts;
  for (const task of tasks) {
    if (left <= 0) break;
    if (task.field?.name !== 'sow' || hauls.has(task)) continue;
    const work = task.field.work;
    work.seedReach ??= sowingCartReach(state, work, landscape, access);
    const share = CART_JOBS.seed.carryShare * work.seedReach.share;
    const available = haulAvailable(work.required.sow, task.remaining, work.seedHauled ?? 0, share);
    const haul = haulPlan(available, left);
    if (haul.carts === 0) continue;
    left -= haul.carts;
    hauls.set(task, haul);
    task.remaining = task.remaining - haul.work + haul.crew;
  }
  return left;
}

// --- čluny ve svozu ---------------------------------------------------------------------------

/** Kam snopy od mola nesou lidé: na nejbližší hotové humno, bez něj ke dvorci (návrh Clauda). */
function harvestDest(state: VillageState): HaulDest {
  const floors = threshingFloorHaulPoints(state);
  const home = logArrivalPoint(state);
  if (floors.length === 0) return () => home;
  return (spot) => {
    let best = floors[0]!;
    let bestD = Infinity;
    for (const f of floors) {
      const d = length2(f.x - spot.x, f.z - spot.z);
      if (d < bestD - EPSILON) {
        best = f;
        bestD = d;
      }
    }
    return { x: best.x, z: best.z };
  };
}

/** Svoz úlohy člunem: dosah člunu (uložený u úlohy), nošení úlohy a co z něj čluny převzaly. */
interface TaskBoat {
  reach: BoatReach;
  required: number;
  hauled: number;
  /** podíl nošení na práci úlohy */
  carry: number;
}

/**
 * Dosah vozů, se kterým se počítá dosah člunu (boats.md – Vozí všechno, co vůz; čluny berou, co
 * vozy nepobraly): jen ve vsi, která vozy má. Ves s ohradou volů, ale bez vozu (dvoukolák nebo
 * čtyřkolák čeká na kování) veze člunem i tam, kam by vůz dojel – návrh Clauda (Úloha 14: ves
 * na řece s volským spřežením bez vozu jinak člun skoro nepoužila). Dosah se přepočítá, až ves
 * první vůz dostane (`BoatReach.carts`).
 */
function boatCartAccess(state: VillageState, access: CartAccess | null): CartAccess | null {
  return (state.carts?.length ?? 0) > 0 ? access : null;
}

/** Den svozu úloh dne – nářadí (podíl odnosu snopů) a den (práce vinobraní po čtvercích). */
interface HaulToday {
  coverage: CraftCoverage;
  day: number;
}

/**
 * Svoz úlohy dne člunem (boats.md – Vozí všechno, co vůz): odnos snopů na humno, seno, jablka
 * a hrozny ke dvorci, osivo ode dvorce na díly (cíl `logArrivalPoint` – návrh Clauda); dosah se
 * spočítá při první úvaze o člunu a uloží u úlohy (`boatReach`, `seedBoatReach`). Bez `today`
 * (osivo s jízdami – `planSeedBoats`) jen setí. Jiná úloha null.
 */
function taskBoat(
  state: VillageState,
  task: DayTask,
  landscape: Landscape,
  villageAccess: CartAccess | null,
  today: HaulToday | null,
): TaskBoat | null {
  const access = boatCartAccess(state, villageAccess);
  const carts = access !== null;
  const stored = (
    old: BoatReach | undefined,
    spots: () => HaulSpot[],
    dest: HaulDest,
  ): BoatReach =>
    boatReachValid(state, old, carts)
      ? old
      : boatReachOf(state, landscape, spots(), dest, access, {
          reachM: BOATS.bankReachM,
          cartReachM: CARTS.reachM,
        }).reach;
  const home = (): HaulDest => {
    const at = logArrivalPoint(state);
    return () => at;
  };
  if (task.field?.name === 'harvest') {
    if (!today) return null;
    const work = task.field.work;
    work.boatReach = stored(
      work.boatReach,
      () => cropHaulSpots(state, work, landscape),
      harvestDest(state),
    );
    return {
      reach: work.boatReach,
      required: work.required.harvest,
      hauled: work.boatHauled ?? 0,
      carry: harvestCarryShare(today.coverage.tools),
    };
  }
  if (task.field?.name === 'sow') {
    const work = task.field.work;
    work.seedBoatReach = stored(
      work.seedBoatReach,
      () => cropHaulSpots(state, work, landscape),
      home(),
    );
    return {
      reach: work.seedBoatReach,
      required: work.required.sow,
      hauled: work.seedBoatHauled ?? 0,
      carry: CART_JOBS.seed.carryShare,
    };
  }
  if (task.name === 'mow' && state.hay?.mowing) {
    const mowing = state.hay.mowing;
    mowing.boatReach = stored(
      mowing.boatReach,
      () => mowingHaulSpots(state, mowing, landscape),
      home(),
    );
    return {
      reach: mowing.boatReach,
      required: mowing.required,
      hauled: mowing.boatHauled ?? 0,
      carry: CARTS.haulShare.hay,
    };
  }
  if (task.name === 'orchard-harvest' && state.orchardWork?.task === 'harvest') {
    const apples = state.orchardWork;
    apples.boatReach = stored(apples.boatReach, () => orchardHaulSpots(state, landscape), home());
    return {
      reach: apples.boatReach,
      required: apples.required,
      hauled: apples.boatHauled ?? 0,
      carry: ORCHARD.harvestCarryShare,
    };
  }
  if (today && task.name === 'vintage' && state.vineyardWork?.task === 'vintage') {
    // hrozny ke dvorci (wine.md – Převoz) – lisují se ve vsi
    const grapes = state.vineyardWork;
    grapes.boatReach = stored(
      grapes.boatReach,
      () => vineyardHaulSpots(state, landscape, today.day),
      home(),
    );
    return {
      reach: grapes.boatReach,
      required: grapes.required,
      hauled: grapes.boatHauled ?? 0,
      carry: VINEYARD.vintageCarryShare,
    };
  }
  return null;
}

/**
 * Čluny na jednu úlohu (mutuje `hauls`, `task.remaining` a čluny dne): nošení v dosahu člunu, které
 * čluny ještě smí převzít (`haulAvailable` z práce úlohy před vozy), nejvýš to, co zbude z nošení
 * úlohy po vozech; svoz vozy a čluny je pak jeden plán (`withBoats`).
 */
function boatTaskHaul(
  task: DayTask,
  hauls: Map<DayTask, HaulPlan>,
  boats: BoatsToday,
  tb: TaskBoat,
): void {
  const cart = hauls.get(task);
  const remaining = cart ? task.remaining + cart.work - cart.crew : task.remaining;
  let available = haulAvailable(tb.required, remaining, tb.hauled, tb.carry * tb.reach.share);
  if (cart) available = Math.min(available, Math.max(0, remaining * tb.carry - cart.work));
  const plan = boatHaulPlan(available, boats.left, tb.reach);
  if (!plan.boats) return;
  boats.left -= plan.boats;
  hauls.set(task, cart ? withBoats(cart, plan) : plan);
  task.remaining = task.remaining - plan.work + plan.crew;
}

/**
 * Čluny ve svozu (boats.md – Vozí všechno, co vůz; po vozech – `planTaskHauls`): čluny doma
 * u mola jedou na odnos snopů, svoz sena, jablek a hroznů v pořadí dne tam, kam nedojede vůz
 * a kde člun ušetří práci (`boatReachOf`). Úloha pak chce o převzaté nošení méně práce a o veslaře
 * a nošení od mola víc. Osivo až s jízdami (`planSeedBoats`).
 */
export function planTaskBoatHauls(
  state: VillageState,
  tasks: DayTask[],
  hauls: Map<DayTask, HaulPlan>,
  boats: BoatsToday,
  access: CartAccess | null,
  coverage: CraftCoverage,
  landscape: Landscape,
  day: number,
): void {
  for (const task of tasks) {
    if (boats.left <= 0) break;
    if (task.field?.name === 'sow') continue;
    const tb = taskBoat(state, task, landscape, access, { coverage, day });
    if (tb) boatTaskHaul(task, hauls, boats, tb);
  }
}

/**
 * Osivo na pole člunem (jako `planSeedHauls`, po vozech): na díly setí dne u řeky, kam nedojede
 * vůz, ode dvorce přes molo. Mutuje `tasks`, `hauls` a čluny dne.
 */
export function planSeedBoats(
  state: VillageState,
  tasks: DayTask[],
  hauls: Map<DayTask, HaulPlan>,
  boats: BoatsToday,
  access: CartAccess | null,
  landscape: Landscape,
): void {
  for (const task of tasks) {
    if (boats.left <= 0) break;
    if (task.field?.name !== 'sow') continue;
    const tb = taskBoat(state, task, landscape, access, null);
    if (tb) boatTaskHaul(task, hauls, boats, tb);
  }
}

/**
 * Co by dnes ušetřily čluny na úloze (boats.md – Kolik člunů; jako `taskCarryDemand`): úloha
 * postoupila o `amount` čd a jeho podíl je nošení v dosahu člunu – po plných dnech člunu (čd).
 */
export function taskBoatDemand(
  state: VillageState,
  task: DayTask,
  amount: number,
  access: CartAccess | null,
  coverage: CraftCoverage,
  landscape: Landscape,
  day: number,
): number[] {
  if (amount <= EPSILON) return [];
  const tb = taskBoat(state, task, landscape, access, { coverage, day });
  if (!tb) return [];
  return boatHaulSavings(amount * tb.carry * tb.reach.share, tb.reach);
}

/**
 * Stavby, na které dnes čluny můžou vozit klády (jako `logHaulCandidates`): CARTS.haulShare.logs
 * kácení a dovozu u stromů v dosahu člunu (kam nedojede vůz – `logsBoatReach`); dosah se spočítá
 * jednou za stavbu a uloží (`ConstructionWood.boatReach`). Volá se i bez člunů doma (rok člunů).
 */
export function logBoatCandidates(
  state: VillageState,
  day: number,
  access: CartAccess | null,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
): LogHaul[] {
  const founding = foundingIndex(state);
  const cartAccess = boatCartAccess(state, access);
  const carts = cartAccess !== null;
  return state.constructions.flatMap((c) => {
    const wood = c.wood;
    if (!wood || c.done + EPSILON >= woodFellingCost(wood)) return [];
    if (constructionNeed(state, c, day, founding) <= 0) return [];
    if (!boatReachValid(state, wood.boatReach, carts)) {
      const dest = c.position ?? logArrivalPoint(state);
      wood.boatReach = logsBoatReach(state, wood, landscape, obstacles, cartAccess, dest);
    }
    const reach = fellingHaulable(c, (wood.boatReach as LogBoatReach).trees);
    const haulable = haulAvailable(
      reach.total,
      reach.remaining,
      wood.boatHauled ?? 0,
      CARTS.haulShare.logs,
    );
    return haulable > 0 ? [{ c, haulable, road: 0 }] : [];
  });
}

/** Svoz klád čluny na stavby `candidates` (mutuje čluny dne) – průměr dosahů podle dovozu. */
export function logBoatPlan(candidates: readonly LogHaul[], boats: BoatsToday): HaulPlan {
  const total = candidates.reduce((sum, x) => sum + x.haulable, 0);
  if (total <= EPSILON || boats.left <= 0) return NO_HAUL;
  let carrier = 0;
  let bank = 0;
  for (const { c, haulable } of candidates) {
    carrier += haulable * c.wood!.boatReach!.carrierManDays;
    bank += haulable * c.wood!.boatReach!.bankShare;
  }
  const plan = boatHaulPlan(total, boats.left, {
    carrierManDays: carrier / total,
    bankShare: bank / total,
  });
  boats.left -= plan.boats ?? 0;
  return plan;
}

/**
 * Klády ke stavbám člunem (jako `haulLogs`): čluny plánu `plan` převezmou dovoz u staveb
 * `candidates` stavbu po stavbě; veslaři a nošení od mola jdou ze společné práce (když nestačí,
 * převezmou poměrně méně). Jízdy člunu cesty nevyjíždějí. Mutuje stav; bez práce null.
 */
export function haulBoatLogs(
  state: VillageState,
  day: number,
  common: number,
  plan: HaulPlan,
  candidates: readonly LogHaul[],
): HaulWork | null {
  if (common <= 0 || !plan.boats) return null;
  const founding = foundingIndex(state);
  const scale = plan.crew > common ? common / plan.crew : 1;
  let left = plan.work * scale;
  const trees: number[] = [];
  for (const { c, haulable } of candidates) {
    if (left <= 0) break;
    const work = Math.min(left, haulable);
    const wood = c.wood!;
    for (const t of wood.fell.slice(wood.felled, wood.felled + 3)) {
      if (t.id !== null && !trees.includes(t.id)) trees.push(t.id);
    }
    invest(state, day, c, work, false, founding);
    wood.boatHauled = (wood.boatHauled ?? 0) + work;
    left -= work;
  }
  return { job: 'logs', manDays: plan.crew * scale, carts: 0, boat: true, trees };
}

/** Kácení a dovoz, které ráno zbývá u stromů v dosahu člunu (čd po stavbách `candidates`). */
export function boatFelling(candidates: readonly LogHaul[]): Map<Construction, number> {
  const out = new Map<Construction, number>();
  for (const { c } of candidates) {
    const trees = c.wood?.boatReach?.trees;
    if (trees) out.set(c, fellingHaulable(c, trees).remaining);
  }
  return out;
}

/**
 * Co by dnes ušetřily čluny s kládami (jako `logsDemand`): CARTS.haulShare.logs dnešního kácení
 * u stromů v dosahu člunu (`before` – ráno, `boatFelling`) po plných dnech člunu (čd).
 */
export function boatLogsDemand(before: ReadonlyMap<Construction, number>): number[] {
  const savings: number[] = [];
  for (const [c, was] of before) {
    const reach = c.wood?.boatReach;
    if (!reach) continue;
    const felled = Math.max(0, was - fellingHaulable(c, reach.trees).remaining);
    savings.push(...boatHaulSavings(felled * CARTS.haulShare.logs, reach));
  }
  return savings;
}
