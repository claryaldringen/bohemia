import {
  TRAVEL_MAP_MILLI_DAYS,
  type CraftPurchase,
  type IronTrip,
  type VillageState,
} from '@bohemia/game';
import { describe, expect, it } from 'vitest';
import { sceneExpeditions } from '../../caravan-view';
import type { SceneCart, SceneExpedition, SceneVillage } from '../../village-view';
import { cartPlanPose, createCartPose, routeAt, type CartCaravan } from '../cart-layout';
import {
  CARAVAN_GAP_M,
  CARAVAN_LINGER_S,
  caravanHead,
  caravanFigureKey,
  caravanPlan,
  expeditionOfFigure,
  expeditionTimeline,
  expeditionTimelineIn,
  memberSpot,
} from '../caravan';
import { caravanAnimalPose, caravanHerds } from '../caravan-cattle';
import { LIVESTOCK_EPOCH_MS, createLivestockPose, livestockClock } from '../livestock-motion';
import { villageCartPlans } from '../village-carts';
import { createVillagerPose } from '../villager-motion';
import {
  planFunerals,
  planVillagers,
  planVillagersWithCrew,
  planWeddings,
  type VillagerGround,
} from '../villager-plan';

// Karavana výpravy k sousedovi ve scéně (trade.md – Ve scéně; Martin 19. 10. 2026: „Měl bych
// vidět skupinu lidí, jak jde po té zemské stezce s nákladem… Zpátky by se mělo vracet o dva lidi
// víc… Až bude vůz, pojedou zásoby na voze.“); okna cesty z výpočtu (travel.md – Pravidla 4)

const WINDOW = { startMs: 1_000_000, endMs: 1_090_000 };
const at = (f: number): number => WINDOW.startMs + f * (WINDOW.endMs - WINDOW.startMs);
/** `s` skutečných sekund od začátku dne, kdy cesta začala. */
const sec = (s: number): number => WINDOW.startMs + s * 1000;

const expedition = (over: Partial<SceneExpedition> = {}): SceneExpedition => ({
  id: 3,
  trailId: 40,
  porters: 5,
  carts: [],
  cartCrew: 2,
  leaving: [
    { sex: 'male', age: 30 },
    { sex: 'female', age: 27 },
    { sex: 'female', age: 5 },
  ],
  coming: [
    { sex: 'male', age: 22 },
    { sex: 'female', age: 19 },
  ],
  carriesOut: true,
  carriesBack: false,
  // den trvá 90 s: ven 0–270 s, za krajem mapy do 450 s, domů 450–720 s
  out: { fromMilli: 500_000, toMilli: 503_000 },
  back: { fromMilli: 505_000, toMilli: 508_000 },
  ...over,
});

/** Rovná stezka 300 m od (0, 0) na východ. */
const TRAIL = {
  id: 40,
  direction: 'E' as const,
  points: [
    { x: 0, z: 0 },
    { x: 150, z: 0 },
    { x: 300, z: 0 },
  ],
  built: true,
};

const GROUND: VillagerGround = { walkable: () => true, tree: () => null, treesIn: () => [] };

function village(e: SceneExpedition, carts: SceneCart[] = []): SceneVillage {
  return {
    dwellings: [
      {
        id: 1,
        type: 'dvorec',
        position: { x: -10, z: 0, rotation: 0 },
        built: true,
        progress: 1,
        inhabited: true,
      },
    ],
    fields: [],
    trails: [TRAIL],
    expeditions: [e],
    carts,
    labor: {
      day: 500,
      month: 7,
      people: { children: 0, adults: 6, elders: 0 },
      shares: [
        { activity: 'trade', target: { kind: 'trail', id: 40 }, manDays: 5 },
        { activity: 'domestic', target: { kind: 'village' }, manDays: 1 },
      ],
    },
  };
}

/** Postavy karavany v okamžiku `nowMs` – vidět, kde a jak jdou. */
function caravanAt(
  v: SceneVillage,
  nowMs: number,
): { key: string; x: number; hidden: boolean; clip: string; kind: string; scale: number }[] {
  const people = planVillagers(v, GROUND, { seed: 1, herds: 0, dayWindow: () => WINDOW });
  const t = (nowMs - LIVESTOCK_EPOCH_MS) / 1000;
  return people
    .filter((p) => p.key.startsWith('caravan:'))
    .map((p) => {
      const pose = p.pose(t, [], { ...createVillagerPose(), hidden: false });
      return {
        key: p.key,
        x: pose.x,
        hidden: pose.hidden === true,
        clip: pose.clip,
        kind: p.kind,
        scale: p.scale,
      };
    });
}

