import { describe, expect, it } from 'vitest';
import { realTimeOf } from '../../calendar';
import { SURFACE_CODES, type StreamPoint } from '../../landscape';
import { areaOutline, fortificationArea, fortSegments } from '../../village';
import type { Fortification } from '../../village/fortification/types';
import { horse, horsePen } from '../../village/__tests__/horse-fixtures';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import type { GridCell } from '../../village/people/world-grid';
import type {
  Church,
  Construction,
  Person,
  SacredBuilding,
  TileCell,
  VillageState,
} from '../../village/types';
import { stepCampaign } from '../campaign';
import { attacker, battle, defender } from './battle-fixtures';
import type {
  CampaignIntent,
  CampaignMap,
  CampaignState,
  CampaignStep,
  CampaignWorld,
} from '../campaign-types';
import { marchCellAt, marchGrid, MarchGridMemo } from '../march-grid';
import { JOURNEY } from '../rules-war';
import { mergeKnowledge, type KnowledgeOut, type SeenCell } from '../seen';
import { dayOfTick, msOfTick, TICK_MS, tickOfMs } from '../ticks';
import {
  campaign,
  flat,
  intent,
  LAUNCH,
  LIVE,
  MEADOW,
  SET_OUT,
  stepInChunks,
  SUMMER,
  SUMMER_DATE,
  world,
  worldOf,
} from './campaign-fixtures';

// Tažení po taktech (Úloha 6.5, Review bod 5): po kouscích = vcelku, restart z kontrolního bodu
// (JSON) = bez restartu, záměry přesně ve svém taktu.

/** Spočte tažení po kouscích `chunk` taktů; mezi kousky JSON (kontrolní bod). */
function inChunks(
  state: CampaignState,
  toTick: number,
  chunk: number,
  intents: readonly CampaignIntent[],
): CampaignStep {
  let current = state;
  const all: CampaignStep = { state, villageEvents: [], notices: [], waiting: null };
  while (current.tick < toTick && current.phase !== 'done') {
    const step = stepCampaign(current, Math.min(toTick, current.tick + chunk), intents, worldOf());
    expect(step.waiting).toBeNull();
    all.villageEvents.push(...step.villageEvents);
    all.notices.push(...step.notices);
    current = JSON.parse(JSON.stringify(step.state)) as CampaignState;
  }
  return { ...all, state: current };
}

/** Kopie s klíči objektů v obráceném pořadí (jako po cestě přes jsonb). */
function reversedKeys<T>(value: T): T {
  if (Array.isArray(value)) return value.map((v: unknown) => reversedKeys(v)) as T;
  if (value === null || typeof value !== 'object') return value;
  const entries = Object.entries(value as Record<string, unknown>).reverse();
  return Object.fromEntries(entries.map(([k, v]) => [k, reversedKeys(v)])) as T;
}

describe('takty', () => {
  it('takt = 250 ms od začátku světa, den taktu shodný s kalendářem', () => {
    expect(TICK_MS).toBe(250);
    expect(tickOfMs(world.startMs, world)).toBe(0);
    expect(tickOfMs(world.startMs + 999, world)).toBe(3);
    expect(msOfTick(LAUNCH, world)).toBeGreaterThanOrEqual(realTimeOf(SUMMER_DATE, world));
    expect(tickOfMs(msOfTick(LAUNCH, world), world)).toBe(LAUNCH);
    expect(dayOfTick(LAUNCH, world)).toBe(SUMMER);
    expect(dayOfTick(LAUNCH - 1, world)).toBe(SUMMER - 1);
  });
});

