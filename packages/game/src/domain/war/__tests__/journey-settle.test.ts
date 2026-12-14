import { describe, expect, it } from 'vitest';
import type { NewVillageEvent } from '../../village/core/inbox';
import { APPOINT_LORD } from '../../village/rules';
import { DWELLINGS } from '../../village/rules';
import { stepJourney } from '../journey';
import { isArmedMember } from '../journey-inside';
import { dwellingRoom, forgetMovedIn } from '../journey-settle';
import type { JourneyState } from '../journey-types';
import { run, ctxOf, enemyVillage, CELL as KNEZICE_CELL } from './capture-fixtures';
import {
  houseWorld,
  MANOR_WIFE,
  settleParty,
  VASSAL_WOMAN,
  VRBNO_HOME,
  withSecondEnter,
  WOMAN,
  type HouseWorld,
} from './settle-fixtures';
import { SUMMER } from './war-fixtures';
import { kin } from '../../village/__tests__/kin-fixtures';
import type { Person } from '../../village/types';

// Nastěhovat se (plán Dobytí vsi, fáze 1 – Úloha 3; village-conquest.md – Odzbrojit a nastěhovat se):
// neozbrojení u dveří obydlí vsi rodu výpravy z ní zmizí a vsi člověka jdou události (`moved-in`,
// `move-out`); místo v obydlí je jediná podmínka. Bez luku a meče se nikdo nenastěhuje do vsi cizího
// rodu (fáze 3).

const ENTERED_DAY = SUMMER;

const eventsOf = (events: readonly NewVillageEvent[], villageId: string): NewVillageEvent[] =>
  events.filter((e) => e.villageId === villageId);
const movedIn = (events: readonly NewVillageEvent[]): NewVillageEvent[] =>
  events.filter((e) => e.body.kind === 'moved-in' || e.body.kind === 'move-out');
const outside = (s: JourneyState): number => {
  const ids = new Set(s.groups.filter((g) => g.inside === undefined).map((g) => g.id));
  return s.members.filter((m) => m.status === 'active' && ids.has(m.group)).length;
};
const inside = (s: JourneyState): number => {
  const ids = new Set(s.groups.filter((g) => g.inside?.kind === 'house').map((g) => g.id));
  return s.members.filter((m) => m.status === 'active' && ids.has(m.group)).length;
};
const kinPerson = (id: number): Person => kin({ id, age: 20, sex: 'female', home: 1 }, SUMMER);
const kinds = (events: readonly NewVillageEvent[]): string[] => events.map((e) => e.body.kind);