describe('karavana – kdo jde tam a kdo zpátky', () => {
  it('tam nosiči se zbožím a lidé, kteří odcházejí; zpátky nosiči a o objednané lidi víc', () => {
    const plan = caravanPlan(expedition());
    expect(plan.out.members.map((m) => m.role)).toEqual([
      'porter',
      'porter',
      'porter',
      'porter',
      'porter',
      'leaving',
      'leaving',
      'leaving',
    ]);
    expect(plan.out.members.filter((m) => m.role === 'porter').every((m) => m.loaded)).toBe(true);
    // zpátky jde o dva lidi víc (muž a žena od souseda); bez nákladu zpět nosiči jdou prázdní
    expect(plan.back.members.map((m) => m.role)).toEqual([
      'porter',
      'porter',
      'porter',
      'porter',
      'porter',
      'coming',
      'coming',
    ]);
    expect(plan.back.members.some((m) => m.loaded)).toBe(false);
    expect(plan.out.length).toBeCloseTo(7 * CARAVAN_GAP_M.person);
  });

  it('s vozem jede náklad na voze – jdou jen dva lidé na vůz (honák u spřežení, pomocník)', () => {
    const plan = caravanPlan(expedition({ porters: 2, carts: [77] }));
    const out = plan.out.members;
    expect(out.filter((m) => m.role === 'porter')).toHaveLength(0);
    expect(out.filter((m) => m.role === 'helper')).toHaveLength(1);
    expect(out.find((m) => m.role === 'helper')!.side).toBeGreaterThan(0);
    // lidé, kteří se stěhují, jdou za vozem
    expect(
      out.filter((m) => m.role === 'leaving').every((m) => m.behind >= CARAVAN_GAP_M.cart),
    ).toBe(true);
    expect(plan.out.carts).toEqual([0]);
  });
});

describe('karavana – rozvrh ve skutečném čase', () => {
  const columns = { out: 20, back: 15 };

  /** Herní čas (tisíciny dne) → skutečný: den 101 začíná v 1 000 000 ms, den trvá 90 s. */
  const msOf = (milli: number): number => 1_000_000 + (milli - 101_000) * 90;

  it('expeditionTimeline – čelo vyjde ze dvorce na začátku dne odchodu, za krajem je v čase homeMilli', () => {
    const t = expeditionTimeline(
      {
        out: { fromMilli: 101_000, toMilli: 103_582 },
        back: { fromMilli: 110_418, toMilli: 113_000 },
      },
      msOf,
      900,
      { out: 20, back: 20 },
    );
    expect([t.startMs, t.outEndMs, t.endMs]).toEqual([msOf(101_000), msOf(103_582), msOf(113_000)]);
    expect(t.awayEndMs).toBe(msOf(110_418));
    // rychlost cesty = (stezka + zástup) ÷ délka okna – tam i zpátky totéž okno
    expect(t.speed.out).toBeCloseTo(920 / (2.582 * 90), 6);
    expect(t.speed.back).toBeCloseTo(920 / (2.582 * 90), 6);
  });

  it('tam po stezce v okně ven, mezi okny za krajem mapy, zpátky v okně domů', () => {
    const t = expeditionTimelineIn(expedition(), WINDOW, 300, columns);
    expect([t.startMs, t.outEndMs, t.awayEndMs, t.endMs]).toEqual([
      WINDOW.startMs,
      sec(270),
      sec(450),
      sec(720),
    ]);
    expect(t.speed.out).toBeCloseTo(320 / 270, 9);
    const out = caravanHead(t, sec(100), 300, columns);
    expect(out.leg).toBe('out');
    expect(out.head).toBeCloseTo((100 * 320) / 270, 6);
    expect(caravanHead(t, sec(300), 300, columns).leg).toBe('away');
    const back = caravanHead(t, sec(550), 300, columns);
    expect(back.leg).toBe('back');
    expect(back.head).toBeCloseTo(300 - (100 * 315) / 270);
    // poslední člen dojde za kraj mapy právě na konci cesty tam a domů na konci cesty zpátky
    expect(memberSpot(caravanHead(t, t.outEndMs - 10, 300, columns), 20, 300, 9).visible).toBe(
      true,
    );
    expect(memberSpot(caravanHead(t, t.endMs, 300, columns), 15, 300, 7).s).toBeCloseTo(0);
    // po chvíli v hloučku jdou domů
    expect(caravanHead(t, t.endMs + CARAVAN_LINGER_S * 1000, 300, columns).leg).toBe('done');
  });

  it('s vozem i dobytkem v týchž oknech – tempo z výpočtu cesty, ne z druhu zástupu', () => {
    const people = expeditionTimelineIn(expedition(), WINDOW, 300, columns);
    const herd = { out: { cows: 2, oxen: 0 }, back: { cows: 0, oxen: 0 } };
    expect(expeditionTimelineIn(expedition({ carts: [7] }), WINDOW, 300, columns)).toEqual(people);
    expect(expeditionTimelineIn(expedition({ cattle: herd }), WINDOW, 300, columns)).toEqual(
      people,
    );
  });

  it('za krajem mapy člen zmizí, před odchodem a po návratu stojí v hloučku u začátku', () => {
    const t = expeditionTimelineIn(expedition(), WINDOW, 300, columns);
    expect(memberSpot(caravanHead(t, t.outEndMs - 1, 300, columns), 0, 300, 0).visible).toBe(false);
    expect(memberSpot(caravanHead(t, sec(-5), 300, columns), 6, 300, 3).waiting).toBe(3);
    expect(memberSpot(caravanHead(t, t.outEndMs + 1, 300, columns), 0, 300, 0).visible).toBe(false);
  });
});

