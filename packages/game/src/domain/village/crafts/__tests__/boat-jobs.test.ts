import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import {
  CURRENT_LAYER_VERSIONS,
  detAtan2,
  generateLandscape,
  length2,
  type LayerVersions,
  type SkeletonRiverPort,
  type SkeletonSlice,
} from '../../../landscape';
import { riverNetwork, type RiverVertex } from '../../boats/river-route';
import { pierMooring } from '../../boats/pier';
import {
  boatBeatsCart,
  boatDrive,
  boatTripManDays,
  boatTripsPerDay,
  boatsToday,
  kilnBoatOffer,
  oreBoatOffer,
  stoneBoatOffer,
} from '../boat-jobs';
import { cartTripManDays, kilnCartOffer, type CartDrives } from '../cart-jobs';
import { basketManDaysPerKg, dugBasketManDaysPerKg } from '../smith-supply';
import { foundVillage } from '../../core/actions';
import { advanceVillage } from '../../core/simulate';
import { planCartJobs, planStoneCarts, stoneDemand } from '../../core/simulate-hauls';
import { newWorkshop } from '../crafts';
import type { CartAccess } from '../carts';
import { startChurch } from '../../buildings/church-build';
import { defaultChurchDims } from '../../buildings/church-geometry';
import { stoneCarryManDaysPerM3 } from '../../fortification/state/quarry';
import { BOATS, CART_JOBS, MASON_CRAFTS, SMITH_SUPPLY } from '../../rules';
import { STONE } from '../../rules/rules-stone';
import type { BoatDrive, Construction, Person, Pier, VillageState } from '../../types';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';

// Čluny na jednotlivé jízdy (boats.md – Vozí všechno, co vůz; plán Monoxyly a molo, Úloha 8):
// jízda od mola k místu u řeky a zpět, volba člun / vůz / nošení podle práce, při shodě vůz.

const SKELETON: LayerVersions = { ...CURRENT_LAYER_VERSIONS, skeleton: 1 };
const port = (
  side: SkeletonRiverPort['side'],
  at: number,
  widthM: number,
  flow: 'in' | 'out',
): SkeletonRiverPort => ({ side, at, widthM, flow });
/** Výřez kostry s jednou řekou ze severu na jih (jako v testu cesty po řece). */
const ROVNE: SkeletonSlice = {
  world: 1,
  rivers: [port('N', 60, 35, 'in'), port('S', 70, 35, 'out')],
  trails: [],
};
const river = generateLandscape(1, SKELETON, undefined, ROVNE);
const plain = generateLandscape(42);
const axis = riverNetwork(river)!.axes[0]!;

const YEAR = 365;
/** Listopad – žádné setí ani sklizeň; lámání kostela běží i v zimě. */
const DAY = dayIndexOf({ year: 600, month: 11, day: 5 });
/** Molo u bodu osy 100 a lom u bodu 180 – ≈ 600 m po proudu po celkem rovném úseku řeky. */
const PIER_AT = 100;
const QUARRY_AT = 180;

/** Délka osy mezi body `a` a `b` (m). */
function along(a: number, b: number): number {
  let m = 0;
  for (let i = Math.min(a, b); i < Math.max(a, b); i++) {
    m += length2(axis[i + 1]!.x - axis[i]!.x, axis[i + 1]!.z - axis[i]!.z);
  }
  return m;
}

/** Levý břeh u bodu osy `i`: směr od osy k levému břehu a bod `beyondM` za okrajem vody. */
function leftBank(
  i: number,
  beyondM: number,
): { n: { x: number; z: number }; x: number; z: number } {
  const a = axis[i - 2]!;
  const b = axis[i + 2]!;
  const len = length2(b.x - a.x, b.z - a.z);
  const n = { x: -(b.z - a.z) / len, z: (b.x - a.x) / len };
  const v: RiverVertex = axis[i]!;
  return { n, x: v.x + n.x * (v.halfLeft + beyondM), z: v.z + n.z * (v.halfLeft + beyondM) };
}

/** Molo na levém břehu u bodu osy `i`: pevný konec 5 m od vody, kotviště ve vodě. */
function pierAt(i: number, id = 1, builtDay: number | null = DAY - 100): Pier {
  const bank = leftBank(i, 5);
  return {
    id,
    position: { x: bank.x, z: bank.z, rotation: detAtan2(-bank.n.x, -bank.n.z) },
    builtDay,
  };
}