describe('Nastěhovat se', () => {
  it('neozbrojená žena vejde do obydlí vlastní vsi a nastěhuje se – ves dostane away-ends a moved-in', () => {
    const r = run(
      houseWorld({ residents: { 5: 2 } }),
      settleParty({ women: 1 }, { villageId: 'lhota', dwellingId: 5 }),
      80,
    );
    expect(r.state.members).toHaveLength(0);
    expect(kinds(eventsOf(r.events, 'lhota')).filter((k) => k !== 'journey-food')).toEqual([
      'away-ends',
      'moved-in',
      // poslední hlouček se nastěhoval – výprava bez skupin končí (`everyoneHome`)
      'away-ends',
    ]);
    expect(r.state.phase).toBe('done');
    const moved = eventsOf(r.events, 'lhota').find((e) => e.body.kind === 'moved-in')!;
    expect(moved).toMatchObject({
      day: ENTERED_DAY + 1,
      body: { kind: 'moved-in', personId: WOMAN, dwellingId: 5 },
    });
  });

  it('ze tří neozbrojených se do zemnice s 5 obyvateli nastěhuje jen jeden, ostatní stojí u dveří', () => {
    const r = run(
      houseWorld({ residents: { 5: 5 } }),
      settleParty({ women: 2, boys: 1 }, { villageId: 'lhota', dwellingId: 5 }),
      80,
    );
    expect(movedIn(r.events)).toHaveLength(1); // DWELLINGS.zemnice.capacity 6 − 5
    expect(outside(r.state)).toBe(2);
    expect(r.state.movedIn).toEqual([
      { villageId: 'lhota', dwellingId: 5, untilDay: ENTERED_DAY + 1, people: 1 },
    ]);
  });

  it('dokud ves den nezapsala, místo nastěhovaného platí; potom movedIn zmizí', () => {
    const lagging = houseWorld({ residents: { 5: 5 } });
    const first = run(
      lagging,
      settleParty({ women: 1, line: 1 }, { villageId: 'lhota', dwellingId: 5 }),
      80,
    );
    expect(movedIn(first.events)).toHaveLength(1);
    const village = lagging.villageAt('lhota', SUMMER)!;
    expect(dwellingRoom(first.state, 'lhota', village, 5)).toBe(0);
    const again = run(
      lagging,
      withSecondEnter(first.state, { kind: 'house', villageId: 'lhota', dwellingId: 5 }),
      80,
    );
    expect(movedIn(again.events)).toHaveLength(0);
    expect(again.state.movedIn).toHaveLength(1);
    const written = lagging.advanced(ENTERED_DAY + 1);
    expect(dwellingRoom(first.state, 'lhota', written.villageAt('lhota', SUMMER)!, 5)).toBe(1);
    forgetMovedIn(first.state, ctxOf(written));
    expect(first.state.movedIn ?? []).toEqual([]);
  });

  it('obydlí jiné vsi rodu – move-out domovské vsi s arrivesDay podle vzdálenosti map', () => {
    const r = run(
      houseWorld({}),
      settleParty({ women: 1 }, { villageId: 'brod', dwellingId: 4 }),
      80,
    );
    // `away-ends` bez lidí je konec výpravy (poslední hlouček se nastěhoval)
    expect(eventsOf(r.events, 'lhota').filter((e) => e.body.kind === 'move-out')).toEqual([
      expect.objectContaining({
        day: ENTERED_DAY + 1,
        body: {
          kind: 'move-out',
          journeyId: r.state.id,
          personId: WOMAN,
          toVillageId: 'brod',
          toName: 'Brod',
          dwellingId: 4,
          arrivesDay: ENTERED_DAY + 1 + APPOINT_LORD.daysPerMapStep * 2,
        },
      }),
    ]);
    expect(eventsOf(r.events, 'brod')).toEqual([]);
  });

  it('ozbrojený, muž rodu a žena ze dvorce se nenastěhují', () => {
    const r = run(
      houseWorld({}),
      settleParty({ armed: 1, line: 1, manorWife: 1 }, { villageId: 'lhota', dwellingId: 5 }),
      80,
    );
    expect(movedIn(r.events)).toHaveLength(0);
    expect(inside(r.state)).toBe(2); // ozbrojení (i muž rodu) se zavřou – dobývání budov
    expect(outside(r.state)).toBe(1); // žena vojvody stojí u dveří
    expect(r.state.members.some((m) => m.ref.personId === MANOR_WIFE)).toBe(true);
  });

  it('do dvorce se nastěhuje neozbrojený z jiného domu (Rozhodnutí plánu 2)', () => {
    const r = run(
      houseWorld({}),
      settleParty({ women: 1 }, { villageId: 'lhota', dwellingId: 1 }),
      80,
    );
    expect(movedIn(r.events)).toHaveLength(1);
  });

  it('obydlí cizího rodu v míru – nikdo se nenastěhuje', () => {
    const world = houseWorld({ peace: true });
    const s = settleParty({ women: 1 }, { villageId: 'knezice', dwellingId: 2 });
    expect(world.villageAt('knezice', SUMMER)!.dwellings.map((d) => d.id)).toContain(2);
    const r = run(world, s, 80);
    expect(movedIn(r.events)).toHaveLength(0);
    expect(enemyVillage().dwellings.some((d) => d.id === 2)).toBe(true);
    expect(KNEZICE_CELL).toEqual({ x: 1, y: 0 });
  });

  it('zajatci jako dnes – captive-housed, nastěhování ne', () => {
    const r = run(
      houseWorld({}),
      settleParty({ captives: 2 }, { villageId: 'lhota', dwellingId: 5 }),
      80,
    );
    expect(
      eventsOf(r.events, 'lhota').filter((e) => e.body.kind === 'captive-housed'),
    ).toHaveLength(2);
    expect(movedIn(r.events)).toHaveLength(0);
  });

  it('vcelku = po kouscích – 1 / 7 / 40 taktů přes JSON dají tytéž události a stav', () => {
    const go = (world: HouseWorld, chunk: number): string => {
      let s = settleParty({ women: 2, line: 1 }, { villageId: 'brod', dwellingId: 4 });
      const events: NewVillageEvent[] = [];
      for (let end = s.tick + 120; s.tick < end;) {
        const step = stepJourney(s, Math.min(end, s.tick + chunk), [], world);
        events.push(...step.villageEvents);
        s = JSON.parse(JSON.stringify(step.state)) as JourneyState;
      }
      return JSON.stringify({ s, events });
    };
    const whole = go(houseWorld({}), 120);
    for (const chunk of [1, 7, 40]) expect(go(houseWorld({}), chunk)).toEqual(whole);
    expect(DWELLINGS.zemnice.capacity).toBe(6);
  });

  it('odzbrojený muž není ozbrojený a nastěhuje se; ozbrojený ne', () => {
    const s = settleParty({ armed: 2 }, { villageId: 'lhota', dwellingId: 5 });
    const ctx = ctxOf(houseWorld({}));
    expect(isArmedMember(s, s.members[0]!, ctx)).toBe(true);
    s.members[0]!.disarmed = true;
    expect(isArmedMember(s, s.members[0]!, ctx)).toBe(false);
    const r = run(houseWorld({}), s, 80);
    expect(movedIn(r.events)).toHaveLength(1);
    expect(movedIn(r.events)[0]).toMatchObject({ body: { personId: 30 } });
    expect(inside(r.state)).toBe(1); // druhý, ozbrojený, se zavře dovnitř
  });

  it('příkaz Vejít do obydlí jiné vsi rodu na mapě, kde skupina stojí, nastěhuje (brod)', () => {
    const s = settleParty({ women: 1, line: 1 }, { villageId: 'brod', dwellingId: 4 });
    for (const g of s.groups) delete g.entering;
    const step = stepJourney(
      s,
      s.tick + 80,
      [
        {
          tick: s.tick + 1,
          seq: 1,
          byPlayer: 'p1',
          body: { kind: 'enter', target: { kind: 'house', villageId: 'brod', dwellingId: 4 } },
        },
      ],
      houseWorld({}),
    );
    expect(movedIn(step.villageEvents)).toHaveLength(1);
  });

  it('nastěhovaní, které ves nezapsala, zabírají místo ozbrojeným ve stejném hloučku (zemnice 6)', () => {
    const r = run(
      houseWorld({}),
      settleParty({ women: 5, armed: 2 }, { villageId: 'lhota', dwellingId: 5 }),
      80,
    );
    expect(movedIn(r.events)).toHaveLength(5);
    expect(inside(r.state)).toBe(1); // 6 − 5 nastěhovaných
    expect(outside(r.state)).toBe(1);
  });

  it('dům s ozbrojenými uvnitř: nastěhuje se jen tolik neozbrojených, kolik zbývá místa', () => {
    const first = run(
      houseWorld({}),
      settleParty({ armed: 5 }, { villageId: 'lhota', dwellingId: 5 }),
      80,
    );
    expect(inside(first.state)).toBe(5);
    const target = { kind: 'house', villageId: 'lhota', dwellingId: 5 } as const;
    const two = withSecondEnter(withSecondEnter(first.state, target, 11), target, 12);
    const r = run(houseWorld({}), two, 80);
    expect(movedIn(r.events)).toHaveLength(1);
    expect(outside(r.state)).toBe(1);
  });

  it('uprchlý zajatec se nenastěhuje – napřed jde domů (I1)', () => {
    const s = settleParty({ women: 1 }, { villageId: 'lhota', dwellingId: 5 });
    s.members[0]!.escapee = 'pr1';
    const r = run(houseWorld({}), s, 80);
    expect(movedIn(r.events)).toHaveLength(0);
    expect(outside(r.state)).toBe(1);
  });

  it('do opuštěného obydlí se nikdo nenastěhuje (I2)', () => {
    const r = run(
      houseWorld({ disused: [5] }),
      settleParty({ women: 1 }, { villageId: 'lhota', dwellingId: 5 }),
      80,
    );
    expect(movedIn(r.events)).toHaveLength(0);
    expect(r.state.members).toHaveLength(1);
  });

  it('svolaná žena vazala (ves jiného rodu) se do obydlí vsi pána nenastěhuje (C3)', () => {
    const s = settleParty({ women: 1 }, { villageId: 'lhota', dwellingId: 5 });
    s.members[0]!.ref = { villageId: 'vrbno', personId: VASSAL_WOMAN };
    s.homes = {
      vrbno: { ...VRBNO_HOME, cell: { ...VRBNO_HOME.cell }, pos: { ...VRBNO_HOME.pos } },
    };
    const r = run(houseWorld({}), s, 80);
    expect(movedIn(r.events)).toHaveLength(0);
    expect(eventsOf(r.events, 'vrbno').filter((e) => e.body.kind === 'move-out')).toEqual([]);
    expect(r.state.members.map((m) => m.ref.personId)).toEqual([VASSAL_WOMAN]);
  });

  it('kořist nastěhovaných a stádo zmizelého hloučku dojdou do vsi právě jednou (C2)', () => {
    const s = settleParty({ women: 2 }, { villageId: 'lhota', dwellingId: 5 });
    const g = s.groups[0]!;
    s.members[0]!.lootKg = 60;
    s.members[1]!.lootKg = 40;
    s.lootFood = { grainKg: 80, legumesKg: 0, meatKg: 20, cheeseKg: 0 };
    const led = kinPerson(77);
    s.herd = {
      group: g.id,
      livestock: { sheep: 3, goat: 0, pig: 0, cow: 0 },
      people: [led],
    };
    const r = run(houseWorld({}), s, 80);
    expect(movedIn(r.events)).toHaveLength(2);
    const returns = eventsOf(r.events, 'lhota').filter((e) => e.body.kind === 'campaign-return');
    const loots = returns.map((e) => (e.body.kind === 'campaign-return' ? e.body.result : null)!);
    const sum = (k: 'grainKg' | 'meatKg'): number =>
      loots.reduce((n, x) => n + (x.loot?.[k] ?? 0), 0);
    expect(sum('grainKg')).toBeCloseTo(80);
    expect(sum('meatKg')).toBeCloseTo(20);
    expect(loots.reduce((n, x) => n + (x.loot?.livestock.sheep ?? 0), 0)).toBe(3);
    expect(loots.flatMap((x) => x.people ?? []).map((p) => p.id)).toEqual([77]);
    expect(r.state.lootFood).toBeUndefined();
    expect(r.state.herd).toBeUndefined();
    expect(r.state.phase).toBe('done');
  });

  it('kořist nastěhovaného do jiné vsi rodu jde s rodinou (move-out nese loot) (C2)', () => {
    const s = settleParty({ women: 1 }, { villageId: 'brod', dwellingId: 4 });
    s.members[0]!.lootKg = 50;
    s.lootFood = { grainKg: 50, legumesKg: 0, meatKg: 0, cheeseKg: 0 };
    const r = run(houseWorld({}), s, 80);
    const out = eventsOf(r.events, 'lhota').find((e) => e.body.kind === 'move-out')!;
    expect(out.body).toMatchObject({ kind: 'move-out', loot: { grainKg: 50 } });
    expect(r.events.filter((e) => e.body.kind === 'campaign-return')).toEqual([]);
    expect(r.state.lootFood).toBeUndefined();
  });

  it('stádo hloučku, který se celý nastěhoval, převezme jiný hlouček výpravy (C2)', () => {
    const base = settleParty({ women: 1 }, { villageId: 'lhota', dwellingId: 5 });
    const s = withSecondEnter(base, { kind: 'house', villageId: 'lhota', dwellingId: 5 });
    const [first, second] = s.groups;
    // druhý hlouček nemá kam vejít – zůstane stát venku
    delete second!.entering;
    s.herd = { group: first!.id, livestock: { sheep: 2, goat: 0, pig: 0, cow: 0 } };
    const r = run(houseWorld({}), s, 80);
    expect(movedIn(r.events)).toHaveLength(1);
    expect(r.state.herd?.group).toBe(second!.id);
    expect(r.events.filter((e) => e.body.kind === 'campaign-return')).toEqual([]);
  });

  it('move-out nese epochu držitele cílové vsi (holderStamp) (I-1)', () => {
    const world = houseWorld({});
    world.villageAt('brod', SUMMER)!.holderEpoch = 3;
    const r = run(world, settleParty({ women: 1 }, { villageId: 'brod', dwellingId: 4 }), 80);
    const out = eventsOf(r.events, 'lhota').find((e) => e.body.kind === 'move-out')!;
    expect(out.body).toMatchObject({ kind: 'move-out', holderEpoch: 3 });
  });
});
