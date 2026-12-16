import { describe, expect, it } from 'vitest';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import { sameCell } from '../../village/people/world-grid';
import type { Person, VillageMail, VillageState } from '../../village/types';
import type { CampaignWorld } from '../war-types';
import { newJourney, stepJourney } from '../journey';
import { messengerTick, newMessengerJourney, pickMessenger } from '../journey-messenger';
import type { TickOut } from '../tick-context';
import type {
  JourneyCommand,
  JourneyIntent,
  JourneyRecruit,
  JourneyState,
  JourneyStep,
} from '../journey-types';
import { MarchGridMemo } from '../march-grid';
import { msOfTick } from '../ticks';
import { TRAVEL } from '../../world/rules-travel';
import type { TidingFact } from '../../world/tidings';
import { LAUNCH, MEADOW, SUMMER, world as clock } from './war-fixtures';

// Posel je skutečný člověk na mapě (groups.md, bod 27; Martin 6. 12. 2026: „Posel je vždy skutečný
// člověk se zprávou“, „A musí být vidět ve scéně“): skupina o jednom člověku výpravy vsi běží
// (`TRAVEL.messengerSpeedup`) po mapách k cílové vsi, zprávu doručí, až dojde, pak jde domů.
// Napadený posel zprávu nedonese.

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 5, z: 5 } };
const BROD = { villageId: 'brod', name: 'Brod', cell: { x: 1, y: 0 }, pos: { x: -800, z: 5 } };

const MAIL: VillageMail = {
  villageId: 'brod',
  day: 0,
  ref: 'order:lhota:brod:tools:1',
  body: {
    kind: 'order-ready',
    ready: { villageId: 'lhota', name: 'Lhota', good: 'tools', amount: 5 },
  },
};

const man = (id: number, age = 25): Person => kin({ id, age, sex: 'male' }, SUMMER);

function villages(): Record<string, VillageState> {
  return { lhota: village([man(1, 40), man(2), man(3)]), brod: village([man(11)]) };
}

function worldOf(vs: Record<string, VillageState> = villages()): CampaignWorld {
  return {
    clock,
    landscapeOf: () => MEADOW,
    villageAt: (id) => vs[id] ?? null,
    villageGone: (id) => !(id in vs),
    grids: new MarchGridMemo(),
    partiesOn: () => [],
  };
}

function recruit(personId: number): JourneyRecruit {
  return { ref: { villageId: 'lhota', personId }, lord: false, strength: 0.4, fight: 0 };
}

/** Výprava `j1` jen s poslem 2 – vyrazí v taktu `LAUNCH`. */
function messenger(): JourneyState {
  return newMessengerJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'p1',
      houseId: 'h1',
      home: HOME,
      startMs: msOfTick(LAUNCH, clock),
    },
    { recruit: recruit(2), to: BROD, mail: MAIL },
    clock,
  );
}

function command(tick: number, seq: number, body: JourneyCommand): JourneyIntent {
  return { tick, seq, byPlayer: 'p1', body };
}

/** Takt, kdy zpráva došla (událost do schránky Brodu s `ref` zprávy), nebo null. */
function deliveredIn(step: JourneyStep): number | null {
  const e = step.villageEvents.find((v) => v.ref === MAIL.ref);
  return e === undefined ? null : e.day;
}

/** Po taktech `step` – takt, ve kterém zpráva došla (nebo null do `until`). */
function walk(
  start: JourneyState,
  until: number,
  intents: JourneyIntent[] = [],
  step = 50,
  world?: CampaignWorld,
): { state: JourneyState; deliveredTick: number | null; events: JourneyStep['villageEvents'] } {
  let state = start;
  let deliveredTick: number | null = null;
  const events: JourneyStep['villageEvents'] = [];
  for (let t = state.tick + step; t <= until; t += step) {
    const r = stepJourney(
      state,
      t,
      intents.filter((i) => i.tick > state.tick && i.tick <= t),
      world ?? worldOf(),
    );
    events.push(...r.villageEvents);
    if (deliveredTick === null && deliveredIn(r) !== null) deliveredTick = t;
    state = JSON.parse(JSON.stringify(r.state)) as JourneyState;
  }
  return { state, deliveredTick, events };
}