describe('karavana ve scéně – postavy a vůz', () => {
  // 300 m stezky v oknech: tam 0–270 s, za krajem mapy do 450 s, zpátky 450–720 s
  it('karavana je vidět i bez práce dne; tam rodina, zpátky dva lidé navíc', () => {
    const e = expedition();
    // výprava dnes v jádru nepostoupila (ves bez dospělých) – karavana ve scéně jde dál
    const still = caravanAt(
      { ...village(e), labor: { ...village(e).labor!, shares: [] } },
      sec(50),
    );
    expect(still.length).toBeGreaterThan(0);
    const going = caravanAt(village(expedition()), sec(100));
    const out = going.filter((p) => !p.hidden);
    expect(out).toHaveLength(8);
    expect(out.filter((p) => p.clip === 'carry')).toHaveLength(5);
    // dítě rodiny je menší
    const child = going.find((p) => p.key.endsWith('leaving:2'))!;
    expect(child.scale).toBeLessThan(going.find((p) => p.key.endsWith('leaving:0'))!.scale);
    expect(going.find((p) => p.key.endsWith('leaving:1'))!.kind).toBe('woman');
    const back = caravanAt(village(expedition()), sec(450 + 100)).filter((p) => !p.hidden);
    expect(back).toHaveLength(7);
    expect(back.filter((p) => p.key.includes(':coming:'))).toHaveLength(2);
    // u souseda (den za krajem mapy) není vidět nikdo
    expect(caravanAt(village(expedition()), sec(300)).every((p) => p.hidden)).toBe(true);
    // nosiči podle práce dne nejsou – jen karavana
    const all = planVillagers(village(e), GROUND, { seed: 1, herds: 0, dayWindow: () => WINDOW });
    expect(all.some((p) => p.key.startsWith('trade:'))).toBe(false);
  });

  it('tempem pochodu výprav – klip chůze se nepřehrává rychleji než svižná chůze', () => {
    // 300 m stezky za 45 s (≈ 7 m/s – pochod výprav po upravené cestě je ≈ 6 m/s)
    const fast = expedition({
      out: { fromMilli: 500_000, toMilli: 500_500 },
      back: { fromMilli: 505_000, toMilli: 505_500 },
    });
    const people = planVillagers(village(fast), GROUND, {
      seed: 1,
      herds: 0,
      dayWindow: () => WINDOW,
    }).filter((p) => p.key.startsWith('caravan:'));
    const t = (sec(20) - LIVESTOCK_EPOCH_MS) / 1000;
    let walking = 0;
    for (const p of people) {
      const pose = p.pose(t, [], { ...createVillagerPose(), hidden: false });
      if (pose.hidden) continue;
      walking++;
      expect(pose.pace).toBeLessThanOrEqual(1.3);
    }
    expect(walking).toBeGreaterThan(0);
  });

  it('vůz jede v čele karavany po stezce tempem volů, za krajem mapy zmizí a vrátí se obráceně', () => {
    const e = expedition({ porters: 2, carts: [77], carriesBack: true });
    const cart: SceneCart = {
      id: 77,
      kind: 'four-wheel',
      x: -20,
      z: 0,
      condition: 1,
      job: { activity: 'trade', target: { kind: 'trail', id: 40 }, load: 'goods' },
      route: [{ x: -20, z: 0 }, ...TRAIL.points],
    };
    const [p] = villageCartPlans(village(e, [cart]), [], () => WINDOW);
    expect('routes' in p!).toBe(true);
    const plan = p as CartCaravan;
    const pose = createCartPose();
    // tam 0–270 s, za krajem mapy do 450 s, zpátky 450–720 s
    const going = cartPlanPose(plan, sec(150), pose);
    expect(going.hidden).toBe(false);
    expect(going.loaded).toBe(true);
    expect(going.body.x).toBeGreaterThan(100);
    expect(cartPlanPose(plan, sec(400), pose).hidden).toBe(true);
    const back = cartPlanPose(plan, sec(450 + 100), pose);
    expect(back.hidden).toBe(false);
    // zpátky jede čelem ke vsi (jho blíž vsi než korba)
    expect(back.yoke.x).toBeLessThan(back.body.x);
    const r = plan.routes.out;
    expect(routeAt(r, 0, { x: 0, z: 0, hx: 0, hz: 1, heading: 0 }).x).toBeCloseTo(-20, 0);
  });
});

