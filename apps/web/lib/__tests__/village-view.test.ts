import { describe, expect, it, vi } from 'vitest';
import { panelOptionsOf, parsePanelAsk } from '../panel-options';
import {
  PIER_ONLY_AT_RIVER,
  QUARRY_NO_ROCKS,
  currentLord,
  CART_JOBS,
  ROAD_TREE_ID_BASE,
  advanceVillage,
  obstacleChangesAt,
  startRoadApples,
  startRoadUpgrade,
  startThreshingFloor,
  checkDwellingPlacement,
  checkPlotPlacement,
  checkSacredBuildingPlacement,
  checkWorkshopPlacement,
  createCropWork,
  springCrop,
  dayIndexOf,
  fieldPartsFromCells,
  foundCemetery,
  foundOrchard,
  foundVillage,
  generateLandscape,
  groveAgeYears,
  oakAgeHappiness,
  obstaclesOf,
  villageCartRoutes,
  CARTS,
  placementVillageOf,
  playerPlacementVillage,
  sacredSitesFor,
  reservedTrees,
  sacredOakLife,
  sacredOakNow,
  sacredSitesOf,
  startReplacement,
  surfaceAt,
  tileCenterWorld,
  villageDwellingPositions,
  type ChronicleEvent,
  type LaborShare,
  type LandTaker,
  type Landscape,
  type PartInput,
  type VillageRecord,
  type TradePeople,
  type VillageState,
  type CharcoalKiln,
  roadApplesOption,
  trailOptions,
  villageNetWalk,
  HUNT_DENIED_TEXT,
  manorBuildCost,
} from '@bohemia/game';
import { manorView } from '../manor-view';
import {
  CHRONICLE_LENGTH,
  buildVillageView,
  chronicleText,
  placementVillageFromScene,
  sceneRoadApples,
  type VillageView,
} from '../village-view';
import { manorHousehold, visitedWives } from '../village-view-scene';
import { sceneRoads } from '../village-view-roads';
import { campLook } from '../scene/burner-camp-layout';
import { protectionLevel, sceneWeather } from '../weather-view';
import type { SceneVillage, ScenePloughLegs } from '../village-view-scene-types';
import type { ScenePerson } from '../person-view';
import {
  cartRoutesRequest,
  simplifiedRoute,
  withCartRouteResult,
  withCartRoutes,
  type CartRoutesRequest,
  type CartRoutesResult,
} from '../cart-routes';
import { cartRouter } from '../cart-router';
import type { CartRoutesMessage, CartRoutesReply } from '../cart-routes.worker';
import type { LandscapeTransfer } from '../landscape-transfer';

/**
 * Trasy přes skutečný kód Web Workeru (cart-routes.worker.ts) s náhradním `Worker`: zprávy jdou
 * přes structuredClone jako v prohlížeči, krajina napřed (dekódovaná se tu jen podstrčí).
 */
async function fakeWorkerRoutes(
  decoded: Landscape,
  requests: CartRoutesRequest[],
): Promise<CartRoutesResult[]> {
  const scope = globalThis as unknown as {
    self?: { onmessage: ((e: { data: CartRoutesMessage }) => void) | null; postMessage: unknown };
    Worker?: unknown;
  };
  const replies: ((r: CartRoutesReply) => void)[] = [];
  scope.self = { onmessage: null, postMessage: (r: CartRoutesReply) => replies[0]?.(r) };
  vi.doMock('../landscape-transfer', () => ({ decodeLandscape: () => decoded }));
  await import('../cart-routes.worker');
  const handler = scope.self.onmessage!;
  class FakeWorker {
    onmessage: ((e: { data: CartRoutesReply }) => void) | null = null;
    onerror: unknown = null;
    constructor() {
      replies[0] = (r) => queueMicrotask(() => this.onmessage?.({ data: structuredClone(r) }));
    }
    postMessage(m: CartRoutesMessage): void {
      queueMicrotask(() => handler({ data: structuredClone(m) }));
    }
    terminate(): void {}
  }
  scope.Worker = FakeWorker;
  try {
    const router = cartRouter({} as LandscapeTransfer, decoded);
    // router platí jen pro poslední požadavek – ptát se po jednom
    const results: CartRoutesResult[] = [];
    for (const r of requests) results.push((await router.routes(r))!);
    return results;
  } finally {
    delete scope.Worker;
    delete scope.self;
    vi.doUnmock('../landscape-transfer');
  }
}

/**
 * Scéna, jak ji vidí prohlížeč: pohled projde JSONem (server action) a trasy vozů a spřežení
 * se spočítají z cílů (cart-routes.ts).
 */
function routedScene(s: VillageState): SceneVillage {
  const sent = JSON.parse(
    JSON.stringify(buildVillageView(record(s), landscape, DAY).scene),
  ) as SceneVillage;
  return withCartRoutes(sent, landscape);
}

const DAY = dayIndexOf({ year: 503, month: 4, day: 12 });
const SIZE = 16;
const landscape: Landscape = {
  size: SIZE,
  cellSizeM: 15,
  heights: new Float32Array(SIZE * SIZE),
  surface: new Uint8Array(SIZE * SIZE).fill(2),
  fertility: new Uint8Array(SIZE * SIZE).fill(50),
  villageSite: { x: 8, y: 8 },
  stream: [],
  obstacleLayer: null,
};
const parts: PartInput[] = [0, 1, 2, 3, 4].map((i) => ({
  areaM2: 225,
  distanceM: 50,
  naturalFertility: 50,
  surface: 'meadow',
  obstacleCost: 0,
  cell: { x: 8 + i, y: 8 },
}));
const state = (): VillageState =>
  foundVillage({
    seed: 5,
    day: DAY,
    dwellingPosition: { x: -50, z: -50, rotation: 0.5 },
    firstField: { parts },
  });
/** Ves s dostavěnou první zemnicí (id domácnosti zakladatelů) – jako starší uložené vsi. */
const settled = (): VillageState => {
  const s = state();
  const site = s.constructions.find((c) => c.kind === 'dwelling' && c.dwellingId !== null)!;
  s.constructions = s.constructions.filter((c) => c !== site);
  s.dwellings.push({
    id: site.dwellingId!,
    type: 'zemnice',
    builtDay: DAY,
    condition: 1,
    position: site.position!,
  });
  return s;
};
const record = (s: VillageState = state()): VillageRecord => ({
  id: 'v-1',
  settlementId: 's-1',
  name: 'Libice',
  state: s,
  version: 1,
});

describe('buildVillageView – seed počasí kraje (disasters.md – Kraj)', () => {
  it('klient seed počasí nikdy nedostane – ani v pohledu, ani ve scéně', () => {
    const view = buildVillageView(record({ ...state(), weatherSeed: 987_654_321 }), landscape, DAY);
    const json = JSON.stringify(view);
    expect(json).not.toContain('weatherSeed');
    expect(json).not.toContain('987654321');
  });
});

describe('buildVillageView – seed nákaz (plán 2026-12-04-plagues.md – Rozhodnutí plánu, bod 2)', () => {
  it('klient seed nákaz ani dny nákazy ohrad nikdy nedostane', () => {
    const s: VillageState = {
      ...state(),
      contagion: { seed: 456_789_123, x: 3, y: -2 },
      cattlePlague: {
        from: DAY - 5,
        until: DAY + 55,
        infectDay: { 1: 123_454_321 },
        sick: [],
        dead: { cows: 0, oxen: 0 },
      },
    };
    const json = JSON.stringify(buildVillageView(record(s), landscape, DAY));
    expect(json).not.toContain('contagion');
    expect(json).not.toContain('456789123');
    expect(json).not.toContain('infectDay');
    expect(json).not.toContain('123454321');
  });
});

describe('buildVillageView – zavřená ves a zpráva o moru (plán nákaz – Úloha 15)', () => {
  it('klient dostane jen, kdo ves zavřel, jméno a vzdálenost zprávy – ne ID vsi ani den', () => {
    const s: VillageState = {
      ...state(),
      closed: { since: DAY - 3, by: 'steward', clearSince: DAY - 1 },
      // zprávy o moru (news.md – Mor): ves s morem 2 mapy daleko, ves, kde mor přešel, a vzdálená
      // ves bez známé vzdálenosti – klient dostane jen první
      tidings: [
        {
          fact: {
            kind: 'plague',
            villageId: 'secret-village-id',
            name: 'Lhota',
            cell: { x: 4, y: 4 },
            seen: DAY - 4,
            sick: true,
            cells: 2,
          },
          since: DAY - 4,
        },
        {
          fact: {
            kind: 'plague',
            villageId: 'b',
            name: 'Brod',
            cell: null,
            seen: 1,
            sick: false,
            cells: 1,
          },
          since: DAY - 4,
        },
        {
          fact: {
            kind: 'plague',
            villageId: 'c',
            name: 'Dub',
            cell: null,
            seen: DAY - 9,
            sick: true,
          },
          since: DAY - 4,
        },
      ],
    };
    const view = buildVillageView(record(s), landscape, DAY);
    expect(view.closed).toEqual({ by: 'steward' });
    expect(view.plagueNews).toEqual([{ name: 'Lhota', cells: 2 }]);
    const json = JSON.stringify(view);
    expect(json).not.toContain('secret-village-id');
    expect(json).not.toContain('clearSince');
  });
});

describe('dvorec – lov už běží (plán 2026-11-22-hunting – Úloha 11)', () => {
  it('huntRunning: tlačítko lovu zašedne s „Lov už běží“ – manorView i buildVillageView', () => {
    // léto mimo hájení – bez běžícího lovu jiný důvod (nebo žádný), s ním `already`
    const summer = dayIndexOf({ year: 503, month: 7, day: 10 });
    const s = settled();
    expect(manorView(s, summer)!.huntDenied).not.toBe(HUNT_DENIED_TEXT.already);
    expect(manorView(s, summer, true)!.huntDenied).toBe(HUNT_DENIED_TEXT.already);
    const view = buildVillageView(record(s), landscape, summer, { huntRunning: true });
    expect(view.manor?.huntDenied).toBe(HUNT_DENIED_TEXT.already);
    expect(buildVillageView(record(s), landscape, summer).manor?.huntDenied).not.toBe(
      HUNT_DENIED_TEXT.already,
    );
  });
});

describe('scéna – počasí roku (disasters.md – Ve scéně)', () => {
  const forced = (): VillageState => ({
    ...state(),
    disasters: {
      override: {
        weather: { 503: { summer: 'drought', winter: 'blackFrost' }, 504: { summer: 'wet' } },
      },
    },
  });

  it('normální rok počasí do scény nepošle', () => {
    expect(buildVillageView(record(), landscape, DAY).scene.weather).toBeUndefined();
  });

  it('jen počasí, které už je vidět – sucho až od 1. 5., budoucí rok nikdy', () => {
    const view = buildVillageView(record(forced()), landscape, DAY);
    // 12. 4.: holomráz je vidět od 1. 2., sucho ještě ne
    expect(view.scene.weather).toEqual({ year: 503, winter: 'blackFrost' });
    const json = JSON.stringify(view);
    expect(json).not.toContain('drought');
    expect(json).not.toContain('"wet"');
    expect(json).not.toContain('override');
  });

  it('lišta: 30. 4. sucho chybí (holomráz ano), od 1. 5. je vidět – bez seedu a override', () => {
    const april = dayIndexOf({ year: 503, month: 4, day: 30 });
    const before = buildVillageView(
      record({ ...forced(), weatherSeed: 987_654_321 }),
      landscape,
      april,
    );
    expect(before.weather).toEqual({ year: 503, winter: 'blackFrost' });
    const json = JSON.stringify(before);
    expect(json).not.toContain('drought');
    expect(json).not.toContain('weatherSeed');
    expect(json).not.toContain('override');
    const may = buildVillageView(record(forced()), landscape, april + 2);
    expect(may.weather?.summer).toBe('drought');
    // panel dílu – ochrana dílu (typická zeleň → 1 lístek)
    const part = may.fields.flatMap((f) => f.parts)[0];
    if (part) expect(part.protection?.level).toBe(1);
  });

  it('v suchu síla léta a ochrana dílů po stupních 0–4', () => {
    const may = dayIndexOf({ year: 503, month: 5, day: 2 });
    const weather = sceneWeather(forced(), may)!;
    expect(weather).toMatchObject({ year: 503, summer: 'drought', strength: 1 });
    const levels = Object.values(weather.parts ?? {});
    expect(levels.length).toBeGreaterThan(0);
    for (const level of levels) expect([1, 2, 3, 4]).toContain(level);
    // díl bez uložené ochrany má typickou zeleň 0,25 → stupeň 1
    expect(protectionLevel('dry', 0.25)).toBe(1);
    expect(protectionLevel('wet', 0)).toBe(2);
    expect(protectionLevel('wet', 0.2)).toBe(4);
  });
});

describe('buildVillageView – práce vsi pro postavy', () => {
  it('čerstvá ves ještě rozdělení práce nemá – ve scéně nikdo', () => {
    const view = buildVillageView(record(), landscape, DAY);
    expect(view.scene.labor).toBeUndefined();
  });

  it('po dopočtu dne: člověkodny po místech na setiny, lidé podle věku a měsíc', () => {
    const s = advanceVillage(state(), DAY + 1, null);
    const view = buildVillageView(record(s), landscape, DAY + 1);
    const labor = view.scene.labor!;
    expect(labor).toMatchObject({ day: DAY + 1, month: 4, people: view.people });
    expect(labor.shares.length).toBeGreaterThan(0);
    for (const share of labor.shares) {
      expect(share.manDays).toBeGreaterThan(0);
      expect(Math.round(share.manDays * 100)).toBeCloseTo(share.manDays * 100, 6);
    }
    const domestic = labor.shares.find((x) => x.activity === 'domestic');
    expect(domestic?.target).toEqual({ kind: 'village' });
  });

  it('práce bokem (domácí výroba žen, zvířata) jde mezi podíly pro postavy', () => {
    const s = advanceVillage(state(), DAY + 1, null);
    const aside = s.labor!.aside!;
    expect(aside.length).toBeGreaterThan(0);
    const view = buildVillageView(record(s), landscape, DAY + 1);
    const shares = view.scene.labor!.shares;
    const sum = (list: readonly { activity: string; manDays: number }[]): number =>
      list.filter((x) => x.activity === 'domestic').reduce((total, x) => total + x.manDays, 0);
    // denní minimum z práce vsi + domácí výroba bokem (ženy u domů – population.md, Práce)
    expect(sum(shares)).toBeCloseTo(sum(s.labor!.shares) + sum(aside), 1);
    expect(sum(aside)).toBeGreaterThan(0);
  });
});

describe('buildVillageView – díl pole pro panel (fields.md – Co hráč vidí)', () => {
  it('osetý díl: plodina a letošní práce, rok osevu; příloh: roky ladem', () => {
    const s = settled();
    s.constructions = s.constructions.filter((c) => c.kind !== 'field');
    for (const p of s.parts) {
      p.foundingDone = p.foundingCost;
      p.state = 'ready';
    }
    const day = dayIndexOf({ year: 504, month: 9, day: 20 });
    const later = advanceVillage(s, day, null);
    const sown = later.parts.filter((p) => p.state === 'sown');
    expect(sown.length).toBeGreaterThan(0);
    const view = buildVillageView(record(later), landscape, day);
    const parts = new Map(view.fields[0]!.parts.map((p) => [p.id, p]));
    for (const part of sown) {
      const shown = parts.get(part.id)!;
      expect(shown.sownYears).toBe(part.sownYears);
      expect(shown.fallowYears).toBeUndefined();
      const crop = shown.work!.crop!;
      expect(['winter', 'spring', 'legume', 'flax']).toContain(crop.crop);
      // podíly na setiny
      for (const share of [crop.sow, crop.harvest, crop.prep?.share ?? 0]) {
        expect(Math.round(share * 100)).toBeCloseTo(share * 100, 9);
      }
    }
    // díl, který leží ladem od září 501 – tři celé roky, letošní osevní práci nemá
    const fallow = later.parts.at(-1)!;
    fallow.state = 'fallow';
    fallow.fallowSinceDay = dayIndexOf({ year: 501, month: 9, day: 1 });
    const again = buildVillageView(record(later), landscape, day);
    const shown = again.fields[0]!.parts.find((p) => p.id === fallow.id)!;
    expect(shown).toMatchObject({ fallowYears: 3 });
    expect(shown.sownYears).toBeUndefined();
    expect(shown.work?.crop).toBeUndefined();
  });
});

describe('buildVillageView – očekávaná úroda a práce (fields.md – Co hráč vidí)', () => {
  it('osetý díl nese úrodu z jádra, pole součet; nesmyslně velké setí hlásí chybějící práci', () => {
    const s = settled();
    s.constructions = s.constructions.filter((c) => c.kind !== 'field');
    for (const p of s.parts) {
      p.foundingDone = p.foundingCost;
      p.state = 'ready';
    }
    const [sown, other] = s.parts;
    for (const p of [sown!, other!]) {
      p.state = 'sown';
      p.crop = 'spring';
    }
    const work = createCropWork([sown!, other!], DAY - 30, 1, false, undefined, 'spring');
    s.season = { startDay: DAY - 200, crops: [{ crop: 'spring', ...work }] };
    const field = buildVillageView(record(s), landscape, DAY).fields[0]!;
    const shown = field.parts.find((p) => p.id === sown!.id)!;
    expect(shown.outlook).toMatchObject({ crop: 'spring' });
    expect(shown.outlook!.kg).toBeGreaterThan(0);
    expect(shown.outlook!.short).toBeUndefined();
    const both = field.parts.reduce((sum, p) => sum + (p.outlook?.kg ?? 0), 0);
    expect(field.outlook).toEqual({ crops: [{ crop: 'spring', kg: both }] });
    // díl mimo osev výhled nemá
    expect(field.parts.find((p) => p.id === s.parts[2]!.id)!.outlook).toBeUndefined();
    // setí nad síly vsi do konce dubna – díly hlásí přípravu a setí
    s.season.crops[0]!.required.sow *= 1000;
    const short = buildVillageView(record(s), landscape, DAY).fields[0]!;
    expect(short.parts.find((p) => p.id === sown!.id)!.outlook!.short).toEqual([
      expect.objectContaining({ steps: ['prep', 'sow'], endMonth: 4 }),
    ]);
    expect(short.outlook!.short![0]!.manDays).toBeGreaterThan(0);
  });
});

describe('buildVillageView – osevní postup v panelu (fields.md – Osevní postup po dílech)', () => {
  it('díl: co poroste příště, úhor s odpočinkem; pole: na řadě a odpočívá', () => {
    const s = settled();
    s.constructions = s.constructions.filter((c) => c.kind !== 'field');
    for (const p of s.parts) {
      p.foundingDone = p.foundingCost;
      p.state = 'ready';
    }
    // díl v osevu (přílohová soustava – fields.md, 10. 11. 2026): po okně ozimu jař
    const [inSowing, resting, waiting] = s.parts;
    inSowing!.sownYears = 1;
    inSowing!.fertilityShare = 0.83;
    resting!.state = 'fallow';
    resting!.fertilityShare = 0.76;
    resting!.fallowSinceDay = DAY - 400;
    waiting!.state = 'sown';
    waiting!.crop = 'winter';
    s.season = {
      startDay: DAY - 200,
      crops: [
        {
          crop: 'winter',
          ...createCropWork([waiting!], DAY - 200, 1, false, undefined, 'winter'),
        },
      ],
    };
    const field = buildVillageView(record(s), landscape, DAY).fields[0]!;
    const shown = new Map(field.parts.map((p) => [p.id, p]));
    expect(shown.get(inSowing!.id)).toMatchObject({ next: 'spring' });
    expect(shown.get(resting!.id)).toMatchObject({
      next: 'fallow',
      rest: { share: 0.8, years: 4 },
    });
    // nezasetý díl letošní práce – příště jeho plodina
    expect(shown.get(waiting!.id)).toMatchObject({ next: 'winter' });
    expect(field.turn.resting).toBe(1);
    expect(field.turn.winter + field.turn.spring).toBe(s.parts.length - 2);
    expect(field.turn.spring).toBeGreaterThan(0);
  });

  it('hromada osiva: osivo okna a zimní osivo; bez osiva chybí (fields.md – Osivo bez cíle osevu)', () => {
    const s = settled();
    expect(buildVillageView(record(s), landscape, DAY).sowingSeed).toBeUndefined();
    s.sowingSeed = { crop: 'winter', totalKg: 600, days: 61, kg: 420 };
    expect(buildVillageView(record(s), landscape, DAY).sowingSeed).toEqual({
      crop: 'winter',
      kg: 420,
      winter: false,
    });
    s.sowingSeed = { crop: 'spring', totalKg: 300, days: 0, kg: 300, beforeWindow: true };
    expect(buildVillageView(record(s), landscape, DAY).sowingSeed).toEqual({
      crop: 'spring',
      kg: 300,
      winter: true,
    });
    s.sowingSeed = { crop: 'spring', totalKg: 300, days: 61, kg: 0.2 };
    expect(buildVillageView(record(s), landscape, DAY).sowingSeed).toBeUndefined();
  });
});