/** Ves s karolinskou hutí a lomem na břehu `quarryAt`, kostelem u mola a jedním dvoukolákem. */
function churchVillage(opts: {
  boats: number;
  pier?: Pier | null;
  quarryAt?: number;
}): VillageState {
  const pier = opts.pier === undefined ? pierAt(PIER_AT) : opts.pier;
  const quarry = leftBank(opts.quarryAt ?? QUARRY_AT, 5);
  const base = withBuiltFirstDwelling(
    foundVillage({ seed: 5, day: DAY, dwellingPosition: { x: -150, z: 100, rotation: 0 } }),
  );
  const home = base.dwellings[0]!.id;
  let id = base.nextId;
  const person = (extra: Partial<Person>): Person => ({
    id: id++,
    bornDay: DAY - 30 * YEAR,
    dwellingId: home,
    sex: 'male',
    faith: 'christian',
    ...extra,
  });
  const masters = MASON_CRAFTS.map((mason) => person({ mason }));
  const helpers = Array.from({ length: 4 }, () => person({}));
  const s: VillageState = {
    ...base,
    nextId: id,
    people: [...base.people, ...masters, ...helpers],
    storesKg: base.storesKg + 200000,
    meatKg: 20000,
    legumesKg: 20000,
    lodge: { circle: 'carolingian', invitedDay: DAY - 60 },
    quarries: [{ outcropId: 7, x: quarry.x, z: quarry.z, rotation: 0, builtDay: DAY - 10 }],
    pens: [
      {
        id: 900,
        cell: { x: 8, y: 9 },
        x: -120,
        z: 100,
        builtDay: DAY - 800,
        team: { readyDay: DAY - 10 },
        training: null,
      },
    ],
    carts: [{ id: 1, kind: 'two-wheel', builtDay: DAY - 10 }],
    ...(pier ? { piers: [pier] } : {}),
    ...(opts.boats > 0
      ? { boats: Array.from({ length: opts.boats }, (_, k) => ({ id: k + 1, builtDay: DAY - 5 })) }
      : {}),
  };
  const at = pier?.position ?? pierAt(PIER_AT).position;
  const r = startChurch(s, s.lastDay, null, null, {
    type: 'rotunda',
    dims: defaultChurchDims('rotunda'),
    position: { x: at.x, z: at.z, rotation: 0 },
  });
  if (!r.ok) throw new Error(r.reason);
  const next = r.state;
  const c = church(next)!;
  c.done = c.church!.prepManDays;
  delete c.wood;
  return next;
}

const church = (s: VillageState): Construction | undefined =>
  s.constructions.find((c) => c.kind === 'church');

/** Jízdy vozu dlouhé `costM` m po louce ke každému cíli (vůz jede stejně daleko jako člun). */
const cartDrives =
  (costM: number): (() => CartDrives) =>
  () =>
  (_s, targets) =>
    targets.map((t) => ({ costM, x: t.x, z: t.z }));

const fleet = (): { 'two-wheel': number; 'four-wheel': number; oxen: number } => ({
  'two-wheel': 1,
  'four-wheel': 0,
  oxen: 1,
});

