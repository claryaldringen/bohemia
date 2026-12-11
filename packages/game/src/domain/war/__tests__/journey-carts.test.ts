import { describe, expect, it } from 'vitest';
import { SURFACE_CODES, type Landscape } from '../../landscape';
import { applyInboxDay } from '../../village/core/inbox';
import { cartsAway } from '../../village/crafts/carts';
import { oxenHome } from '../../village/livestock/oxen';
import type { GridCell } from '../../village/people/world-grid';
import { CARTS } from '../../village/rules';
import type { Pen, VillageState } from '../../village/types';
import { DAY, kin, village } from '../../village/__tests__/kin-fixtures';
import { gridOf, tickContext } from '../campaign-tick';
import type { CampaignMap, CampaignWorld } from '../campaign-types';
import { journeyFinished, newJourney, stepJourney } from '../journey';
import { cartGridOf, takeTravelCarts } from '../journey-carts';
import { foodDaysLeft } from '../journey-food';
import type {
  JourneyCartLoad,
  JourneyIntent,
  JourneyRecruit,
  JourneyState,
  JourneyStep,
} from '../journey-types';
import { marchCellAt, MarchGridMemo } from '../march-grid';
import { dayOfTick, msOfTick } from '../ticks';
import { flat, LAUNCH, MEADOW, world as clock } from './campaign-fixtures';

// Vozy s jídlem ve skupině (groups.md – body 4, 10 a 26; plán 2026-12-06-groups – Úloha B2): vůz se
// spřežením vyjede naložený obilím ze zásob, lidé bez jídla jedí z vozu, skupina s vozem jde tempem
// spřežení, lesem vůz nesmí (ani řidším okrajem), vůz se vrátí s hloučkem do vsi.

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 5, z: 5 } };
const EAST: GridCell = { x: 1, y: 0 };
/** Denní potřeba dospělého (kg obilí) – člen bez dne narození je dospělý. */
const ADULT = 180 / 365;

function recruit(personId: number, foodKg?: number): JourneyRecruit {
  return {
    ref: { villageId: 'lhota', personId },
    lord: personId === 1,
    strength: 1,
    fight: 50,
    ...(foodKg === undefined ? {} : { foodKg }),
  };
}

/** Ohrada spřežení s `oxen` vycvičenými voly. */
function teamPen(oxen: number): Pen {
  return {
    id: 1,
    species: 'team',
    cell: { x: 60, y: 60 },
    x: 900,
    z: 900,
    builtDay: DAY - 1000,
    oxen: Array.from({ length: oxen }, () => ({ trainedDay: DAY - 400 })),
  };
}

/** Ves s lidmi `ids`, zásobami `storesKg`, voly `oxen` a vozy `carts` (id 1, 2, …). */
function lhota(
  ids: readonly number[],
  storesKg: number,
  oxen = 0,
  carts: ('two-wheel' | 'four-wheel')[] = [],
): VillageState {
  const v = village(ids.map((id) => kin({ id, age: 30, sex: 'male' })));
  v.storesKg = storesKg;
  if (oxen > 0) v.pens = [teamPen(oxen)];
  if (carts.length > 0)
    v.carts = carts.map((kind, i) => ({ id: i + 1, kind, builtDay: DAY - 100 }));
  return v;
}

function worldOf(villages: Record<string, VillageState>, map: CampaignMap = MEADOW): CampaignWorld {
  return {
    clock,
    landscapeOf: (): CampaignMap => map,
    villageAt: (id): VillageState | null => villages[id] ?? null,
    villageGone: (id) => !(id in villages),
    grids: new MarchGridMemo(),
  };
}

/** Výprava s lidmi `recruits` a vozy `carts`; s `cell` jde na sousední mapu. */
function party(
  recruits: JourneyRecruit[],
  carts: JourneyCartLoad[],
  order?: { pos: { x: number; z: number }; cell: GridCell },
): JourneyState {
  return newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'p1',
      houseId: 'h1',
      home: HOME,
      recruits,
      ...(carts.length > 0 ? { carts } : {}),
      startMs: msOfTick(LAUNCH, clock),
      ...(order ? { order: { kind: 'go', ...order } } : {}),
    },
    clock,
  );
}