describe('buildVillageView – zarůstání (fields.md)', () => {
  it('díly přílohu: roky bez pastvy, kde se pase, zarůstající plocha; les vsi se stromy', () => {
    const s = settled();
    s.constructions = s.constructions.filter((c) => c.kind !== 'field');
    s.parts.forEach((p, i) => {
      p.foundingDone = p.foundingCost;
      p.state = 'fallow';
      p.fallowSinceDay = DAY - 10 * 365;
      p.distanceM = 50 + i;
      p.areaM2 = 1000;
      if (i === 3) p.overgrowthYears = 2;
      if (i === 4) p.overgrowthYears = 7;
    });
    // jedna ovce spase 0,2 ha – dva nejbližší díly po 0,1 ha
    s.livestock = {
      herds: { sheep: 0, goat: 0, pig: 0, cow: 0 },
      young: { sheep: 0, goat: 0, pig: 0, cow: 0 },
    };
    s.livestock.herds.sheep = 1;
    const center = tileCenterWorld(landscape, 3, 3);
    s.woods = [
      {
        cell: { x: 3, y: 3 },
        x: center.x,
        z: center.z,
        areaM2: 225,
        surface: 'meadow',
        day: DAY - 400,
      },
    ];
    const view = buildVillageView(record(s), landscape, DAY);
    const scene = view.scene.fields[0]!.parts;
    expect(scene.map((p) => p.stage)).toEqual(['meadow', 'meadow', 'meadow', 'meadow', 'shrubs']);
    expect(scene.map((p) => p.overgrowth)).toEqual([undefined, undefined, undefined, 2, 7]);
    // křoviny se nepasou
    expect(scene.map((p) => p.grazed)).toEqual([true, true, false, false, undefined]);
    expect(scene[4]!.look).toBe('shrubs');
    expect(view.fields[0]!.overgrowingM2).toBe(2000);
    expect(view.fields[0]!.stages).toEqual({ meadow: 4, shrubs: 1 });
    expect(view.scene.woods).toEqual([
      { cell: { x: 3, y: 3 }, x: center.x, z: center.z, size: 15, surface: 'meadow', age: 31 },
    ]);
    const woodTrees = (view.scene.obstacles?.added ?? []).filter((o) => o.id >= 2 ** 31);
    expect(woodTrees).toHaveLength(5);
    expect(placementVillageFromScene(view.scene).woods).toEqual([{ cell: { x: 3, y: 3 } }]);
  });
});

describe('humno (production-chains.md – Humno)', () => {
  it('scéna zná humno i rozestavěné, nabídka staveb ho má, kontrola umístění ho zná', () => {
    const s = state();
    // dřevo pro další stavby (humno ho nepotřebuje)
    s.woodLogs = 20;
    const position = { x: 60, z: -60, rotation: 0.25 };
    const started = startThreshingFloor(s, DAY, position, null);
    const view = buildVillageView(record(started), landscape, DAY);
    const id = started.threshingFloors![0]!.id;
    expect(view.scene.threshingFloors).toEqual([{ id, position, built: false, progress: 0 }]);
    expect(view.build['threshing-floor']).toMatchObject({ laborManDays: 20, affordable: true });
    expect(view.constructions.at(-1)).toMatchObject({ kind: 'threshing-floor', label: 'Humno' });
    expect(placementVillageFromScene(view.scene).threshingFloors).toEqual([{ position }]);
    const built = advanceVillage(started, DAY + 400, null);
    const later = buildVillageView(record(built), landscape, DAY + 400);
    // hotové humno nese i stoh slámy a zrno na humně (podle data a výmlatu)
    expect(later.scene.threshingFloors).toMatchObject([{ id, position, built: true, progress: 1 }]);
    // celá kronika – pohled ukazuje jen posledních CHRONICLE_LENGTH zápisů a za 400 dní je
    // vytlačí i trvalé stavy vsi
    expect(
      built.chronicle.some(
        (e) => chronicleText(e, 'X') === 'Humno je dostavěné – dá se na něm mlátit.',
      ),
    ).toBe(true);
  });

  it('výmlat: po žni ves bez humna mlátí nouzově (upozornění), s humnem ne', () => {
    // ves založená v dubnu sklízí jař 31. 8. 503 (hladová ves bere obilí před luštěninami –
    // fields.md, Osevní postup po dílech) – před žní nic
    const summer = advanceVillage(state(), dayIndexOf({ year: 503, month: 8, day: 10 }), null);
    const before = buildVillageView(record(summer), landscape, summer.lastDay);
    expect(before.threshing).toBeUndefined();
    const autumn = advanceVillage(summer, dayIndexOf({ year: 503, month: 8, day: 31 }), null);
    const waiting = buildVillageView(record(autumn), landscape, autumn.lastDay);
    expect(waiting.threshing).toMatchObject({ emergency: true });
    expect(waiting.threshing!.sheavesKg).toBeGreaterThan(0);
    // s humnem se mlátí – upozornění žádné
    const floor = { id: 900, position: { x: 60, z: -60, rotation: 0 }, builtDay: DAY };
    const withFloor = advanceVillage(
      { ...summer, threshingFloors: [floor] },
      dayIndexOf({ year: 503, month: 10, day: 10 }),
      null,
    );
    expect(buildVillageView(record(withFloor), landscape, withFloor.lastDay).threshing).toBe(
      undefined,
    );
  });
});