describe('jízda člunu od mola', () => {
  const s = churchVillage({ boats: 1 });
  const pier = s.piers![0]!;
  const quarry = s.quarries![0]!;
  const drive = boatDrive(s, river, quarry, pier.position)!;

  it('k lomu po proudu: prázdný po proudu, plný proti proudu – tam a zpět po délce řeky', () => {
    const m = along(PIER_AT, QUARRY_AT);
    expect(m).toBeGreaterThan(560);
    expect(m).toBeLessThan(640);
    expect(drive.pierId).toBe(1);
    expect(drive.downM).toBeCloseTo(drive.upM, 0);
    expect(Math.abs(drive.downM - m)).toBeLessThan(30);
    // lom 5 m od vody a kostel u mola – nošení na březích žádné
    expect(drive.carryFromM).toBe(0);
    expect(drive.carryToM).toBe(0);
    // místo přistání je na břehu u lomu
    expect(length2(drive.x - quarry.x, drive.z - quarry.z)).toBeLessThan(BOATS.bankReachM);
  });

  it('zrcadlově (lom proti proudu) – jízda tam a zpět stojí stejně (prázdný jede jako plný)', () => {
    const mirror = churchVillage({ boats: 1, pier: pierAt(QUARRY_AT), quarryAt: PIER_AT });
    const back = boatDrive(mirror, river, mirror.quarries![0]!, mirror.piers![0]!.position)!;
    expect(back.downM).toBeCloseTo(back.upM, 0);
    expect(Math.abs(back.downM - drive.downM)).toBeLessThan(15);
    expect(boatTripManDays(back, 0)).toBeCloseTo(boatTripManDays(drive, 0), 1);
  });

  it('dál od vody nesou lidé – nošení nad dosah člunu', () => {
    const far = leftBank(QUARRY_AT, 100);
    const d = boatDrive(s, river, far, pier.position)!;
    expect(d.carryFromM).toBeGreaterThan(100 - BOATS.bankReachM - 10);
    expect(d.carryFromM).toBeLessThan(100 - BOATS.bankReachM + 10);
    // cíl ve vsi daleko od mola
    const away = boatDrive(s, river, quarry, { x: pier.position.x + 200, z: pier.position.z })!;
    expect(away.carryToM).toBeCloseTo(200 - BOATS.bankReachM, 1);
  });

  it('bez mola v provozu, na rozestavěném molu a na mapě bez řeky nic', () => {
    expect(boatDrive({ piers: [] }, river, quarry, pier.position)).toBeNull();
    expect(
      boatDrive({ piers: [{ ...pier, builtDay: null }] }, river, quarry, pier.position),
    ).toBeNull();
    expect(
      boatDrive({ piers: [{ ...pier, disusedDay: DAY }] }, river, quarry, pier.position),
    ).toBeNull();
    expect(boatDrive(s, plain, quarry, pier.position)).toBeNull();
    expect(boatsToday(s, DAY, plain).left).toBe(0);
    expect(boatsToday(s, DAY, null).left).toBe(0);
    expect(boatsToday(s, DAY, river).left).toBe(1);
    expect(boatsToday({ ...s, piers: [] }, DAY, river).left).toBe(0);
  });

  it('kotviště mola leží ve vodě', () => {
    const m = pierMooring(pier.position);
    const v = axis[PIER_AT]!;
    expect(length2(m.x - v.x, m.z - v.z)).toBeLessThan(v.halfLeft);
  });
});