describe('posel – skutečný člověk na mapě', () => {
  it('vyrazí jako skupina o jednom člověku a běží k cílové vsi', () => {
    const start = messenger();
    expect(start.members.map((m) => m.ref.personId)).toEqual([2]);
    expect(start.parties).toHaveLength(1);
    expect(start.parties[0]!.messenger).toMatchObject({ to: BROD, mail: MAIL });
    expect(start.groups[0]!.goal).toMatchObject({ cell: BROD.cell });
    // cestou zprávu nedoručí – jde po mapě
    const midway = stepJourney(start, LAUNCH + 200, [], worldOf());
    expect(deliveredIn(midway)).toBeNull();
    expect(midway.state.groups[0]!.cell).toEqual(HOME.cell);
    expect(midway.state.groups[0]!.pos.x).toBeGreaterThan(HOME.pos.x + 100);
  });

  it('zpráva dorazí, až posel dojde do cílové vsi; pak jde domů a výprava skončí', () => {
    const r = walk(messenger(), LAUNCH + 3000);
    expect(r.deliveredTick).not.toBeNull();
    const mail = r.events.filter((e) => e.ref === MAIL.ref);
    expect(mail).toHaveLength(1);
    expect(mail[0]).toMatchObject({ villageId: 'brod', body: MAIL.body });
    // doručil na mapě cílové vsi
    const at = stepJourney(messenger(), r.deliveredTick!, [], worldOf());
    expect(sameCell(at.state.groups[0]!.cell, BROD.cell)).toBe(true);
    expect(at.state.parties[0]!.messenger).toBeUndefined();
    expect(at.state.parties[0]!.phase).toBe('returning');
    // domů a konec – `away-ends` domovské vsi
    expect(r.state.phase).toBe('done');
    expect(r.events.some((e) => e.villageId === 'lhota' && e.body.kind === 'away-ends')).toBe(true);
  });

  it('běží – dvakrát rychleji než skupina výpravy (TRAVEL.messengerSpeedup)', () => {
    const walker = newJourney(
      {
        id: 'j2',
        seed: 42,
        playerId: 'p1',
        houseId: 'h1',
        home: HOME,
        startMs: msOfTick(LAUNCH, clock),
        recruits: [recruit(2)],
        order: { kind: 'go', cell: BROD.cell, pos: BROD.pos },
      },
      clock,
    );
    const ran = stepJourney(messenger(), LAUNCH + 200, [], worldOf()).state.groups[0]!.pos.x;
    const walked = stepJourney(walker, LAUNCH + 200, [], worldOf()).state.groups[0]!.pos.x;
    expect((ran - HOME.pos.x) / (walked - HOME.pos.x)).toBeCloseTo(TRAVEL.messengerSpeedup, 1);
  });

  it('rozkaz hráče posla neodkloní – zprávu nese dál', () => {
    const stop = command(LAUNCH + 100, 1, {
      kind: 'order',
      order: { kind: 'home' },
      people: [2],
    });
    const r = walk(messenger(), LAUNCH + 3000, [stop]);
    expect(r.deliveredTick).not.toBeNull();
  });

  it('napadený posel zprávu nedonese a po boji jde domů', () => {
    const by = { journeyId: 'j9', fightId: 1 };
    const caught = [
      command(LAUNCH + 100, 1, { kind: 'engaged', party: 0, by }),
      command(LAUNCH + 150, 1, { kind: 'released', party: 0, by, at: null }),
    ];
    const r = walk(messenger(), LAUNCH + 3000, caught);
    expect(r.deliveredTick).toBeNull();
    expect(r.events.some((e) => e.ref === MAIL.ref)).toBe(false);
    expect(r.state.phase).toBe('done');
  });

  it('chycený posel se svoláním – svolání nedorazí, pán se to dozví jednou (Úloha B9)', () => {
    const summons: VillageMail = {
      villageId: 'brod',
      day: 0,
      ref: 'summons:v1:0',
      body: { kind: 'summons', vassalageId: 'v1', key: 'summons:v1:0' },
    };
    const start = newMessengerJourney(
      {
        id: 'j1',
        seed: 42,
        playerId: 'p1',
        houseId: 'h1',
        home: HOME,
        startMs: msOfTick(LAUNCH, clock),
      },
      { recruit: recruit(2), to: BROD, mail: summons },
      clock,
    );
    const by = { journeyId: 'j9', fightId: 1 };
    const caught = [
      command(LAUNCH + 100, 1, { kind: 'engaged', party: 0, by }),
      command(LAUNCH + 150, 1, { kind: 'released', party: 0, by, at: null }),
    ];
    const r = walk(start, LAUNCH + 3000, caught);
    expect(r.events.filter((e) => e.ref === summons.ref)).toEqual([]);
    const lost = r.events.filter((e) => e.ref === `${summons.ref}:caught`);
    expect(lost).toHaveLength(1);
    expect(lost[0]!.body).toEqual({ ...summons.body, caught: true });
  });

  it('posel se svoláním se vrátí nedoručený bez boje (hlídka, bez cesty) – pán se to dozví jednou', () => {
    // r2-war-rest – nález 3: tichý návrat nechal svolání „na cestě“ do konce války
    for (const kind of ['summons', 'help'] as const) {
      const mail: VillageMail = {
        villageId: 'brod',
        day: 0,
        ref: `${kind}:v1:0`,
        body: { kind, vassalageId: 'v1', key: `${kind}:v1:0` },
      };
      const s = newMessengerJourney(
        {
          id: 'j1',
          seed: 42,
          playerId: 'p1',
          houseId: 'h1',
          home: HOME,
          startMs: msOfTick(LAUNCH, clock),
        },
        { recruit: recruit(2), to: BROD, mail },
        clock,
      );
      const party = s.parties[0]!;
      party.phase = 'returning';
      const out: TickOut = { events: [], notices: [] };
      messengerTick(s, out);
      messengerTick(s, out);
      expect(party.messenger).toBeUndefined();
      expect(out.events.map((e) => [e.ref, e.body])).toEqual([
        [`${mail.ref}:caught`, { ...mail.body, caught: true }],
      ]);
    }
  });

  it('skupina posla zanikla (posel padl, dezertoval) – svolání nezůstane „na cestě“, pán se to dozví jednou', () => {
    const summons: VillageMail = {
      villageId: 'brod',
      day: 0,
      ref: 'summons:v1:0',
      body: { kind: 'summons', vassalageId: 'v1', key: 'summons:v1:0' },
    };
    const start = newMessengerJourney(
      {
        id: 'j1',
        seed: 42,
        playerId: 'p1',
        houseId: 'h1',
        home: HOME,
        startMs: msOfTick(LAUNCH, clock),
      },
      { recruit: recruit(2), to: BROD, mail: summons },
      clock,
    );
    // posel 2 cestou zemřel – ve stavu vsi už není, jeho hlouček zmizí i se skupinou
    const vs = villages();
    vs.lhota!.people = vs.lhota!.people.filter((p) => p.id !== 2);
    const r = walk(start, LAUNCH + 3000, [], 50, worldOf(vs));
    expect(r.state.parties).toEqual([]);
    expect(r.events.filter((e) => e.ref === summons.ref)).toEqual([]);
    const lost = r.events.filter((e) => e.ref === `${summons.ref}:caught`);
    expect(lost).toHaveLength(1);
    expect(lost[0]!.body).toEqual({ ...summons.body, caught: true });
  });

  it('příkaz `messenger` přidá posla do běžící výpravy vsi jako novou skupinu', () => {
    const start = messenger();
    const second: JourneyCommand = {
      kind: 'messenger',
      recruit: recruit(3),
      to: BROD,
      mail: { ...MAIL, ref: 'druhá' },
    };
    const r = stepJourney(start, LAUNCH + 20, [command(LAUNCH + 10, 1, second)], worldOf());
    expect(r.state.parties).toHaveLength(2);
    const party = r.state.parties[1]!;
    expect(party.messenger?.mail.ref).toBe('druhá');
    const group = r.state.groups.find((g) => g.party === party.id)!;
    expect(r.state.members.find((m) => m.group === group.id)!.ref.personId).toBe(3);
    expect(group.goal).toMatchObject({ cell: BROD.cell });
  });

  it('výprava skončí dřív než záměr posla – posel je hned doma, zprávu donese pošta', () => {
    // výprava bez lidí skončí v prvním taktu; posel 3 do ní měl přijít až potom
    const start = newJourney(
      {
        id: 'j1',
        seed: 42,
        playerId: 'p1',
        houseId: 'h1',
        home: HOME,
        recruits: [],
        startMs: msOfTick(LAUNCH, clock),
      },
      clock,
    );
    const late: JourneyCommand = {
      kind: 'messenger',
      recruit: recruit(3),
      to: BROD,
      mail: { ...MAIL, ref: 'pozdě' },
      postDay: 900,
    };
    // záměr za koncem kroku – krok dostává i budoucí záměry (`intentsAfter`)
    const end = stepJourney(start, LAUNCH + 5000, [], worldOf()).state.tick;
    const r = stepJourney(start, end, [command(end + 40, 1, late)], worldOf());
    expect(r.state.phase).toBe('done');
    const day = r.state.day + 1;
    expect(r.villageEvents).toContainEqual(
      expect.objectContaining({
        villageId: 'lhota',
        day,
        body: { kind: 'away-ends', refId: 'j1', untilDay: day, personIds: [3] },
      }),
    );
    // zpráva jde poštou v den, kdy by ji pošta donesla (`postDay`)
    expect(r.villageEvents).toContainEqual({ ...MAIL, ref: 'pozdě', day: 900 });
    // cizí záměr posla výprava nepřijme – nic
    const foreign = { ...command(end + 40, 2, late), byPlayer: 'p2' };
    const other = stepJourney(start, end, [foreign], worldOf());
    expect(other.villageEvents.some((e) => e.ref === 'pozdě')).toBe(false);
  });

  it('posel donese i zprávy vsi – událost `tidings` se zprávou (news.md – Pravidla 2)', () => {
    const vine: TidingFact = { kind: 'discovery', discovery: 'vineyard' };
    const start = newMessengerJourney(
      {
        id: 'j1',
        seed: 42,
        playerId: 'p1',
        houseId: 'h1',
        home: HOME,
        startMs: msOfTick(LAUNCH, clock),
      },
      { recruit: recruit(2), to: BROD, mail: MAIL, tidings: [vine] },
      clock,
    );
    const r = walk(start, LAUNCH + 3000);
    const mail = r.events.find((e) => e.ref === MAIL.ref)!;
    expect(r.events.filter((e) => e.ref === `${MAIL.ref}:tidings`)).toEqual([
      {
        villageId: 'brod',
        day: mail.day,
        ref: `${MAIL.ref}:tidings`,
        body: { kind: 'tidings', tidings: [vine], source: 'messenger' },
      },
    ]);
    // výprava skončí dřív, než posel vyjde – zprávy jdou poštou se zprávou
    const empty = newJourney(
      {
        id: 'j2',
        seed: 42,
        playerId: 'p1',
        houseId: 'h1',
        home: HOME,
        recruits: [],
        startMs: msOfTick(LAUNCH, clock),
      },
      clock,
    );
    const end = stepJourney(empty, LAUNCH + 5000, [], worldOf()).state.tick;
    const late: JourneyCommand = {
      kind: 'messenger',
      recruit: recruit(3),
      to: BROD,
      mail: { ...MAIL, ref: 'pozdě' },
      tidings: [vine],
      postDay: 900,
    };
    const stranded = stepJourney(empty, end, [command(end + 40, 1, late)], worldOf());
    expect(stranded.villageEvents).toContainEqual({
      villageId: 'brod',
      day: 900,
      ref: 'pozdě:tidings',
      body: { kind: 'tidings', tidings: [vine], source: 'messenger' },
    });
  });

  it('vcelku = po kouscích', () => {
    const whole = stepJourney(messenger(), LAUNCH + 3000, [], worldOf());
    const parts = walk(messenger(), LAUNCH + 3000, [], 37);
    // poslední kousek může skončit dřív než vcelku – dopočte se
    const rest = stepJourney(parts.state, LAUNCH + 3000, [], worldOf());
    expect(rest.state).toEqual(whole.state);
    expect([...parts.events, ...rest.villageEvents]).toEqual(whole.villageEvents);
  });
});