describe('buildVillageView', () => {
  it('pole: oseté díly podle plodiny – ozim, jař (díl bez plodiny je jař)', () => {
    const s = settled();
    s.parts.forEach((p, i) => {
      p.foundingDone = p.foundingCost;
      p.state = 'sown';
      if (i < 3) p.crop = 'winter';
      else if (i === 3) p.crop = 'spring';
    });
    s.constructions = s.constructions.filter((c) => c.kind !== 'field');
    expect(buildVillageView(record(s), landscape, DAY).fields[0]?.crops).toEqual({
      winter: 3,
      spring: 2,
    });
  });

  it('dílny zlata: zámky z domény – rýžovník bez náplavu, mincovna do roku 949, šperkař volný', () => {
    const last949 = dayIndexOf({ year: 949, month: 12, day: 31 });
    const first950 = dayIndexOf({ year: 950, month: 1, day: 1 });
    const before = buildVillageView(record(), landscape, last949).build;
    expect(before.panner.blocked).toBe('Bez zlatonosného náplavu');
    expect(before.minter.blocked).toBe('Zatím neznámé');
    expect(before.minter.variants?.vypleteny?.blocked).toBe('Zatím neznámé');
    expect(before.minter.variants?.srub?.blocked).toBe('Zatím neznámé');
    expect(before.jeweller.blocked).toBeNull();
    const after = buildVillageView(record(), landscape, first950).build;
    expect(after.minter.blocked).toBeNull();
    expect(after.minter.variants?.srub?.blocked).toBeNull();
  });

  it('vinice: do roku 849 zašedlá se „Zatím neznámé“, od 850 volná (wine.md – Kdy víno přijde)', () => {
    const last849 = dayIndexOf({ year: 849, month: 12, day: 31 });
    const first850 = dayIndexOf({ year: 850, month: 1, day: 1 });
    const before = buildVillageView(record(), landscape, last849).build.vineyard;
    expect(before.blocked).toBe('Zatím neznámé');
    expect(before.affordable).toBe(false);
    const after = buildVillageView(record(), landscape, first850).build.vineyard;
    expect(after.blocked).toBeNull();
    expect(after.perHa).toBe(true);
    expect(buildVillageView(record(), landscape, first850).vineyards).toEqual([]);
  });

  it('čerstvá ves: lidé, zásoby, stavba zemnice zakladatelů a pole', () => {
    const free = (
      laborManDays: number,
      unit: { perHa?: boolean; perSquare?: boolean },
    ): Record<string, unknown> => ({
      laborManDays,
      perHa: unit.perHa ?? false,
      perSquare: unit.perSquare ?? false,
      upfront: [],
      blocked: null,
      affordable: true,
    });
    const view = buildVillageView(record(), landscape, DAY);
    expect(view).toMatchObject({
      name: 'Libice',
      dayIndex: DAY,
      people: { children: 2, adults: 2, elders: 0 },
      fullHousehold: false,
    });
    // obydlí nemá z čeho postavit (krajina testu nemá stromy, klády nejsou); lidi k osídlení
    // nechce ani obydlí, ani dílna (demolition.md) – pole a hřbitov jdou
    expect(view.build).toEqual({
      zemnice: {
        laborManDays: 60,
        perHa: false,
        perSquare: false,
        upfront: [{ resource: 'wood', amount: 7, missing: 7 }],
        blocked: null,
        affordable: false,
      },
      polozemnice: {
        laborManDays: 220,
        perHa: false,
        perSquare: false,
        upfront: [{ resource: 'wood', amount: 18, missing: 18 }],
        blocked: null,
        affordable: false,
      },
      // vypletený dům (log-house.md – Dům s vypletenými stěnami) – do roku 750 zašedlý
      vypleteny: {
        laborManDays: 260,
        perHa: false,
        perSquare: false,
        upfront: [{ resource: 'wood', amount: 14, missing: 14 }],
        blocked: 'Zatím neznámé',
        affordable: false,
      },
      // nadzemní dům (log-house.md) – do roku 800 zašedlý (`dwellingYearReason`)
      srub: {
        laborManDays: 300,
        perHa: false,
        perSquare: false,
        upfront: [{ resource: 'wood', amount: 28, missing: 28 }],
        blocked: 'Zatím neznámé',
        affordable: false,
      },
      field: free(100, { perHa: true }),
      cemetery: free(10, { perSquare: true }),
      orchard: free(80, { perHa: true }),
      // vinice (wine.md – Kdy víno přijde) – do roku 849 zašedlá (`vineyardYearReason`)
      vineyard: {
        laborManDays: 200,
        perHa: true,
        perSquare: false,
        upfront: [],
        blocked: 'Zatím neznámé',
        affordable: false,
      },
      // modla a svatyně chtějí dospělé duby – krajina testu stromy nemá (happiness.md)
      idol: {
        laborManDays: 30,
        perHa: false,
        perSquare: false,
        upfront: [{ resource: 'oaks', amount: 1, missing: 1 }],
        blocked: null,
        affordable: false,
      },
      shrine: {
        laborManDays: 400,
        perHa: false,
        perSquare: false,
        upfront: [{ resource: 'oaks', amount: 3, missing: 3 }],
        blocked: null,
        affordable: false,
      },
      // řemeslné dílny – obydlí + 30 % práce i dřeva, dřevo předem (crafts.md)
      potter: {
        laborManDays: 286,
        perHa: false,
        perSquare: false,
        upfront: [{ resource: 'wood', amount: 23, missing: 23 }],
        blocked: null,
        affordable: false,
        variants: {
          vypleteny: {
            laborManDays: 326,
            upfront: [{ resource: 'wood', amount: 19, missing: 19 }],
            blocked: 'Zatím neznámé',
            affordable: false,
          },
          srub: {
            laborManDays: 366,
            upfront: [{ resource: 'wood', amount: 33, missing: 33 }],
            blocked: 'Zatím neznámé',
            affordable: false,
          },
        },
      },
      smith: {
        laborManDays: 286,
        perHa: false,
        perSquare: false,
        upfront: [{ resource: 'wood', amount: 23, missing: 23 }],
        blocked: null,
        affordable: false,
        variants: {
          vypleteny: {
            laborManDays: 326,
            upfront: [{ resource: 'wood', amount: 19, missing: 19 }],
            blocked: 'Zatím neznámé',
            affordable: false,
          },
          srub: {
            laborManDays: 366,
            upfront: [{ resource: 'wood', amount: 33, missing: 33 }],
            blocked: 'Zatím neznámé',
            affordable: false,
          },
        },
      },
      // uhlíř jako zemnice – milíř staví u dávky buků (crafts.md – Milíř u skácených buků)
      burner: {
        laborManDays: 60,
        perHa: false,
        perSquare: false,
        upfront: [{ resource: 'wood', amount: 7, missing: 7 }],
        blocked: null,
        affordable: false,
        variants: {
          vypleteny: {
            laborManDays: 260,
            upfront: [{ resource: 'wood', amount: 14, missing: 14 }],
            blocked: 'Zatím neznámé',
            affordable: false,
          },
          srub: {
            laborManDays: 300,
            upfront: [{ resource: 'wood', amount: 28, missing: 28 }],
            blocked: 'Zatím neznámé',
            affordable: false,
          },
        },
      },
      // tesař – polozemnice s přístřeškem jako hrnčíř a kovář (wagons.md)
      carpenter: {
        laborManDays: 286,
        perHa: false,
        perSquare: false,
        upfront: [{ resource: 'wood', amount: 23, missing: 23 }],
        blocked: null,
        affordable: false,
        variants: {
          vypleteny: {
            laborManDays: 326,
            upfront: [{ resource: 'wood', amount: 19, missing: 19 }],
            blocked: 'Zatím neznámé',
            affordable: false,
          },
          srub: {
            laborManDays: 366,
            upfront: [{ resource: 'wood', amount: 33, missing: 33 }],
            blocked: 'Zatím neznámé',
            affordable: false,
          },
        },
      },
      // dílny zlata (plán 6): rýžovník jako zemnice s přirážkou, šperkař a mincíř jako kovář
      panner: {
        laborManDays: 78,
        perHa: false,
        perSquare: false,
        upfront: [{ resource: 'wood', amount: 9, missing: 9 }],
        blocked: 'Bez zlatonosného náplavu',
        affordable: false,
        variants: {
          vypleteny: {
            laborManDays: 278,
            upfront: [{ resource: 'wood', amount: 16, missing: 16 }],
            blocked: 'Bez zlatonosného náplavu',
            affordable: false,
          },
          srub: {
            laborManDays: 318,
            upfront: [{ resource: 'wood', amount: 30, missing: 30 }],
            blocked: 'Bez zlatonosného náplavu',
            affordable: false,
          },
        },
      },
      // šperkař
      jeweller: {
        laborManDays: 286,
        perHa: false,
        perSquare: false,
        upfront: [{ resource: 'wood', amount: 23, missing: 23 }],
        blocked: null,
        affordable: false,
        variants: {
          vypleteny: {
            laborManDays: 326,
            upfront: [{ resource: 'wood', amount: 19, missing: 19 }],
            blocked: 'Zatím neznámé',
            affordable: false,
          },
          srub: {
            laborManDays: 366,
            upfront: [{ resource: 'wood', amount: 33, missing: 33 }],
            blocked: 'Zatím neznámé',
            affordable: false,
          },
        },
      },
      // mincíř
      minter: {
        laborManDays: 286,
        perHa: false,
        perSquare: false,
        upfront: [{ resource: 'wood', amount: 23, missing: 23 }],
        blocked: 'Zatím neznámé',
        affordable: false,
        variants: {
          vypleteny: {
            laborManDays: 326,
            upfront: [{ resource: 'wood', amount: 19, missing: 19 }],
            blocked: 'Zatím neznámé',
            affordable: false,
          },
          srub: {
            laborManDays: 366,
            upfront: [{ resource: 'wood', amount: 33, missing: 33 }],
            blocked: 'Zatím neznámé',
            affordable: false,
          },
        },
      },
      // lukař – polozemnice s přístřeškem jako tesař (archery.md – Lukař)
      bowyer: {
        laborManDays: 286,
        perHa: false,
        perSquare: false,
        upfront: [{ resource: 'wood', amount: 23, missing: 23 }],
        blocked: null,
        affordable: false,
        variants: {
          vypleteny: {
            laborManDays: 326,
            upfront: [{ resource: 'wood', amount: 19, missing: 19 }],
            blocked: 'Zatím neznámé',
            affordable: false,
          },
          srub: {
            laborManDays: 366,
            upfront: [{ resource: 'wood', amount: 33, missing: 33 }],
            blocked: 'Zatím neznámé',
            affordable: false,
          },
        },
      },
      // ohrada s přístřeškem (oxen.md) – 40 čd a 6 stromů předem, osadníci ne
      pen: {
        laborManDays: 40,
        perHa: false,
        perSquare: false,
        upfront: [{ resource: 'wood', amount: 6, missing: 6 }],
        blocked: null,
        affordable: false,
        // ohrada koní (horses.md – Koně se stavbou ohrady): vyšší plot, koně z přebytku – bez něj
        // zablokovaná
        variants: {
          horse: {
            laborManDays: 50,
            upfront: [{ resource: 'wood', amount: 8, missing: 8 }],
            affordable: false,
            blocked: 'Na koně nestačí přebytek hřiven, zvířat ani obilí.',
            payment: [],
            extendAffordable: false,
          },
        },
      },
      // molo (boats.md – Molo jen u vsi) – 30 čd a 4 stromy předem; krajina testu nemá řeku kostry
      pier: {
        laborManDays: 30,
        perHa: false,
        perSquare: false,
        upfront: [{ resource: 'wood', amount: 4, missing: 4 }],
        blocked: PIER_ONLY_AT_RIVER,
        affordable: false,
      },
      // most (bridges.md) – metr dřevěného mostu, 8 čd a kláda; do roku novinky `woodenBridge` zašedlý
      bridge: {
        laborManDays: 8,
        perHa: false,
        perSquare: false,
        upfront: [{ resource: 'wood', amount: 1, missing: 1 }],
        blocked: 'Zatím neznámé',
        affordable: false,
      },
      // humno (production-chains.md – Humno) – jen mlat, 20 čd bez dřeva, osadníci ne
      'threshing-floor': {
        laborManDays: 20,
        perHa: false,
        perSquare: false,
        upfront: [],
        blocked: null,
        affordable: true,
      },
      // krajina testu nemá skalní výchoz – lom zašedlý (fortifications.md – Lom jako plocha u skal)
      quarry: {
        laborManDays: 20,
        perHa: false,
        perSquare: false,
        upfront: [],
        blocked: QUARRY_NO_ROCKS,
        affordable: false,
      },
    });
    // zakladatelé bydlí na staveništi – domácnost s obydlím přibude s dostavěním zemnice
    expect(view.households).toEqual([]);
    // 18 měsíců jídla a osivo na první osev – půl roční potřeby (START_SEED_YEARS)
    expect(view.storesMonths).toBeCloseTo(24, 0);
    const fieldId = view.fields[0]?.id;
    expect(view.constructions).toEqual([
      {
        id: expect.any(Number),
        kind: 'dwelling',
        label: 'Zemnice',
        progress: 0,
        dwellingType: 'zemnice',
        craft: null,
        dwellingId: null,
        relocates: null,
        fieldId: null,
        cemeteryId: null,
        orchardId: null,
        vineyardId: null,
        penId: null,
        cancellable: false,
        treesToFell: 7,
      },
      {
        id: expect.any(Number),
        kind: 'field',
        label: 'Pole 0,11 ha',
        progress: 0,
        dwellingType: null,
        craft: null,
        dwellingId: null,
        relocates: null,
        fieldId,
        cemeteryId: null,
        orchardId: null,
        vineyardId: null,
        penId: null,
        cancellable: true,
        treesToFell: 0,
      },
    ]);
    expect(view.woodLogs).toBe(0);
    expect(view.fields).toEqual([
      {
        id: fieldId,
        areaM2: 5 * 225,
        fertility: 50,
        stages: { founding: 5 },
        surfaces: { meadow: 5 },
        crops: {},
        turn: { winter: 0, spring: 0, resting: 0 },
        ashParts: 0,
        ashBonus: 0,
        overgrowingM2: 0,
        parts: expect.any(Array),
      },
    ]);
    // díly pro panel dílu (klik na pole): celý čtverec bez výměry, přirozená úrodnost = dnešní
    // chybí, zakládá se – průběh, zbývající práce; hospodářství první zemnice
    const parts = view.fields[0]!.parts;
    expect(parts).toHaveLength(5);
    expect(parts[0]).toEqual({
      id: expect.any(Number),
      fertility: 50,
      walkM: expect.any(Number),
      holding: 1,
      founding: { progress: 0, laborLeft: expect.any(Number), trees: 0 },
    });
    expect(parts[0]!.founding!.laborLeft).toBeGreaterThan(0);
    expect(view.hungry).toBe(false);
    expect(view.constructionsStalled).toBe(false);
  });

  it('plná domácnost se 4 dospělými je plná – obydlí jde stavět', () => {
    const s = settled();
    for (const [i, years] of [20, 19].entries()) {
      s.people.push({ id: 90 + i, bornDay: DAY - Math.ceil(years * 365.25), dwellingId: 1 });
    }
    s.people.forEach((p) => (p.bornDay = Math.min(p.bornDay, DAY - Math.ceil(16 * 365.25))));
    s.lastDay = DAY;
    s.woodLogs = 20.3;
    const view = buildVillageView(record(s), landscape, DAY);
    expect(view.build.polozemnice).toEqual({
      laborManDays: 220,
      perHa: false,
      perSquare: false,
      upfront: [{ resource: 'wood', amount: 18, missing: 0 }],
      blocked: null,
      affordable: true,
    });
    expect(view.fullHousehold).toBe(true);
    expect(view.woodLogs).toBe(20);
    expect(view.scene.woodLogs).toBe(20);
    // bez klád (a bez stromů v krajině) chybí dřevo
    s.woodLogs = 5;
    const short = buildVillageView(record(s), landscape, DAY).build.zemnice;
    expect(short.affordable).toBe(false);
    expect(short.upfront[0]).toEqual({ resource: 'wood', amount: 7, missing: 2 });
  });

  it('dvorec v nabídce jen ve vsi bez dvorce a bez jeho staveniště (manor.md – Ves bez dvorce)', () => {
    const s = settled();
    s.woodLogs = 60;
    expect(buildVillageView(record(s), landscape, DAY).build.manor).toBeUndefined();
    const without = { ...s, manorId: null };
    const option = buildVillageView(record(without), landscape, DAY).build.manor!;
    const cost = manorBuildCost('dvorec');
    expect(option.dwellingType).toBe('dvorec');
    expect(option.laborManDays).toBe(cost.laborManDays);
    expect(option.upfront).toEqual([{ resource: 'wood', amount: cost.upfront.wood, missing: 0 }]);
    expect(option.affordable).toBe(true);
    // od roubení srubový dvorec
    const day800 = dayIndexOf({ year: 800, month: 1, day: 1 });
    const late = buildVillageView(record({ ...without, lastDay: day800 }), landscape, day800);
    expect(late.build.manor?.dwellingType).toBe('dvorec-srub');
    // dvorec se už staví
    const building = {
      ...without,
      constructions: [
        ...without.constructions,
        {
          id: 900,
          kind: 'dwelling' as const,
          startedDay: DAY,
          cost: 100,
          done: 0,
          dwellingType: 'dvorec' as const,
          position: { x: 0, z: 0, rotation: 0 },
          dwellingId: null,
          fieldId: null,
        },
      ],
    };
    expect(buildVillageView(record(building), landscape, DAY).build.manor).toBeUndefined();
  });

  it('nadzemní dům je do roku 800 zašedlý „Od roku 800“, od 1. 1. 800 povolený (log-house.md)', () => {
    const s = settled();
    s.woodLogs = 40;
    const before = buildVillageView(record(s), landscape, DAY).build.srub;
    expect(before.blocked).toBe('Zatím neznámé');
    expect(before.affordable).toBe(false);
    expect(before.upfront).toEqual([{ resource: 'wood', amount: 28, missing: 0 }]);
    const day800 = dayIndexOf({ year: 800, month: 1, day: 1 });
    const late = { ...s, lastDay: day800 };
    const after = buildVillageView(record(late), landscape, day800).build.srub;
    expect(after.blocked).toBeNull();
    expect(after.affordable).toBe(true);
  });

  it('vypletený dům je do roku 750 zašedlý „Od roku 750“, od 1. 1. 750 povolený', () => {
    const s = settled();
    s.woodLogs = 40;
    const before = buildVillageView(record(s), landscape, DAY).build.vypleteny;
    expect(before.blocked).toBe('Zatím neznámé');
    expect(before.affordable).toBe(false);
    expect(before.upfront).toEqual([{ resource: 'wood', amount: 14, missing: 0 }]);
    const day750 = dayIndexOf({ year: 750, month: 1, day: 1 });
    const late = { ...s, lastDay: day750 };
    const view = buildVillageView(record(late), landscape, day750).build;
    expect(view.vypleteny.blocked).toBeNull();
    expect(view.vypleteny.affordable).toBe(true);
    expect(view.srub.blocked).toBe('Zatím neznámé');
  });

  it('řemeslné dílny mají varianty vypletená a roubená – cena domu s přístřeškem, rok (workshops.md)', () => {
    const s = settled();
    s.woodLogs = 40;
    const day700 = dayIndexOf({ year: 700, month: 1, day: 1 });
    const early = buildVillageView(record({ ...s, lastDay: day700 }), landscape, day700).build;
    expect(early.smith.laborManDays).toBe(286);
    expect(early.smith.variants?.vypleteny).toMatchObject({
      laborManDays: 326,
      upfront: [{ resource: 'wood', amount: 19, missing: 0 }],
      blocked: 'Zatím neznámé',
      affordable: false,
    });
    expect(early.burner.variants?.srub).toMatchObject({
      laborManDays: 300,
      blocked: 'Zatím neznámé',
    });
    const day760 = dayIndexOf({ year: 760, month: 1, day: 1 });
    const mid = buildVillageView(record({ ...s, lastDay: day760 }), landscape, day760).build;
    expect(mid.smith.variants?.vypleteny?.blocked).toBeNull();
    expect(mid.smith.variants?.vypleteny?.affordable).toBe(true);
    expect(mid.smith.variants?.srub?.blocked).toBe('Zatím neznámé');
    expect(mid.smith.variants?.srub?.upfront).toEqual([
      { resource: 'wood', amount: 33, missing: 0 },
    ]);
  });

  it('s dostavěnou zemnicí: domácnost s věky obyvatel', () => {
    const view = buildVillageView(record(settled()), landscape, DAY);
    expect(view.households).toEqual([
      {
        dwellingId: 1,
        type: 'zemnice',
        craft: null,
        occupants: 4,
        // zakladatelé: manželé 25 let, chlapec 13 a dívka 12 (kinship.md)
        family: { men: 1, women: 1, boys: 1, girls: 1, elderMen: 0, elderWomen: 0, couples: 1 },
        capacity: 6,
        full: false,
        overcrowded: false,
        condition: 1,
        ages: [25, 25, 13, 12],
        residents: expect.any(Array),
        ageYears: 0,
        relocationBlock: null,
      },
    ]);
    // obyvatelé s portrétem a rolí, od nejstaršího
    const residents = view.households[0]!.residents;
    expect(residents.map((r) => r.age)).toEqual([25, 25, 13, 12]);
    expect(residents.every((r) => r.role.length > 0)).toBe(true);
  });

  it('scéna: zemnice zakladatelů je do dostavění staveniště', () => {
    const s = state();
    const site = s.constructions[0]!;
    // bez vrstvy překážek kácí zemnice 7 stromů bez polohy (14 čd), pak staví (46 čd) – scéna
    // ukazuje jen stavbu
    expect(site.cost).toBe(60);
    site.done = 14 + 11.5;
    const { scene } = buildVillageView(record(s), landscape, DAY);
    expect(scene.dwellings).toEqual([
      {
        id: site.id,
        type: 'zemnice',
        position: { x: -50, z: -50, rotation: 0.5 },
        built: false,
        progress: 0.25,
        // od zahájení stavby se vyšlapávají pěšiny (paths.md)
        since: site.startedDay,
      },
    ]);
  });

  it('hlad a stojící stavby přejdou ze souhrnu vsi', () => {
    const s = state();
    s.hungry = true;
    s.commonLaborHistory = [0, 0, 0];
    const view = buildVillageView(record(s), landscape, DAY);
    expect(view.hungry).toBe(true);
    expect(view.constructionsStalled).toBe(true);
  });

  it('scéna: přestavba polozemnice na novém pozemku je staveniště tam, starý dům stojí dál', () => {
    const s = settled();
    const home = s.dwellings[0]!;
    home.type = 'polozemnice';
    s.constructions.push({
      id: 98,
      kind: 'rebuild',
      startedDay: DAY,
      cost: 220,
      done: 10,
      dwellingType: 'polozemnice',
      position: { x: 7.5, z: 7.5, rotation: Math.PI },
      plot: { cell: { x: 8, y: 8 }, variant: 'center' },
      dwellingId: home.id,
      fieldId: null,
    });
    const { scene } = buildVillageView(record(s), landscape, DAY);
    expect(scene.dwellings.find((d) => d.id === home.id)?.built).toBe(true);
    const site = scene.dwellings.find((d) => d.id === 98)!;
    expect(site.built).toBe(false);
    expect(site.plot?.cell).toEqual({ x: 8, y: 8 });
    expect(site.position).toEqual({ x: 7.5, z: 7.5, rotation: Math.PI });
    // přestavba na místě staveniště nemá
    s.constructions = s.constructions.filter((c) => c.id !== 98);
    s.constructions.push({
      id: 97,
      kind: 'rebuild',
      startedDay: DAY,
      cost: 220,
      done: 10,
      dwellingType: 'polozemnice',
      position: null,
      dwellingId: home.id,
      fieldId: null,
    });
    const inPlace = buildVillageView(record(s), landscape, DAY).scene;
    expect(inPlace.dwellings.some((d) => d.id === 97)).toBe(false);
  });

  it('scéna: obydlí bez obyvatel není obývané', () => {
    const s = settled();
    s.people = [];
    const { scene } = buildVillageView(record(s), landscape, DAY);
    expect(scene.dwellings[0]?.inhabited).toBe(false);
  });

  it('scéna: stav chátrajícího obydlí a zbytky jam po zaniklých obydlích (jak zarostly)', () => {
    const s = settled();
    s.dwellings[0]!.condition = 0.4321;
    const plot = { cell: { x: 9, y: 9 }, variant: 'center' as const };
    s.ruins = [
      { id: 7, type: 'polozemnice', position: { x: 10, z: 20, rotation: 0 }, plot, day: DAY - 365 },
    ];
    const { scene } = buildVillageView(record(s), landscape, DAY);
    expect(scene.dwellings[0]?.condition).toBe(0.432);
    const center = tileCenterWorld(landscape, 9, 9);
    expect(scene.ruins).toEqual([
      {
        id: 7,
        type: 'polozemnice',
        position: { x: 10, z: 20, rotation: 0 },
        since: DAY - 365,
        overgrowth: 0.1,
        plot: { cell: { x: 9, y: 9 }, x: center.x, z: center.z, size: 15, variant: 'center' },
      },
    ]);
    // celé obydlí stav neposílá, ves bez zbytků jam je nemá
    const plain = buildVillageView(record(settled()), landscape, DAY).scene;
    expect(plain.dwellings[0]).not.toHaveProperty('condition');
    expect(plain).not.toHaveProperty('ruins');
  });

  it('scéna: obydlí, díly pole ve středech políček a rozestavěné obydlí', () => {
    const s = settled();
    // stavba obydlí rovnou do stavu – pravidla odemčení tu netestujeme
    s.constructions.push({
      id: 99,
      kind: 'dwelling',
      startedDay: DAY,
      cost: 220,
      done: 55,
      dwellingType: 'polozemnice',
      position: { x: 30, z: 40, rotation: 0 },
      dwellingId: null,
      fieldId: null,
    });
    const { scene, constructions } = buildVillageView(record(s), landscape, DAY);
    expect(scene.dwellings).toEqual([
      {
        id: 1,
        type: 'zemnice',
        position: { x: -50, z: -50, rotation: 0.5 },
        built: true,
        progress: 1,
        inhabited: true,
        since: s.dwellings[0]!.builtDay,
      },
      {
        id: 99,
        type: 'polozemnice',
        position: { x: 30, z: 40, rotation: 0 },
        built: false,
        progress: 0.25,
        since: DAY,
      },
    ]);
    expect(constructions.find((c) => c.id === 99)).toEqual({
      id: 99,
      kind: 'dwelling',
      label: 'Polozemnice',
      progress: 0.25,
      dwellingType: 'polozemnice',
      craft: null,
      dwellingId: null,
      relocates: null,
      fieldId: null,
      cemeteryId: null,
      orchardId: null,
      vineyardId: null,
      penId: null,
      cancellable: true,
      treesToFell: 0,
    });
    expect(scene.fields).toHaveLength(1);
    const ids = s.parts.map((p) => p.id);
    expect(scene.fields[0]?.parts).toEqual([
      // zakládané díly: rozrytý drn, s 0 jen vytyčené (kolíky)
      ...[0, 1, 2, 3, 4].map((i) => ({
        id: ids[i],
        cell: { x: 8 + i, y: 8 },
        x: 7.5 + 15 * i,
        z: 7.5,
        size: 15,
        stage: 'founding',
        look: 'bare',
        work: 0,
      })),
    ]);
  });

  it('osetá pole po čtvercích: vzhled, rozpracovaný díl a rozdělení práce na dílech čela', () => {
    // ves s 5 díly dopočtená do podzimního kopání ozimu (2. 9. 504 – plán s ozimem). Ves si na jarní
    // len odloží díly do své potřeby (fields.md – Len: 2 z 5 dílů), ozim tak dostanou jen 3 díly
    // a jejich kopání je hotové už 3. 9. – rozpracovaný díl je proto vidět dřív (2. 9.)
    const day = dayIndexOf({ year: 504, month: 9, day: 2 });
    const s = advanceVillage(settled(), day, null);
    const scene = buildVillageView(record(s), landscape, day).scene;
    const parts = scene.fields[0]!.parts;
    const sown = parts.filter((p) => p.stage === 'sown');
    expect(sown.length).toBeGreaterThan(0);
    // díly přibývají den po dni – čerstvě založený díl ještě holá zem
    for (const p of sown) expect(['stubble', 'bare', 'plowed', 'sown']).toContain(p.look);
    // jeden rozpracovaný díl na úlohu – kopání: hotová část zoraná, zbytek loňské strniště nebo
    // holá zem (čerstvě založený díl na řadě s prvním osevem)
    const working = parts.filter((p) => p.work !== undefined && p.look === 'plowed');
    expect(working).toHaveLength(1);
    expect(working[0]!.look).toBe('plowed');
    expect(['stubble', 'bare']).toContain(working[0]!.before);
    expect(working[0]!.work).toBeGreaterThan(0);
    expect(working[0]!.work).toBeLessThan(1);
    const dig = scene.labor?.shares.find((x) => x.activity === 'dig');
    expect(dig?.target).toEqual({ kind: 'field', id: scene.fields[0]!.id });
    expect(dig?.parts?.length).toBeGreaterThan(0);
    for (const id of dig?.parts ?? []) expect(parts.map((p) => p.id)).toContain(id);
    expect(dig?.parts?.at(-1)).toBe(working[0]!.id);
  });

  it('staveniště ve scéně ukazuje stavbu bez kácení, panel celý průběh a stromy ke skácení', () => {
    const s = settled();
    const fell = [3, 3, 3, 3].map((cost, i) => ({ id: 500 + i, cost }));
    s.constructions.push({
      id: 99,
      kind: 'dwelling',
      startedDay: DAY,
      cost: 100 + 12,
      done: 6 + 25,
      dwellingType: 'polozemnice',
      position: { x: 30, z: 40, rotation: 0 },
      dwellingId: null,
      fieldId: null,
      wood: { trees: 18, fromPile: 14, fell, felled: 2 },
    });
    const { scene, constructions } = buildVillageView(record(s), landscape, DAY);
    expect(scene.dwellings.find((d) => d.id === 99)?.progress).toBeCloseTo(0.19, 9);
    const c = constructions.find((x) => x.id === 99)!;
    expect(c.progress).toBeCloseTo(31 / 112, 9);
    expect(c.treesToFell).toBe(2);
  });

  it('ves se spřežením: pole letos orané rádlem má kulaté rohy, louka se zakládá bez motyky', () => {
    const s = settled();
    expect(buildVillageView(record(s), landscape, DAY).scene.fields[0]!.ard).toBeUndefined();
    s.pens = [
      {
        id: 900,
        cell: { x: 2, y: 2 },
        x: -82,
        z: -82,
        builtDay: DAY - 900,
        team: { readyDay: DAY - 100 },
        training: null,
      },
    ];
    s.season = {
      startDay: DAY - 200,
      ard: true,
      crops: [{ crop: 'spring', ...createCropWork([], DAY - 200, 0, true) }],
    };
    const { scene } = buildVillageView(record(s), landscape, DAY);
    expect(scene.fields.every((f) => f.ard === true)).toBe(true);
    expect(scene.ploughTeam).toBe(true);
    // cena louky u kurzoru jako na serveru – jen překážky (drn rozorá první orba)
    const cells = [
      { x: 8, y: 10 },
      { x: 9, y: 10 },
      { x: 10, y: 10 },
      { x: 11, y: 10 },
      { x: 12, y: 10 },
    ];
    const positions = villageDwellingPositions(placementVillageOf(s, DAY));
    const browser = fieldPartsFromCells(
      landscape,
      placementVillageFromScene(scene),
      cells,
      positions,
    );
    const server = fieldPartsFromCells(landscape, placementVillageOf(s, DAY), cells, positions);
    expect(browser.foundingCost).toBe(0);
    expect(server.foundingCost).toBe(0);
  });

  it('pokřtěný rod: prohlížeč i server pustí stavby hráče přes posvátná místa stejně', () => {
    const layer = obstaclesOf(landscape);
    // plný hřbitov – pokřtěný rod ho smí zaorat, kontrola umístění ho pak nezná
    const full = {
      id: 900,
      squares: [{ cell: { x: 2, y: 2 }, x: -82.5, z: -82.5, waterDistanceM: 500 }],
      squareSizeM: 15,
      graves: 56,
      builtDay: DAY - 3000,
    };
    const pagan: VillageState = { ...state(), cemeteries: [full] };
    const baptized: VillageState = { ...pagan, faith: { rodBaptizedDay: DAY - 10 } };
    for (const s of [pagan, baptized]) {
      const { scene } = buildVillageView(record(s), landscape, DAY);
      const browser = placementVillageFromScene(scene);
      const server = playerPlacementVillage(s, DAY);
      expect(browser.sacredFree).toBe(server.sacredFree);
      expect(sacredSitesFor(browser, layer)).toBe(sacredSitesFor(server, layer));
      expect(browser.cemeteries?.length).toBe(server.cemeteries?.length);
    }
    expect(playerPlacementVillage(pagan, DAY).cemeteries).toHaveLength(1);
    expect(playerPlacementVillage(baptized, DAY).cemeteries).toEqual([]);
    expect(playerPlacementVillage(baptized, DAY).sacredFree).toBe(true);
    expect(sacredSitesFor(playerPlacementVillage(baptized, DAY), layer).protectedTrees.size).toBe(
      0,
    );
    // správce a vesničané – ves bez `sacredFree`
    expect(placementVillageOf(baptized, DAY).sacredFree).toBeUndefined();
  });

  it('po křtu rodu má hřbitov křesťanskou ikonu a bez kostela je zašedlý; prohlížeč zná pravidlo', () => {
    const pagan = state();
    const baptized: VillageState = { ...pagan, faith: { rodBaptizedDay: DAY - 10 } };
    const before = buildVillageView(record(pagan), landscape, DAY);
    expect(before.build.cemetery.look).toBeUndefined();
    expect(before.build.cemetery.blocked).toBeNull();
    const after = buildVillageView(record(baptized), landscape, DAY);
    expect(after.build.cemetery.look).toEqual({ icon: 'hrbitov-kriz', name: 'Hřbitov' });
    expect(after.build.cemetery.blocked).toBe('Hřbitov jen u kostela.');
    expect(after.build.cemetery.affordable).toBe(false);
    expect(placementVillageFromScene(after.scene).churchyardOnly).toBe(true);
    expect(placementVillageFromScene(before.scene).churchyardOnly).toBeUndefined();
  });

  it('kronika: vykácené posvátné místo a zaoraný hřbitov', () => {
    expect(chronicleText({ day: DAY, kind: 'sacred-felled', site: 'oak' }, 'X')).toBe(
      'Vykáceli posvátný dub.',
    );
    expect(chronicleText({ day: DAY, kind: 'sacred-felled', site: 'grove' }, 'X')).toBe(
      'Vykáceli posvátný háj.',
    );
    expect(chronicleText({ day: DAY, kind: 'cemetery-ploughed' }, 'X')).toBe(
      'Zaorali starý hřbitov.',
    );
  });

  it('huť v pohledu: u vojvody tlačítko s důvodem, na cestě dny, mistr s oborem a okruhem', () => {
    const s = advanceVillage(
      foundVillage({
        seed: 5,
        day: DAY - 1,
        dwellingPosition: { x: -50, z: -50, rotation: 0.5 },
        firstField: { parts },
        lord: {},
      }),
      DAY,
      null,
    );
    const lordId = currentLord(s)!.id;
    const persons = (state: typeof s): ScenePerson[] =>
      buildVillageView(record(state), landscape, DAY).scene.labor?.persons ?? [];
    // pohanský rod: tlačítko je, ale s důvodem
    const pagan = persons(s).filter((p) => p.lodge);
    expect(pagan.map((p) => p.id)).toEqual([lordId]);
    expect(pagan[0]!.lodge).toMatchObject({ invite: 'not-baptized', missing: [] });
    // huť na cestě: okruh, dny do příchodu nejbližšího mistra, obory se neposílají znovu
    const arriving = {
      ...s,
      faith: { ...s.faith, rodBaptizedDay: 1 },
      lodge: {
        circle: 'carolingian' as const,
        invitedDay: DAY,
        arriving: [{ role: 'builder' as const, day: DAY + 7 }],
      },
    };
    const lodge = persons(arriving).find((p) => p.id === lordId)!.lodge!;
    expect(lodge).toMatchObject({ invite: 'already', circle: 'carolingian', daysToArrival: 7 });
    expect(lodge.missing).toEqual(['limeBurner', 'stonemason', 'mason', 'plasterer']);
    // mistr ve vsi: obor a okruh u jeho postavy, žádné tlačítko
    const settled = {
      ...arriving,
      lodge: { circle: 'adriatic' as const, invitedDay: DAY },
      people: arriving.people.map((p) => (p.id === lordId ? p : { ...p, mason: 'mason' as const })),
    };
    const master = persons(settled).find((p) => p.mason === 'mason');
    expect(master).toMatchObject({ mason: 'mason', lodgeCircle: 'adriatic' });
    expect(master?.lodge).toBeUndefined();
  });

  it('křest v pohledu: tlačítko u vojvody, kříž u křesťana, štěstí a Zbourat hřbitova', () => {
    // den simulace – lidé ve scéně jsou z hlášení práce dne
    const s = advanceVillage(
      foundVillage({
        seed: 5,
        day: DAY - 1,
        dwellingPosition: { x: -50, z: -50, rotation: 0.5 },
        firstField: { parts },
        lord: {},
      }),
      DAY,
      null,
    );
    const lordId = currentLord(s)!.id;
    const persons = (view: ReturnType<typeof buildVillageView>): ScenePerson[] =>
      view.scene.labor?.persons ?? [];
    // tlačítko jen u vojvody a jen s `baptizable` (rod zná, není pokřtěný, vojvoda tady)
    const open = buildVillageView(record(s), landscape, DAY, { baptizable: true });
    expect(
      persons(open)
        .filter((p) => p.baptizable)
        .map((p) => p.id),
    ).toEqual([lordId]);
    const closed = buildVillageView(record(s), landscape, DAY);
    expect(persons(closed).some((p) => p.baptizable)).toBe(false);
    // pohanská ves: bez kříže, štěstí bez řádků víry, hřbitov bez Zbourat
    expect(persons(closed).some((p) => p.christian)).toBe(false);
    expect(closed.happiness.christianShare).toBeUndefined();
    expect(closed.happiness.desecration).toBeUndefined();
    const full = {
      id: 900,
      squares: [{ cell: { x: 2, y: 2 }, x: -82.5, z: -82.5, waterDistanceM: 500 }],
      squareSizeM: 15,
      graves: 56,
      builtDay: DAY - 3000,
    };
    const pagan: VillageState = { ...s, cemeteries: [full] };
    expect(buildVillageView(record(pagan), landscape, DAY).cemeteries[0]?.use).toBeUndefined();
    // pokřtěný rod: vojvoda křesťan, nespokojenost pohanů z vykáceného háje, plný hřbitov k zaorání
    const baptized: VillageState = {
      ...pagan,
      people: pagan.people.map((p) => (p.id === lordId ? { ...p, faith: 'christian' } : p)),
      faith: { rodBaptizedDay: DAY - 10, desecrated: { oaksOrGroves: 1, cemeteries: 0 } },
    };
    const view = buildVillageView(record(baptized), landscape, DAY);
    expect(
      persons(view)
        .filter((p) => p.christian)
        .map((p) => p.id),
    ).toEqual([lordId]);
    expect(view.happiness.christianShare).toBeCloseTo(1 / baptized.people.length, 6);
    expect(view.happiness.desecration).toBeGreaterThan(0);
    expect(view.cemeteries[0]?.use).toMatchObject({
      structure: 'cemetery',
      id: 900,
      state: 'in-use',
      block: null,
    });
    // hřbitov s volným místem a nedávným pohřbem ještě slouží
    const serving: VillageState = {
      ...baptized,
      cemeteries: [{ ...full, graves: 10, builtDay: DAY - 300 }],
    };
    expect(buildVillageView(record(serving), landscape, DAY).cemeteries[0]?.use?.block).toBe(
      'Hřbitov ještě slouží.',
    );
  });

  it('ze scény jde složit data pro kontrolu umístění v prohlížeči', () => {
    const { scene } = buildVillageView(record(), landscape, DAY);
    const village = placementVillageFromScene(scene);
    const onHouse = checkDwellingPlacement(landscape, village, 'zemnice', {
      x: -48,
      z: -50,
      rotation: 0,
    });
    expect(onHouse.ok).toBe(false);
    // na pole obydlí smí – pole se zmenší (population.md – Obydlí na poli a v sadu)
    const inField = checkDwellingPlacement(landscape, village, 'zemnice', {
      x: 30,
      z: 7,
      rotation: 0,
    });
    expect(inField).toMatchObject({ ok: true, warning: 'Pole se zmenší' });
    expect(inField.takenLand.length).toBeGreaterThan(0);
  });

  it('scéna nese odstraněné a pokácené překážky – i do kontroly umístění v prohlížeči', () => {
    const s = state();
    s.clearedObstacles = [{ id: 7, day: DAY }];
    s.felledTrees = [
      { id: 9, day: DAY },
      { id: 11, day: DAY - 12_000 },
    ];
    const { scene } = buildVillageView(record(s), landscape, DAY);
    // strom 11 je pokácený přes 30 let – roste z náletu
    expect(scene.obstacles).toEqual({ removed: [7], stumps: [9], saplings: [11] });
    expect(placementVillageFromScene(scene).obstacleChanges).toEqual(scene.obstacles);
  });

  it('pole přes les: náhled v prohlížeči ze scény spočítá totéž co server', () => {
    const real = generateLandscape(5);
    const layer = obstaclesOf(real);
    const site = tileCenterWorld(real, real.villageSite.x, real.villageSite.y);
    const founded = foundVillage({
      seed: 3,
      day: DAY,
      dwellingPosition: { x: site.x, z: site.z, rotation: 0 },
      obstacles: layer,
    });
    // zakladatelé kácejí na zemnici – den, kdy jsou pařezy i stromy ještě vyhrazené
    let s = founded;
    while (!(s.felledTrees?.length && reservedTrees(s).size > 0) && s.lastDay < DAY + 60) {
      s = advanceVillage(s, s.lastDay + 1, layer);
    }
    expect(reservedTrees(s).size).toBeGreaterThan(0);
    expect(s.felledTrees?.length).toBeGreaterThan(0);
    // čtverce od místa vsi k nejbližšímu lesu a kus do lesa
    const { x: sx, y: sy } = real.villageSite;
    let best: { x: number; y: number } | null = null;
    for (let y = 0; y < real.size; y++) {
      for (let x = 0; x < real.size; x++) {
        if (surfaceAt(real, x, y) !== 'forest') continue;
        if (!best || Math.hypot(x - sx, y - sy) < Math.hypot(best.x - sx, best.y - sy)) {
          best = { x, y };
        }
      }
    }
    // a čtverce kolem stromu vyhrazeného zemnicí (klády za něj nedá ani náhled v prohlížeči)
    const reservedId = [...reservedTrees(s)][0]!;
    const index = layer.id.indexOf(reservedId);
    const half = (real.size * real.cellSizeM) / 2;
    const reservedTile = {
      x: Math.floor((layer.x[index]! + half) / real.cellSizeM),
      y: Math.floor((layer.z[index]! + half) / real.cellSizeM),
    };
    const around = (c: { x: number; y: number }): { x: number; y: number }[] =>
      [-2, -1, 0, 1, 2].flatMap((dy) =>
        [-2, -1, 0, 1, 2].map((dx) => ({ x: c.x + dx, y: c.y + dy })),
      );
    const cells = [...around(best!), ...around(reservedTile)];
    const view = buildVillageView(record(s), real, s.lastDay);
    const client = fieldPartsFromCells(
      real,
      placementVillageFromScene(view.scene),
      cells,
      view.scene.dwellings.map((d) => d.position),
      layer,
    );
    const server = fieldPartsFromCells(
      real,
      placementVillageOf(s, s.lastDay),
      cells,
      villageDwellingPositions(s),
      layer,
    );
    expect(client.surfaceCounts.forest).toBeGreaterThan(0);
    expect(client.parts.flatMap((p) => p.obstacleIds ?? [])).toContain(reservedId);
    expect(client).toEqual(server);
  });

  it('kronika: nejnovější první, s datem „12. dubna 503“, nejvýš CHRONICLE_LENGTH událostí', () => {
    const s = state();
    const view = buildVillageView(record(s), landscape, DAY);
    expect(view.chronicle).toEqual([
      {
        day: DAY,
        kind: 'village-founded',
        dateLabel: '12. dubna 503',
        text: 'Osadníci založili ves Libice.',
      },
    ]);
    s.chronicle.push(
      ...Array.from({ length: 20 }, (_, i) => ({ day: DAY + i + 1, kind: 'birth' as const })),
    );
    const long = buildVillageView(record(s), landscape, DAY + 20);
    expect(long.chronicle).toHaveLength(CHRONICLE_LENGTH);
    expect(long.chronicle[0]?.day).toBe(DAY + 20);
    expect(long.chronicle[0]?.dateLabel).toBe('2. května 503');
  });

  it('den poslední svatby mezi domy (upozornění „Svatba“), bez svatby null', () => {
    const s = state();
    expect(buildVillageView(record(s), landscape, DAY).lastMarriageDay).toBeNull();
    s.chronicle.push(
      { day: DAY + 1, kind: 'marriage', fromDwellingId: 2, toDwellingId: 1 },
      { day: DAY + 3, kind: 'marriage', fromDwellingId: 3, toDwellingId: 1 },
      { day: DAY + 4, kind: 'birth' },
    );
    expect(buildVillageView(record(s), landscape, DAY + 4).lastMarriageDay).toBe(DAY + 3);
  });

  it('kování v kronice nese, kdo koně okul (vlastní, nebo cizí kovář)', () => {
    const s = state();
    s.chronicle.push(
      { day: DAY + 1, kind: 'horses-shod', horses: 1, own: false },
      { day: DAY + 2, kind: 'horses-shod', horses: 2, own: true },
    );
    const view = buildVillageView(record(s), landscape, DAY + 2);
    const shod = view.chronicle.filter((e) => e.kind === 'horses-shod');
    expect(shod.map((e) => [e.own, e.horses])).toEqual([
      [true, 2],
      [false, 1],
    ]);
  });
});