describe('nákup u souseda jako karavana (crafts.md – Nákup u sousedů)', () => {
  const purchase = (over: Partial<CraftPurchase> = {}): CraftPurchase => ({
    direction: 'N',
    startedDay: 495,
    group: 3,
    days: 14,
    tripDays: 7,
    done: 1,
    trailId: null,
    edge: { x: -10, z: 960 },
    get: { toolsKg: 2 },
    pay: { grainKg: 120 },
    ...over,
  });
  /** Ves s dvorcem na (−10, 0) a jedním nákupem na cestě (jen co čte pohled na karavany). */
  const state = (p: CraftPurchase): VillageState =>
    ({
      lastDay: 500,
      seed: 1,
      manorId: 1,
      dwellings: [
        {
          id: 1,
          type: 'dvorec',
          builtDay: 0,
          condition: 1,
          position: { x: -10, z: 0, rotation: 0 },
        },
      ],
      constructions: [],
      people: [],
      purchases: [p],
    }) as unknown as VillageState;
  /** Scéna vsi jako ze serveru: karavany ze stavu, v práci dne skupina nákupu ke kraji mapy. */
  const scene = (p: CraftPurchase): SceneVillage => ({
    ...village(expedition()),
    trails: [],
    expeditions: sceneExpeditions(state(p)),
    labor: {
      day: 500,
      month: 11,
      people: { children: 0, adults: 6, elders: 0 },
      shares: [
        {
          activity: 'trade',
          target: { kind: 'edge', direction: 'N', x: -10, z: 960 },
          manDays: 3,
        },
      ],
    },
  });

  it('bez stezky jde karavana po čáře od dvorce ke kraji mapy, každou cestu zvlášť', () => {
    const [e] = sceneExpeditions(state(purchase({ done: 9 })));
    expect(e).toMatchObject({
      id: 'purchase:N:495',
      trailId: null,
      line: [
        { x: -10, z: 0 },
        { x: -10, z: 960 },
      ],
      porters: 3,
      carriesOut: true,
      carriesBack: true,
    });
    // druhá cesta tam a zpět (7 dní na cestu) – začala 502, doma 509; ves bez stezky – na mapě
    // polovina typického přejezdu
    const half = Math.round(TRAVEL_MAP_MILLI_DAYS / 2);
    expect(e!.out).toEqual({ fromMilli: 502_000, toMilli: 502_000 + half });
    expect(e!.back).toEqual({ fromMilli: 509_000 - half, toMilli: 509_000 });
  });

  it('po sloučení s karavanami nákup ve scéně nezmizí – tam s platbou, zpátky s výrobky', () => {
    // první den cesty – nosiči jdou ke kraji mapy (práce dne `trade` se kreslí jen jako karavana)
    const out = caravanAt(scene(purchase({ done: 1 })), at(0.5));
    expect(out.filter((p) => !p.hidden)).toHaveLength(3);
    expect(out.filter((p) => !p.hidden).every((p) => p.clip === 'carry')).toBe(true);
    const all = planVillagers(scene(purchase()), GROUND, {
      seed: 1,
      herds: 0,
      dayWindow: () => WINDOW,
    });
    expect(all.some((p) => p.key.startsWith('trade:'))).toBe(false);
    // 960 m v oknech od dne 495: tam 0–232 s, u souseda pryč, zpátky od ≈ 398 s zase vidět
    const v = scene(purchase({ done: 1 }));
    expect(caravanAt(v, sec(300)).every((p) => p.hidden)).toBe(true);
    const back = caravanAt(v, sec(500)).filter((p) => !p.hidden);
    expect(back).toHaveLength(3);
    expect(back.every((p) => p.key.includes(':back:'))).toBe(true);
  });
});