describe('stepCampaign', () => {
  const END = LAUNCH + 900;
  const whole = stepCampaign(campaign(), END, LIVE, worldOf());

  it('vyrazí, dojde na sousední mapu k cíli, obrátí se a vrátí domů', () => {
    expect(whole.waiting).toBeNull();
    expect(whole.state.phase).toBe('done');
    expect(whole.state.returnReason).toBe('arrived');
    expect(whole.state.groups.every((g) => g.cell.x === 0 && g.cell.y === 0)).toBe(true);
    expect(whole.state.supplies.foodKg).toBeLessThan(20);
    expect(whole.villageEvents.map((e) => [e.villageId, e.body.kind])).toEqual([
      ['lhota', 'chronicle'],
      ['lhota', 'campaign-return'],
      ['lhota', 'chronicle'],
      ['brod', 'campaign-return'],
      ['brod', 'chronicle'],
    ]);
    expect(whole.villageEvents[0]!.ref).toBe(`camp:c1:${LAUNCH + 2}:0`);
    expect(whole.notices).toEqual([
      {
        playerId: 'p1',
        kind: 'campaign-returned',
        payload: { campaignId: 'c1', reason: 'arrived' },
        gameDay: whole.state.day,
        ref: expect.any(String),
      },
    ]);
  });

  it('po 1, 7, 40 a 400 taktech = vcelku (stejný JSON stavu i události)', () => {
    for (const chunk of [1, 7, 40, 400]) {
      const parts = inChunks(campaign(), END, chunk, LIVE);
      expect(JSON.stringify(parts.state)).toBe(JSON.stringify(whole.state));
      expect(parts.villageEvents).toEqual(whole.villageEvents);
      expect(parts.notices).toEqual(whole.notices);
    }
  });

  it('restart z kontrolního bodu uprostřed pochodu = bez restartu', () => {
    const half = stepCampaign(campaign(), LAUNCH + 120, LIVE, worldOf());
    expect(half.state.phase).toBe('marching');
    const checkpoint = JSON.parse(JSON.stringify(half.state)) as CampaignState;
    const rest = stepCampaign(checkpoint, END, LIVE, worldOf());
    expect(JSON.stringify(rest.state)).toBe(JSON.stringify(whole.state));
    // jsonb v úložišti vrátí klíče objektů v jiném pořadí – takt na pořadí nezávisí
    const reordered = stepCampaign(reversedKeys(half.state), END, LIVE, worldOf());
    expect(reordered.state).toStrictEqual(whole.state);
    expect([...half.villageEvents, ...rest.villageEvents]).toEqual(whole.villageEvents);
  });

  it('záměr platí přesně ve svém taktu, záměr v minulosti a cizí se zahodí', () => {
    const before = stepCampaign(campaign(), LAUNCH + 1, SET_OUT, worldOf());
    expect(before.state.phase).toBe('assembling');
    const at = stepCampaign(before.state, LAUNCH + 2, SET_OUT, worldOf());
    expect(at.state.phase).toBe('marching');

    const late = stepCampaign(
      before.state,
      LAUNCH + 50,
      [intent(LAUNCH + 1, 1, { kind: 'set-out' })],
      worldOf(),
    );
    expect(late.state.phase).toBe('assembling');
    const foreign = stepCampaign(
      campaign(),
      LAUNCH + 50,
      [intent(LAUNCH + 2, 1, { kind: 'set-out' }, 'p2')],
      worldOf(),
    );
    expect(foreign.state.phase).toBe('assembling');
  });

  it('obrat rozkazem v taktu záměru; vstupní stav se nemění', () => {
    const start = campaign();
    const copy = JSON.stringify(start);
    const intents = [...SET_OUT, intent(LAUNCH + 40, 2, { kind: 'turn-back' })];
    const at = stepCampaign(start, LAUNCH + 40, intents, worldOf());
    expect(at.state.phase).toBe('returning');
    expect(at.state.returnReason).toBe('order');
    expect(stepCampaign(start, LAUNCH + 39, intents, worldOf()).state.phase).toBe('marching');
    expect(JSON.stringify(start)).toBe(copy);
    expect(stepCampaign(start, END, intents, worldOf()).state.phase).toBe('done');
  });

  it('bez jídla se vojsko na začátku dalšího dne obrátí', () => {
    const far = campaign({
      foodKg: 0,
      target: { villageId: 'daleko', cell: { x: 3, y: 0 }, pos: { x: 0, z: 0 } },
    });
    const step = stepCampaign(far, LAUNCH + 400, LIVE, worldOf());
    expect(step.state.phase).toBe('returning');
    expect(step.state.returnReason).toBe('supplies');
  });

  it('chybějící mapa takt zastaví; po načtení pokračuje se stejným výsledkem', () => {
    const partial = stepCampaign(
      campaign(),
      END,
      LIVE,
      worldOf((c) => c.x === 0),
    );
    expect(partial.waiting?.cells).toEqual([{ x: 1, y: 0 }]);
    expect(partial.state.tick).toBeLessThan(END);
    const rest = stepCampaign(partial.state, END, LIVE, worldOf());
    expect(JSON.stringify(rest.state)).toBe(JSON.stringify(whole.state));
    expect([...partial.villageEvents, ...rest.villageEvents]).toEqual(whole.villageEvents);
  });

  it('zmražený vstupní stav a záměry: stejný výsledek, výsledek nesdílí se vstupem žádný objekt', () => {
    const start = deepFreeze(campaign());
    const intents = deepFreeze(structuredClone(LIVE));
    const step = stepCampaign(start, END, intents, worldOf());
    expect(JSON.stringify(step.state)).toBe(JSON.stringify(whole.state));
    expect(step.villageEvents).toEqual(whole.villageEvents);
    const input = new Set(objectsOf(start));
    expect(objectsOf(step.state).filter((o) => input.has(o))).toEqual([]);
  });

  it('chybějící mapa uprostřed vícetaktového kroku: výsledek = stav na konci posledního celého taktu', () => {
    // takt, ve kterém mapa chybí, už stav změnil (takt, pohyb) – výsledkem je stav taktu před ním
    const start = deepFreeze(campaign());
    const partial = stepCampaign(
      start,
      END,
      LIVE,
      worldOf((c) => c.x === 0),
    );
    const last = partial.state.tick;
    expect(partial.waiting?.cells).toEqual([{ x: 1, y: 0 }]);
    // mapu dalšího políčka čte už úsek k okraji (přechod jen do průchozí buňky – plán
    // 2026-11-16-dense-forest, Rozhodnutí 8), tedy takt vyslání LAUNCH + 2 – dřív až takt přechodu
    expect(last).toBe(LAUNCH + 1);
    const upTo = stepCampaign(start, last, LIVE, worldOf());
    expect(partial.state).toStrictEqual(upTo.state);
    expect(partial.villageEvents).toEqual(upTo.villageEvents);
    expect(partial.notices).toEqual(upTo.notices);
    // další krok bez mapy spadne hned v prvním taktu: stav (vstup i výsledek) zůstane týž
    const json = JSON.stringify(partial.state);
    const again = stepCampaign(
      deepFreeze(partial.state),
      END,
      LIVE,
      worldOf((c) => c.x === 0),
    );
    expect(JSON.stringify(again.state)).toBe(json);
    expect(again.waiting?.cells).toEqual([{ x: 1, y: 0 }]);
  });

  it('chybějící mapa až druhého políčka trasy: vrátí se po několika taktech pochodu (oprava Úlohy 5)', () => {
    // cíl o dvě mapy dál – mapa (2; 0) chybí; skupina přejde na (1; 0), úsek k jejímu okraji pak
    // čte mapu (2; 0) a takt počká – výsledkem je stav na konci posledního celého taktu
    const far = {
      villageId: 'knezice',
      cell: { x: 2, y: 0 },
      pos: { x: -880, z: 30 },
    };
    const start = deepFreeze(campaign({ target: far }));
    const partial = stepCampaign(
      start,
      END,
      LIVE,
      worldOf((c) => c.x <= 1),
    );
    expect(partial.waiting?.cells).toEqual([{ x: 2, y: 0 }]);
    const last = partial.state.tick;
    expect(last).toBeGreaterThan(LAUNCH + 10);
    // první skupina už přešla na (1; 0) – její úsek k okraji potřebuje mapu (2; 0)
    expect(partial.state.groups.some((g) => g.cell.x === 1 && g.cell.y === 0)).toBe(true);
    const upTo = stepCampaign(start, last, LIVE, worldOf());
    expect(partial.state).toStrictEqual(upTo.state);
    expect(partial.villageEvents).toEqual(upTo.villageEvents);
    // po načtení mapy pokračuje se stejným výsledkem jako vcelku
    const rest = stepCampaign(partial.state, last + 400, LIVE, worldOf());
    const whole = stepCampaign(start, last + 400, LIVE, worldOf());
    expect(JSON.stringify(rest.state)).toBe(JSON.stringify(whole.state));
  });

  it('cíl ve vodě: skupiny jdou na nejbližší dosažitelný břeh, nestojí (jako v 0 A.D.)', () => {
    // řeka kostry bez brodu od severu k jihu ve sloupci políček 80 (svět x ≈ 247,5 m), 30 m široká
    const river: StreamPoint[] = Array.from({ length: 128 }, (_, y) => ({
      x: 80,
      y: 127 - y,
      halfWidthLeft: 1,
      halfWidthRight: 1,
      level: 5 - y / 127,
      shallow: false,
      bankLeft: 0,
      bankRight: 0,
    }));
    const map: CampaignMap = {
      landscape: { ...flat(), rivers: [river] },
      obstacles: null,
      villageIds: [],
    };
    const riverWorld: CampaignWorld = { ...worldOf(), landscapeOf: () => map };
    const click = { x: 247.5, z: 0 };
    const order = intent(LAUNCH + 40, 2, {
      kind: 'march',
      to: { cell: { x: 0, y: 0 }, pos: click },
    });
    const intents = [...LIVE, order];
    const at = stepCampaign(campaign(), LAUNCH + 40, intents, riverWorld).state;
    for (const g of at.groups) {
      // východní břeh, na kterém skupiny stojí; mapa tažení ukáže tento cíl ze stavu
      expect(g.goal!.pos.x).toBeGreaterThan(247.5);
      expect(g.goal!.pos.x).toBeLessThan(290);
      expect(g.arrived).toBe(false);
    }
    const later = stepCampaign(at, LAUNCH + 1000, intents, riverWorld).state;
    for (const g of later.groups) {
      expect(g.arrived).toBe(true);
      expect(g.pos).toEqual(at.groups[0]!.goal!.pos);
    }
    // po kouscích = vcelku
    const whole = stepCampaign(campaign(), LAUNCH + 1000, intents, riverWorld).state;
    expect(JSON.stringify(whole)).toBe(JSON.stringify(later));
  });
});

