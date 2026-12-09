import { describe, expect, it } from 'vitest';
import type { NewVillageEvent } from '../../village/core/inbox';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import type { Person, VillageState } from '../../village/types';
import type { CampaignLoot, CampaignWorld } from '../campaign-types';
import { addAnimals, herdOf } from '../journey-animals';
import { newJourney, stepJourney } from '../journey';
import { takeSpoils } from '../journey-raid';
import type { JourneyCommand, JourneyIntent, JourneyState } from '../journey-types';
import { MarchGridMemo, type Pos } from '../march-grid';
import { HERDS } from '../rules-war';
import { hoursPerTick, msOfTick } from '../ticks';
import { LAUNCH, MEADOW, SUMMER, world as clock } from './campaign-fixtures';
import { enterWoods, runWoods, woodsIntent, woodsJourney, woodsWorld } from './forest-fixtures';

// Dobytek jako kusy ve výpravě (plán 2026-12-08-captives-forest-herds – Úloha 13; groups.md, řádky
// 47–49): kusy jdou v hloučku pasáka tempem stáda, stádo bez pasáka stojí, po 3 dnech jde do své
// vsi, kdo vlastní k němu přijde, toho následuje; doma se sečtou (`herd-in`).

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 5, z: 5 } };
const BROD = { villageId: 'brod', name: 'Brod', cell: { x: 0, y: 0 }, pos: { x: -300, z: 5 } };
const FIELD: Pos = { x: 205, z: 5 };
const HOME_TICKS = Math.round((HERDS.strayHomeDays * 24) / hoursPerTick(clock));

const man = (id: number): Person => kin({ id, age: 30, sex: 'male' }, SUMMER);

function worldOf(vs: Record<string, VillageState> = villages()): CampaignWorld {
  return {
    clock,
    landscapeOf: () => MEADOW,
    villageAt: (id) => vs[id] ?? null,
    villageGone: (id) => !(id in vs),
    grids: new MarchGridMemo(),
  };
}

const villages = (): Record<string, VillageState> => ({
  lhota: village([man(1), man(2), man(3), man(4)]),
  brod: village([man(1)]),
});

/** Výprava j1 – muži 1–3 Lhoty doma (hlouček 0), se 6 ovcemi Lhoty v hloučku 0. */
function withSheep(sheep = 6): JourneyState {
  const s = newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'p1',
      houseId: 'h1',
      home: HOME,
      recruits: [1, 2, 3].map((id) => ({
        ref: { villageId: 'lhota', personId: id },
        lord: id === 1,
        strength: 1,
        fight: 50,
      })),
      startMs: msOfTick(LAUNCH, clock),
    },
    clock,
  );
  addAnimals(s, 'lhota', { sheep }, 0);
  return s;
}

const intent = (tick: number, seq: number, body: JourneyCommand): JourneyIntent => ({
  tick,
  seq,
  byPlayer: 'p1',
  body,
});

const go = (pos: Pos, extra: Partial<Extract<JourneyCommand, { kind: 'order' }>> = {}) =>
  ({ kind: 'order', order: { kind: 'go', pos, cell: { x: 0, y: 0 } }, ...extra }) as const;

function run(
  state: JourneyState,
  intents: readonly JourneyIntent[],
  world: CampaignWorld,
  going: (s: JourneyState) => boolean,
  max = 6000,
): { state: JourneyState; events: NewVillageEvent[] } {
  let current = state;
  const events: NewVillageEvent[] = [];
  for (let i = 0; i < max && going(current); i++) {
    const step = stepJourney(current, current.tick + 1, intents, world);
    expect(step.waiting).toBeNull();
    events.push(...step.villageEvents);
    current = step.state;
  }
  return { state: current, events };
}

const groupOfPerson = (s: JourneyState, id: number): number =>
  s.members.find((m) => m.ref.personId === id && m.status === 'active')!.group;
const posOf = (s: JourneyState, group: number): Pos => s.groups.find((g) => g.id === group)!.pos;
const herdIns = (events: readonly NewVillageEvent[]): NewVillageEvent[] =>
  events.filter((e) => e.body.kind === 'herd-in');
const ids = (s: JourneyState): number[] => (s.animals ?? []).map((a) => a.id);

/** Všichni i se stádem na louce FIELD (stojí). */
function onField(world = worldOf()): JourneyState {
  return run(
    withSheep(),
    [intent(LAUNCH + 1, 1, go(FIELD))],
    world,
    (s) => s.tick < LAUNCH + 2 || s.groups.some((g) => !g.arrived),
  ).state;
}

/** Lidé jdou domů bez kusů – stádo stojí na louce (`strayTick`). */
function leftOnField(world = worldOf()): { state: JourneyState; events: NewVillageEvent[] } {
  const field = onField(world);
  const home = intent(field.tick + 1, 1, {
    kind: 'order',
    order: { kind: 'home' },
    people: [1, 2, 3],
    animals: [],
  });
  return run(field, [home], world, (s) => s.members.length > 0);
}