/** První takt herního dne `day`. */
function firstTickOf(day: number): number {
  let tick = LAUNCH;
  while (dayOfTick(tick, clock) < day) tick++;
  return tick;
}

/** Rozkaz „Jdi sem“ na mapu `cell` každý druhý den – skupina nečeká a nejde sama domů. */
function keepOut(days: number, cell: GridCell): JourneyIntent[] {
  const start = dayOfTick(LAUNCH, clock);
  const out: JourneyIntent[] = [];
  for (let d = 2; d <= days; d += 2) {
    out.push({
      tick: firstTickOf(start + d) + 1,
      seq: d,
      byPlayer: 'p1',
      body: { kind: 'go', pos: { x: 150 + d, z: 150 }, cell },
    });
  }
  return out;
}

const CART: JourneyCartLoad = { cartId: 1, kind: 'two-wheel', foodKg: 400 };

describe('takeTravelCarts – vůz se spřežením a obilím ze vsi', () => {
  it('vůz naloží obilí do nosnosti, ves ho má pryč i s volem; doma voli ubudou', () => {
    const v = lhota([1], 1000, 2, ['two-wheel']);
    expect(oxenHome(v, DAY)).toBe(2);
    const loads = takeTravelCarts(v, [1], 'j1', DAY);
    // vůz nese své stáří do výpravy (odvedený se pak neomladí)
    expect(loads).toEqual([
      {
        cartId: 1,
        kind: 'two-wheel',
        foodKg: CARTS.loadKg['two-wheel'],
        builtDay: v.carts![0]!.builtDay,
      },
    ]);
    expect(v.storesKg).toBeCloseTo(1000 - 400, 9);
    expect(v.carts![0]!.journeyId).toBe('j1');
    expect(cartsAway(v).has(1)).toBe(true);
    expect(oxenHome(v, DAY)).toBe(1);
  });

  it('„Ať ves dá co má“: málo obilí – vůz veze, co ves má; osivo nedá', () => {
    const v = lhota([1], 300, 2, ['four-wheel']);
    v.reservedSeedKg = 100;
    const loads = takeTravelCarts(v, [1], 'j1', DAY);
    expect(loads[0]!.foodKg).toBeCloseTo(200, 9);
    expect(v.storesKg).toBeCloseTo(100, 9);
  });

  it('bez spřežení doma, vůz pryč nebo cizí id – vůz nejede', () => {
    const v = lhota([1], 5000, 2, ['four-wheel', 'two-wheel', 'two-wheel']);
    // čtyřkolák vezme oba voly, na dvoukoláky už žádný nezbude
    const loads = takeTravelCarts(v, [1, 2, 9], 'j1', DAY);
    expect(loads.map((l) => l.cartId)).toEqual([1]);
    expect(v.carts!.filter((c) => c.journeyId !== undefined).map((c) => c.id)).toEqual([1]);
    // týž vůz podruhé nejede (je pryč)
    expect(takeTravelCarts(v, [1], 'j2', DAY)).toEqual([]);
  });
});

describe('ves – vůz pryč s výpravou a jeho návrat (away-ends)', () => {
  function sent(): VillageState {
    const v = lhota([1, 2], 2000, 3, ['two-wheel', 'two-wheel']);
    takeTravelCarts(v, [1, 2], 'j1', DAY);
    return v;
  }

  it('away-ends s cartIds vrátí jen vozy hloučku, bez personIds všechny', () => {
    const v = sent();
    applyInboxDay(v, DAY + 1, [
      {
        id: 'e1',
        villageId: 'lhota',
        day: DAY + 1,
        seq: 1,
        body: { kind: 'away-ends', refId: 'j1', untilDay: DAY + 1, personIds: [1], cartIds: [2] },
      },
    ]);
    expect(v.carts!.map((c) => c.journeyId)).toEqual(['j1', undefined]);
    // lidé bez vozu – vozy zůstanou pryč
    applyInboxDay(v, DAY + 2, [
      {
        id: 'e2',
        villageId: 'lhota',
        day: DAY + 2,
        seq: 1,
        body: { kind: 'away-ends', refId: 'j1', untilDay: DAY + 2, personIds: [2] },
      },
    ]);
    expect(v.carts![0]!.journeyId).toBe('j1');
    applyInboxDay(v, DAY + 3, [
      {
        id: 'e3',
        villageId: 'lhota',
        day: DAY + 3,
        seq: 1,
        body: { kind: 'away-ends', refId: 'j1', untilDay: DAY + 3 },
      },
    ]);
    expect(v.carts!.every((c) => c.journeyId === undefined)).toBe(true);
    expect(oxenHome(v, DAY + 3)).toBe(3);
  });
});