describe('hřbitov v pohledu na ves', () => {
  const withCemetery = (): VillageState =>
    foundCemetery(state(), DAY - 1, {
      squares: [
        { cell: { x: 0, y: 0 }, x: -112.5, z: -112.5, waterDistanceM: 500, obstacleCost: 0 },
        { cell: { x: 1, y: 0 }, x: -97.5, z: -112.5, waterDistanceM: 500, obstacleCost: 0 },
      ],
      squareSizeM: 15,
    });

  it('zakládaný hřbitov: stavba, místo, scéna a cena za čtverec', () => {
    const view = buildVillageView(record(withCemetery()), landscape, DAY);
    const cemeteryId = view.cemeteries[0]?.id;
    expect(view.build.cemetery).toMatchObject({ laborManDays: 10, perSquare: true });
    expect(view.constructions.at(-1)).toMatchObject({
      kind: 'cemetery',
      label: 'Hřbitov (2 čtverce)',
      cemeteryId,
    });
    expect(view.cemeteries).toEqual([
      {
        id: cemeteryId,
        squares: 2,
        built: false,
        progress: 0,
        capacity: 112,
        graves: 0,
        usedPlaces: 0,
        freePlaces: 112,
        yearsLeft: null,
        fenceCondition: 1,
        abandoned: false,
        repair: null,
      },
    ]);
    expect(view.scene.cemeteries).toEqual([
      {
        id: cemeteryId,
        squares: [
          { cell: { x: 0, y: 0 }, x: -112.5, z: -112.5, size: 15 },
          { cell: { x: 1, y: 0 }, x: -97.5, z: -112.5, size: 15 },
        ],
        built: false,
        progress: 0,
        graves: 0,
      },
    ]);
    expect(placementVillageFromScene(view.scene).cemeteries).toEqual([
      { squares: [{ cell: { x: 0, y: 0 } }, { cell: { x: 1, y: 0 } }] },
    ]);
  });

  it('hotový hřbitov s hroby: obsazené hroby a zbývající místo', () => {
    const s = withCemetery();
    s.constructions = s.constructions.filter((c) => c.kind !== 'cemetery');
    s.cemeteries![0]!.builtDay = DAY - 1;
    s.cemeteries![0]!.graves = 100;
    const view = buildVillageView(record(s), landscape, DAY);
    expect(view.cemeteries[0]).toMatchObject({
      built: true,
      progress: 1,
      graves: 100,
      usedPlaces: 100,
      freePlaces: 12,
    });
    expect(view.cemeteries[0]).not.toHaveProperty('spaceLabel');
    expect(view.scene.cemeteries?.[0]).toMatchObject({ built: true, graves: 100 });
  });

  it('mohyly podle významu: místa v panelu, staré hroby a mohyly ve scéně (cemetery.md)', () => {
    const s = withCemetery();
    s.constructions = s.constructions.filter((c) => c.kind !== 'cemetery');
    const c = s.cemeteries![0]!;
    c.builtDay = DAY - 1;
    c.graves = 12;
    c.mounds = [
      { cell: { x: 0, y: 0 }, column: 2, row: 1, size: 'great', rank: 'manor', day: DAY - 800 },
      { cell: { x: 1, y: 0 }, column: 6, row: 7, size: 'small', rank: 'child', day: DAY - 10 },
    ];
    const view = buildVillageView(record(s), landscape, DAY);
    expect(view.cemeteries[0]).toMatchObject({ graves: 12, usedPlaces: 15, freePlaces: 97 });
    expect(view.scene.cemeteries?.[0]).toMatchObject({
      graves: 10,
      mounds: [
        { cell: { x: 0, y: 0 }, column: 2, row: 1, size: 'great' },
        { cell: { x: 1, y: 0 }, column: 6, row: 7, size: 'small', fresh: true },
      ],
    });
    expect(view.scene.cemeteries?.[0]?.mounds?.[0]).not.toHaveProperty('fresh');
    // pohřby posledních dnů jdou do scény – průvod a hranice (cemetery.md – Pohřeb ve scéně)
    expect(view.scene).not.toHaveProperty('funerals');
    c.mounds.push({
      cell: { x: 0, y: 0 },
      column: 0,
      row: 5,
      size: 'normal',
      rank: 'adult',
      day: DAY,
      from: s.people[0]!.dwellingId,
    });
    const after = buildVillageView(record(s), landscape, DAY);
    expect(after.scene.funerals).toEqual([
      expect.objectContaining({ cemeteryId: c.id, column: 0, row: 5, day: DAY }),
    ]);
    expect(after.scene.funerals![0]!.mourners.length).toBeGreaterThan(0);
  });
});

describe('chronicleText', () => {
  const events: ChronicleEvent[] = [
    { day: DAY, kind: 'village-founded' },
    { day: DAY, kind: 'birth' },
    { day: DAY, kind: 'death', group: 'child' },
    { day: DAY, kind: 'death', group: 'adult' },
    { day: DAY, kind: 'death', group: 'elder' },
    { day: DAY, kind: 'death', group: 'child', cause: 'hunger' },
    { day: DAY, kind: 'death', group: 'adult', cause: 'hunger' },
    { day: DAY, kind: 'death', group: 'elder', cause: 'hunger' },
    { day: DAY, kind: 'village-extinct' },
    { day: DAY, kind: 'household-founded', dwellingId: 2 },
    { day: DAY, kind: 'household-merged', fromDwellingId: 2, toDwellingId: 1 },
    { day: DAY, kind: 'marriage', fromDwellingId: 2, toDwellingId: 1 },
    { day: DAY, kind: 'marriage', fromDwellingId: 2, toDwellingId: 2, widow: true },
    { day: DAY, kind: 'marriage', fromDwellingId: 1, toDwellingId: 2, groomMoved: true },
    {
      day: DAY,
      kind: 'marriage',
      fromDwellingId: 1,
      toDwellingId: 2,
      groomMoved: true,
      widow: true,
    },
    { day: DAY, kind: 'bride-from-outside', dwellingId: 1 },
    { day: DAY, kind: 'groom-from-outside', dwellingId: 1 },
    { day: DAY, kind: 'groom-from-outside', dwellingId: 1, widow: true },
    { day: DAY, kind: 'married-away', dwellingId: 1 },
    {
      day: DAY,
      kind: 'construction-finished',
      constructionKind: 'field',
      dwellingId: null,
      fieldId: 3,
    },
    { day: DAY, kind: 'rebuild-decided', dwellingId: 1, type: 'polozemnice' },
    { day: DAY, kind: 'harvest', kg: 1250 },
    { day: DAY, kind: 'hunger-began' },
    { day: DAY, kind: 'hunger-ended' },
    { day: DAY, kind: 'part-became-forest', partId: 4 },
    { day: DAY, kind: 'part-became-forest', partId: 4, fieldId: 2, parts: 3, gone: false },
    { day: DAY, kind: 'part-became-forest', partId: 4, fieldId: 2, parts: 1, gone: true },
    { day: DAY, kind: 'cemetery-full', cemeteryId: 5, othersFree: true },
    { day: DAY, kind: 'cemetery-full', cemeteryId: 5, othersFree: false },
    { day: DAY, kind: 'cemetery-full', cemeteryId: 5, othersFree: false, othersBuilding: true },
    {
      day: DAY,
      kind: 'construction-finished',
      constructionKind: 'cemetery',
      dwellingId: null,
      fieldId: null,
    },
    {
      day: DAY,
      kind: 'construction-finished',
      constructionKind: 'idol',
      dwellingId: null,
      fieldId: null,
    },
    {
      day: DAY,
      kind: 'construction-finished',
      constructionKind: 'shrine',
      dwellingId: null,
      fieldId: null,
    },
    { day: DAY, kind: 'sacred-spared', site: 'oak', id: 7 },
    { day: DAY, kind: 'sacred-spared', site: 'grove', id: 8 },
    { day: DAY, kind: 'road-formed', roadId: 3 },
    { day: DAY, kind: 'road-overgrown', roadId: 3 },
  ];

  it('každá událost má český text', () => {
    for (const event of events) expect(chronicleText(event, 'Libice')).toMatch(/\S.*\.$/);
  });

  it('svatba: kdo se stěhoval a vdova (kinship.md – Sňatky)', () => {
    const texts = events
      .filter((e) => e.kind === 'marriage' || e.kind === 'groom-from-outside')
      .map((e) => chronicleText(e, 'Libice'));
    expect(texts).toEqual([
      'Svatba – nevěsta se přestěhovala k ženichovi.',
      'Svatba – vdova se znovu vdala.',
      'Svatba – ženich se přiženil k nevěstě.',
      'Svatba – k vdově se přiženil muž ze vsi.',
      'K ženě se přiženil muž ze sousední vsi.',
      'K vdově se přiženil muž ze sousední vsi.',
    ]);
  });

  it('sklizeň s tisíci a přestavba ve 4. pádě', () => {
    expect(chronicleText({ day: DAY, kind: 'harvest', kg: 1250 }, 'X')).toBe(
      'Sklizeň: 1 250 kg obilí.',
    );
    expect(chronicleText({ day: DAY, kind: 'harvest', kg: 900, crop: 'winter' }, 'X')).toBe(
      'Sklizeň ozimu: 900 kg obilí.',
    );
    expect(chronicleText({ day: DAY, kind: 'harvest', kg: 90, crop: 'spring' }, 'X')).toBe(
      'Sklizeň jaře: 90 kg obilí.',
    );
    expect(
      chronicleText({ day: DAY, kind: 'rebuild-decided', dwellingId: 1, type: 'polozemnice' }, 'X'),
    ).toBe('Obyvatelé se rozhodli přestavět dožilé obydlí na polozemnici.');
  });
});

describe('kronika – kůže, kožešiny, med a vosk v obchodě (hides-honey.md – Obchod)', () => {
  it('výprava s kůžemi a kožešinami v kusech, medem a voskem v kg', () => {
    expect(
      chronicleText(
        {
          day: DAY,
          kind: 'trade-departed',
          direction: 'S',
          give: { hides: 3, furs: 12 },
        },
        'X',
      ),
    ).toBe('Nosiči vyrazili po stezce na jih – nesou 3 kůže, 12 kožešin.');
    expect(
      chronicleText(
        {
          day: DAY,
          kind: 'trade-returned',
          direction: 'N',
          get: { honey: 40, wax: 4 },
        },
        'X',
      ),
    ).toBe('Nosiči se vrátili ze severu – přinesli 40 kg medu, 4 kg vosku.');
  });
});

describe('kronika – výměna lidí (trade.md – Výměna lidí)', () => {
  it('výprava s lidmi a lidé od souseda', () => {
    expect(
      chronicleText(
        {
          day: DAY,
          kind: 'trade-departed',
          direction: 'S',
          give: { grain: 100 },
          people: { families: 1, men: 2, women: 1 },
        },
        'X',
      ),
    ).toBe(
      'Nosiči vyrazili po stezce na jih – nesou 100 kg obilí; odchází s nimi 1 rodina, 2 muži a 1 žena.',
    );
    expect(
      chronicleText(
        {
          day: DAY,
          kind: 'trade-returned',
          direction: 'N',
          get: {},
          people: { families: 0, men: 0, women: 1 },
        },
        'X',
      ),
    ).toBe('Nosiči se vrátili ze severu – přišli s nimi 1 žena.');
    // kronika uložená před muži a ženami zvlášť (`adults`)
    expect(
      chronicleText(
        {
          day: DAY,
          kind: 'trade-returned',
          direction: 'N',
          get: {},
          people: { families: 0, adults: 2 } as unknown as TradePeople,
        },
        'X',
      ),
    ).toBe('Nosiči se vrátili ze severu – přišli s nimi 2 dospělí.');
    expect(
      chronicleText({ day: DAY, kind: 'trade-returned', direction: 'N', get: { grain: 5 } }, 'X'),
    ).toBe('Nosiči se vrátili ze severu – přinesli 5 kg obilí.');
    expect(
      chronicleText(
        { day: DAY, kind: 'newcomer', direction: 'E', group: 'family', people: 4, dwellingId: 1 },
        'X',
      ),
    ).toBe('Z východu přišla rodina – 4 lidé.');
    expect(
      chronicleText(
        { day: DAY, kind: 'newcomer', direction: 'SW', group: 'woman', people: 1, dwellingId: 1 },
        'X',
      ),
    ).toBe('Z jihozápadu přišla svobodná žena.');
  });
});