describe('rozjeté úseky po změně mřížky (plán 2026-11-16-dense-forest – Rozhodnutí 9)', () => {
  // domovská mapa: hustý les na políčkách x 77–97, y 54–74 (svět x 195…510 m, z −150…165 m)
  const meadow = flat();
  const surface = Uint8Array.from(meadow.surface);
  for (let ty = 54; ty < 75; ty++) {
    for (let tx = 77; tx < 98; tx++) surface[ty * meadow.size + tx] = SURFACE_CODES.forest;
  }
  const woods: CampaignMap = { landscape: { ...meadow, surface }, obstacles: null, villageIds: [] };
  const woodsWorld: CampaignWorld = {
    ...worldOf(),
    landscapeOf: (c) => (c.x === 0 && c.y === 0 ? woods : MEADOW),
  };

  /** Bod uložený před jemnou mřížkou: bez verze, skupiny v lese na úseku přímo lesem k okraji. */
  function oldPoint(): CampaignState {
    const run = stepCampaign(campaign(), LAUNCH + 10, LIVE, woodsWorld);
    expect(run.state.phase).toBe('marching');
    const point = JSON.parse(JSON.stringify(run.state)) as CampaignState;
    delete point.marchGridVersion;
    for (const g of point.groups) {
      g.cell = { x: 0, y: 0 };
      g.pos = { x: 300, z: 0 };
      g.route = [{ x: 1, y: 0 }];
      g.arrived = false;
      g.leg = {
        points: [
          { x: 100, z: 0 },
          { x: 958.75, z: 0 },
        ],
        meadowM: [0, 858.75],
        walkedM: 200,
      };
    }
    return point;
  }

  it('první takt úseky zahodí a nastaví verzi; nový úsek vede jen průchozími buňkami', () => {
    const point = oldPoint();
    const grid = marchGrid(woods.landscape, null, null, { day: point.day });
    expect(grid.pace[marchCellAt(grid, point.groups[0]!.pos)]).toBe(0);
    const one = stepCampaign(point, point.tick + 1, LIVE, woodsWorld);
    expect(one.waiting).toBeNull();
    expect(one.state.marchGridVersion).toBe(3);
    expect(point.marchGridVersion).toBeUndefined();
    for (const g of one.state.groups) {
      const leg = g.leg!;
      expect(leg.points[0]).toEqual({ x: 300, z: 0 });
      // první úsek je únik z lesa, ostatní buňky trasy průchozí
      for (let k = 2; k < leg.points.length; k++) {
        const a = leg.points[k - 1]!;
        const b = leg.points[k]!;
        const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.25));
        for (let s = 0; s <= n; s++) {
          const p = { x: a.x + ((b.x - a.x) * s) / n, z: a.z + ((b.z - a.z) * s) / n };
          expect(grid.pace[marchCellAt(grid, p)]!).toBeGreaterThan(0);
        }
      }
    }
  });

  it('rozjetý boj: muž v dnešním hustém lese přejde jednou na průchodné místo (drobnost 6)', () => {
    // boj na mapě cíle (1; 0) s hustým lesem; bod uložený dřív – útočník stojí v lese, kde se
    // nepohne (`stepToward`), boj by zamrzl
    const targetWoods: CampaignWorld = {
      ...worldOf(),
      landscapeOf: (c) => (c.x === 1 && c.y === 0 ? woods : MEADOW),
    };
    const point = JSON.parse(JSON.stringify(campaign())) as CampaignState;
    delete point.marchGridVersion;
    point.phase = 'raiding';
    for (const g of point.groups) {
      g.cell = { x: 1, y: 0 };
      g.pos = { x: 150, z: 0 };
      g.route = [];
      g.arrived = true;
    }
    const b = battle({
      attackers: [0, 1].map((k) => attacker(k, { x: 150, z: 4 * k })),
      defenders: [defender(1, { x: -300, z: 0 }, { atHouseOnly: true })],
    });
    b.openTick = point.tick;
    const inWoods = b.fighters.find((f) => f.side === 'attack')!;
    inWoods.pos = { x: 300, z: 0 };
    point.battle = b;
    const grid = marchGrid(woods.landscape, null, null, { day: point.day });
    expect(grid.pace[marchCellAt(grid, inWoods.pos)]).toBe(0);
    const one = stepCampaign(point, point.tick + 1, LIVE, targetWoods);
    expect(one.waiting).toBeNull();
    expect(one.state.marchGridVersion).toBe(3);
    const moved = one.state.battle!.fighters.find((f) => f.id === inWoods.id)!;
    expect(grid.pace[marchCellAt(grid, moved.pos)]!).toBeGreaterThan(0);
    // nejbližší průchodná buňka je u západního kraje hustého lesa (x ≈ 205 m)
    expect(moved.pos.x).toBeLessThan(215);
    expect(moved.pos.x).toBeGreaterThan(150);
    // druhý muž stál na louce – zůstal (jen krok boje)
    const other = one.state.battle!.fighters.find((f) => f.side === 'attack' && f !== moved)!;
    expect(Math.hypot(other.pos.x - 150, other.pos.z - 4)).toBeLessThan(2);
  });

  it('týž bod po 400 × 1 taktu = 1 × 400 taktů (stejný JSON)', () => {
    const point = oldPoint();
    const end = point.tick + 400;
    const whole = stepCampaign(point, end, LIVE, woodsWorld);
    expect(whole.waiting).toBeNull();
    const parts = stepInChunks(point, end, { chunk: 1, world: woodsWorld, intents: LIVE });
    expect(JSON.stringify(parts.state)).toBe(JSON.stringify(whole.state));
    expect(parts.villageEvents).toEqual(whole.villageEvents);
  });
});