describe('kdo jde za posla (pickMessenger)', () => {
  const lineMan = (id: number, age: number): Person => ({ ...man(id, age), line: true });
  const lord = (people: Person[]): VillageState => ({
    ...village(people),
    dynasty: { lordId: 1, lords: [] },
  });

  it('nejmladší vesničan 16–44 pěšky, jinak muž rodu, vojvoda nikdy', () => {
    const state = lord([lineMan(1, 30), lineMan(5, 20), man(6, 40), man(7, 18), man(8, 50)]);
    expect(pickMessenger(state, SUMMER, 'lhota')?.ref.personId).toBe(7);
    const knights = lord([lineMan(1, 30), lineMan(5, 20), man(8, 50)]);
    expect(pickMessenger(knights, SUMMER, 'lhota')?.ref.personId).toBe(5);
  });

  it('bez mužů běží kdokoli od 12 let; jen vojvoda doma – nikdo', () => {
    const girl: Person = kin({ id: 9, age: 13, sex: 'female' }, SUMMER);
    const small: Person = kin({ id: 10, age: 6, sex: 'female' }, SUMMER);
    expect(pickMessenger(lord([lineMan(1, 30), girl, small]), SUMMER, 'lhota')?.ref.personId).toBe(
      9,
    );
    expect(pickMessenger(lord([lineMan(1, 30), small]), SUMMER, 'lhota')).toBeNull();
  });
});