describe('kronika – zarůstání (fields.md)', () => {
  it('díl nebo pole zarostlo lesem a vypadlo z pole', () => {
    const forest = (parts: number, gone: boolean): string =>
      chronicleText(
        { day: DAY, kind: 'part-became-forest', partId: 1, fieldId: 2, parts, gone },
        'X',
      );
    expect(forest(1, false)).toBe('Nepasený díl pole zarostl lesem – pole se zmenšilo.');
    expect(forest(3, false)).toBe('Nepasené pole zarostlo lesem – ubylo 3 čtverce.');
    expect(forest(2, true)).toBe('Nepasené pole zarostlo lesem a zaniklo.');
  });
});

describe('kronika – opuštěné díly pole (fields.md – Opuštěný díl)', () => {
  it('jeden díl krátce, víc dílů s počtem, vrácení do osevu', () => {
    const text = (kind: 'parts-abandoned' | 'parts-returned', parts: number): string =>
      chronicleText({ day: DAY, kind, parts }, 'X');
    expect(text('parts-abandoned', 1)).toBe('Díl pole opuštěn – zaroste.');
    expect(text('parts-abandoned', 3)).toBe('Opuštěny 3 díly pole – zarostou.');
    expect(text('parts-abandoned', 5)).toBe('Opuštěno 5 dílů pole – zarostou.');
    expect(text('parts-returned', 1)).toBe('Díl pole vrácen do osevu.');
    expect(text('parts-returned', 6)).toBe('Vráceno 6 dílů pole do osevu.');
  });
});

describe('kronika – zbořený úsek opevnění (demolition.md – Opevnění)', () => {
  it('starší zápisy bez rozkazu – bez klád na hromadu', () => {
    const text = (logs: number, level?: true): string =>
      chronicleText(
        { day: DAY, kind: 'fortification-demolished', logs, ...(level ? { level } : {}) },
        'X',
      );
    expect(text(12)).toBe('Úsek opevnění byl rozebrán.');
    expect(text(0)).toBe('Úsek opevnění byl rozebrán.');
    expect(text(0, true)).toBe('Val úseku opevnění byl srovnán.');
  });
});

describe('kronika – hlad a vymření', () => {
  it('úmrtí hladem a vymření vsi', () => {
    expect(chronicleText({ day: DAY, kind: 'death', group: 'child', cause: 'hunger' }, 'X')).toBe(
      'Dítě zemřelo hlady.',
    );
    expect(chronicleText({ day: DAY, kind: 'village-extinct' }, 'Libice')).toBe(
      'Zemřel poslední obyvatel – ves Libice vymřela.',
    );
  });
});

describe('vymřelá ves a konec hry', () => {
  it('žijící ves: bez vymření, hra pokračuje', () => {
    const view = buildVillageView(record(), landscape, DAY);
    expect(view.extinct).toBeNull();
    expect(view.gameOver).toBe(false);
    expect(view.starving).toBe(false);
  });

  it('vymřelá ves: roky založení a vymření, obydlí bez obyvatel (bez dýmu a zvířat)', () => {
    const s = settled();
    s.people = [];
    const extinct = advanceVillage(s, DAY + 1, null);
    expect(extinct.extinctDay).toBe(DAY); // ves vzniká na začátku dne DAY – první den je DAY
    const view = buildVillageView(record(extinct), landscape, DAY + 1, { gameOver: true });
    expect(view.extinct).toEqual({ foundedYear: 503, extinctYear: 503, years: 0 });
    expect(view.gameOver).toBe(true);
    expect(view.scene.dwellings.every((d) => d.inhabited === false)).toBe(true);
    expect(view.chronicle[0]?.text).toBe('Zemřel poslední obyvatel – ves Libice vymřela.');
  });
});

describe('kronika – zaplněný hřbitov', () => {
  const full = (othersFree: boolean, othersBuilding?: boolean): ChronicleEvent => ({
    day: DAY,
    kind: 'cemetery-full',
    cemeteryId: 5,
    othersFree,
    ...(othersBuilding === undefined ? {} : { othersBuilding }),
  });

  it('„není kam pohřbívat“ jen když se žádný hřbitov nestaví ani nemá místo', () => {
    expect(chronicleText(full(true, false), 'X')).toBe(
      'Jeden z hřbitovů se zaplnil – pohřbívá se do dalšího.',
    );
    expect(chronicleText(full(false, true), 'X')).toBe('Hřbitov se zaplnil.');
    expect(chronicleText(full(false, false), 'X')).toBe(
      'Hřbitov se zaplnil – mrtvé není kam pohřbívat.',
    );
    expect(chronicleText(full(false), 'X')).toMatch(/není kam/);
  });
});

describe('sad v pohledu na ves', () => {
  const withOrchard = (): VillageState =>
    foundOrchard(state(), DAY - 1, {
      squares: [
        { cell: { x: 2, y: 2 }, areaM2: 225, distanceM: 60, obstacleCost: 0 },
        { cell: { x: 3, y: 2 }, areaM2: 225, distanceM: 70, obstacleCost: 0 },
      ],
    });

  it('vysazovaný sad: stavba, panel, scéna a cena za hektar', () => {
    const view = buildVillageView(record(withOrchard()), landscape, DAY);
    const orchardId = view.orchards[0]?.id;
    expect(view.build.orchard).toMatchObject({ laborManDays: 80, perHa: true });
    expect(view.constructions.at(-1)).toMatchObject({
      kind: 'orchard',
      label: 'Sad 0,04 ha',
      orchardId,
    });
    expect(view.orchards).toEqual([
      {
        id: orchardId,
        areaM2: 450,
        squares: 2,
        // čtverce pro panel čtverce sadu (klik na sad)
        cells: [
          {
            cell: { x: 2, y: 2 },
            areaM2: 225,
            ageYears: null,
            expectedYieldKg: 0,
            planting: 0,
            plantingWaits: false,
            renewal: false,
            walkM: 60,
          },
          {
            cell: { x: 3, y: 2 },
            areaM2: 225,
            ageYears: null,
            expectedYieldKg: 0,
            planting: 0,
            plantingWaits: false,
            renewal: false,
            walkM: 70,
          },
        ],
        ageYears: null,
        expectedYieldKg: 0,
        planting: 0,
        // 12. 4. – jarní okno výsadby
        plantingWaits: false,
        // rozestavěná výsadba se neopouští (demolition.md), ale tlačítka sad nese
        use: expect.objectContaining({ structure: 'orchard', state: 'in-use' }),
      },
    ]);
    expect(view.applesKg).toBe(0);
    expect(view.scene.orchards).toEqual([
      {
        id: orchardId,
        squares: [
          {
            cell: { x: 2, y: 2 },
            x: -82.5,
            z: -82.5,
            size: 15,
            planting: 0,
            growth: 0,
            fruit: false,
          },
          {
            cell: { x: 3, y: 2 },
            x: -67.5,
            z: -82.5,
            size: 15,
            planting: 0,
            growth: 0,
            fruit: false,
          },
        ],
      },
    ]);
    // v červnu výsadba čeká na podzimní okno
    const june = dayIndexOf({ year: 503, month: 6, day: 1 });
    const waiting = buildVillageView(record(withOrchard()), landscape, june).orchards[0]!;
    expect(waiting).toMatchObject({ plantingWaits: true });
    expect(waiting.cells.map((c) => c.plantingWaits)).toEqual([true, true]);
    expect(placementVillageFromScene(view.scene).orchards).toEqual([
      {
        squares: [
          { cell: { x: 2, y: 2 }, areaM2: 225 },
          { cell: { x: 3, y: 2 }, areaM2: 225 },
        ],
      },
    ]);
  });

  it('plodící sad: stáří, odhad úrody, velikost stromů a jablka v srpnu', () => {
    const s = withOrchard();
    s.constructions = s.constructions.filter((c) => c.kind !== 'orchard');
    for (const square of s.orchards![0]!.squares) {
      square.plantedDay = dayIndexOf({ year: 507, month: 4, day: 1 });
      square.plantingDone = square.plantingCost;
    }
    s.applesKg = 12.4;
    const august = dayIndexOf({ year: 530, month: 8, day: 10 });
    s.lastDay = august;
    const view = buildVillageView(record(s), landscape, august);
    expect(view.orchards[0]).toMatchObject({ ageYears: 23, planting: null });
    // sklizeň 530 je 24. rok sadu – 19/20 plné úrody (3 t/ha)
    expect(view.orchards[0]!.expectedYieldKg).toBeCloseTo(3000 * 0.045 * (19 / 20), 6);
    expect(view.applesKg).toBe(12.4);
    expect(view.scene.orchards?.[0]?.squares[0]).toMatchObject({
      planting: 1,
      growth: 1,
      fruit: true,
    });
    const june = buildVillageView(
      record(s),
      landscape,
      dayIndexOf({ year: 530, month: 6, day: 1 }),
    );
    expect(june.scene.orchards?.[0]?.squares[0]?.fruit).toBe(false);
  });

  it('obnova: velikost stromů a jablka po čtvercích, vytyčený jen obnovovaný čtverec', () => {
    const s = withOrchard();
    s.constructions = s.constructions.filter((c) => c.kind !== 'orchard');
    const [old, renewed] = s.orchards![0]!.squares;
    old!.plantedDay = dayIndexOf({ year: 507, month: 4, day: 1 });
    old!.plantingDone = old!.plantingCost;
    // obnovený čtverec – vysazený znovu na jaře 558
    renewed!.plantedDay = dayIndexOf({ year: 558, month: 4, day: 1 });
    renewed!.plantingDone = renewed!.plantingCost;
    const august = dayIndexOf({ year: 560, month: 8, day: 10 });
    s.lastDay = august;
    const view = buildVillageView(record(s), landscape, august);
    const [oldScene, renewedScene] = view.scene.orchards![0]!.squares;
    // starý čtverec (54. rok sadu) má plné stromy s jablky, obnovený mladé stromky bez jablek
    expect(oldScene).toMatchObject({ planting: 1, growth: 1, fruit: true });
    expect(renewedScene).toMatchObject({ planting: 1, fruit: false });
    expect(renewedScene!.growth).toBeGreaterThan(0.3);
    expect(renewedScene!.growth).toBeLessThan(0.5);
    expect(renewedScene).not.toHaveProperty('renewal');
    // stáří sadu = průměr čtverců vážený plochou ((53,4 + 2,4) / 2)
    expect(view.orchards[0]!.ageYears).toBe(27);

    // obnova běží: staré stromy na čtverci skácené, sází se znovu (kůly → sazenice)
    renewed!.plantedDay = null;
    renewed!.plantingCost = 1.8;
    renewed!.plantingDone = 0.9;
    renewed!.renewal = 99;
    s.constructions.push({
      id: 99,
      kind: 'orchard',
      startedDay: august - 3,
      cost: 1.8,
      done: 0.9,
      dwellingType: null,
      position: null,
      dwellingId: null,
      fieldId: null,
      orchardId: s.orchards![0]!.id,
      renewal: true,
    });
    const renewing = buildVillageView(record(s), landscape, august);
    expect(renewing.scene.orchards![0]!.squares[1]).toMatchObject({
      planting: 0.5,
      growth: 0,
      fruit: false,
      renewal: true,
    });
    expect(renewing.scene.orchards![0]!.squares[0]).not.toHaveProperty('renewal');
    expect(renewing.orchards[0]).toMatchObject({ planting: 0.5, ageYears: 53 });
    // panel čtverce: starý čtverec plodí, obnovovaný se sází znovu
    const [oldCell, renewingCell] = renewing.orchards[0]!.cells;
    expect(oldCell).toMatchObject({ ageYears: 53, planting: null, renewal: false });
    expect(oldCell!.expectedYieldKg).toBeGreaterThan(0);
    expect(renewingCell).toMatchObject({
      ageYears: null,
      planting: 0.5,
      renewal: true,
      expectedYieldKg: 0,
    });
  });

  it('kronika obnovy – druh události pro upozornění a text', () => {
    const s = withOrchard();
    const orchardId = s.orchards![0]!.id;
    s.chronicle.push({ day: DAY - 30, kind: 'orchard-renewal-started', orchardId, squares: 4 });
    expect(buildVillageView(record(s), landscape, DAY).chronicle[0]).toMatchObject({
      day: DAY - 30,
      kind: 'orchard-renewal-started',
      text: 'Libičtí vysadili 16 stromů, aby obnovili starý sad.',
    });
  });

  it('kronika: pole a sad ustoupily stavbě obydlí', () => {
    const taken = (land: 'field' | 'orchard', gone: boolean): string =>
      chronicleText({ day: 0, kind: 'land-taken', land, id: 3, areaM2: 1234.4, gone }, 'Libice');
    expect(taken('field', false)).toBe('Pole ustoupilo stavbě obydlí – zmenšilo se o 1 234 m².');
    expect(taken('field', true)).toBe('Pole ustoupilo stavbě obydlí a zaniklo.');
    expect(taken('orchard', false)).toBe('Sad ustoupil stavbě obydlí – zmenšil se o 1 234 m².');
    expect(taken('orchard', true)).toBe('Sad ustoupil stavbě obydlí a zanikl.');
  });

  it('kronika: pole ustoupilo i ostatním stavbám (pole jako krajina)', () => {
    const by = (taker: LandTaker, gone = false): string =>
      chronicleText(
        { day: 0, kind: 'land-taken', land: 'field', id: 3, areaM2: 20, gone, by: taker },
        'Libice',
      );
    expect(by('orchard', true)).toBe('Pole ustoupilo sadu a zaniklo.');
    expect(by('cemetery', true)).toBe('Pole ustoupilo hřbitovu a zaniklo.');
    expect(by('pen')).toBe('Pole ustoupilo ohradě – zmenšilo se o 20 m².');
    expect(by('shrine')).toBe('Pole ustoupilo svatyni – zmenšilo se o 20 m².');
    expect(by('road-apples')).toBe('Pole ustoupilo jabloním u cesty – zmenšilo se o 20 m².');
    expect(by('road-trees')).toBe('Pole ustoupilo stromům u cesty – zmenšilo se o 20 m².');
    expect(by('road')).toBe('Pole ustoupilo cestě – zmenšilo se o 20 m².');
  });

  it('scéna: kousky dílu oddělené cestou (roads.md – Cesta přes pole) jdou s dílem', () => {
    const s = settled();
    s.parts[0]!.roadM2 = 40;
    s.parts[0]!.roadCut = [0, 3];
    const parts = buildVillageView(record(s), landscape, DAY).scene.fields[0]!.parts;
    expect(parts[0]!.roadCut).toEqual([0, 3]);
    expect(parts.slice(1).every((p) => p.roadCut === undefined)).toBe(true);
  });

  it('kronika: sklizeň jablek a dosloužilý sad', () => {
    expect(chronicleText({ day: 0, kind: 'apple-harvest', kg: 1234 }, 'Libice')).toBe(
      'Sklizeň ovoce: 1 234 kg.',
    );
    expect(chronicleText({ day: 0, kind: 'orchard-gone', orchardId: 3 }, 'Libice')).toBe(
      'Starý sad dosloužil a zarostl loukou.',
    );
    expect(
      chronicleText(
        {
          day: 0,
          kind: 'construction-finished',
          constructionKind: 'orchard',
          dwellingId: null,
          fieldId: null,
        },
        'Libice',
      ),
    ).toBe('Sad je vysazený.');
  });
});

describe('štěstí a posvátná místa v pohledu na ves', () => {
  it('štěstí, ušetřený dub a háj, rozestavěná svatyně – panel, scéna, nabídka staveb', () => {
    const s = settled();
    s.happiness = { value: 62.4, deaths: [], toil: [] };
    s.sacredOaks = [{ id: 7, day: DAY, x: 20, z: 30 }];
    s.groves = [{ id: 8, day: DAY, x: -40, z: 50, cells: [{ x: 5, y: 11 }], oaks: 14 }];
    s.sacredBuildings = [
      { id: 40, kind: 'idol', position: { x: 60, z: 0, rotation: 0 }, builtDay: DAY },
    ];
    s.constructions.push({
      id: 41,
      kind: 'shrine',
      startedDay: DAY,
      cost: 400,
      done: 100,
      dwellingType: null,
      position: { x: 0, z: 90, rotation: 0 },
      dwellingId: null,
      fieldId: null,
      wood: { trees: 3, fromPile: 0, fell: [1, 2, 3].map((id) => ({ id, cost: 2 })), felled: 1 },
    });
    const view = buildVillageView(record(s), landscape, DAY);
    expect(view.happiness.value).toBe(62.4);
    expect(view.happiness.laborFactor).toBeCloseTo(1 + (0.1 * 12.4) / 50, 9);
    // ruční krajina bez vrstvy překážek – stáří dubů neznámé
    // bez vrstvy se dub počítá jako nejmladší (+1)
    expect(view.sacred.oaks).toEqual([{ id: 7, happiness: 1, ageYears: null, snag: false }]);
    expect(view.sacred.groves).toEqual([
      { id: 8, oaks: 14, squares: 1, happiness: 14, ageYears: null },
    ]);
    expect(view.sacred.buildings).toEqual([
      {
        id: 40,
        kind: 'idol',
        built: true,
        happiness: 8,
        progress: 1,
        oaksToFell: 0,
        condition: 1,
        abandoned: false,
        repair: null,
        // hotová modla jde opustit a zbourat (demolition.md – Rozhraní)
        use: expect.objectContaining({
          structure: 'idol',
          id: 40,
          state: 'in-use',
          block: null,
          demolishing: null,
        }) as unknown,
      },
      {
        id: 41,
        kind: 'shrine',
        built: false,
        happiness: 25,
        progress: 0.25,
        oaksToFell: 2,
        condition: 1,
        abandoned: false,
        repair: null,
      },
    ]);
    expect(view.scene.sacred).toEqual({
      oaks: [{ id: 7, x: 20, z: 30, growth: 1 }],
      groves: [
        {
          id: 8,
          x: -40,
          z: 50,
          squares: [{ cell: { x: 5, y: 11 }, x: -37.5, z: 52.5, size: 15 }],
        },
      ],
      buildings: [
        { id: 40, kind: 'idol', position: { x: 60, z: 0, rotation: 0 }, built: true, progress: 1 },
        {
          id: 41,
          kind: 'shrine',
          position: { x: 0, z: 90, rotation: 0 },
          built: false,
          progress: (100 - 6) / (400 - 6),
        },
      ],
    });
    expect(view.build.shrine).toMatchObject({ affordable: false, blocked: 'Ves už svatyni má.' });
    expect(view.build.idol.blocked).toBeNull();
    expect(view.constructions.find((c) => c.id === 41)?.label).toBe('Svatyně');
    // kontrola umístění v prohlížeči zná modly a svatyně ze scény
    expect(placementVillageFromScene(view.scene).sacredBuildings).toEqual([
      { kind: 'idol', position: { x: 60, z: 0, rotation: 0 } },
      { kind: 'shrine', position: { x: 0, z: 90, rotation: 0 } },
    ]);
  });

  it('posvátný dub ve scéně postupně roste podle let od ušetření (jen vzhled)', () => {
    const s = settled();
    s.sacredOaks = [{ id: 7, day: DAY - Math.ceil(30 * 365.25), x: 20, z: 30 }];
    const view = buildVillageView(record(s), landscape, DAY);
    expect(view.scene.sacred?.oaks[0]?.growth).toBeCloseTo(1.15, 9);
  });

  it('panel ukáže stáří posvátného dubu a nejstaršího dubu háje podle vrstvy překážek', () => {
    const real = generateLandscape(5);
    const sites = sacredSitesOf(obstaclesOf(real));
    const oak = sites.oaks[0]!;
    const grove = sites.groves[0]!;
    const s = settled();
    s.sacredOaks = [{ id: oak.id, day: DAY, x: oak.x, z: oak.z }];
    s.groves = [{ id: grove.id, day: DAY, x: grove.x, z: grove.z, cells: grove.cells, oaks: 9 }];
    const view = buildVillageView(record(s), real, DAY);
    const layer = obstaclesOf(real);
    expect(view.sacred.oaks[0]?.ageYears).toBe(sacredOakNow(layer, oak.id, DAY).ageYears);
    expect(view.sacred.groves[0]?.ageYears).toBe(groveAgeYears(layer, grove, DAY));
    // k 1. 1. 500 je posvátný dub starý 150–400 let, v roce 503 o 3 roky víc
    expect(view.sacred.oaks[0]?.ageYears).toBeGreaterThanOrEqual(153);
    expect(view.sacred.oaks[0]?.ageYears).toBeLessThanOrEqual(403);
  });

  it('posvátný dub uschne: panel souš se stářím a +1, scéna souš; padlá souš z panelu zmizí', () => {
    const real = generateLandscape(5);
    const layer = obstaclesOf(real);
    const oak = sacredSitesOf(layer).oaks.find((o) => {
      const life = sacredOakLife(layer, o.id);
      return life?.diesDay != null && life.fallsDay != null;
    })!;
    const life = sacredOakLife(layer, oak.id)!;
    const died = life.diesDay!;
    const fell = life.fallsDay!;
    const s = settled();
    s.sacredOaks = [{ id: oak.id, day: DAY, x: oak.x, z: oak.z }];
    const at = (day: number): VillageView => buildVillageView(record(s), real, day);
    const span = life.lifespanYears;
    expect(at(died - 1).sacred.oaks).toEqual([
      { id: oak.id, happiness: oakAgeHappiness(span), ageYears: span, snag: false },
    ]);
    expect(at(died - 1).scene.sacred?.oaks[0]?.snag).toBeUndefined();
    // souš: stáří, kdy uschla, štěstí 1, ve scéně souš s velikostí dubu – od uschnutí neroste
    const snag = at(died);
    expect(snag.sacred.oaks).toEqual([{ id: oak.id, happiness: 1, ageYears: span, snag: true }]);
    expect(snag.happiness.target).toBeGreaterThan(0);
    const sceneOak = snag.scene.sacred?.oaks[0];
    expect(sceneOak).toMatchObject({ id: oak.id, snag: true, sizeM: life.sizeM });
    expect(at(fell - 1).scene.sacred?.oaks[0]?.growth).toBe(sceneOak?.growth);
    // padlá souš: už není posvátný dub – v panelu ani mezi duby scény, leží padlý kmen
    const fallen = at(fell);
    expect(fallen.sacred.oaks).toEqual([]);
    expect(fallen.scene.sacred?.oaks).toEqual([]);
    expect(fallen.scene.sacred?.fallenOaks).toEqual([
      { id: oak.id, x: oak.x, z: oak.z, growth: sceneOak?.growth, sizeM: life.sizeM },
    ]);
  });

  it('kronika: posvátný dub uschl, posvátná souš padla', () => {
    expect(chronicleText({ day: 0, kind: 'sacred-oak-died', id: 1 }, 'Libice')).toBe(
      'Posvátný dub stářím uschl – zůstala posvátná souš.',
    );
    expect(chronicleText({ day: 0, kind: 'sacred-snag-fell', id: 1 }, 'Libice')).toBe(
      'Posvátná souš padla.',
    );
  });

  it('ves bez posvátných míst je ve scéně nemá', () => {
    const view = buildVillageView(record(settled()), landscape, DAY);
    expect(view.scene.sacred).toBeUndefined();
    expect(view.sacred).toEqual({ oaks: [], groves: [], buildings: [] });
    expect(view.happiness.value).toBe(50);
  });
});