describe('nabídky člunu', () => {
  const drive: BoatDrive = {
    pierId: 1,
    downM: 600,
    upM: 600,
    carryFromM: 0,
    carryToM: 0,
    x: 0,
    z: 0,
  };

  it('uhlí: veslař na kg, nejvýš jízdy za den; člun vyhraje nad delší cestou vozu', () => {
    const foot = basketManDaysPerKg(600, SMITH_SUPPLY.basketKg.charcoal);
    const boat = kilnBoatOffer(drive, foot)!;
    const job = CART_JOBS.charcoal;
    expect(boat.manDaysPerKg).toBeCloseTo(boatTripManDays(drive, job.stopS) / job.loadKg, 12);
    expect(boat.riderManDaysPerKg).toBe(0);
    expect(boat.maxKg).toBeCloseTo(job.loadKg * boatTripsPerDay(drive, job.stopS), 9);
    // vůz po louce stejně daleko (600 m) – pomalejší než člun tam a zpět
    const cart = kilnCartOffer({ costM: 600, x: 0, z: 0 }, foot)!;
    expect(boatBeatsCart(boat.manDaysPerKg, cart.manDaysPerKg)).toBe(true);
    // vůz po kratší cestě vyhraje
    const short = kilnCartOffer({ costM: 400, x: 0, z: 0 }, foot)!;
    expect(boatBeatsCart(boat.manDaysPerKg, short.manDaysPerKg)).toBe(false);
    // odnos stejně drahý jako člun – nošení (při shodě člun nejede)
    expect(kilnBoatOffer(drive, boat.manDaysPerKg)).toBeNull();
    expect(kilnBoatOffer(null, foot)).toBeNull();
  });

  it('nošení na březích jde do práce na kg', () => {
    const foot = basketManDaysPerKg(2000, SMITH_SUPPLY.basketKg.charcoal);
    const carried = kilnBoatOffer({ ...drive, carryFromM: 50, carryToM: 30 }, foot)!;
    const plainOffer = kilnBoatOffer(drive, foot)!;
    const basket = (m: number): number => basketManDaysPerKg(m, SMITH_SUPPLY.basketKg.charcoal);
    expect(carried.manDaysPerKg - plainOffer.manDaysPerKg).toBeCloseTo(basket(50) + basket(30), 12);
  });

  it('ruda: veslař z práce vsi, kovář jede s člunem jako s vozem', () => {
    const foot = dugBasketManDaysPerKg('ore', 600);
    const boat = oreBoatOffer(drive, foot)!;
    const trip = boatTripManDays(drive, CART_JOBS.ore.stopS, 1) / BOATS.loadKg;
    expect(boat.riderManDaysPerKg).toBeCloseTo(trip, 12);
    expect(boat.manDaysPerKg).toBeCloseTo(trip, 12);
    expect(oreBoatOffer(drive, trip * 2)).toBeNull();
  });

  it('kámen: posádka na m³ proti nošení v nůších', () => {
    const carry = stoneCarryManDaysPerM3(600);
    const boat = stoneBoatOffer(drive, carry)!;
    const loadM3 = BOATS.loadKg / STONE.carry.kgPerM3;
    expect(boat.boat).toBe(true);
    expect(boat.loadM3).toBeCloseTo(loadM3, 12);
    expect(boat.crewPerM3).toBeCloseTo(boatTripManDays(drive, CART_JOBS.stone.stopS) / loadM3, 12);
    expect(stoneBoatOffer(drive, stoneCarryManDaysPerM3(0))).toBeNull();
  });

  it('shoda práce – vůz (Rozhodnutí plánu, bod 4)', () => {
    expect(boatBeatsCart(1, 1)).toBe(false);
    expect(boatBeatsCart(1, 1 + 1e-12)).toBe(false);
    expect(boatBeatsCart(0.9, 1)).toBe(true);
    expect(boatBeatsCart(5, null)).toBe(true);
    // vůz 100 m po louce = člun 425 m po proudu bez proudu nazpět: stejná práce posádky
    const cart = cartTripManDays(100, CART_JOBS.stone.stopS, CART_JOBS.stone.crew);
    const boat = boatTripManDays({ downM: 4.25 * 100, upM: 0 }, CART_JOBS.stone.stopS);
    expect(boat).toBeCloseTo(cart, 12);
  });
});

describe('čluny ve volbě jízd (kámen z lomu)', () => {
  const cost = (s: VillageState): number =>
    boatDrive(s, river, s.quarries![0]!, s.piers![0]!.position)!.downM;

  it('člun vyhraje nad vozem po stejně dlouhé cestě; vůz zůstane volný', () => {
    const s = churchVillage({ boats: 1 });
    const f = fleet();
    const boats = { left: 1 };
    const carts = planStoneCarts(s, f, cartDrives(cost(s)), boats, river);
    expect(carts).toHaveLength(1);
    expect(carts[0]!.boat).toBe(true);
    expect(boats.left).toBe(0);
    expect(f['two-wheel']).toBe(1);
    // jízda se uložila u stavby pro mola v provozu
    expect(church(s)!.stoneBoat?.piers).toBe('1');
    expect(church(s)!.stoneBoat?.drive?.pierId).toBe(1);
  });

  it('vůz po kratší cestě vyhraje; bez člunů jako dřív', () => {
    const s = churchVillage({ boats: 1 });
    const short = planStoneCarts(s, fleet(), cartDrives(300), { left: 1 }, river);
    expect(short[0]!.boat).toBeUndefined();
    const a = churchVillage({ boats: 0 });
    const b = churchVillage({ boats: 0 });
    const withBoats = planStoneCarts(a, fleet(), cartDrives(cost(a)), { left: 0 }, river);
    const without = planStoneCarts(b, fleet(), cartDrives(cost(b)));
    expect(withBoats).toEqual(without);
    expect(a).toEqual(b);
  });

  it('shoda práce – vůz', () => {
    const s = churchVillage({ boats: 1 });
    const c = church(s)!;
    c.stoneBoat = {
      piers: '1',
      drive: { pierId: 1, downM: 425, upM: 0, carryFromM: 0, carryToM: 0, x: 0, z: 0 },
    };
    const carts = planStoneCarts(s, fleet(), cartDrives(100), { left: 1 }, river);
    expect(carts[0]!.boat).toBeUndefined();
  });

  it('uložená jízda se nepřepočítává – jen po změně mol', () => {
    const s = churchVillage({ boats: 1 });
    const c = church(s)!;
    const slow: BoatDrive = {
      pierId: 1,
      downM: 50000,
      upM: 50000,
      carryFromM: 0,
      carryToM: 0,
      x: 0,
      z: 0,
    };
    c.stoneBoat = { piers: '1', drive: slow };
    const stored = planStoneCarts(s, fleet(), cartDrives(cost(s)), { left: 1 }, river);
    expect(stored[0]!.boat).toBeUndefined();
    expect(c.stoneBoat.drive).toBe(slow);
    // druhé molo v provozu (u lomu, daleko od kostela) – jízda se spočítá znovu; člun vyjede od
    // mola u kostela a vyhraje
    const far = cost(s);
    s.piers!.push(pierAt(QUARRY_AT + 10, 2));
    const fresh = planStoneCarts(s, fleet(), cartDrives(far), { left: 1 }, river);
    expect(church(s)!.stoneBoat!.piers).toBe('1,2');
    expect(church(s)!.stoneBoat!.drive?.pierId).toBe(1);
    expect(fresh[0]!.boat).toBe(true);
  });

  it('bez vozu jen člun; bez člunu a bez vozu nic', () => {
    const s = churchVillage({ boats: 1 });
    const empty = { 'two-wheel': 0, 'four-wheel': 0, oxen: 0 };
    expect(planStoneCarts(s, empty, () => null, { left: 1 }, river)[0]!.boat).toBe(true);
    expect(planStoneCarts(s, empty, () => null, { left: 0 }, river)).toEqual([]);
  });
});

