import { describe, expect, it } from 'vitest';
import {
  BOATS,
  CURRENT_LAYER_VERSIONS,
  dayIndexOf,
  foundVillage,
  generateLandscape,
  riverNetwork,
  type Landscape,
  type SkeletonSlice,
  type VillageState,
} from '@bohemia/game';
import { sceneExpeditions } from '../caravan-view';
import { boatBuildStage, craftYard, sceneBoats } from '../village-view-crafts';
import { boatAt } from '../scene/boat-layout';
import { craftYardGeometry, craftYardsKey, hasCraftYard } from '../scene/craft-yard-layout';

// Čluny ve scéně (boats.md – Monoxyly; plán Monoxyly a molo, Úloha 11): kotviště u mola, jízda dne
// po řece, výprava člunem a rozdělaný člun u tesaře.

const DAY = dayIndexOf({ year: 602, month: 8, day: 10 });
const SOUTOK: SkeletonSlice = {
  world: 1,
  rivers: [
    { side: 'N', at: 50, widthM: 40, flow: 'in' },
    { side: 'E', at: 64, widthM: 25, flow: 'in' },
    { side: 'S', at: 80, widthM: 45, flow: 'out' },
  ],
  trails: [],
};
const landscape: Landscape = generateLandscape(
  1,
  { ...CURRENT_LAYER_VERSIONS, skeleton: 1 },
  undefined,
  SOUTOK,
);

/** Ves s molem, jehož špice leží na ose řeky (třetina délky první řeky), a `boats` čluny. */
function riverVillage(boats: number): VillageState {
  const net = riverNetwork(landscape)!;
  const axis = net.axes[0]!;
  const v = axis[Math.floor(axis.length / 3)]!;
  const s = foundVillage({ seed: 5, day: DAY, dwellingPosition: { x: 0, z: 0, rotation: 0 } });
  // rotace 0: molo míří po +z, špice 8 m za pevným koncem
  s.piers = [{ id: 4, position: { x: v.x, z: v.z - 8, rotation: 0 }, builtDay: DAY - 20 }];
  s.boats = Array.from({ length: boats }, (_, i) => ({ id: i + 1, builtDay: DAY - 30 }));
  return s;
}

describe('čluny ve scéně', () => {
  it('bez mola, bez člunů a na mapě bez řeky nic nebo jen kotvící', () => {
    const s = riverVillage(2);
    expect(sceneBoats({ ...s, piers: [] }, DAY, landscape, [])).toEqual([]);
    expect(sceneBoats({ ...s, boats: [] }, DAY, landscape, [])).toEqual([]);
  });

  it('kotvící čluny stojí u mola a mají každý své místo', () => {
    const boats = sceneBoats(riverVillage(3), DAY, landscape, []);
    expect(boats.map((b) => b.id)).toEqual([1, 2, 3]);
    expect(boats.every((b) => b.job === null && b.route === undefined)).toBe(true);
    expect(new Set(boats.map((b) => `${b.moor.x.toFixed(2)}:${b.moor.z.toFixed(2)}`)).size).toBe(3);
    expect(boatAt(boats[0]!, 99)).toMatchObject({ ...boats[0]!.moor, moving: false });
  });

  it('člun na jízdě dne pluje po řece k místu práce a zpět', () => {
    const s = riverVillage(2);
    const net = riverNetwork(landscape)!;
    const axis = net.axes[0]!;
    const far = axis[Math.floor((axis.length * 2) / 3)]!;
    s.labor = {
      shares: [
        {
          activity: 'haul',
          target: { kind: 'kiln', id: 1, x: far.x + 3, z: far.z },
          manDays: 1,
          boat: true,
          job: 'charcoal',
        },
      ],
    } as unknown as VillageState['labor'];
    const [first, second] = sceneBoats(s, DAY, landscape, []);
    expect(second!.job).toBeNull();
    expect(first!.job).toMatchObject({ activity: 'haul' });
    expect(first!.route!.length).toBeGreaterThanOrEqual(3);
    // down[i] = úsek i → i + 1
    expect(first!.down).toHaveLength(first!.route!.length - 1);
    // trasa začíná u kotviště a končí na břehu u cíle
    expect(first!.route![0]).toEqual({ x: first!.moor.x, z: first!.moor.z });
    const end = first!.route![first!.route!.length - 1]!;
    expect(Math.hypot(end.x - far.x, end.z - far.z)).toBeLessThan(60);
    expect(boatAt(first!, 1)!.moving).toBe(true);
  });

  it('člun na výpravě odpluje po proudu k okraji mapy', () => {
    const s = riverVillage(2);
    s.trade = {
      expeditions: [{ id: 9, kind: 'market', boats: [2], carts: [] }],
    } as unknown as VillageState['trade'];
    const boats = sceneBoats(s, DAY, landscape, []);
    const away = boats.find((b) => b.id === 2)!;
    expect(away.job).toEqual({ activity: 'trade' });
    expect(away.route!.length).toBeGreaterThanOrEqual(2);
    expect(boats.find((b) => b.id === 1)!.job).toBeNull();
  });
});