describe('tesař pro kování jako jedna postava (wagons.md – Kování vozů)', () => {
  const trip = (over: Partial<IronTrip> = {}): IronTrip => ({
    personId: 62,
    son: true,
    startedDay: 496,
    days: 4,
    done: 1,
    kg: 3,
    grainKg: 173,
    to: {
      kind: 'neighbour',
      name: 'Lhota',
      direction: 'N',
      trailId: null,
      edge: { x: 40, z: 960 },
    },
    ...over,
  });
  /** Ves s dílnou tesaře na (40, 0) a synem na cestě pro kování. */
  const state = (t: IronTrip): VillageState =>
    ({
      lastDay: 500,
      seed: 1,
      dwellings: [
        {
          id: 50,
          type: 'polozemnice',
          builtDay: 0,
          condition: 1,
          position: { x: 40, z: 0, rotation: 0 },
          workshop: {
            craft: 'carpenter',
            felling: null,
            fuelKg: 0,
            activity: 'producing',
            ironTrip: t,
          },
        },
      ],
      constructions: [],
      people: [{ id: 62, bornDay: 500 - 15 * 365 - 10, dwellingId: 50, sex: 'male' }],
    }) as unknown as VillageState;
  const scene = (t: IronTrip): SceneVillage => ({
    ...village(expedition()),
    trails: [],
    expeditions: sceneExpeditions(state(t)),
    labor: {
      day: 500,
      month: 11,
      people: { children: 0, adults: 2, elders: 0 },
      shares: [],
    },
  });

  it('od dílny po čáře ke kraji mapy, tam i zpět jen syn – bez nosičů', () => {
    const [e] = sceneExpeditions(state(trip()));
    expect(e).toMatchObject({
      id: 'iron:50:496',
      trailId: null,
      line: [
        { x: 40, z: 0 },
        { x: 40, z: 960 },
      ],
      porters: 0,
      leaving: [{ sex: 'male', age: 15 }],
      coming: [{ sex: 'male', age: 15 }],
    });
    // 4 dny cesty – na domovské mapě nejvýš polovina cesty
    expect(e!.out).toEqual({ fromMilli: 496_000, toMilli: 498_000 });
    expect(e!.back).toEqual({ fromMilli: 498_000, toMilli: 500_000 });
    // první den cesty jde jedna postava ke kraji mapy
    const out = caravanAt(scene(trip({ done: 0 })), at(0.5)).filter((p) => !p.hidden);
    expect(out).toHaveLength(1);
    expect(out[0]!.clip).toBe('walk');
  });

  it('se 6 nosiči – tam nesou obilí na platbu, zpátky jdou s kováním bez nákladu', () => {
    const t = trip({ porters: 6, done: 0 });
    const [e] = sceneExpeditions(state(t));
    expect(e).toMatchObject({ porters: 6, carts: [], carriesOut: true, carriesBack: false });
    const out = caravanAt(scene(t), at(0.5)).filter((p) => !p.hidden);
    expect(out).toHaveLength(7);
    expect(out.filter((p) => p.clip === 'carry')).toHaveLength(6);
  });

  it('jde-li skupina víckrát, každou cestu zvlášť', () => {
    // 2 cesty po 4 dnech, pátý den – druhá cesta, první den z ní (začala 500, doma 504)
    const [e] = sceneExpeditions(state(trip({ porters: 1, days: 8, tripDays: 4, done: 4 })));
    expect(e!.out.fromMilli).toBe(500_000);
    expect(e!.back.toMilli).toBe(504_000);
  });

  it('s vozem – vůz se sedlákem a tesař vedle vozu, nosiči nejdou', () => {
    const t = trip({
      cartId: 7,
      to: {
        kind: 'neighbour',
        name: 'Lhota',
        direction: 'N',
        trailId: 40,
        edge: { x: 40, z: 960 },
      },
    });
    const [e] = sceneExpeditions(state(t));
    expect(e).toMatchObject({ trailId: 40, carts: [7], porters: 0, leaving: [], coming: [] });
    expect(e!.line).toBeUndefined();
  });
});