describe('pevné cesty v pohledu na ves (roads.md)', () => {
  const YEAR = 365.25;
  const withRoads = (): VillageState => {
    const s = settled();
    const tree = (id: number, years: number, life = 100) => ({
      id: ROAD_TREE_ID_BASE + id,
      spot: id,
      x: 20 + id * 10,
      z: 3,
      species: 'elm' as const,
      rootedDay: DAY - Math.round(years * YEAR),
      diesDay: DAY - Math.round(years * YEAR) + Math.round(life * YEAR),
    });
    s.roads = {
      nextId: 20,
      roads: [
        {
          id: 1,
          points: [
            { x: 0, z: 0 },
            { x: 80, z: 0 },
          ],
          bornDay: DAY - 3000,
          grade: 'trodden',
          traffic: [4.5],
          spots: [],
        },
      ],
      // keř, mladý strom, plný strom, souš, pařez, zmizelý pařez, strom odstraněný stavbou
      trees: [tree(1, 3), tree(2, 12), tree(3, 60), tree(4, 105), tree(5, 115), tree(6, 130)],
      labor: { from: DAY - 10, days: 10, shares: [] },
    };
    s.roads.trees.push(tree(7, 50));
    s.clearedObstacles = [{ id: ROAD_TREE_ID_BASE + 7, day: DAY - 5 }];
    return s;
  };

  it('scéna dostane osy cest a stromy ve stadiu podle dne (velikost po dvacetinách)', () => {
    const view = buildVillageView(record(withRoads()), landscape, DAY);
    expect(view.scene.roads).toEqual([
      {
        id: 1,
        points: [
          { x: 0, z: 0 },
          { x: 80, z: 0 },
        ],
        grade: 'trodden',
      },
    ]);
    const trees = view.scene.roadTrees!;
    expect(trees.map((t) => [t.id - ROAD_TREE_ID_BASE, t.stage])).toEqual([
      [1, 'shrub'],
      [2, 'tree'],
      [3, 'tree'],
      [4, 'snag'],
      [5, 'stump'],
    ]);
    for (const t of trees) expect(Math.round(t.growth * 20)).toBeCloseTo(t.growth * 20, 9);
    expect(trees[2]!.growth).toBe(1);
    expect(trees[1]!.growth).toBeLessThan(0.5);
  });

  /** Cesta 100 m (4 kusy po 25 m) ke staveništi obydlí 5, které má hotovo `done` ze 100. */
  const siteRoad = (done: number): VillageState => {
    const s = withRoads();
    const road = s.roads!.roads[0]!;
    road.points = [
      { x: 0, z: 0 },
      { x: 100, z: 0 },
    ];
    road.siteId = 5;
    s.constructions.push({
      id: 5,
      kind: 'dwelling',
      startedDay: DAY - 3,
      cost: 100,
      done,
      dwellingType: 'zemnice',
      position: { x: 100, z: 0, rotation: 0 },
      dwellingId: null,
      fieldId: null,
    });
    return s;
  };

  it('stopa rozestavěné stavby má krytí podle postupu (building-paths.md – Pravidlo 1)', () => {
    const strengths = (s: VillageState): number[] | undefined =>
      sceneRoads(s)[0]!.fade?.map((f) => f.strength);
    // první den práce slabá stopa, s postupem tmavne po desetinách – všechny kusy stejně
    expect(strengths(siteRoad(5))).toEqual([0.2, 0.2, 0.2, 0.2]);
    expect(strengths(siteRoad(46))).toEqual([0.5, 0.5, 0.5, 0.5]);
    expect(sceneRoads(siteRoad(46))[0]!.fade!.map((f) => f.x)).toEqual([12.5, 37.5, 62.5, 87.5]);
    // hotová stavba – cesta už `siteId` nemá, je to plná cesta
    const built = siteRoad(100);
    delete built.roads!.roads[0]!.siteId;
    expect(strengths(built)).toBeUndefined();
    // stavba už v seznamu není (zrušená) – stopa se kreslí jen podle stavu cesty
    expect(strengths({ ...siteRoad(46), constructions: [] })).toBeUndefined();
  });

  it('stopa bledne i ze stavu cesty – menší z obou', () => {
    const s = siteRoad(46);
    s.roads!.roads[0]!.condition = [{ x: 12.5, z: 0, c: 0 }];
    expect(sceneRoads(s)[0]!.fade!.map((f) => f.strength)).toEqual([0, 0.5, 0.5, 0.5]);
  });

  it('pohled vsi neobsahuje vyšlapanost (building-paths.md – Pravidlo 2)', () => {
    const s = withRoads();
    (s.roads as { wear?: unknown }).wear = { day: DAY, cellM: 3.75, cells: 'abc' };
    const view = buildVillageView(record(s), landscape, DAY);
    expect(view.scene).not.toHaveProperty('wear');
  });

  it('stromy u cesty zrychlí chůzi: olemování jde do scény a panelu, nulové ne (roads.md)', () => {
    const s = withRoads();
    s.roads!.roads[0]!.lined = { trees: 0, apples: 0 };
    const plain = buildVillageView(record(s), landscape, DAY);
    expect(plain.scene.roads![0]!.lined).toBeUndefined();
    expect(plain.roads[0]!.treeSpeed).toBe(0);
    s.roads!.roads[0]!.lined = { trees: 1, apples: 0 };
    const lined = buildVillageView(record(s), landscape, DAY);
    expect(lined.scene.roads![0]!.lined).toEqual({ trees: 1, apples: 0 });
    expect(lined.roads[0]!.treeSpeed).toBe(0.03);
    // cena kácení u kurzoru chodí po cestách stejně rychle jako na serveru
    expect(placementVillageFromScene(lined.scene).walkRoads![0]!.lined).toEqual({
      trees: 1,
      apples: 0,
    });
  });

  it('stromy u cest jsou překážky i pro kontrolu umístění v prohlížeči', () => {
    const s = withRoads();
    const view = buildVillageView(record(s), landscape, DAY);
    const fromScene = placementVillageFromScene(view.scene).obstacleChanges!;
    expect(fromScene.added).toEqual(placementVillageOf(s, DAY).obstacleChanges!.added);
    expect(fromScene.added!.map((o) => o.kind)).toEqual([
      'shrub',
      'youngTree',
      'tree',
      'snag',
      'stump',
    ]);
  });

  it('panel cesty: druh, délka, stromy, vylepšení s cenou; rozestavěné ve scéně s průběhem', () => {
    const s = withRoads();
    const view = buildVillageView(record(s), landscape, DAY);
    const road = view.roads[0]!;
    expect(road).toMatchObject({ id: 1, roadKind: 'trodden', lengthM: 80, building: null });
    // vyšlapaná cesta s vozy se hráči jmenuje vyježděná (wagons.md – Vyježděná cesta)
    const carted = withRoads();
    carted.roads!.roads[0]!.cart = true;
    expect(buildVillageView(record(carted), landscape, DAY).roads[0]).toMatchObject({
      roadKind: 'cart',
      kinds: [{ kind: 'cart', lengthM: 80 }],
    });
    // stromy se počítají jen na místech úseku – tenhle úsek místa nemá
    expect(road.trees).toBe(0);
    expect(road.upgrades.map((u) => u.upgrade)).toEqual(['improved']);
    expect(road.upgrades[0]!.laborManDays).toBe(12);
    const started = startRoadUpgrade(s, DAY, 1, 'improved', null);
    const building = buildVillageView(record(started), landscape, DAY);
    expect(building.roads[0]!.building).toMatchObject({ grade: 'improved', progress: 0 });
    expect(building.roads[0]!.upgrades[0]!.blocked).toMatch(/vylepšuje/);
    expect(building.scene.roads![0]!.upgrade).toEqual({ grade: 'improved', progress: 0 });
    expect(building.constructions.at(-1)!.label).toBe('Úprava cesty');
  });

  it('jabloně u cesty: panel s počtem a plodícími, scéna se stadiem, velikostí a plody', () => {
    const s = withRoads();
    const apple = (id: number, years: number) => ({
      id: ROAD_TREE_ID_BASE + id,
      roadId: 1,
      x: 10 + id * 3,
      z: -3,
      distanceM: 30,
      plantedDay: DAY - Math.round(years * YEAR),
    });
    // mladá (neplodí), plodící, souš, zmizelá souš
    s.roads!.apples = [apple(11, 2), apple(12, 20), apple(13, 65), apple(14, 80)];
    const view = buildVillageView(record(s), landscape, DAY);
    expect(view.roads[0]!.apples).toMatchObject({ trees: 2, bearing: 1, planting: null });
    const scene = view.scene.roadApples!;
    expect(scene.map((a) => [a.id - ROAD_TREE_ID_BASE, a.stage])).toEqual([
      [11, 'tree'],
      [12, 'tree'],
      [13, 'snag'],
    ]);
    expect(scene[0]!.growth).toBeLessThan(0.5);
    expect(scene[1]!.growth).toBe(1);
    // duben – bez jablek; v srpnu plodící jabloň jablka má, mladá ne
    expect(scene.some((a) => a.fruit)).toBe(false);
    const august = dayIndexOf({ year: 503, month: 8, day: 10 });
    const summer = sceneRoadApples(s, august, obstacleChangesAt(s, august));
    expect(summer.find((a) => a.id === ROAD_TREE_ID_BASE + 12)!.fruit).toBe(true);
    expect(summer.find((a) => a.id === ROAD_TREE_ID_BASE + 11)!.fruit).toBe(false);
  });

  it('výsadba jabloní: panel s průběhem a zašedlým tlačítkem, scéna vytyčená místa', () => {
    const s = withRoads();
    const roadId = buildVillageView(record(s), landscape, DAY).roads[0]!.id;
    // nabídku pošle server až na vyžádání panelu – tentýž výpočet nad týmž stavem jako dřív v pohledu
    const ask = { panel: 'road-apples', roadId } as const;
    const asked = panelOptionsOf(s, landscape, DAY, ask);
    if (asked.panel !== 'road-apples') throw new Error('jiný panel');
    const option = asked.option;
    expect(option).toEqual(roadApplesOption(s, roadId, DAY, landscape, obstaclesOf(landscape)));
    expect(option.blocked).toBeNull();
    expect(option.trees).toBeGreaterThan(3);
    const started = startRoadApples(s, DAY, 1, landscape, obstaclesOf(landscape));
    const view = buildVillageView(record(started), landscape, DAY);
    // duben – okno výsadby, nečeká se
    expect(view.roads[0]!.apples.planting).toEqual({
      trees: option.trees,
      progress: 0,
      waits: false,
    });
    const again = panelOptionsOf(started, landscape, DAY, ask);
    expect(again.panel === 'road-apples' && again.option.blocked).toMatch(/sázejí/);
    // kompas stezek – tentýž výpočet jako dřív v pohledu na dvorec
    const obstacles = obstaclesOf(landscape);
    expect(panelOptionsOf(s, landscape, DAY, { panel: 'trails' })).toEqual({
      panel: 'trails',
      trails: trailOptions(
        s,
        DAY,
        landscape,
        obstacles,
        villageNetWalk(s, DAY, landscape, obstacles),
      ),
    });
    expect(parsePanelAsk({ villageId: 'v', panel: 'road-apples', roadId: 3 })).toEqual({
      panel: 'road-apples',
      roadId: 3,
    });
    expect(parsePanelAsk({ panel: 'trails', roadId: 'x' })).toEqual({ panel: 'trails' });
    expect(parsePanelAsk({ panel: 'road-apples', roadId: 1.5 })).toBeNull();
    expect(parsePanelAsk({ panel: 'fields' })).toBeNull();
    expect(view.scene.roadApples!.every((a) => a.stage === 'planting')).toBe(true);
    expect(view.constructions.at(-1)!.label).toBe('Jabloně u cesty');
  });

  it('navazující úseky různého stupně jsou jedna cesta (Martin, Vlkov 103 a 183)', () => {
    const s = withRoads();
    const first = s.roads!.roads[0]!;
    first.grade = 'improved';
    s.roads!.roads.push(
      {
        id: 4,
        // navazuje koncem své osy na konec úseku 1
        points: [
          { x: 80, z: 60 },
          { x: 80, z: 0 },
        ],
        bornDay: DAY - 6000,
        grade: 'trodden',
        cart: true,
        traffic: [4.5],
        spots: [],
      },
      {
        id: 6,
        points: [
          { x: 80, z: 60 },
          { x: 140, z: 60 },
        ],
        bornDay: DAY - 1000,
        grade: 'trodden',
        traffic: [4.5],
        spots: [],
      },
    );
    const view = buildVillageView(record(s), landscape, DAY);
    expect(view.roads).toHaveLength(1);
    const road = view.roads[0]!;
    expect(road).toMatchObject({
      id: 1,
      segments: [1, 4, 6],
      // vyšlapaný úsek s vozy je vyježděná cesta – zvlášť od vyšlapané (wagons.md)
      roadKind: 'improved',
      lengthM: 200,
      kinds: [
        { kind: 'trodden', lengthM: 60 },
        { kind: 'cart', lengthM: 60 },
        { kind: 'improved', lengthM: 80 },
      ],
      ageYears: Math.floor(6000 / YEAR),
    });
    // úprava celé cesty – oba vyšlapané úseky, cena za ně dohromady
    expect(road.upgrades.map((u) => u.upgrade)).toEqual(['improved']);
    expect(road.upgrades[0]!.laborManDays).toBe(18);
    const started = startRoadUpgrade(s, DAY, 6, 'improved', null);
    expect(started.constructions.at(-1)!.roadIds).toEqual([4, 6]);
    // stavba jde po cestě: úsek 4 leží obráceně – práce od konce jeho osy
    const later = buildVillageView(
      record({
        ...started,
        constructions: started.constructions.map((c) => ({ ...c, done: 4.5 })),
      }),
      landscape,
      DAY,
    );
    const scene = new Map(later.scene.roads!.map((r) => [r.id, r.upgrade]));
    expect(scene.get(1)).toBeUndefined();
    expect(scene.get(4)).toEqual({ grade: 'improved', progress: 0.5, fromEnd: true });
    expect(scene.get(6)).toEqual({ grade: 'improved', progress: 0 });
    expect(later.roads[0]!.building).toMatchObject({ grade: 'improved', progress: 0.25 });
  });

  it('scéna: úsek s průsekem lesem nese příznak (plocha korun nad ním zapadne)', () => {
    const s = withRoads();
    s.roads!.roads[0]!.grade = 'improved';
    s.roads!.roads[0]!.swath = true;
    const view = buildVillageView(record(s), landscape, DAY);
    expect(view.scene.roads![0]).toMatchObject({ grade: 'improved', swath: true });
  });

  it('ves bez pevných cest je ve scéně nemá', () => {
    const view = buildVillageView(record(settled()), landscape, DAY);
    expect(view.scene.roads).toBeUndefined();
    expect(view.scene.roadTrees).toBeUndefined();
    expect(view.scene.roadApples).toBeUndefined();
  });
});

describe('buildVillageView – víc vsí a přestěhování (migration.md)', () => {
  it('id vsi a sídla; bez seznamu vsí přepínač ukáže jen tuhle ves', () => {
    const view = buildVillageView(record(), landscape, DAY);
    expect(view.id).toBe('v-1');
    expect(view.settlementId).toBe('s-1');
    expect(view.villages).toEqual([
      {
        id: 'v-1',
        settlementId: 's-1',
        name: 'Libice',
        people: 4,
        extinct: false,
        abandoned: false,
        travelling: false,
        hunger: 'fed',
      },
    ]);
  });

  it('rozestavěné přestěhování ze starší vsi: stavba nese relocates a domácnost je relocating', () => {
    const s = settled();
    s.woodLogs = 20;
    const before = buildVillageView(record(s), landscape, DAY);
    expect(before.households[0]?.relocationBlock).toBeNull();
    const moving = startReplacement(s, DAY, 1, 'zemnice', { x: 60, z: 60, rotation: 0 }, 0);
    const view = buildVillageView(record(moving), landscape, DAY);
    const site = view.constructions.find((c) => c.relocates === 1);
    expect(site).toMatchObject({ kind: 'dwelling', dwellingType: 'zemnice', progress: 0 });
    expect(view.households[0]).toMatchObject({ relocationBlock: 'relocating' });
    expect(view.chronicle[0]?.text).toBe(
      'Domácnost si začala stavět novou zemnici – přestěhuje se.',
    );
  });
});

describe('buildVillageView – uhlíř (crafts.md – Milíř u skácených buků)', () => {
  /** Ves s uhlířem (id 50) – milíře `kilns`, pařez 7 se sazenicí. */
  const burnerVillage = (kilns: CharcoalKiln[]): VillageState => {
    const s = settled();
    s.dwellings.push({
      id: 50,
      type: 'zemnice',
      builtDay: DAY,
      condition: 1,
      position: { x: 40, z: 0, rotation: 0 },
      workshop: { craft: 'burner', felling: null, fuelKg: 0, activity: 'burning', kilns },
    });
    s.people.push({ id: 90, bornDay: DAY - 9000, dwellingId: 50 });
    s.felledTrees = [{ id: 7, day: DAY - 3650, planted: DAY - 3650 }];
    return s;
  };
  const kiln = (id: number, site: { x: number; z: number }): CharcoalKiln => ({
    id,
    site,
    trees: [{ id: null, cost: 2 }],
    stage: 'burn',
    prepared: 1,
    done: 4,
  });

  it('milíř je samostatná stavba – kouří milíř, ne dílna; ve scéně s id milíře', () => {
    const view = buildVillageView(
      record(burnerVillage([kiln(700, { x: 90, z: 10 })])),
      landscape,
      DAY,
    );
    expect(view.scene.dwellings.find((d) => d.id === 50)?.working).toBeUndefined();
    expect(view.scene.kilns).toEqual([
      { id: 700, burnerId: 50, x: 90, z: 10, stage: 'burn', progress: 0.5 },
    ]);
    const workshop = view.crafts.workshops.find((w) => w.dwellingId === 50);
    expect(workshop?.kilns).toEqual([
      expect.objectContaining({ id: 700, stage: 'burn', progress: 0.5, x: 90, z: 10 }),
    ]);
    // panel milíře – cesta ze zemnice vzdušně (bez chůze po cestách)
    expect(view.kilns).toEqual([
      expect.objectContaining({ id: 700, burnerId: 50, stage: 'burn', burnerWalkM: 51 }),
    ]);
  });

  it('dva milíře – vypálený s uhlím a rozdělaný; milířiště po rozebraném', () => {
    const burnt: CharcoalKiln = {
      id: 701,
      site: { x: 70, z: 30 },
      trees: Array.from({ length: 15 }, () => ({ id: null, cost: 2 })),
      stage: 'draw',
      prepared: 15,
      done: 0,
      charcoalKg: 1200,
    };
    const s = burnerVillage([burnt, kiln(702, { x: 90, z: 10 })]);
    s.crafts = { charcoalKg: 30, potteryKg: 0 };
    s.kilnRemnants = [{ id: 600, burnerId: 50, x: 60, z: -30, day: DAY - 365 * 5 }];
    const view = buildVillageView(record(s), landscape, DAY);
    // vypálený milíř se 1 200 kg uhlí z dávky 15 buků (1,8 t) – zbývá 2/3 po 2 %
    expect(view.scene.kilns?.[0]).toEqual({
      id: 701,
      burnerId: 50,
      x: 70,
      z: 30,
      stage: 'draw',
      progress: 0.34,
      charcoal: 0.66,
    });
    expect(view.scene.kilns).toHaveLength(2);
    // zásoba uhlí vsi = uhlí v milířích + u kováře
    expect(view.crafts.stocks.charcoalKg).toBe(1230);
    // milířiště napůl zarostlé
    expect(view.scene.kilnRemnants).toEqual([
      { id: 600, burnerId: 50, x: 60, z: -30, overgrowth: 0.5 },
    ]);
    expect(view.kilns?.map((k) => [k.id, k.stage])).toEqual([
      [701, 'draw'],
      [702, 'burn'],
      [600, 'remnant'],
    ]);
  });

  it('zemnice u milíře – ve scéně i v kontrole umístění stejně jako na serveru (workshops.md)', () => {
    const s = burnerVillage([kiln(700, { x: 90, z: 10 })]);
    const burner = s.dwellings.find((d) => d.id === 50)!;
    burner.workshop!.camp = { id: 710, x: 100, z: 20, rotation: 1.25, done: 10, builtDay: DAY - 3 };
    s.campRemnants = [
      { id: 600, burnerId: 50, x: 60, z: -40, rotation: 0.5, day: DAY - Math.round(365 * 2.5) },
    ];
    const view = buildVillageView(record(s), landscape, DAY);
    // hotová zemnice, milíř pálí – uhlíř v ní přespává; opuštěná napůl zchátralá
    expect(view.scene.burnerCamps).toEqual([
      {
        id: 710,
        burnerId: 50,
        x: 100,
        z: 20,
        rotation: 1.25,
        built: 1,
        occupied: true,
        overgrowth: null,
      },
      {
        id: 600,
        burnerId: 50,
        x: 60,
        z: -40,
        rotation: 0.5,
        built: 1,
        occupied: false,
        overgrowth: 0.5,
      },
    ]);
    const server = placementVillageOf(s, DAY).camps;
    expect(server).toHaveLength(2);
    expect(placementVillageFromScene(view.scene).camps).toEqual(server);
    // rozestavěná zemnice po 5 % a bez pálení neobsazená
    burner.workshop!.camp = { id: 710, x: 100, z: 20, rotation: 1.25, done: 3.3 };
    burner.workshop!.kilns![0]!.stage = 'build';
    const building = buildVillageView(record(s), landscape, DAY).scene.burnerCamps![0]!;
    expect(building).toMatchObject({ built: 0.3, occupied: false, overgrowth: null });
    // opuštěná nedostavěná zemnice zůstane staveništěm (klády), jen zarůstá
    s.campRemnants = [{ id: 600, burnerId: 50, x: 60, z: -40, rotation: 0.5, day: DAY, done: 7 }];
    const left = buildVillageView(record(s), landscape, DAY).scene.burnerCamps![1]!;
    expect(left).toMatchObject({ id: 600, built: 0.7, occupied: false, overgrowth: 0 });
    expect(campLook(left).part).toBe('milir-zemnice-logs');
  });

  it('mladé buky od uhlíře rostou – velikost podle stáří (za 60 let dospělé)', () => {
    const view = buildVillageView(record(burnerVillage([])), landscape, DAY);
    const sapling = view.scene.plantedSaplings?.find((p) => p.id === 7);
    expect(sapling?.growth).toBeCloseTo(10 / 60, 1);
  });
});