describe('vůz ve výpravě – jídlo, tempo, návrat', () => {
  it('vůz jede s hloučkem 0; lidé bez vlastního jídla jedí z vozu a nehladoví', () => {
    const world = worldOf({ lhota: lhota([1, 2, 3], 0) });
    const start = party([recruit(1, 0), recruit(2, 0), recruit(3, 0)], [CART], {
      pos: { x: 150, z: 150 },
      cell: EAST,
    });
    expect(start.carts).toEqual([{ ...CART, group: 0 }]);
    const day0 = start.day;
    const s = stepJourney(start, firstTickOf(day0 + 20) + 1, keepOut(20, EAST), world).state;
    // 20 dní, 3 dospělí z vozu; nikdo nedezertoval
    expect(s.carts![0]!.foodKg).toBeCloseTo(400 - 20 * 3 * ADULT, 6);
    expect(s.parties.some((p) => p.deserter)).toBe(false);
    expect(s.members.every((m) => m.status === 'active')).toBe(true);
  });

  it('napřed vlastní jídlo, vůz až potom', () => {
    const world = worldOf({ lhota: lhota([1], 0) });
    const start = party([recruit(1, 3 * ADULT)], [CART], { pos: { x: 150, z: 150 }, cell: EAST });
    const s = stepJourney(start, firstTickOf(start.day + 5) + 1, keepOut(5, EAST), world).state;
    expect(s.members[0]!.foodKg).toBe(0);
    expect(s.carts![0]!.foodKg).toBeCloseTo(400 - 2 * ADULT, 6);
  });

  it('prázdný vůz – hlad a dezerce jako bez vozu', () => {
    const ids = Array.from({ length: 20 }, (_, i) => i + 1);
    const world = worldOf({ lhota: lhota(ids, 0) });
    const start = party(
      ids.map((id) => recruit(id, 0)),
      [{ ...CART, foodKg: 2 * 20 * ADULT }],
      { pos: { x: 150, z: 150 }, cell: EAST },
    );
    const s = stepJourney(start, firstTickOf(start.day + 14) + 1, keepOut(14, EAST), world).state;
    expect(s.carts![0]!.foodKg).toBeCloseTo(0, 6);
    expect(s.parties.some((p) => p.deserter)).toBe(true);
  });

  it('foodDaysLeft počítá i obilí na voze hloučku', () => {
    const start = party(
      [recruit(1, 2 * ADULT), recruit(2, 4 * ADULT)],
      [{ ...CART, foodKg: 10 * ADULT }],
    );
    expect(foodDaysLeft(start.members, start.day)).toBe(2);
    // 2 + 4 + 10 dávek = 16 dávek na 2 lidi – 8 dní
    expect(foodDaysLeft(start.members, start.day, start.carts)).toBe(8);
    // vůz jiného hloučku se nepočítá
    expect(foodDaysLeft(start.members, start.day, [{ ...start.carts![0]!, group: 7 }])).toBe(2);
  });

  it('skupina s vozem jde tempem spřežení (jako stádo) – pomaleji než pěšky', () => {
    const world = worldOf({ lhota: lhota([1], 0) });
    const order = { pos: { x: 400, z: 5 }, cell: HOME.cell };
    const walk = party([recruit(1, 10 * ADULT)], [], order);
    const drive = party([recruit(1, 10 * ADULT)], [CART], order);
    const a = stepJourney(walk, LAUNCH + 40, [], world).state.groups[0]!.pos;
    const b = stepJourney(drive, LAUNCH + 40, [], world).state.groups[0]!.pos;
    const walked = a.x - HOME.pos.x;
    const driven = b.x - HOME.pos.x;
    expect(walked).toBeGreaterThan(0);
    expect(driven / walked).toBeCloseTo(0.5, 2);
  });

  it('hlouček s vozem dojde domů: vůz a obilí na něm se vrátí do vsi', () => {
    const world = worldOf({ lhota: lhota([1, 2], 0) });
    const start = party([recruit(1, 10 * ADULT), recruit(2, 10 * ADULT)], [CART], {
      pos: { x: 150, z: 150 },
      cell: EAST,
    });
    const home: JourneyIntent = {
      tick: LAUNCH + 1,
      seq: 1,
      byPlayer: 'p1',
      body: { kind: 'home' },
    };
    let s = start;
    const events: JourneyStep['villageEvents'] = [];
    while (!journeyFinished(s) && s.tick < LAUNCH + 40000) {
      const step = stepJourney(s, s.tick + 2000, [home], world);
      events.push(...step.villageEvents);
      s = step.state;
    }
    expect(journeyFinished(s)).toBe(true);
    expect(s.carts).toBeUndefined();
    const food = events.filter((e) => e.body.kind === 'journey-food');
    expect(food).toHaveLength(1);
    // zbytek vlastního jídla obou a obilí vozu (vůz nikdo nejedl)
    expect((food[0]!.body as { kg: number }).kg).toBeLessThan(-400 + 1e-6);
    const ends = events.filter((e) => e.body.kind === 'away-ends');
    expect(ends.length).toBeGreaterThan(0);
  });

  it('rozdělení: vůz zůstane hloučku, ze kterého odešla jen část; spojení ho vezme s sebou', () => {
    const world = worldOf({ lhota: lhota([1, 2], 0) });
    const start = party([recruit(1, 10 * ADULT), recruit(2, 10 * ADULT)], [CART]);
    const split: JourneyIntent = {
      tick: LAUNCH + 2,
      seq: 1,
      byPlayer: 'p1',
      body: {
        kind: 'order',
        order: { kind: 'go', pos: { x: 60, z: 5 }, cell: HOME.cell },
        people: [2],
      },
    };
    const s = stepJourney(start, LAUNCH + 3, [split], world).state;
    const cartGroup = s.carts![0]!.group;
    const lord = s.members.find((m) => m.ref.personId === 1)!;
    expect(cartGroup).toBe(lord.group);
  });

  it('vcelku = po kouscích přes JSON (jídlo z vozu, pohyb)', () => {
    const world = worldOf({ lhota: lhota([1, 2, 3], 0) });
    const start = party([recruit(1, ADULT), recruit(2, 0), recruit(3, 2 * ADULT)], [CART], {
      pos: { x: 150, z: 150 },
      cell: EAST,
    });
    const intents = keepOut(6, EAST);
    const toTick = firstTickOf(start.day + 6) + 5;
    const whole = stepJourney(start, toTick, intents, world);
    let current = start;
    for (let t = start.tick + 997; ; t += 997) {
      const next = stepJourney(current, Math.min(t, toTick), intents, world);
      current = JSON.parse(JSON.stringify(next.state)) as JourneyState;
      if (t >= toTick) break;
    }
    expect(current).toEqual(JSON.parse(JSON.stringify(whole.state)));
  });
});