describe('dobytek v karavaně (trade.md – Dobytek ve třech druzích)', () => {
  /** Ves s jednou výpravou na cestě – prodává krávu, kupuje mladého a vycvičeného vola. */
  const state = (): VillageState =>
    ({
      lastDay: 500,
      seed: 3,
      dwellings: [],
      constructions: [],
      people: [],
      trade: {
        nextId: 2,
        expeditions: [
          {
            id: 1,
            direction: 'S',
            trailId: 40,
            startedDay: 499,
            give: { cows: 1, grain: 50 },
            get: { youngOxen: 1, trainedOxen: 1 },
            porters: 2,
            days: 4,
            cost: 8,
            done: 2,
          },
        ],
      },
    }) as unknown as VillageState;

  it('pohled: dobytek tam a zpátky, nosiči nesou jen zboží mimo dobytek', () => {
    const [e] = sceneExpeditions(state());
    expect(e!.cattle).toEqual({ out: { cows: 1, oxen: 0 }, back: { cows: 0, oxen: 2 } });
    expect(e!.carriesOut).toBe(true);
    expect(e!.carriesBack).toBe(false);
    const s = state();
    s.trade!.expeditions[0]!.give = { cows: 2 };
    expect(sceneExpeditions(s)[0]!.carriesOut).toBe(false);
    // výprava bez dobytka dobytek nemá
    s.trade!.expeditions[0]!.give = { grain: 50 };
    s.trade!.expeditions[0]!.get = { meat: 20 };
    expect(sceneExpeditions(s)[0]!.cattle).toBeUndefined();
  });

  it('zástup: dobytek po dvou za vozy, honák za ním – zástup je o dobytek delší', () => {
    const plain = caravanPlan(expedition({ leaving: [], coming: [] }));
    const plan = caravanPlan(
      expedition({
        leaving: [],
        coming: [],
        cattle: { out: { cows: 3, oxen: 0 }, back: { cows: 0, oxen: 1 } },
      }),
    );
    expect(plan.out.animals.map((a) => a.kind)).toEqual(['cow', 'cow', 'cow']);
    expect(plan.out.animals.map((a) => a.behind)).toEqual([0, 0, CARAVAN_GAP_M.animal]);
    expect(plan.out.animals[0]!.side).toBe(-plan.out.animals[1]!.side);
    expect(plan.back.animals).toEqual([{ key: 'back:animal:0', kind: 'ox', behind: 0, side: 0 }]);
    expect(plan.out.length).toBeCloseTo(plain.out.length + 2 * CARAVAN_GAP_M.animal, 9);
    // první nosič (honák) jde za dobytkem
    expect(plan.out.members[0]!.behind).toBeCloseTo(2 * CARAVAN_GAP_M.animal, 9);
  });

  it('kus dobytka jde po stezce s karavanou, za krajem mapy a druhým směrem není vidět', () => {
    const e = expedition({
      leaving: [],
      coming: [],
      cattle: { out: { cows: 1, oxen: 0 }, back: { cows: 0, oxen: 1 } },
    });
    const [herd] = caravanHerds({ expeditions: [e], trails: [TRAIL] });
    expect(herd!.animals.map((a) => a.leg)).toEqual(['out', 'back']);
    const pose = createLivestockPose();
    const clock = livestockClock(at(0.5));
    // tam – kráva na stezce, vůl (zpátky) ještě není vidět
    expect(caravanAnimalPose(herd!, 0, WINDOW, clock, pose)).toBe(true);
    expect(pose.x).toBeGreaterThan(0);
    expect(pose.x).toBeLessThan(300);
    expect(pose.forwardX).toBeCloseTo(1, 9);
    expect(caravanAnimalPose(herd!, 1, WINDOW, clock, pose)).toBe(false);
    // tam 0–270 s, za krajem mapy do 450 s – zpátky vůl jde ke vsi
    const back = livestockClock(sec(450 + 100));
    expect(caravanAnimalPose(herd!, 0, WINDOW, back, pose)).toBe(false);
    expect(caravanAnimalPose(herd!, 1, WINDOW, back, pose)).toBe(true);
    expect(pose.forwardX).toBeCloseTo(-1, 9);
    // u souseda za krajem mapy nikdo
    const away = livestockClock(sec(400));
    expect(caravanAnimalPose(herd!, 0, WINDOW, away, pose)).toBe(false);
    expect(caravanAnimalPose(herd!, 1, WINDOW, away, pose)).toBe(false);
  });
});