describe('poptávka po vozech a čluny (kámen z lomu)', () => {
  const cost = (s: VillageState): number =>
    boatDrive(s, river, s.quarries![0]!, s.piers![0]!.position)!.downM;
  // vůz jede k lomu o polovinu dál než člun – člun je levnější a jízdu veze on
  const demand = (s: VillageState): number[] => stoneDemand(s, cartDrives(cost(s) * 1.5));

  it('kámen, který veze člun levněji, vůz neušetří – ves kvůli němu vůz nechce (Úloha 14)', () => {
    const s = churchVillage({ boats: 1 });
    // jízdu člunu ves zná (uloží ji volba jízd)
    planStoneCarts(s, fleet(), cartDrives(cost(s) * 1.5), { left: 1 }, river);
    expect(church(s)!.stoneBoat?.drive).not.toBeNull();
    expect(demand(s)).toEqual([]);
  });

  it('bez člunu, bez známé jízdy člunu nebo s molem mimo provoz – jako dřív', () => {
    const walk = churchVillage({ boats: 0 });
    const before = demand(walk);
    expect(before).toHaveLength(1);
    expect(before[0]!).toBeGreaterThan(0);
    // člun bez uložené jízdy (první den po stavbě mola) – poptávka jako bez člunu
    expect(demand(churchVillage({ boats: 1 }))).toEqual(before);
    // jízda uložená pro jiná mola v provozu neplatí
    const s = churchVillage({ boats: 1 });
    planStoneCarts(s, fleet(), cartDrives(cost(s) * 1.5), { left: 1 }, river);
    church(s)!.stoneBoat!.piers = '2';
    expect(demand(s)).toEqual(before);
  });
});