describe('cartGridOf – kudy vůz nesmí (groups.md – bod 26)', () => {
  /** Rovina s lesem na políčkách x 40–80 (okraj lesa ≈ x = 0 m světa mapy). */
  function forested(): Landscape {
    const l = flat();
    for (let y = 0; y < l.size; y++) {
      for (let x = 70; x < l.size; x++) l.surface[y * l.size + x] = SURFACE_CODES.forest;
    }
    return l;
  }

  it('řidší okraj lesa: pěší projdou, vůz ne; louka obojí; vnitřek lesa nikdo', () => {
    const map: CampaignMap = { landscape: forested(), obstacles: null, villageIds: [] };
    const ctx = tickContext(worldOf({}, map));
    const walk = gridOf(HOME.cell, DAY, ctx);
    const cart = cartGridOf(HOME.cell, DAY, ctx);
    const extent = map.landscape.size * map.landscape.cellSizeM;
    const edgeX = -extent / 2 + 70 * map.landscape.cellSizeM;
    const meadow = marchCellAt(walk, { x: edgeX - 40, z: 0 });
    const sparse = marchCellAt(walk, { x: edgeX + 4, z: 0 });
    const dense = marchCellAt(walk, { x: edgeX + 60, z: 0 });
    expect(walk.pace[meadow]).toBeGreaterThan(0);
    expect(cart.pace[meadow]).toBe(walk.pace[meadow]);
    expect(walk.pace[sparse]).toBeGreaterThan(0);
    expect(cart.pace[sparse]).toBe(0);
    expect(walk.pace[dense]).toBe(0);
    expect(cart.pace[dense]).toBe(0);
    // paměť jednoho volání
    expect(cartGridOf(HOME.cell, DAY, ctx)).toBe(cart);
  });

  it('rozkaz Jdi na okraj lesa: hlouček s vozem stojí na louce; pěší dojdou na okraj', () => {
    const map: CampaignMap = { landscape: forested(), obstacles: null, villageIds: [] };
    const world = worldOf({ lhota: lhota([1], 0) }, map);
    const extent = map.landscape.size * map.landscape.cellSizeM;
    const edgeX = -extent / 2 + 70 * map.landscape.cellSizeM;
    const order = { pos: { x: edgeX + 4, z: 5 }, cell: HOME.cell };
    const home = { ...HOME, pos: { x: edgeX - 60, z: 5 } };
    const make = (carts: JourneyCartLoad[]): JourneyState =>
      newJourney(
        {
          id: 'j1',
          seed: 42,
          playerId: 'p1',
          houseId: 'h1',
          home,
          recruits: [recruit(1, 10 * ADULT)],
          ...(carts.length > 0 ? { carts } : {}),
          startMs: msOfTick(LAUNCH, clock),
          order: { kind: 'go', ...order },
        },
        clock,
      );
    const walk = stepJourney(make([]), LAUNCH + 400, [], world).state.groups[0]!;
    const drive = stepJourney(make([CART]), LAUNCH + 400, [], world).state.groups[0]!;
    expect(walk.arrived).toBe(true);
    expect(walk.pos.x).toBeGreaterThan(edgeX);
    expect(drive.arrived).toBe(true);
    expect(drive.pos.x).toBeLessThan(edgeX);
  });
});