describe('opuštěné stavby v pohledu na ves (abandonment.md)', () => {
  it('stav a opuštění v panelu, stupeň ve scéně, zbytky padlých model a kronika pádu', () => {
    const s = settled();
    s.livestock = {
      herds: { sheep: 0, goat: 0, pig: 0, cow: 0 },
      young: { sheep: 0, goat: 0, pig: 0, cow: 0 },
    };
    const yearDays = 365.25;
    s.sacredBuildings = [
      {
        id: 40,
        kind: 'idol',
        position: { x: 60, z: 0, rotation: 0 },
        builtDay: DAY - 3000,
        // opuštěná před 5 lety z plného stavu – modla padne za 20 let
        wear: { condition: 1, abandonedDay: DAY - Math.round(5 * yearDays) },
      },
    ];
    s.sacredRuins = [
      {
        id: 39,
        kind: 'shrine',
        position: { x: 0, z: 90, rotation: 0 },
        day: DAY - Math.round(4 * yearDays),
      },
    ];
    s.pens = [
      {
        id: 70,
        cell: { x: 2, y: 2 },
        x: -82.5,
        z: -82.5,
        builtDay: DAY - 4000,
        team: null,
        training: null,
        wear: { condition: 0.3 },
      },
    ];
    s.chronicle.push({ day: DAY - 1, kind: 'structure-fell', structure: 'pen', id: 71 });
    const view = buildVillageView(record(s), landscape, DAY);
    const idol = view.sacred.buildings.find((b) => b.id === 40)!;
    expect(idol.abandoned).toBe(true);
    expect(idol.condition).toBeCloseTo(0.75, 2);
    expect(view.scene.sacred!.buildings[0]).toMatchObject({ condition: 0.75, abandoned: true });
    expect(view.scene.sacred!.ruins).toEqual([
      { id: 39, kind: 'shrine', position: { x: 0, z: 90, rotation: 0 }, overgrowth: 0.2 },
    ]);
    expect(view.pens[0]).toMatchObject({ condition: 0.3, abandoned: false });
    expect(view.scene.pens![0]).toMatchObject({ condition: 0.3, stocked: false });
    const fell = view.chronicle.find((e) => e.kind === 'structure-fell')!;
    expect(fell.structure).toBe('pen');
    expect(fell.text).toBe('Opuštěná ohrada se rozpadla.');
  });

  it('oprava (abandonment.md – Oprava): průběh v panelu, studená ohniště svatyně, kronika', () => {
    const s = settled();
    s.sacredBuildings = [
      {
        id: 41,
        kind: 'shrine',
        position: { x: 0, z: 90, rotation: 0 },
        builtDay: DAY - 9000,
        wear: { condition: 0.8 },
      },
    ];
    s.pens = [
      {
        id: 70,
        cell: { x: 2, y: 2 },
        x: -82.5,
        z: -82.5,
        builtDay: DAY - 4000,
        team: null,
        training: null,
        wear: { condition: 0.3 },
      },
    ];
    const repair = (id: number, structure: 'shrine' | 'pen', from: number, done: number) => ({
      id,
      kind: 'repair' as const,
      startedDay: DAY - 10,
      cost: 10,
      done,
      dwellingType: null,
      position: null,
      dwellingId: null,
      fieldId: null,
      repair: { structure, id: structure === 'shrine' ? 41 : 70, from },
    });
    s.constructions.push(repair(500, 'shrine', 0.6, 5), repair(501, 'pen', 0.3, 0));
    s.chronicle.push({ day: DAY - 1, kind: 'structure-repaired', structure: 'idol', id: 40 });
    const view = buildVillageView(record(s), landscape, DAY);
    const shrine = view.sacred.buildings.find((b) => b.id === 41)!;
    expect(shrine).toMatchObject({ condition: 0.8, abandoned: false, repair: 0.5 });
    expect(view.pens[0]).toMatchObject({ condition: 0.3, repair: 0 });
    // stav roste s prací, ohniště se rozhoří až po opravě
    expect(view.scene.sacred!.buildings[0]).toMatchObject({ condition: 0.8, repairing: true });
    expect(view.scene.sacred!.buildings[0]).not.toHaveProperty('abandoned');
    const label = view.constructions.find((c) => c.id === 500)!;
    expect(label.label).toBe('Oprava – svatyně');
    const repaired = view.chronicle.find((e) => e.kind === 'structure-repaired')!;
    expect(repaired.structure).toBe('idol');
    expect(repaired.text).toBe('Vesničané modlu znovu usadili a opravili.');
  });
});

describe('buildVillageView – odchod do nové vsi (migration.md – fáze 3 a 4)', () => {
  it('opuštěná ves: roky, žádné stavby k nabídce, domy chátrají podle dne odchodu', () => {
    const s = settled();
    s.people = [];
    s.abandonedDay = DAY;
    const view = buildVillageView(record(s), landscape, DAY + 2 * 365);
    expect(view.abandoned).toEqual({ foundedYear: 503, abandonedYear: 503, years: 0 });
    expect(view.extinct).toBeNull();
    expect(view.scene.dwellings[0]!.condition).toBeLessThan(1);
    const later = buildVillageView(record(s), landscape, DAY + 6 * 365);
    expect(later.scene.dwellings).toEqual([]);
    expect(later.scene.ruins?.length).toBe(1);
  });

  it('lidé na cestě: kam a za kolik dní, ves zatím bez staveb', () => {
    const s = state();
    s.constructions = [];
    s.journey = { direction: 'N', departedDay: DAY, arrivalDay: DAY + 2 };
    const view = buildVillageView(record(s), landscape, DAY + 1);
    expect(view.journey).toEqual({
      direction: 'N',
      arrivalDay: DAY + 2,
      arrived: false,
      daysLeft: 1,
    });
    expect(view.scene.dwellings).toEqual([]);
  });

  it('vlastní vsi na sousedních mapách po směrech blokují odchod tím směrem', () => {
    const view = buildVillageView(record(settled()), landscape, DAY, { ownMaps: { S: 'Budeč' } });
    expect(view.leave.directions.find((d) => d.direction === 'S')!.blocked).toMatch(/Budeč/);
  });
});

describe('buildVillageView – tesař a vozy (wagons.md)', () => {
  /** Ves s tesařem (id 50) a rozdělaným dvoukolákem, ohradou se spřežením a vozem na svozu. */
  const carpenterVillage = (): VillageState => {
    const s = settled();
    s.dwellings.push({
      id: 50,
      type: 'polozemnice',
      builtDay: DAY,
      condition: 1,
      position: { x: 40, z: 0, rotation: 0 },
      workshop: {
        craft: 'carpenter',
        felling: null,
        fuelKg: 0,
        activity: 'producing',
        cart: { kind: 'two-wheel', done: 10 },
        woodworkCoverage: 0.5,
      },
    });
    s.people.push({ id: 90, bornDay: DAY - 9000, dwellingId: 50 });
    s.pens = [
      {
        id: 900,
        cell: { x: 3, y: 4 },
        x: 50,
        z: 60,
        builtDay: DAY - 800,
        team: { readyDay: DAY - 10 },
        training: null,
      },
    ];
    s.carts = [{ id: 1, kind: 'two-wheel', builtDay: DAY - 365 }];
    s.crafts = { charcoalKg: 0, potteryKg: 0, woodToolsKg: 12 };
    s.labor = {
      day: DAY,
      shares: [{ activity: 'haul', target: { kind: 'field', id: 1 }, manDays: 2, carts: 1 }],
    };
    return s;
  };

  it('scéna: rozdělaný vůz u tesaře po fázích a stoh sena u ohrady podle zásoby (úloha 11)', () => {
    const s = carpenterVillage();
    const yard = (v: VillageState): unknown =>
      buildVillageView(record(v), landscape, DAY).scene.dwellings.find((d) => d.id === 50)?.yard;
    // 10 z 25 člověkodní – korba bez kol
    expect(yard(s)).toEqual({ cart: { kind: 'two-wheel', stage: 1 } });
    s.dwellings.find((d) => d.id === 50)!.workshop!.cart = { kind: 'two-wheel', done: 20 };
    expect(yard(s)).toEqual({ cart: { kind: 'two-wheel', stage: 2 } });
    // stoh u hotové ohrady: bez sena žádný, plná zásoba na zimu plný
    const hayOf = (kg: number): number | undefined => {
      s.hay = { kg, mowing: null };
      return buildVillageView(record(s), landscape, DAY).scene.pens![0]!.hay;
    };
    expect(hayOf(0)).toBe(0);
    expect(hayOf(500)).toBe(2);
    expect(hayOf(1600)).toBe(3);
  });

  it('dílna tesaře: rozdělaný vůz, pokrytí staveb, vozy a dřevěné nářadí v řemeslech', () => {
    const view = buildVillageView(record(carpenterVillage()), landscape, DAY);
    const workshop = view.crafts.workshops.find((w) => w.dwellingId === 50)!;
    expect(workshop.craft).toBe('carpenter');
    expect(workshop.carpenter).toEqual({
      cart: { kind: 'two-wheel', progress: 0.4 },
      timber: 0,
      woodworkCoverage: 0.5,
      // vůz ještě nečeká na kování (wagons.md – Kování vozů)
      iron: null,
    });
    expect(view.crafts.present).toBe(true);
    expect(view.crafts.stocks.woodToolsKg).toBe(12);
    expect(view.crafts.carts).toEqual([{ id: 1, kind: 'two-wheel', condition: 0.9, away: false }]);
    expect(view.crafts.cartTargets).toEqual({ 'two-wheel': 1, 'four-wheel': 0 });
    // tesař netopí – dílna nekouří; model zatím polozemnice (scéna)
    expect(view.scene.dwellings.find((d) => d.id === 50)).toMatchObject({ craft: 'carpenter' });
    expect(view.scene.dwellings.find((d) => d.id === 50)?.working).toBeUndefined();
  });

  it('spřežení na poli (oxen.md – Spřežení zůstane na poli): výjezd, stání u čela a návrat', () => {
    const s = carpenterVillage();
    s.season = {
      startDay: DAY - 30,
      ard: true,
      crops: [{ crop: 'spring', ...createCropWork(s.parts, DAY - 30, 0, true) }],
    };
    const plough = springCrop(s.season).plough!;
    const legs = (): ScenePloughLegs | undefined => routedScene(s).ploughLegs;
    // den, jehož práci scéna ukazuje (poslední dopočítaný)
    const today = s.lastDay;
    // doma – žádné cesty
    expect(legs()).toBeUndefined();
    // na poli v den bez orby – stojí u čela orby
    plough.trip = { block: 0, costM: 30, arrived: { day: today - 3, from: null } };
    expect(legs()?.stand).toBeDefined();
    expect(legs()?.out).toBeUndefined();
    // v den výjezdu cesta z ohrady vozovou sítí, ne stání
    plough.trip = { block: 0, costM: 30, arrived: { day: today, from: null } };
    expect(legs()?.stand).toBeUndefined();
    expect(legs()?.out?.length).toBeGreaterThanOrEqual(2);
    // v den návratu cesta od bloku do ohrady
    plough.trip = { block: 0, costM: 30, arrived: { day: today - 3, from: null }, home: today };
    const home = legs()?.home;
    expect(home?.length).toBeGreaterThanOrEqual(2);
    expect(legs()?.out).toBeUndefined();
  });

  it('ohrada volů: voli vsi, místa, kolik volů ves chce, páry s rádlem a vozy (oxen.md)', () => {
    const view = buildVillageView(record(carpenterVillage()), landscape, DAY);
    expect(view.oxen).toEqual({
      trained: 2,
      training: 0,
      places: 6,
      wanted: 2,
      overRoom: false,
      ploughPairs: 1,
      teams: 1,
      ards: 1,
      carts: { 'two-wheel': 1, 'four-wheel': 0 },
      cartTargets: { 'two-wheel': 1, 'four-wheel': 0 },
    });
    expect(view.pens[0]).toMatchObject({ species: 'team', places: 6, animals: 2, oxen: 2 });
    expect(view.scene.ploughPairs).toBe(1);
    expect(view.scene.pens![0]).toMatchObject({ oxen: 2, trainees: 0 });
    // ves bez ohrady volů údaj nemá
    const plain = buildVillageView(record(settled()), landscape, DAY);
    expect(plain.oxen).toBeUndefined();
    expect(plain.scene.ploughPairs).toBeUndefined();
  });

  it('vozy ve scéně stojí u ohrady se spřežením a nesou cíl svozu dne', () => {
    const view = buildVillageView(record(carpenterVillage()), landscape, DAY);
    expect(view.scene.carts).toEqual([
      {
        id: 1,
        kind: 'two-wheel',
        x: 50,
        z: 60,
        condition: 0.9,
        job: { activity: 'haul', target: { kind: 'field', id: 1 }, load: 'sheaves' },
      },
    ]);
    expect(buildVillageView(record(settled()), landscape, DAY).scene.carts).toBeUndefined();
  });

  it('vůz na svozu nese trasu dne vozovou sítí od ohrady k dílu na čele žně (fáze 3)', async () => {
    const s = carpenterVillage();
    const part = s.parts.find((p) => p.cell?.x === 11)!;
    s.labor = {
      day: DAY,
      shares: [
        {
          activity: 'haul',
          target: { kind: 'field', id: part.fieldId, parts: [part.id] },
          manDays: 2,
          carts: 1,
        },
      ],
    };
    const view = { scene: routedScene(s) };
    const cart = view.scene.carts![0]!;
    expect(cart.job).toMatchObject({ activity: 'haul', load: 'sheaves' });
    const route = cart.route!;
    expect(route.length).toBeGreaterThanOrEqual(2);
    expect(route.length).toBeLessThanOrEqual(80);
    // začíná u ohrady (vyjede do 15 m od jejího středu), končí u dílu (do CARTS.reachM)
    const first = route[0]!;
    const last = route[route.length - 1]!;
    expect(Math.hypot(first.x - 50, first.z - 60)).toBeLessThanOrEqual(16);
    const target = view.scene.fields.flatMap((f) => f.parts).find((p) => p.id === part.id)!;
    expect(Math.hypot(last.x - target.x, last.z - target.z)).toBeLessThanOrEqual(10);
    // táž trasa, jakou dřív počítal server ze stavu vsi (villageCartRoutes) – jen ji počítá prohlížeč
    const server = villageCartRoutes(s, DAY, landscape, obstaclesOf(landscape), 'two-wheel', [
      { x: target.x, z: target.z, reachM: CARTS.reachM },
    ])![0]!;
    expect(route).toEqual(simplifiedRoute(server.points));
    // server trasu neposílá – jen cíl a vstup tras
    const sent = buildVillageView(record(s), landscape, DAY).scene;
    expect(sent.carts![0]!.route).toBeUndefined();
    expect(sent.carts![0]!.goal).toBeDefined();
    expect(sent.cartWorld).toBeDefined();
    // po cm
    for (const p of route) {
      expect(Math.round(p.x * 100)).toBeCloseTo(p.x * 100, 6);
      expect(Math.round(p.z * 100)).toBeCloseTo(p.z * 100, 6);
    }
    // bez humna vůz veze snopy zpět k ohradě; s hotovým humnem plný k humnu a odtud k ohradě
    // (villagers.md – Fáze činností)
    expect(cart.viaRoute).toBeUndefined();
    s.threshingFloors = [{ id: 90, position: { x: 70, z: 75, rotation: 0 }, builtDay: 1 }];
    expect(buildVillageView(record(s), landscape, DAY).scene.carts![0]!.goal!.via).toEqual({
      to: { x: 70, z: 75 },
      reachM: 9,
    });
    const via = routedScene(s).carts![0]!.viaRoute!;
    expect(Math.hypot(via.drop.x - 70, via.drop.z - 75)).toBeLessThanOrEqual(9);
    expect(via.points[0]).toEqual(route[route.length - 1]);
    const end = via.points[via.points.length - 1]!;
    expect(Math.hypot(end.x - first.x, end.z - first.z)).toBeLessThanOrEqual(4);
    // rozestavěné humno – jako bez humna
    s.threshingFloors = [{ id: 90, position: { x: 70, z: 75, rotation: 0 }, builtDay: null }];
    expect(routedScene(s).carts![0]!.viaRoute).toBeUndefined();
    delete s.threshingFloors;
    // seč – seno, klády ke stavbě; vůz bez úlohy trasu nemá
    s.labor.shares[0] = {
      activity: 'haul',
      target: { kind: 'meadow', cells: [{ x: 11, y: 9 }] },
      manDays: 2,
      carts: 1,
    };
    const mowing = routedScene(s).carts![0]!;
    expect(mowing.job?.load).toBe('hay');
    expect(mowing.route?.length).toBeGreaterThanOrEqual(2);
    // tytéž trasy z Web Workeru (cart-routes.worker.ts) i bez něj (hlavní vlákno)
    const viewed = JSON.parse(
      JSON.stringify(buildVillageView(record(s), landscape, DAY).scene),
    ) as SceneVillage;
    const request = cartRoutesRequest(viewed)!;
    const plain = (await cartRouter({} as LandscapeTransfer, landscape).routes(request))!;
    expect(withCartRouteResult(viewed, plain)).toEqual(routedScene(s));
    const fake = await fakeWorkerRoutes(landscape, [request, request]);
    expect(fake).toEqual([plain, plain]);
    s.labor.shares = [];
    expect(routedScene(s).carts![0]!.route).toBeUndefined();
  });

  it('vůz mimo svoz (Co vozy vozí): uhlí a osivo jako zboží, osivo tam, voda; trasa k milíři', () => {
    const s = carpenterVillage();
    const part = s.parts.find((p) => p.cell?.x === 11)!;
    const job = (share: LaborShare): NonNullable<NonNullable<VillageView['scene']['carts']>[0]> => {
      s.labor = { day: DAY, shares: [share] };
      return routedScene(s).carts![0]!;
    };
    const charcoal = job({
      activity: 'haul',
      target: { kind: 'kiln', id: 50, x: 20, z: 20 },
      manDays: 0.05,
      carts: 1,
      job: 'charcoal',
    });
    expect(charcoal.job).toMatchObject({ load: 'goods' });
    expect(charcoal.job?.outbound).toBeUndefined();
    const route = charcoal.route!;
    expect(route.length).toBeGreaterThanOrEqual(2);
    const last = route[route.length - 1]!;
    expect(Math.hypot(last.x - 20, last.z - 20)).toBeLessThanOrEqual(CART_JOBS.charcoal.reachM);
    const seed = job({
      activity: 'haul',
      target: { kind: 'field', id: part.fieldId, parts: [part.id] },
      manDays: 0.2,
      carts: 1,
      job: 'seed',
    });
    expect(seed.job).toMatchObject({ load: 'goods', outbound: true });
    const water = job({
      activity: 'haul',
      target: { kind: 'water', x: 30, z: 0 },
      manDays: 0.1,
      carts: 1,
      job: 'water',
    });
    expect(water.job).toMatchObject({ load: 'water', target: { kind: 'water' } });
    // ruda z rudiště (crafts.md – Uhlí a ruda kováře) – hromada rudy na korbě, trasa k rudišti
    const ore = job({
      activity: 'haul',
      target: { kind: 'ore', id: 50, x: 20, z: -20 },
      manDays: 0.05,
      carts: 1,
      job: 'ore',
    });
    expect(ore.job).toMatchObject({ load: 'ore', target: { kind: 'ore' } });
    const oreRoute = ore.route!;
    const end = oreRoute[oreRoute.length - 1]!;
    expect(Math.hypot(end.x - 20, end.z + 20)).toBeLessThanOrEqual(CART_JOBS.ore.reachM);
  });

  it('vůz s kamenem (wagons.md – Co vozy vozí, bod 5): z lomu na stavbu, trasa od stavby k lomu', () => {
    const s = carpenterVillage();
    s.quarries = [{ outcropId: 77, x: 30, z: -25, rotation: 0, builtDay: DAY - 100 }];
    s.constructions.push({
      id: 98,
      kind: 'rebuild',
      startedDay: DAY,
      cost: 220,
      done: 10,
      dwellingType: 'polozemnice',
      position: { x: 7.5, z: 7.5, rotation: Math.PI },
      plot: { cell: { x: 8, y: 8 }, variant: 'center' },
      dwellingId: s.dwellings[0]!.id,
      fieldId: null,
      // uložená jízda jádra z lomu ke stavbě (`stoneCartDrive`)
      stoneCart: { costM: 40, x: 0, z: 10 },
    });
    const stone: LaborShare = {
      activity: 'haul',
      target: { kind: 'quarry', id: 77 },
      manDays: 0.3,
      carts: 1,
      job: 'stone',
      construction: 98,
    };
    s.labor = { day: DAY, shares: [stone] };
    const cart = buildVillageView(record(s), landscape, DAY).scene.carts![0]!;
    expect(cart.job).toMatchObject({
      activity: 'haul',
      load: 'stone',
      construction: 98,
      target: { kind: 'quarry', id: 77 },
    });
    // z lomu, obráceně (od stavby k lomu); ke hromadě kamene, jinak ke konci uložené jízdy
    expect(cart.goal).toMatchObject({
      from: { x: 30, z: -25 },
      reverse: true,
      anyOf: [{ x: 0, z: 10 }],
    });
    const route = routedScene(s).carts![0]!.route!;
    expect(route.length).toBeGreaterThanOrEqual(2);
    const first = route[0]!;
    const last = route[route.length - 1]!;
    expect(Math.hypot(last.x - 30, last.z + 25)).toBeLessThan(
      Math.hypot(first.x - 30, first.z + 25),
    );
    // bez podílu vůz s kamenem nejede
    s.labor.shares = [];
    expect(routedScene(s).carts![0]!.job).toBeNull();
    // stavba bez uložené jízdy (jádro: nedojede) – vůz nejede
    s.labor.shares = [stone];
    s.constructions.find((c) => c.id === 98)!.stoneCart = null;
    expect(routedScene(s).carts![0]!.route).toBeUndefined();
  });

  it('rudiště a jámy po rudě (crafts.md – Uhlí a ruda kováře): hromada, zarůstání po dvacetinách', () => {
    const s = carpenterVillage();
    const smith = s.dwellings.find((d) => d.id === 50)!;
    smith.workshop = {
      ...smith.workshop!,
      craft: 'smith',
      oreKg: 20,
      oreSite: { x: 30, z: -40, minedKg: 400, day: DAY - 100, walkM: 80 },
      oreBatch: { kg: 400, dug: 400, heap: 391.6, cart: true },
    };
    s.orePits = [
      { x: 31, z: -41, smithId: 50, kg: 400.4, day: DAY - 10 },
      { x: 28, z: -38, smithId: 50, kg: 36, day: DAY - 5 * 365 },
    ];
    const scene = routedScene(s);
    expect(scene.oreSites).toEqual([
      { dwellingId: 50, x: 30, z: -40, heapKg: 392, digging: false },
    ]);
    expect(scene.orePits).toEqual([
      { x: 31, z: -41, kg: 400, overgrowth: 0 },
      { x: 28, z: -38, kg: 36, overgrowth: 0.5 },
    ]);
  });

  it('domácnosti pro provoz na cestách: lidé po obydlích, vodu vzdálených přivezl vůz (villagers.md)', () => {
    const s = carpenterVillage();
    // obydlí 50 (dílna tesaře) daleko od vody, ostatní blízko – vůz veze napřed nejvzdálenějším
    for (const d of s.dwellings) d.waterWalkM = d.id === 50 ? 600 : 60;
    s.waterCart = { key: 'test', drive: { costM: 150, x: 30, z: 0 } };
    s.labor = {
      day: DAY,
      shares: [
        { activity: 'domestic', target: { kind: 'village' }, manDays: 2 },
        {
          activity: 'haul',
          target: { kind: 'water', x: 30, z: 0 },
          manDays: 0.1,
          carts: 1,
          job: 'water',
        },
      ],
    };
    const homes = routedScene(s).labor!.homes!;
    const count = (id: number): number => s.people.filter((p) => p.dwellingId === id).length;
    for (const h of homes) expect(h.people).toBe(count(h.id));
    expect(homes.map((h) => h.id).sort()).toEqual(
      [...new Set(s.people.map((p) => p.dwellingId))].filter((id) => count(id) > 0).sort(),
    );
    expect(homes.find((h) => h.id === 50)?.cartWater).toBe(1);
    // blízko vody se pěšky vyplatí víc než vozem – nese si ji sama
    for (const h of homes.filter((h) => h.id !== 50)) expect(h.cartWater).toBeUndefined();
    // bez vozu s vodou nikomu nic
    s.labor.shares = s.labor.shares.slice(0, 1);
    const plain = buildVillageView(record(s), landscape, DAY).scene.labor!.homes!;
    expect(plain.every((h) => h.cartWater === undefined)).toBe(true);
  });

  it('kronika – tesař vyrobil vůz, vůz dosloužil', () => {
    expect(chronicleText({ day: DAY, kind: 'cart-made', cart: 'two-wheel' }, 'Libice')).toBe(
      'Tesař vyrobil dvoukolák.',
    );
    expect(chronicleText({ day: DAY, kind: 'cart-worn-out', cart: 'four-wheel' }, 'Libice')).toBe(
      'Čtyřkolák dosloužil – tesař vyrobí nový.',
    );
  });
});