describe('čluny ve volbě jízd (uhlí od milíře)', () => {
  /** Ves s uhlířem, jehož vypálený milíř stojí na břehu ≈ 600 m po proudu, a kovárnou u mola. */
  function kilnVillage(): { s: VillageState; burnerId: number; smithId: number } {
    const s = churchVillage({ boats: 1 });
    const kiln = leftBank(QUARRY_AT, 5);
    const pier = s.piers![0]!.position;
    const burnerId = 801;
    const smithId = 802;
    const dwelling = (id: number, x: number, z: number): VillageState['dwellings'][number] => ({
      ...s.dwellings[0]!,
      id,
      position: { x, z, rotation: 0 },
    });
    const burner = dwelling(burnerId, kiln.x + 20, kiln.z);
    burner.workshop = {
      ...newWorkshop('burner'),
      kilns: [
        { id: 77, site: { x: kiln.x, z: kiln.z }, trees: [], stage: 'draw', prepared: 0, done: 0 },
      ],
    };
    const smith = dwelling(smithId, pier.x, pier.z);
    smith.workshop = newWorkshop('smith');
    s.dwellings.push(burner, smith);
    return { s, burnerId, smithId };
  }

  const plan = (
    s: VillageState,
    ids: { burnerId: number; smithId: number },
    costM: number,
    boats: number,
  ) => {
    const at = s.dwellings.find((d) => d.id === ids.burnerId)!.workshop!.kilns![0]!.site!;
    return planCartJobs(s, {
      fleet: fleet(),
      tasks: [],
      hauls: new Map(),
      access: {} as CartAccess,
      landscape: river,
      drives: cartDrives(costM),
      drives4: () => null,
      deliveries: [{ ...ids, kilnId: 77, kg: 200, at, walkM: 700 }],
      resting: new Map(),
      water: [],
      boats: { left: boats },
    });
  };

  it('milíř u břehu – uhlí člunem, když je levnější než vůz; jinak vůz', () => {
    const { s, ...ids } = kilnVillage();
    const byBoat = plan(s, ids, 650, 1);
    expect(byBoat.charcoal).toHaveLength(1);
    expect(byBoat.charcoal[0]).toMatchObject({ boat: true, kg: 200, kind: 'two-wheel' });
    // vůz zůstal volný – jede s kamenem ke kostelu
    expect(byBoat.carts).toBe(1);
    expect(byBoat.stone[0]!.boat).toBeUndefined();
    const kiln = s.dwellings.find((d) => d.id === ids.burnerId)!.workshop!.kilns![0]!;
    expect(kiln.boat?.drive?.pierId).toBe(1);
    // vůz po kratší cestě vyhraje (jízda vozu k milíři se uložila – nová ves)
    const fresh = kilnVillage();
    const byCart = plan(fresh.s, { burnerId: fresh.burnerId, smithId: fresh.smithId }, 300, 1);
    expect(byCart.charcoal[0]!.boat).toBeUndefined();
    // člun zůstal – veze kámen
    expect(byCart.stone[0]!.boat).toBe(true);
    // bez člunu vůz jako dřív
    const { s: s2, ...ids2 } = kilnVillage();
    const noBoat = plan(s2, ids2, 650, 0);
    expect(noBoat.charcoal[0]!.boat).toBeUndefined();
    expect(
      s2.dwellings.find((d) => d.id === ids2.burnerId)!.workshop!.kilns![0]!.boat,
    ).toBeUndefined();
  });
});

describe('čluny v simulaci (kostel u mola)', () => {
  const strip = (s: VillageState): VillageState => {
    const copy = structuredClone(s);
    delete copy.piers;
    delete copy.boatDemand;
    for (const c of copy.constructions) delete c.stoneBoat;
    return copy;
  };

  it('ves s molem bez člunu simuluje jako ves bez mola', () => {
    const withPier = advanceVillage(churchVillage({ boats: 0 }), DAY + 3, null, river);
    const without = advanceVillage(churchVillage({ boats: 0, pier: null }), DAY + 3, null, river);
    expect(strip(withPier)).toEqual(strip(without));
    // rok člunů běží – ves s molem ví, co by člun ušetřil
    expect(withPier.boatDemand?.demand?.saved.length ?? 0).toBeGreaterThan(0);
  });

  it('člun veze kámen z lomu – posádka člunu bez vozu, jízdy nejdou do provozu cest', () => {
    // ves bez vozu – člun proti nošení v nůších
    const s = churchVillage({ boats: 1 });
    delete s.carts;
    const next = advanceVillage(s, DAY + 1, null, river);
    const haul = (next.labor?.shares ?? []).filter((x) => x.job === 'stone');
    expect(haul.length).toBeGreaterThan(0);
    expect(haul[0]).toMatchObject({
      activity: 'haul',
      boat: true,
      target: { kind: 'quarry', id: 7 },
    });
    expect(haul[0]!.carts).toBeUndefined();
    expect(church(next)!.stoneBoat?.drive).not.toBeNull();
    // člun zlevní lámání – stavba postoupí víc než ves bez člunu
    const walk = structuredClone(s);
    delete walk.boats;
    const quarried = (v: VillageState): number => church(v)!.church!.done.quarry ?? 0;
    expect(quarried(next)).toBeGreaterThan(quarried(advanceVillage(walk, DAY + 1, null, river)));
    // rok člunů – co člun dnes ušetřil
    expect(next.boatDemand?.demand?.saved[0] ?? 0).toBeGreaterThan(0);
  });
});