describe('vozy u hustého lesa – lidé vejdou, vůz zůstane (groups.md – doplnění 10. 12. 2026)', () => {
  function forested(): Landscape {
    const l = flat();
    for (let y = 0; y < l.size; y++) {
      for (let x = 70; x < l.size; x++) l.surface[y * l.size + x] = SURFACE_CODES.forest;
    }
    return l;
  }
  const map: CampaignMap = { landscape: forested(), obstacles: null, villageIds: [] };
  const extent = map.landscape.size * map.landscape.cellSizeM;
  const edgeX = -extent / 2 + 70 * map.landscape.cellSizeM;
  const home = { ...HOME, pos: { x: edgeX - 60, z: 5 } };
  const world = worldOf({ lhota: lhota([1, 2], 0) }, map);
  const click = { x: edgeX + 60, z: 5 };
  const intent = (tick: number, seq: number, body: JourneyIntent['body']): JourneyIntent => ({
    tick,
    seq,
    byPlayer: 'p1',
    body,
  });

  function start(carts: JourneyCartLoad[]): JourneyState {
    return newJourney(
      {
        id: 'j1',
        seed: 42,
        playerId: 'p1',
        houseId: 'h1',
        home,
        recruits: [recruit(1, 0), recruit(2, 0)],
        ...(carts.length > 0 ? { carts } : {}),
        startMs: msOfTick(LAUNCH, clock),
      },
      clock,
    );
  }

  /** Po taktu, dokud platí `going` (nejvýš 3000 taktů). */
  function run(
    state: JourneyState,
    intents: JourneyIntent[],
    going: (s: JourneyState) => boolean,
  ): JourneyState {
    let current = state;
    for (let i = 0; i < 3000 && going(current); i++) {
      const step = stepJourney(current, current.tick + 1, intents, world);
      expect(step.waiting).toBeNull();
      current = step.state;
    }
    return current;
  }

  const enterWoods = (): JourneyIntent =>
    intent(LAUNCH + 1, 1, {
      kind: 'enter',
      target: { kind: 'forest', cell: { ...HOME.cell }, pos: click },
    });

  it('lidé vynesou celý vůz (25 kg na člověka a cestu), pak vejdou; vůz zůstane prázdný a vypřažený', () => {
    const quick = run(start([CART]), [enterWoods()], (s) => !s.groups.some((g) => g.inside));
    const people = quick.groups.filter((g) => g.inside?.kind === 'forest');
    expect(people).toHaveLength(1);
    expect(quick.members.every((m) => m.group === people[0]!.id)).toBe(true);
    const stand = quick.groups.find((g) => !g.inside)!;
    expect(stand.arrived).toBe(true);
    // na místě, kam vůz smí (mimo les, kam nesmí)
    const cartGrid = cartGridOf(HOME.cell, quick.day, tickContext(world));
    expect(cartGrid.pace[marchCellAt(cartGrid, stand.pos)]).toBeGreaterThan(0);
    // všech 400 kg je v lese u lidí, vůz prázdný a bez spřežení
    expect(quick.carts).toEqual([{ ...CART, group: stand.id, foodKg: 0, unyoked: true }]);
    expect(quick.members.map((m) => m.foodKg)).toEqual([200, 200]);
    expect(stand.haul).toBeUndefined();
    // skupina vozu je zvláštní skupina bez lidí
    expect(stand.party).not.toBe(people[0]!.party);
  });

  it('vynášení trvá: 8 cest, dokud se nosí, jsou lidé venku u dveří a vidět', () => {
    const state = start([CART]);
    const midway = run(state, [enterWoods()], (s) => {
      const stand = s.groups.find((g) => g.haul !== undefined);
      return !s.groups.some((g) => g.inside) && (stand === undefined || s.carts![0]!.foodKg > 250);
    });
    // uprostřed: část nesena, lidé venku
    expect(midway.groups.some((g) => g.inside)).toBe(false);
    expect(midway.carts![0]!.foodKg).toBeLessThan(400);
    expect(midway.carts![0]!.foodKg).toBeGreaterThan(0);
    expect(midway.groups.find((g) => g.haul !== undefined)).toBeDefined();
    const own = midway.groups.find((g) => g.entering !== undefined)!;
    expect(own.inside).toBeUndefined();
    // do konce: vejdou až po prázdném voze
    const done = run(midway, [], (s) => !s.groups.some((g) => g.inside));
    expect(done.carts![0]!.foodKg).toBe(0);
    expect(done.tick).toBeGreaterThan(midway.tick);
  });

  it('boj nebo rozkaz vynášení přeruší – co zbylo, zůstane na voze', () => {
    const midway = run(start([CART]), [enterWoods()], (s) => {
      const c = s.carts![0]!;
      return c.foodKg > 300 || s.groups.every((g) => g.haul === undefined);
    });
    expect(midway.groups.some((g) => g.haul !== undefined)).toBe(true);
    const left = midway.carts![0]!.foodKg;
    const stop = intent(midway.tick + 1, 2, {
      kind: 'order',
      order: { kind: 'go', pos: { x: edgeX - 40, z: 5 }, cell: { ...HOME.cell } },
    });
    const after = run(midway, [stop], (s) => s.tick < midway.tick + 40);
    expect(after.groups.some((g) => g.haul !== undefined)).toBe(false);
    expect(after.groups.some((g) => g.inside)).toBe(false);
    // ostatek na voze (nejvýš jedna cesta po rozkazu už nedoputuje)
    expect(after.carts![0]!.foodKg).toBeGreaterThan(0);
    expect(after.carts![0]!.foodKg).toBeLessThanOrEqual(left);
    // vůz je vypřažený – cizí ho neodvede
    expect(after.carts![0]!.unyoked).toBe(true);
  });

  it('vůz bez vozky stojí – ani po týdnu nejde sám domů', () => {
    const inForest = run(start([CART]), [enterWoods()], (s) => !s.groups.some((g) => g.inside));
    const later = run(inForest, [], (s) => s.tick < inForest.tick + 3 * 24 * 60);
    const stand = later.groups.find((g) => !g.inside)!;
    expect(stand.goal).toBeNull();
    expect(stand.pos).toEqual(inForest.groups.find((g) => !g.inside)!.pos);
    expect(journeyFinished(later)).toBe(false);
  });

  it('vlastní lidé, kteří z lesa vyjdou, vůz zase vezmou', () => {
    const inForest = run(start([CART]), [enterWoods()], (s) => !s.groups.some((g) => g.inside));
    const exit = intent(inForest.tick + 1, 2, { kind: 'exit' });
    const out = run(inForest, [exit], (s) => s.groups.some((g) => g.inside || s.groups.length > 1));
    expect(out.groups).toHaveLength(1);
    expect(out.carts!.every((c) => c.group === out.groups[0]!.id)).toBe(true);
    expect(out.groups[0]!.inside).toBeUndefined();
    // nad nosnost (25 kg) lidé po cestách naložili zpět na vůz, zbytek se vešel (vůz unese 400 kg)
    expect(out.members.map((m) => m.foodKg)).toEqual([25, 25]);
    // (nakládání trvá cesty, po které lidé jedí – proto o něco méně než 350 kg)
    expect(out.carts![0]!.foodKg).toBeGreaterThan(340);
    expect(out.carts![0]!.foodKg).toBeLessThanOrEqual(350);
    // spřežení je zase zapřažené
    expect(out.carts!.every((c) => c.unyoked === undefined)).toBe(true);
  });

  it('nakládání zpět jde po cestách: lidé stojí venku u dveří, pak vůz vezmou a zapřáhnou', () => {
    const inForest = run(start([CART]), [enterWoods()], (s) => !s.groups.some((g) => g.inside));
    const exit = intent(inForest.tick + 1, 2, { kind: 'exit' });
    const mid = run(inForest, [exit], (s) => s.groups.some((g) => g.inside));
    // hned po výstupu se nic nenaložilo: lidé stojí venku a nesou víc než 25 kg
    expect(mid.groups.some((g) => g.haul?.load !== undefined)).toBe(true);
    expect(mid.members.map((m) => m.foodKg)).toEqual([200, 200]);
    expect(mid.carts![0]!.foodKg).toBe(0);
    // po jedné cestě je naloženo 2 x 25 kg, ostatní ještě nese
    const first = run(mid, [], (s) => s.carts![0]!.foodKg === 0);
    expect(first.carts![0]!.foodKg).toBe(50);
    expect(first.members.map((m) => m.foodKg)).toEqual([175, 175]);
    expect(first.groups.some((g) => g.haul?.load !== undefined)).toBe(true);
    expect(first.tick).toBeGreaterThan(mid.tick);
    // vůz je stále vypřažený, dokud se nakládá
    expect(first.carts![0]!.unyoked).toBe(true);
  });

  it('boj nebo rozkaz nakládání přeruší – co se nenaložilo, zůstane v lese', () => {
    const inForest = run(start([CART]), [enterWoods()], (s) => !s.groups.some((g) => g.inside));
    const exit = intent(inForest.tick + 1, 2, { kind: 'exit' });
    const mid = run(inForest, [exit], (s) => s.groups.some((g) => g.inside));
    const first = run(mid, [], (s) => s.carts![0]!.foodKg === 0);
    const stop = intent(first.tick + 1, 3, {
      kind: 'order',
      order: { kind: 'go', pos: { x: edgeX - 40, z: 5 }, cell: { ...HOME.cell } },
    });
    const after = run(first, [stop], (s) => s.tick < first.tick + 2);
    expect(after.groups.some((g) => g.haul !== undefined)).toBe(false);
    expect(after.members.map((m) => m.foodKg)).toEqual([25, 25]);
    expect(after.carts![0]!.foodKg).toBe(50);
  });

  it('vůz mezitím odvedl cizí – lidé si z lesa odnesou jen 25 kg, zbytek zůstane v lese', () => {
    const inForest = run(start([CART]), [enterWoods()], (s) => !s.groups.some((g) => g.inside));
    inForest.groups = inForest.groups.filter((g) => g.inside);
    delete inForest.carts;
    const exit = intent(inForest.tick + 1, 2, { kind: 'exit' });
    const out = run(inForest, [exit], (s) => s.groups.some((g) => g.inside));
    expect(out.members.map((m) => m.foodKg)).toEqual([25, 25]);
  });

  it('bez vozu vejdou lidé jako dřív a skupina je jen jedna', () => {
    const state = run(start([]), [enterWoods()], (s) => !s.groups.some((g) => g.inside));
    expect(state.groups).toHaveLength(1);
    expect(state.groups[0]!.inside?.kind).toBe('forest');
  });
});