describe('člun otočené výpravy (trade.md – Návrat výpravy, tlačítko Domů)', () => {
  const turnedTrip = (turnedDay: number): VillageState['trade'] =>
    ({
      expeditions: [{ id: 9, kind: 'market', boats: [2], carts: [], market: { turnedDay } }],
    }) as unknown as VillageState['trade'];

  it('od rána dne otočení pluje člun domů – trasa jako cesta ven, job s home', () => {
    const s = riverVillage(2);
    s.trade = turnedTrip(DAY);
    const away = sceneBoats(s, DAY, landscape, []).find((b) => b.id === 2)!;
    expect(away.job).toEqual({ activity: 'trade', home: true });
    expect(away.route!.length).toBeGreaterThanOrEqual(2);
  });

  it('před dnem otočení pluje dál ven', () => {
    const s = riverVillage(2);
    s.trade = turnedTrip(DAY + 1);
    const away = sceneBoats(s, DAY, landscape, []).find((b) => b.id === 2)!;
    expect(away.job).toEqual({ activity: 'trade' });
  });
});

describe('výprava člunem v karavaně', () => {
  it('jede-li člunem, po stezce nejdou nosiči ani vozy', () => {
    const s = riverVillage(2);
    s.trade = {
      expeditions: [
        {
          id: 9,
          kind: 'market',
          boats: [1, 2],
          carts: [],
          porters: 2,
          give: { grainKg: 400 },
          get: {},
          direction: 'N',
          trailId: -1,
          startedDay: DAY,
          market: {
            name: 'Sousedova ves',
            arriveDay: DAY,
            stayDays: 1,
            travelDays: 1,
            returnDay: DAY + 2,
          },
        },
      ],
    } as unknown as VillageState['trade'];
    const [e] = sceneExpeditions(s);
    expect(e).toMatchObject({ porters: 0, carts: [], boats: [1, 2], carriesOut: false });
  });
});

describe('rozdělaný člun u tesaře', () => {
  it('fáze z průběhu vydlabání', () => {
    expect(boatBuildStage(0)).toBe(1);
    expect(boatBuildStage(0.44)).toBe(1);
    expect(boatBuildStage(0.5)).toBe(2);
    expect(boatBuildStage(1)).toBe(3);
  });

  it('dvůr tesaře ukáže člun po fázích, bez člunu nic', () => {
    const s = riverVillage(0);
    const carpenter = (boat: { startedDay: number; doneManDays: number } | null) => ({
      id: 70,
      type: 'polozemnice' as const,
      builtDay: DAY - 400,
      condition: 1,
      position: { x: 5, z: 5, rotation: 0 },
      workshop: { craft: 'carpenter' as const, felling: null, fuelKg: 0, activity: 'idle', boat },
    });
    const yardOf = (done: number | null): ReturnType<typeof craftYard> =>
      craftYard(
        s,
        carpenter(done === null ? null : { startedDay: DAY, doneManDays: done }) as never,
        DAY,
        0,
      );
    expect(yardOf(null)).toBeNull();
    expect(yardOf(1)).toEqual({ boat: { stage: 1 } });
    expect(yardOf((BOATS.carveManDays * 3) / 5)).toEqual({ boat: { stage: 2 } });
    expect(yardOf(BOATS.carveManDays)).toEqual({ boat: { stage: 3 } });
  });

  it('dvůr s člunem se kreslí, fáze mění síť a klíč', () => {
    const view = (stage?: 1 | 2 | 3) => ({
      id: 70,
      craft: 'carpenter' as const,
      position: { x: 5, z: 5, rotation: 0.3 },
      yard: stage ? { boat: { stage } } : {},
    });
    const flat = (): number => 0;
    expect(hasCraftYard(view())).toBe(false);
    expect(craftYardGeometry([view()], flat).indices).toHaveLength(0);
    const sizes = ([1, 2, 3] as const).map(
      (stage) => craftYardGeometry([view(stage)], flat).indices.length,
    );
    expect(sizes.every((n) => n > 0)).toBe(true);
    expect(new Set(sizes).size).toBe(3);
    expect(craftYardsKey([view(1)])).not.toBe(craftYardsKey([view(2)]));
  });
});