describe('znalost rodu z tažení (plán 2026-11-13 – Úloha 11)', () => {
  const TARGET: CampaignMap = { landscape: flat(), obstacles: null, villageIds: ['knezice'] };
  const OPEN: CampaignMap = { landscape: flat(), obstacles: null, villageIds: [] };
  /** Kněžice s domem u cíle – při přesile se vzdají (jako raid-campaign.test.ts). */
  function knezice(extra: Partial<VillageState> = {}): VillageState {
    const people = [
      kin({ id: 1, age: 30, sex: 'male', spouse: 2 }, SUMMER),
      kin({ id: 2, age: 28, sex: 'female', spouse: 1 }, SUMMER),
    ];
    const v = village(people, undefined, {
      lastDay: SUMMER,
      storesKg: 1000,
      defense: { stance: 'flee' },
      ...extra,
    });
    v.dwellings[0]!.position = { x: -860, z: 30, rotation: 0 };
    return v;
  }
  /** Svět s cílovou vsí `state` na mapě (1, 0); ostatní mapy jsou louky. */
  function worldWith(state: VillageState): CampaignWorld {
    return {
      clock: world,
      landscapeOf: (cell) => (cell.x === 1 && cell.y === 0 ? TARGET : OPEN),
      villageAt: (id) => (id === 'knezice' ? state : null),
      // mřížky napříč voláními jako worker – kroky po kouscích by jemnou mřížku stavěly znovu
      grids: new MarchGridMemo(),
    };
  }
  const TARGET_STATE = knezice();
  const raidWorld = worldWith(TARGET_STATE);
  const START = campaign({
    houseId: 'h1',
    target: { villageId: 'knezice', cell: { x: 1, y: 0 }, pos: { x: -880, z: 30 } },
  });
  const END = LAUNCH + 3000;
  const whole = stepCampaign(START, END, LIVE, raidWorld);
  const HOUSE = `dwelling:${TARGET_STATE.dwellings[0]!.id}`;

  /** Bod bez rodu a znalosti – uložený před Úlohou 11. */
  const strip = (s: CampaignState): CampaignState => {
    const copy = { ...s };
    delete copy.seen;
    delete copy.houseId;
    return copy;
  };

  /**
   * Tažení s rodem (znalost) a bez něj (Review – tažení se nemění): stav bez znalosti, události
   * i upozornění stejné; bez rodu znalost nevznikne. Vrátí krok s rodem.
   */
  function sameWithoutKnowledge(
    start: CampaignState,
    toTick: number,
    intents: readonly CampaignIntent[],
    w: CampaignWorld,
  ): CampaignStep {
    const withHouse = stepCampaign({ ...start, houseId: 'h1' }, toTick, intents, w);
    const without = stepCampaign(strip(start), toTick, intents, w);
    expect(withHouse.waiting).toBeNull();
    expect(without.state.seen).toBeUndefined();
    expect(strip(withHouse.state)).toStrictEqual(strip(without.state));
    expect(withHouse.villageEvents).toEqual(without.villageEvents);
    expect(withHouse.notices).toEqual(without.notices);
    return withHouse;
  }

  /** Co rod po doručení všech vydání ví o mapě `cell` (`mergeKnowledge` v pořadí vydání). */
  function knownOf(step: CampaignStep, cell: GridCell): SeenCell | null {
    return (step.knowledge ?? [])
      .filter((k) => k.cell.x === cell.x && k.cell.y === cell.y)
      .reduce<SeenCell | null>((acc, k) => mergeKnowledge(acc, k.seen), null);
  }

  /** Po kouscích `chunk` taktů s JSON mezi nimi; `edit` upraví bod (starší bod bez nových polí). */
  function chunked(
    chunk: number,
    edit: (s: CampaignState) => void = () => {},
  ): CampaignStep & { knowledge: KnowledgeOut[] } {
    let current = START;
    const all = {
      state: START,
      villageEvents: [],
      notices: [],
      waiting: null,
      knowledge: [],
    } as CampaignStep & { knowledge: KnowledgeOut[] };
    while (current.tick < END && current.phase !== 'done') {
      const step = stepCampaign(current, Math.min(END, current.tick + chunk), LIVE, raidWorld);
      expect(step.waiting).toBeNull();
      all.villageEvents.push(...step.villageEvents);
      all.notices.push(...step.notices);
      all.knowledge.push(...(step.knowledge ?? []));
      current = JSON.parse(JSON.stringify(step.state)) as CampaignState;
      edit(current);
    }
    return { ...all, state: current };
  }

  it('znalost jen na cizích mapách; na konci rod ví stopu a stavby cílové vsi, jak je muži viděli', () => {
    expect(whole.state.phase).toBe('done');
    expect(whole.state.discovered).toEqual([TARGET_STATE.dwellings[0]!.id]);
    expect(whole.state.houseId).toBe('h1');
    // shromaždiště (domovská mapa) hráč zná celé – znalost je jen na mapě cíle
    expect(Object.keys(whole.state.seen ?? {})).toEqual(['1,0']);
    const seen = whole.state.seen!['1,0']!;
    expect(seen.villageId).toBe('knezice');
    expect(seen.since).toBeGreaterThanOrEqual(SUMMER);
    expect(seen.since).toBeLessThanOrEqual(whole.state.day);
    expect(seen.trail.length).toBeGreaterThan(0);
    const onGrid = (v: number): boolean => Math.abs(v % JOURNEY.trailStepM) === 0;
    expect(seen.trail.every(([x, z]) => onGrid(x) && onGrid(z))).toBe(true);
    // co rod po doručení ví (sloučení všech vydání)
    expect((whole.knowledge ?? []).every((k) => k.cell.x === 1 && k.cell.y === 0)).toBe(true);
    const known = knownOf(whole, { x: 1, y: 0 });
    expect(known!.villageId).toBe('knezice');
    expect(known!.trail).toEqual(seen.trail);
    expect(known!.parts.map((p) => [p.key, p.pos])).toEqual([[HOUSE, { x: -860, z: 30 }]]);
    expect(JSON.stringify(known)).not.toMatch(/people|storesKg|herds/);
  });

  it('po nájezdu rod zná i opevnění, ohrady, kostel a ostatní stavby v dohledu mužů', () => {
    const site: Construction = {
      id: 50,
      kind: 'dwelling',
      startedDay: SUMMER - 5,
      cost: 10,
      done: 4,
      dwellingType: 'zemnice',
      position: { x: -900, z: -20, rotation: 0 },
      dwellingId: null,
      fieldId: null,
    };
    const idol: SacredBuilding = {
      id: 80,
      kind: 'idol',
      position: { x: -900, z: 80, rotation: 0 },
      builtDay: 5,
    };
    const church: Church = {
      id: 90,
      type: 'rotunda',
      dims: { kind: 'round', diameter: 8, height: 6 },
      position: { x: -820, z: -30, rotation: 0 },
      finishedDay: SUMMER - 100,
      priestId: 1,
      graves: [],
    };
    const rich = knezice({
      constructions: [site],
      fortifications: [smallFort(SUMMER)],
      pens: [{ ...horsePen(5, [horse(6, 5)]), x: -840, z: 75 }],
      sacredBuildings: [idol],
      churches: [church],
    });
    // za palisádou se nájezd do END nerozhodne – vůdce se obrátí (konec nájezdu i tažení)
    const back = [...LIVE, intent(END, 9, { kind: 'turn-back' })];
    const step = sameWithoutKnowledge(START, END + 3000, back, worldWith(rich));
    expect(step.state.phase).toBe('done');
    const kinds = knownOf(step, { x: 1, y: 0 })!.parts.map((p) => p.key);
    expect(kinds).toEqual(
      expect.arrayContaining([
        'church:90',
        HOUSE,
        'fortification:4',
        'pen:5',
        'sacred:80',
        'site:50',
      ]),
    );
  });

  it('pohled nečte stav žádné vsi navíc; na mapě se vsí po cestě stopa i stavby, na prázdné stopa', () => {
    // rozpad (bez hráče a zástupce) cestou na vzdálený cíl: přes ves Mlýn na (1, 0), muži z Brodu
    // pak domů na prázdnou mapu (0, 1) – jako npc-commander.test.ts (přítomnost a rozpad)
    const mlyn = village([kin({ id: 1, age: 30, sex: 'male' }, SUMMER)], undefined, {
      lastDay: SUMMER,
    });
    mlyn.dwellings[0]!.position = { x: -900, z: 60, rotation: 0 };
    const reads: Record<'with' | 'without', Set<string>> = { with: new Set(), without: new Set() };
    let reading: Set<string> = reads.with;
    const MLYN: CampaignMap = { landscape: flat(), obstacles: null, villageIds: ['mlyn'] };
    const w: CampaignWorld = {
      clock: world,
      landscapeOf: (cell) => {
        reading.add(`map ${cell.x},${cell.y}`);
        return cell.x === 1 && cell.y === 0 ? MLYN : OPEN;
      },
      villageAt: (id, day) => {
        reading.add(`${id}@${day}`);
        return id === 'mlyn' ? mlyn : null;
      },
    };
    const homes = { brod: { cell: { x: 0, y: 1 }, pos: { x: 0, z: 0 } } };
    const far = campaign({
      target: { villageId: 'daleko', cell: { x: 3, y: 0 }, pos: { x: 0, z: 0 } },
      homes,
      foodKg: 200,
    });
    const withHouse = stepCampaign({ ...far, houseId: 'h1' }, LAUNCH + 20000, SET_OUT, w);
    reading = reads.without;
    stepCampaign(far, LAUNCH + 20000, SET_OUT, w);
    expect([...reads.with].sort()).toEqual([...reads.without].sort());
    expect([...reads.with].some((r) => r.startsWith('mlyn@'))).toBe(true);
    // rozpad – s rodem i bez něj týž běh
    const step = sameWithoutKnowledge(far, LAUNCH + 20000, SET_OUT, w);
    expect(step.state.phase).toBe('done');
    expect(step.villageEvents.some((e) => e.body.kind === 'chronicle')).toBe(true);
    const seen = withHouse.state.seen!;
    expect(seen['1,0']!.villageId).toBe('mlyn');
    expect(seen['1,0']!.parts.map((p) => p.key)).toEqual([`dwelling:${mlyn.dwellings[0]!.id}`]);
    expect(seen['0,1']!.trail.length).toBeGreaterThan(0);
    expect(seen['0,1']!.parts).toEqual([]);
    expect(seen['0,1']).not.toHaveProperty('villageId');
    expect(seen).not.toHaveProperty('0,0');
    // na konci tažení rod dostane všechny cizí mapy, seřazené podle políčka
    expect((withHouse.knowledge ?? []).map((k) => `${k.cell.x},${k.cell.y}`)).toEqual(
      Object.keys(seen).sort(),
    );
  });

  it('boj s padlými: s rodem i bez něj stav, události i upozornění stejné', () => {
    const man = (id: number): Person => kin({ id, age: 30, sex: 'male', home: 1 }, SUMMER);
    const defend = village(
      [man(1), man(2), kin({ id: 3, age: 28, sex: 'female', home: 1 }, SUMMER)],
      undefined,
      { lastDay: SUMMER, storesKg: 400, defense: { stance: 'defend' } },
    );
    defend.dwellings[0]!.position = { x: -860, z: 30, rotation: 0 };
    const npc = campaign({
      liveCommand: false,
      target: { villageId: 'knezice', cell: { x: 1, y: 0 }, pos: { x: -880, z: 30 } },
    });
    const step = sameWithoutKnowledge(npc, END, SET_OUT, worldWith(defend));
    const result = step.villageEvents.find((e) => e.body.kind === 'raid-result')?.body;
    if (result?.kind !== 'raid-result') throw new Error('chybí výsledek nájezdu');
    // ztráty – padlí, ranění a vzdaní (groups.md, řádek 43)
    const r = result.result;
    expect(
      r.fallen.length + r.wounded.length + (r.captured?.length ?? 0) + r.led.length,
    ).toBeGreaterThan(0);
    expect(knownOf(step, { x: 1, y: 0 })!.parts.map((p) => p.key)).toEqual([
      `dwelling:${defend.dwellings[0]!.id}`,
    ]);
  });

  it('živý nájezd na ves za palisádou bez rozkazu čeká – nezávisí na postoji', () => {
    for (const stance of ['flee', 'defend'] as const) {
      const fortVillage = knezice({
        fortifications: [smallFort(SUMMER)],
        defense: { stance },
      });
      const w = worldWith(fortVillage);
      const live = stepCampaign(START, LAUNCH + 3000, LIVE, w);
      expect(live.state.phase).toBe('raiding');
      expect(live.state.battle?.outcome).toBe('ongoing');
      const npc = stepCampaign({ ...START, liveCommand: false }, LAUNCH + 3000, SET_OUT, w);
      expect(npc.state.phase).toBe('done');
      expect(npc.state.battle?.outcome).toBe('attackers');
    }
  });

  it('po kouscích, z JSON bodu i ze zmraženého bodu se znalostí = vcelku (stav i znalost)', () => {
    for (const chunk of [1, 37, 400]) {
      const parts = chunked(chunk);
      expect(JSON.stringify(parts.state)).toBe(JSON.stringify(whole.state));
      expect(parts.villageEvents).toEqual(whole.villageEvents);
      expect(parts.knowledge).toEqual(whole.knowledge);
    }
    // bod se znalostí zmražený do hloubky – takt ji nemění na místě, jen novým objektem
    let frozen: CampaignState | null = null;
    chunked(7, (s) => {
      if (!frozen && s.phase !== 'done' && s.seen) frozen = structuredClone(s);
    });
    expect(frozen).not.toBeNull();
    const rest = stepCampaign(deepFreeze(frozen!), END, LIVE, raidWorld);
    expect(JSON.stringify(rest.state)).toBe(JSON.stringify(whole.state));
  });

  it('znalost je jen záznam: bod bez znalosti a rodu (starší) – boj, kořist i návrat stejné', () => {
    // bod uložený před Úlohou 11 a načtený uprostřed tažení (znalost a rod chybí)
    const resumed = chunked(25, (s) => {
      delete s.seen;
      delete s.houseId;
    });
    // tažení celé bez rodu – nic nezapisuje (pokračuje bit po bitu jako dřív)
    const legacy = stepCampaign(strip(START), END, LIVE, raidWorld);
    expect(legacy.state.seen).toBeUndefined();
    for (const old of [resumed, legacy]) {
      expect(strip(old.state)).toStrictEqual(strip(whole.state));
      expect(old.villageEvents).toEqual(whole.villageEvents);
      expect(old.notices).toEqual(whole.notices);
      // objevená obydlí vydá i bod bez znalosti (rod dohledá aplikace podle hráče)
      const parts = (old.knowledge ?? []).flatMap((k) => k.seen.parts.map((p) => p.key));
      expect(parts).toEqual([HOUSE]);
    }
  });
});