describe('karavana lidí vsi – nosiče kreslí rozvrh (villagers.md – Výběr postavy)', () => {
  const people = (n: number): NonNullable<SceneVillage['labor']>['persons'] =>
    Array.from({ length: n }, (_, i) => ({
      id: i + 1,
      age: 30,
      sex: i % 2 === 0 ? ('male' as const) : ('female' as const),
      home: 1,
      role: 'farmer' as const,
    }));
  const withPeople = (e: SceneExpedition): SceneVillage => {
    const v = village(e);
    return { ...v, labor: { ...v.labor!, homes: [{ id: 1, people: 8 }], persons: people(8) } };
  };
  const e = expedition({ leaving: [], coming: [] });
  const plan = planVillagersWithCrew(withPeople(e), GROUND, {
    seed: 1,
    herds: 0,
    dayWindow: () => WINDOW,
  });
  const porters = plan.people.filter((p) => p.key.startsWith('caravan:') && p.person !== undefined);
  const visible = (p: { pose: (typeof porters)[number]['pose'] }, nowMs: number): boolean =>
    !p.pose((nowMs - LIVESTOCK_EPOCH_MS) / 1000, [], { ...createVillagerPose(), hidden: false })
      .hidden;

  it('nosič vsi jde tam i zpátky jako jedna postava – úloha dne ho ukáže i na cestě domů', () => {
    expect(porters.length).toBeGreaterThan(2);
    // každý člověk nejvýš jedna postava (rozvrh bere jen první úlohu člověka)
    expect(new Set(porters.map((p) => p.person)).size).toBe(porters.length);
    for (const p of porters) {
      const task = plan.tasks.get(p.person!)!;
      expect(task.key).toBe(p.key);
      expect(visible({ pose: task.pose! }, sec(100))).toBe(true);
      // zpátky – dřív skrytý: úloha člověka byla jen postava cesty tam
      expect(visible({ pose: task.pose! }, sec(550))).toBe(true);
      // u souseda není vidět
      expect(visible({ pose: task.pose! }, sec(300))).toBe(false);
    }
  });

  it('svatba nebere nosiče karavany vsi – ženich a nevěsta jsou na svatbě', () => {
    // ves s málo lidmi: svatebčané jsou všichni ostatní – dřív si je vzala svatba (průvod před
    // karavanou) a karavana neměla nikoho (e2e Domů)
    const base = withPeople(e);
    const guests = base.labor!.persons!.filter((p) => p.id > 2);
    const v: SceneVillage = {
      ...base,
      sacred: { oaks: [{ id: 77, x: 10, z: 60 }], groves: [], buildings: [] },
      weddings: [
        {
          key: '500:0',
          day: 500,
          bride: { id: 2, age: 30, from: 1 },
          groom: { id: 1, age: 30, from: 1 },
          home: 1,
          guests: guests.map((p) => ({ id: p.id, sex: p.sex, age: p.age, home: p.home })),
        },
      ],
    };
    const weddings = planWeddings(v, GROUND, { seed: 1, dayWindow: () => WINDOW });
    expect(weddings).toHaveLength(1);
    const p = planVillagersWithCrew(v, GROUND, {
      seed: 1,
      herds: 0,
      dayWindow: () => WINDOW,
      weddings,
    });
    const carrying = p.people.filter((f) => f.key.startsWith('caravan:') && f.person !== undefined);
    expect(carrying.length).toBe(porters.length);
    expect([...p.tasks.values()].filter((t) => t.job.kind === 'caravan')).toHaveLength(
      porters.length,
    );
    for (const id of [1, 2]) {
      expect(p.people.filter((f) => f.person === id).map((f) => f.job?.kind)).toEqual(['wedding']);
    }
    // ostatní svatebčané, kteří nejdou s karavanou, jsou na svatbě
    expect(p.people.some((f) => f.job?.kind === 'wedding' && f.person! > 2)).toBe(true);
  });

  it('pohřeb nebere nosiče karavany vsi – za márami jde, kdo s karavanou nejde', () => {
    // ves s málo lidmi: za márami jde celá domácnost – dřív si ji vzal pohřeb (před karavanou)
    // a karavana neměla nikoho; nosič na cestě na pohřbu být nemůže
    const base = withPeople(e);
    const v: SceneVillage = {
      ...base,
      cemeteries: [
        {
          id: 8,
          squares: [{ cell: { x: -3, y: -3 }, x: -37.5, z: -37.5, size: 15 }],
          built: true,
          progress: 1,
          graves: 10,
        },
      ],
      funerals: [
        {
          key: '8:-3:-3:3:4',
          cemeteryId: 8,
          cell: { x: -3, y: -3 },
          column: 3,
          row: 4,
          size: 'normal',
          rank: 'adult',
          day: 500,
          x: -37,
          z: -36,
          from: 1,
          mourners: base.labor!.persons!.map((p) => ({
            id: p.id,
            sex: p.sex,
            age: p.age,
            home: p.home,
          })),
        },
      ],
    };
    const funerals = planFunerals(v, GROUND, { seed: 1, dayWindow: () => WINDOW });
    expect(funerals).toHaveLength(1);
    const p = planVillagersWithCrew(v, GROUND, {
      seed: 1,
      herds: 0,
      dayWindow: () => WINDOW,
      funerals,
    });
    const carrying = p.people.filter((f) => f.key.startsWith('caravan:') && f.person !== undefined);
    // tíž nosiči jako ve dnech bez pohřbu – karavana je na cestě celé dny
    expect(carrying.map((f) => f.person).sort()).toEqual(porters.map((f) => f.person).sort());
    expect([...p.tasks.values()].filter((t) => t.job.kind === 'caravan')).toHaveLength(
      porters.length,
    );
    const mourners = p.people.filter((f) => f.job?.kind === 'funeral' && f.person !== undefined);
    expect(mourners.length).toBeGreaterThan(0);
    const carriers = new Set(carrying.map((f) => f.person));
    for (const m of mourners) expect(carriers.has(m.person)).toBe(false);
  });

  it('klíč karavany i pro nosiče, kterého kreslí rozvrh jako `person:<id>` (klik, kroužky)', () => {
    const porter = porters[0]!;
    const key = caravanFigureKey(
      { key: `person:${porter.person}`, person: porter.person },
      plan.tasks,
    );
    expect(key).toBe(porter.key);
    expect(expeditionOfFigure([e], key!)?.id).toBe(3);
    const other = [...plan.tasks].find(([, task]) => task.job.kind !== 'caravan');
    expect(other).toBeDefined();
    expect(caravanFigureKey({ key: `person:${other![0]}`, person: other![0] }, plan.tasks)).toBe(
      null,
    );
    // postava dne (cizí lidé karavany) má klíč karavany sama
    const stranger = { key: 'caravan:3:500000:out:leaving:0' };
    expect(caravanFigureKey(stranger, plan.tasks)).toBe(stranger.key);
    expect(caravanFigureKey({ key: 'trade:trail:40:0' }, plan.tasks)).toBe(null);
  });
});