describe('placementVillageFromScene – stavby na poli založeném v lese (Martin 19. 10. 2026)', () => {
  // „pokud jsem pole založil v lese, tak na něm nemohu postavit kovárnu“ – kurzor v prohlížeči
  // (ves ze scény) i server (stav vsi) mají stejnou kontrolu: pole patří poli, za les se neplatí
  const forest: Landscape = { ...landscape, surface: new Uint8Array(SIZE * SIZE).fill(1) };
  const s = state();
  const view = buildVillageView(record(s), forest, DAY);
  const browser = placementVillageFromScene(view.scene);
  const server = placementVillageOf(s, DAY);
  // díly pole na políčkách (8–12, 8) = svět x 0–75, z 0–15
  const center = tileCenterWorld(forest, 10, 8);
  const position = { x: center.x, z: center.z, rotation: 0 };

  it('kovárna, modla i pozemek projdou – v prohlížeči stejně jako na serveru', () => {
    for (const village of [browser, server]) {
      const smithy = checkWorkshopPlacement(forest, village, 'smith', position);
      expect(smithy.ok).toBe(true);
      expect(smithy.reason).toBeNull();
      expect(smithy.warning).toContain('Pole se zmenší');
      const idol = checkSacredBuildingPlacement(forest, village, 'idol', position);
      expect(idol).toMatchObject({ ok: true, reason: null, obstacleCost: 0 });
      const plot = checkPlotPlacement(forest, village, 'polozemnice', {
        cell: { x: 10, y: 8 },
        variant: 'center',
      });
      expect(plot).toMatchObject({ ok: true, reason: null, obstacleCost: 0 });
    }
    expect(checkWorkshopPlacement(forest, browser, 'smith', position).obstacleCost).toBeCloseTo(
      checkWorkshopPlacement(forest, server, 'smith', position).obstacleCost,
    );
  });
});

describe('kronika – nákup u sousedů (crafts.md)', () => {
  // seed vsi 4: soused na severovýchodě je Sedlec, seed 5 Hrušov, seed 10 na severu Mokrá
  const bought = (
    pay: { grainKg?: number; legumesKg?: number },
    get: { toolsKg?: number; potteryKg?: number; woodToolsKg?: number },
    direction: 'NE' | 'N' = 'NE',
  ): ChronicleEvent => ({ day: DAY, kind: 'crafts-bought', direction, get, pay });

  it('směna jménem obyvatel obou vsí, obě strany i s množstvím (Martin 14. 11. 2026)', () => {
    expect(
      chronicleText(bought({ grainKg: 575 }, { toolsKg: 9, woodToolsKg: 30 }), 'Libice', 4),
    ).toBe('Libičtí směnili 575 kg obilí za 9 kg nástrojů a 30 kg dřevěného nářadí se Sedleckými.');
    // zbytek pod půl kila se nepíše, půl kila je 1 kg
    expect(
      chronicleText(
        bought({ grainKg: 393.6, legumesKg: 0.3 }, { potteryKg: 120.4, woodToolsKg: 0.6 }),
        'Vlkov',
        5,
      ),
    ).toBe(
      'Vlkovští směnili 394 kg obilí za 120 kg keramiky a 1 kg dřevěného nářadí s Hrušovskými.',
    );
  });

  it('jméno, které vzor nezná, i bez seedu vsi – opisem', () => {
    expect(
      chronicleText(bought({ grainKg: 50, legumesKg: 20 }, { potteryKg: 10 }, 'N'), 'Nová Ves', 10),
    ).toBe(
      'Obyvatelé vsi Nová Ves směnili 50 kg obilí a 20 kg luštěnin za 10 kg keramiky s obyvateli vsi Mokrá.',
    );
    expect(chronicleText(bought({ grainKg: 50 }, { potteryKg: 10 }), 'Vlkov')).toBe(
      'Vlkovští směnili 50 kg obilí za 10 kg keramiky s obyvateli sousední vsi.',
    );
  });

  it('koupený vůz napřed (crafts.md – Nákup u sousedů, Vozy)', () => {
    const cart = (get: { woodToolsKg?: number }): ChronicleEvent => ({
      day: DAY,
      kind: 'crafts-bought',
      direction: 'NE',
      get,
      pay: { grainKg: 307.2 },
      cart: 'two-wheel',
    });
    expect(chronicleText(cart({}), 'Libice', 4)).toBe(
      'Libičtí směnili 307 kg obilí za dvoukolák se Sedleckými.',
    );
    expect(chronicleText(cart({ woodToolsKg: 30 }), 'Libice', 4)).toBe(
      'Libičtí směnili 307 kg obilí za dvoukolák a 30 kg dřevěného nářadí se Sedleckými.',
    );
  });
});

describe('kronika – chybí osivo (fields.md – Osivo pro ves bez zásob)', () => {
  it('bez nákupu jen kolik chybí; starší zápisy s důvodem beze změny (markets.md – Pravidla 1)', () => {
    const short = (reason?: 'pay' | 'supply'): ChronicleEvent => ({
      day: DAY,
      kind: 'seed-short',
      shortKg: 412.4,
      ...(reason ? { reason } : {}),
    });
    expect(chronicleText(short(), 'Vlkov')).toBe(
      'Na setí chybí 412 kg osiva – díly bez osiva vesničané nezasejí.',
    );
    expect(chronicleText(short('pay'), 'Vlkov')).toBe(
      'Na setí chybí 412 kg osiva a vesničané nemají čím ho u sousedů zaplatit – díly bez osiva nezasejí.',
    );
    expect(chronicleText(short('supply'), 'Vlkov')).toBe(
      'Na setí chybí 412 kg osiva a sousedé letos víc obilí nemají – díly bez osiva vesničané nezasejí.',
    );
  });
});

describe('kronika – kování koní (horses.md – Kování)', () => {
  it('vlastní kovář, kovář ze sousední vsi jménem, starší zápis bez směru', () => {
    const shod = (own: boolean, direction?: 'NE'): ChronicleEvent => ({
      day: DAY,
      kind: 'horses-shod',
      horses: 2,
      own,
      ...(direction ? { direction } : {}),
    });
    expect(chronicleText(shod(true), 'Vlkov', 5)).toBe('Kovář okul koně.');
    expect(chronicleText(shod(false, 'NE'), 'Vlkov', 5)).toBe('Kovář z Hrušova okul koně.');
    expect(chronicleText(shod(false, 'NE'), 'Vlkov', 4)).toBe('Kovář ze Sedlce okul koně.');
    expect(chronicleText(shod(false), 'Vlkov', 5)).toBe('Kovář z jiné vsi okul koně.');
  });
});

describe('buildVillageView – klučení lesa po fázích', () => {
  /** Ves, jejíž první díl se zakládá v lese: stav `felled` stromů a `felledDay` zadává test. */
  const clearingState = (clearing: { felled: number; felledDay?: number }): VillageState => {
    const s = state();
    const part = s.parts[0]!;
    part.state = 'founding';
    part.surface = 'forest';
    part.foundingCost = 10;
    part.foundingDone = clearing.felledDay === undefined ? 2 : 7;
    part.clearing = {
      fell: [
        { id: 1, log: true },
        { id: 2, log: false },
        { id: 3, log: true },
      ],
      felled: clearing.felled,
      burnCost: 4,
      ...(clearing.felledDay !== undefined ? { felledDay: clearing.felledDay } : {}),
    };
    return s;
  };

  it('kácení: fáze a kolik stromů zbývá, pole počítá čtverce po fázích', () => {
    const view = buildVillageView(record(clearingState({ felled: 1 })), landscape, DAY);
    const field = view.fields[0]!;
    expect(field.parts[0]!.founding?.clearing).toEqual({ stage: 'fell', treesLeft: 2 });
    expect(field.clearing).toEqual({ fell: 1, dry: 0, burn: 0 });
  });

  it('schnutí: den, od kterého se pálí; po dohoření práce se zbytek pálí v okně', () => {
    const view = buildVillageView(
      record(clearingState({ felled: 3, felledDay: DAY })),
      landscape,
      DAY + 1,
    );
    const clearing = view.fields[0]!.parts[0]!.founding?.clearing;
    expect(clearing?.stage).toBe('dry');
    expect(clearing?.treesLeft).toBe(0);
    expect(clearing?.burnFrom).toBeGreaterThan(DAY + 1);
    expect(view.fields[0]!.clearing?.dry).toBe(1);
  });

  it('díl bez fází klučení nenese údaj o klučení', () => {
    const view = buildVillageView(record(), landscape, DAY);
    expect(view.fields[0]!.clearing).toBeUndefined();
    expect(view.fields[0]!.parts.every((p) => p.founding?.clearing === undefined)).toBe(true);
  });
});

describe('návštěvy vedlejších manželek vojvody (lord.md – Rod vojvody, Manželky)', () => {
  const w = (id: number, dwellingId: number): { id: number; dwellingId: number } => ({
    id,
    dwellingId,
  });
  it('v pořadí podle id (scéna je střídá po cyklech), manželky v dvorci se nenavštěvují', () => {
    const wives = [w(30, 4), w(12, 2), w(20, 3), w(11, 1)];
    expect(visitedWives(wives, 1).map((x) => x.id)).toEqual([12, 20, 30]);
  });
  it('bez vedlejších manželek mimo dvorec nikdo', () => {
    expect(visitedWives([], 1)).toEqual([]);
    expect(visitedWives([w(11, 1)], 1)).toEqual([]);
  });
});

describe('manorHousehold (ženy rodiny u dvorce)', () => {
  const w = (id: number, dwellingId: number): { id: number; dwellingId: number } => ({
    id,
    dwellingId,
  });
  it('žena elity z vlastního domu se u dvorce nekreslí, žena dvorce ano', () => {
    const household = [w(9, 1), w(4, 7), w(2, 1)];
    expect(manorHousehold(household, new Set(), 1)).toEqual([2, 9]);
  });
  it('žena na poli u dvorce nestojí', () => {
    expect(manorHousehold([w(2, 1), w(9, 1)], new Set([2]), 1)).toEqual([9]);
  });
});

describe('buildVillageView – svíčky (hides-honey.md – Spotřeba vosku – svíčky)', () => {
  it('candles ze souhrnu jádra se přenese – dvorec bez vosku nechybí (svítí loučemi)', () => {
    const s = settled();
    // Martin 7. 12. 2026: „Dvorec může svítit loučemi, kahany atd.“ – červená jen za kostel
    expect(buildVillageView(record(s), landscape, DAY).candles).toEqual({
      stockKg: 0,
      churchKgPerYear: 0,
      manorKgPerYear: 1,
      missing: false,
    });
    s.wares = { hides: 0, sheepFurs: 0, wildFurs: 0, honeyKg: 0, waxKg: 5 };
    expect(buildVillageView(record(s), landscape, DAY).candles).toEqual({
      stockKg: 5,
      churchKgPerYear: 0,
      manorKgPerYear: 1,
      missing: false,
    });
  });

  it('ves bez potřeby svíček (nikdo nežije ve dvorci) klíč nemá', () => {
    const s = settled();
    s.people = [];
    expect('candles' in buildVillageView(record(s), landscape, DAY)).toBe(false);
  });
});

describe('buildVillageView – luk, toulec a dílna lukaře (archery.md – Co hráč vidí)', () => {
  /** Ves s dílnou lukaře (id 50) – lukař 90 s lukem a 16 šípy; hroty a zásoba luků a šípů. */
  const archeryVillage = (): VillageState => {
    const s = settled();
    s.dwellings.push({
      id: 50,
      type: 'zemnice',
      builtDay: DAY,
      condition: 1,
      position: { x: 40, z: 0, rotation: 0 },
      workshop: { craft: 'bowyer', felling: null, fuelKg: 0, activity: 'training' },
    });
    s.people.push({
      id: 90,
      bornDay: DAY - 9000,
      dwellingId: 50,
      sex: 'male',
      hasBow: true,
      quiver: 16,
      arms: { bow: 32.4, combat: 0, riding: 0 },
    });
    s.crafts = { charcoalKg: 0, potteryKg: 0, arrowheads: 30 };
    s.arms = { bows: 3, arrows: 48 };
    s.labor = { day: DAY, shares: [] };
    return s;
  };

  it('člověk s lukem: toulec 16 z 24, mez 1 ze 4 a dovednost luku v pohledu', () => {
    const view = buildVillageView(record(archeryVillage()), landscape, DAY);
    const man = view.scene.labor?.persons?.find((p) => p.id === 90);
    expect(man?.bow).toEqual({ quiver: 16, capacity: 24, minChance: 0.25 });
    expect(man?.arms?.bow).toBe(32);
    // lukař v dílně luk dělá a nosí – bez luku by byl `noBow`
    expect(man?.noBow).toBeUndefined();
  });

  it('dílna lukaře: činnost výcviku, co ves chce, zásoba luků a šípů a hroty v dílně', () => {
    const view = buildVillageView(record(archeryVillage()), landscape, DAY);
    const workshop = view.crafts.workshops.find((w) => w.dwellingId === 50)!;
    expect(workshop.craft).toBe('bowyer');
    expect(workshop.activity).toBe('training');
    expect(workshop.bowyer).toEqual({
      wanted: expect.objectContaining({ bows: expect.any(Number), arrows: expect.any(Number) }),
      bows: 3,
      arrows: 48,
      arrowheads: 30,
    });
    expect(view.crafts.stocks.arrowheads).toBe(30);
  });

  it('kovárna: hroty k ukování (lukař je potřebuje, v dílně jich chybí)', () => {
    const s = archeryVillage();
    s.crafts = { charcoalKg: 0, potteryKg: 0 };
    // zásoba šípů prázdná – lukař potřebuje všechny šípy a hroty na ně
    s.arms = { bows: 0, arrows: 0 };
    s.dwellings.push({
      id: 51,
      type: 'zemnice',
      builtDay: DAY,
      condition: 1,
      position: { x: 80, z: 0, rotation: 0 },
      workshop: { craft: 'smith', felling: null, fuelKg: 0, activity: 'producing' },
    });
    s.people.push({ id: 91, bornDay: DAY - 9000, dwellingId: 51, sex: 'male' });
    const view = buildVillageView(record(s), landscape, DAY);
    const smith = view.crafts.workshops.find((w) => w.dwellingId === 51)!;
    expect(smith.arrowheads).toBeGreaterThan(0);
    // dílna lukaře hroty nekove
    expect(view.crafts.workshops.find((w) => w.dwellingId === 50)!.arrowheads).toBeUndefined();
  });
});