/** Palisáda 4 × 4 políčka severovýchodně od domu Kněžic (−810…−750 m, 90…150 m). */
function smallFort(day: number): Fortification {
  const cells: TileCell[] = [];
  for (let y = 70; y < 74; y++) for (let x = 10; x < 14; x++) cells.push({ x, y });
  const area = fortificationArea(cells, null, { size: 128, cellSizeM: 15 });
  if ('error' in area) throw new Error(area.error);
  const outline = areaOutline(area, 'palisade');
  return {
    id: 4,
    points: outline.points.map((p) => [p[0], p[1]] as const),
    kind: 'palisade',
    segments: fortSegments(outline).map((s) => ({ index: s.index, builtDay: day - 30, state: 1 })),
    gates: [],
  };
}

/** Zmrazí hodnotu do hloubky – zápis do ní v taktu spadne (moduly jsou ve striktním režimu). */
function deepFreeze<T>(value: T): T {
  if (typeof value !== 'object' || value === null || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const v of Object.values(value)) deepFreeze(v);
  return value;
}

/** Všechny objekty a pole v hodnotě. */
function objectsOf(value: unknown, out: object[] = []): object[] {
  if (typeof value !== 'object' || value === null) return out;
  out.push(value);
  for (const v of Object.values(value)) objectsOf(v, out);
  return out;
}