describe('Dobytek po kusech (Úloha 13)', () => {
  it('rozkaz lidem s villageAnimals: kusy jdou v hloučku pasáka tempem stáda', () => {
    const s = withSheep(0);
    const world = worldOf();
    const order = (extra: Partial<Extract<JourneyCommand, { kind: 'order' }>>): JourneyIntent =>
      intent(
        LAUNCH + 1,
        1,
        go(FIELD, {
          people: [],
          recruits: [
            { ref: { villageId: 'lhota', personId: 4 }, lord: false, strength: 1, fight: 50 },
          ],
          ...extra,
        }),
      );
    const herd = run(
      s,
      [order({ villageAnimals: { sheep: 3, cow: 1 } })],
      world,
      (x) => x.tick < LAUNCH + 60,
    );
    const alone = run(s, [order({})], world, (x) => x.tick < LAUNCH + 60);
    const g = groupOfPerson(herd.state, 4);
    expect(herdOf(herd.state, g).map((a) => a.species)).toEqual(['sheep', 'sheep', 'sheep', 'cow']);
    expect(herd.state.animals!.every((a) => a.villageId === 'lhota')).toBe(true);
    // stádo zpomalí hlouček (WAR.pace.herd)
    const walked = (r: typeof herd): number =>
      posOf(r.state, groupOfPerson(r.state, 4)).x - HOME.pos.x;
    expect(walked(herd)).toBeGreaterThan(0);
    expect(walked(herd)).toBeLessThan(walked(alone) * 0.75);
    expect(herdIns(herd.events)).toEqual([]);
  });

  it('kusy ze vsi, u jejichž dvorce nikdo z výběru nestojí, jdou zpět (herd-in)', () => {
    const field = onField();
    const order = intent(
      field.tick + 1,
      1,
      go({ x: 100, z: 5 }, { people: [1], villageAnimals: { goat: 2 } }),
    );
    const r = run(field, [order], worldOf(), (x) => x.tick < field.tick + 2);
    expect(herdIns(r.events).map((e) => [e.villageId, e.body])).toEqual([
      ['lhota', { kind: 'herd-in', refId: 'j1', livestock: { sheep: 0, goat: 2, pig: 0, cow: 0 } }],
    ]);
    expect(r.state.animals!.every((a) => a.species === 'sheep')).toBe(true);
  });

  it('výběr jen části kusů rozdělí stádo – zbytek zůstane v hloučku původní skupiny', () => {
    const s = withSheep();
    const three = ids(s).slice(0, 3);
    const r = run(
      s,
      [intent(LAUNCH + 1, 1, go(FIELD, { people: [1], animals: three }))],
      worldOf(),
      (x) => x.tick < LAUNCH + 30,
    );
    const mine = groupOfPerson(r.state, 1);
    const rest = groupOfPerson(r.state, 2);
    expect(mine).not.toBe(rest);
    expect(herdOf(r.state, mine).map((a) => a.id)).toEqual(three);
    expect(herdOf(r.state, rest)).toHaveLength(3);
    expect(posOf(r.state, mine).x).toBeGreaterThan(HOME.pos.x);
    expect(posOf(r.state, rest)).toEqual(HOME.pos);
  });

  it('kusy bez lidí ve výběru: nejbližší vlastní člověk do herderM se stane pasákem', () => {
    const s = withSheep();
    const two = ids(s).slice(0, 2);
    const r = run(
      s,
      [intent(LAUNCH + 1, 1, go(FIELD, { people: [], animals: two }))],
      worldOf(),
      (x) => x.tick < LAUNCH + 30,
    );
    // pasák – první z hloučku 0 (vzdálenost 0), jde se dvěma kusy
    const herder = r.state.animals!.find((a) => a.id === two[0])!.group;
    const people = r.state.members.filter((m) => m.group === herder).map((m) => m.ref.personId);
    expect(people).toEqual([1]);
    expect(herdOf(r.state, herder).map((a) => a.id)).toEqual(two);
    expect(posOf(r.state, herder).x).toBeGreaterThan(HOME.pos.x);
    expect(herdOf(r.state, groupOfPerson(r.state, 2))).toHaveLength(4);
  });

  it('kusy bez lidí ve výběru a nikdo do herderM – stojí', () => {
    const { state } = leftOnField();
    // stádo stojí na louce bez pasáka; lidé jsou doma (výprava je ukončila) – nový rozkaz kusům
    const field = state.animals!.map((a) => a.id);
    const r = run(
      state,
      [intent(state.tick + 1, 1, go(HOME.pos, { people: [], animals: field }))],
      worldOf(),
      (x) => x.tick < state.tick + 5,
    );
    expect(posOf(r.state, r.state.animals![0]!.group)).toEqual(FIELD);
  });

  it('lidé odejdou bez kusů – stádo bez pasáka stojí, po 3 dnech jde do své vsi a doma herd-in', () => {
    const { state, events } = leftOnField();
    expect(state.members).toEqual([]);
    const herd = state.groups.find((g) => herdOf(state, g.id).length > 0)!;
    expect(herd.pos).toEqual(FIELD);
    const since = herd.strayTick!;
    // stojí do 3 dnů
    const waiting = run(state, [], worldOf(), (x) => x.tick < since + HOME_TICKS - 1);
    expect(posOf(waiting.state, herd.id)).toEqual(FIELD);
    const home = run(waiting.state, [], worldOf(), (x) => x.phase !== 'done', 4000);
    expect(home.state.phase).toBe('done');
    expect(herdIns([...events, ...home.events]).map((e) => [e.villageId, e.body])).toEqual([
      ['lhota', { kind: 'herd-in', refId: 'j1', livestock: { sheep: 6, goat: 0, pig: 0, cow: 0 } }],
    ]);
  });

  it('kdokoli vlastní přijde do herderM ke stádu bez pasáka – kusy jdou za ním', () => {
    const field = onField();
    // dva jdou domů bez kusů, třetí odejde stranou a pak se vrátí ke stádu
    const away = intent(
      field.tick + 1,
      1,
      go({ x: 150, z: 5 }, { people: [1, 2, 3], animals: [] }),
    );
    const left = run(
      field,
      [away],
      worldOf(),
      (x) => x.tick < field.tick + 2 || x.groups.some((g) => !g.arrived),
    );
    const stray = left.state.groups.find((g) => herdOf(left.state, g.id).length > 0)!;
    expect(left.state.members.some((m) => m.group === stray.id)).toBe(false);
    const back = intent(left.state.tick + 1, 1, go({ x: FIELD.x - 6, z: 5 }, { people: [3] }));
    const r = run(left.state, [back], worldOf(), (x) => x.tick < left.state.tick + 200);
    const herder = groupOfPerson(r.state, 3);
    expect(herdOf(r.state, herder)).toHaveLength(6);
    expect(r.state.groups.some((g) => g.id === stray.id)).toBe(false);
  });

  it('kořist dobytka z nájezdu jsou kusy v hloučku prvního nosiče', () => {
    const s = withSheep(0);
    const loot: CampaignLoot = {
      foodKg: 0,
      herd: 3,
      detail: {
        grainKg: 0,
        legumesKg: 0,
        meatKg: 0,
        cheeseKg: 0,
        livestock: { sheep: 1, goat: 0, pig: 2, cow: 0 },
      },
    };
    takeSpoils(s, loot, { parties: [0], people: [2, 1] }, BROD);
    expect(s.animals!.map((a) => [a.species, a.villageId, a.group])).toEqual([
      ['sheep', 'brod', 0],
      ['pig', 'brod', 0],
      ['pig', 'brod', 0],
    ]);
    expect(s.animalHomes).toEqual({ brod: BROD });
    expect(s.herd).toBeUndefined();
  });

  it('ves původu zanikla – stádo stojí', () => {
    const vs = villages();
    const field = onField(worldOf(vs));
    for (const a of field.animals!) a.villageId = 'brod';
    field.animalHomes = { brod: BROD };
    delete (vs as Record<string, VillageState | undefined>).brod;
    const home = intent(field.tick + 1, 1, { kind: 'order', order: { kind: 'home' }, animals: [] });
    const r = run(field, [home], worldOf(vs), (x) => x.tick < field.tick + HOME_TICKS + 200);
    const herd = r.state.groups.find((g) => herdOf(r.state, g.id).length > 0)!;
    expect(herd.pos).toEqual(FIELD);
    expect(herdIns(r.events)).toEqual([]);
  });

  it('vcelku = po kouscích přes JSON', () => {
    const field = onField();
    const home = intent(field.tick + 1, 1, { kind: 'order', order: { kind: 'home' }, animals: [] });
    const end = field.tick + HOME_TICKS + 600;
    const whole = stepJourney(field, end, [home], worldOf());
    for (const chunk of [7, 40]) {
      let current = field;
      const events: NewVillageEvent[] = [];
      while (current.tick < end && current.phase !== 'done') {
        const step = stepJourney(current, Math.min(end, current.tick + chunk), [home], worldOf());
        events.push(...step.villageEvents);
        current = JSON.parse(JSON.stringify(step.state)) as JourneyState;
      }
      expect(current).toEqual(whole.state);
      expect(events).toEqual(whole.villageEvents);
    }
  });
});

describe('Kusy v hustém lese (Úloha 13)', () => {
  it('kusy vejdou s hloučkem do lesa a vyjdou s ním', () => {
    const world = woodsWorld();
    const s = woodsJourney(2);
    addAnimals(s, 'lhota', { goat: 3 }, 0);
    const enter = woodsIntent(LAUNCH + 1, 1, enterWoods());
    const hidden = runWoods(s, [enter], world, (x) => x.groups.some((g) => g.inside === undefined));
    const inside = hidden.state.groups.find((g) => g.inside)!;
    expect(herdOf(hidden.state, inside.id)).toHaveLength(3);
    const exit = woodsIntent(hidden.state.tick + 1, 1, { kind: 'exit' });
    const out = runWoods(hidden.state, [exit], world, (x) => x.tick < hidden.state.tick + 1);
    const g = out.state.groups.find((x) => herdOf(out.state, x.id).length > 0)!;
    expect(g.inside).toBeUndefined();
    expect(out.state.members.filter((m) => m.group === g.id)).toHaveLength(2);
  });
});
