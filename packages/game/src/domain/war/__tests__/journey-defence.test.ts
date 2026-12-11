import { describe, expect, it } from 'vitest';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import { sameCell } from '../../village/people/world-grid';
import type { Person, VillageState } from '../../village/types';
import type { AdoptBody, CampaignWorld, FightCommand } from '../campaign-types';
import { returnDayAfter } from '../flight';
import { journeyFinished, newJourney, stepJourney } from '../journey';
import type {
  JourneyCommand,
  JourneyIntent,
  JourneyParty,
  JourneyRecruit,
  JourneyState,
  JourneyStep,
  PartyPresence,
  PartyTarget,
} from '../journey-types';
import { MarchGridMemo, type Pos } from '../march-grid';
import { OPEN_DIRECTION } from '../patrol-types';
import { dayOfTick, msOfTick } from '../ticks';
import { LAUNCH, MEADOW, SUMMER, world as clock } from './campaign-fixtures';

// Obránci mostu jako skupina hráče vsi (plán 2026-12-10-bridge-defence – Úloha 4; groups.md, řádky
// 36–38 a 53): správce předá ozbrojené muže vsi výpravě hráče vsi jako skupinu s Útokem na sekáče.
// Ves se o nich dozví (`defence-joined`), skupina bojuje jako při ruční obraně a den po odchodu
// nepřítele z mapy jde domů; rozkaz hráče ji převezme.

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 5, z: 5 } };
/** Sekáči v dohledu (80 m) a daleko (300 m – mimo dohled 150 m). */
const NEAR: Pos = { x: 85, z: 5 };
const FAR: Pos = { x: 305, z: 5 };

/** Sekáči mostu – skupina 7 výpravy `j2` rodu h2 z Brodu. */
const CUTTERS: PartyTarget = {
  kind: 'party',
  journeyId: 'j2',
  partyId: 7,
  playerId: 'p-j2',
  houseId: 'h2',
  villageId: 'brod',
};
const KEY = 'bridge-defence:j2:lhota:5';

const man = (id: number, age = 30): Person => kin({ id, age, sex: 'male' }, SUMMER);

function villages(): Record<string, VillageState> {
  return {
    lhota: village([man(1, 40), man(2), man(3), man(4)]),
    brod: village([man(11), man(12)]),
  };
}

function presence(
  journeyId: string,
  partyId: number,
  houseId: string,
  pos: Pos,
  members: number[],
): PartyPresence {
  return {
    journeyId,
    partyId,
    playerId: `p-${journeyId}`,
    houseId,
    villageId: 'brod',
    fight: null,
    groups: [{ cell: { ...HOME.cell }, pos, members }],
  };
}

/** Svět s fakty `presences` – pole se smí měnit mezi kroky (sekáči odejdou z mapy). */
function worldOf(presences: PartyPresence[]): CampaignWorld {
  const vs = villages();
  return {
    clock,
    landscapeOf: () => MEADOW,
    villageAt: (id) => vs[id] ?? null,
    villageGone: (id) => !(id in vs),
    grids: new MarchGridMemo(),
    partiesOn: (cell) => presences.filter((p) => p.groups.some((g) => sameCell(g.cell, cell))),
  };
}

function recruit(personId: number): JourneyRecruit {
  return { ref: { villageId: 'lhota', personId }, lord: false, strength: 1, fight: 50 };
}

/** Předání obránců 2–4 u dvorce Lhoty s Útokem na sekáče. */
function defence(): AdoptBody {
  return {
    kind: 'adopt',
    adoptId: KEY,
    cell: { ...HOME.cell },
    pos: { ...HOME.pos },
    people: [2, 3, 4].map((id) => ({ recruit: recruit(id), home: HOME, defence: KEY })),
    then: {
      kind: 'attack',
      target: CUTTERS,
      defends: { villageId: 'lhota', bridgeId: 5, threat: 'h2' },
    },
  };
}

/** Nová výprava hráče p1 z předání (hráč výpravu neměl – `deliverAdoptions`). */
function defenders(): JourneyState {
  return newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'p1',
      houseId: 'h1',
      home: HOME,
      recruits: [],
      startMs: msOfTick(LAUNCH, clock),
      adopt: defence(),
    },
    clock,
  );
}

/** Výprava hráče p1 – vojvoda 1 stojí doma; obránci přijdou záměrem `adopt`. */
function lordAtHome(): JourneyState {
  return newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'p1',
      houseId: 'h1',
      home: HOME,
      recruits: [{ ...recruit(1), lord: true }],
      startMs: msOfTick(LAUNCH, clock),
    },
    clock,
  );
}

function command(tick: number, seq: number, body: JourneyCommand | AdoptBody): JourneyIntent {
  return { tick, seq, byPlayer: 'p1', body };
}

const partyOf = (s: JourneyState, personId: number): JourneyParty | undefined => {
  const m = s.members.find((x) => x.ref.personId === personId);
  const g = s.groups.find((x) => x.id === m?.group);
  return s.parties.find((p) => p.id === g?.party);
};

/** První takt dne `day`. */
const firstTickOf = (day: number): number => {
  let t = LAUNCH;
  while (dayOfTick(t, clock) < day) t++;
  return t;
};

describe('obránci mostu jako skupina hráče vsi (bridgeDefenceStep)', () => {
  it('ves dostane defence-joined s lidmi vsi, značka zmizí; další takt nic', () => {
    const w = worldOf([presence('j2', 7, 'h2', FAR, [11, 12])]);
    const start = defenders();
    const r = stepJourney(start, start.tick + 1, [], w);
    const joined = r.villageEvents.filter((e) => e.body.kind === 'defence-joined');
    expect(joined).toEqual([
      {
        villageId: 'lhota',
        day: start.day,
        ref: expect.any(String) as string,
        body: { kind: 'defence-joined', journeyId: 'j1', personIds: [2, 3, 4] },
      },
    ]);
    expect(r.state.members.every((m) => m.defence === undefined)).toBe(true);
    const next = stepJourney(r.state, r.state.tick + 5, [], w);
    expect(next.villageEvents.filter((e) => e.body.kind === 'defence-joined')).toEqual([]);
  });

  it('útok otevře boj se sekáči – sekáči dostanou engaged', () => {
    const w = worldOf([presence('j2', 7, 'h2', NEAR, [11, 12])]);
    const start = defenders();
    const r = stepJourney(start, start.tick + 2, [], w);
    expect(r.state.fights).toHaveLength(1);
    expect(r.state.fights![0]!.target).toMatchObject({ journeyId: 'j2', partyId: 7 });
    expect(r.state.fights![0]!.parties).toEqual([partyOf(r.state, 2)!.id]);
    const engaged = (r.journeyCommands ?? []).filter((c) => c.body.kind === 'engaged');
    expect(engaged.map((c) => c.journeyId)).toEqual(['j2']);
    expect(r.attacks).toEqual([
      { defenderHouseId: 'h2', defenderVillageId: expect.any(String), day: start.day },
    ]);
  });

  it('sekáči odešli z mapy – útok skončí, skupina stojí a den po odchodu jde domů', () => {
    const presences = [presence('j2', 7, 'h2', FAR, [11, 12])];
    const w = worldOf(presences);
    const start = defenders();
    // obránci jdou k sekáčům daleko – den, kdy na mapě byli naposled
    let s = stepJourney(start, start.tick + 4, [], w).state;
    expect(partyOf(s, 2)).toMatchObject({ attack: CUTTERS, defends: { threatDay: SUMMER } });
    presences.length = 0;
    s = stepJourney(s, s.tick + 1, [], w).state;
    const stood = partyOf(s, 2)!;
    expect(stood.attack).toBeUndefined();
    expect(stood.phase).toBe('out');
    expect(stood.arrivedTick).toBe(s.tick);
    // den nepřítele se už neposouvá; domů až první takt dne návratu
    const back = firstTickOf(returnDayAfter(SUMMER));
    s = stepJourney(s, back - 1, [], w).state;
    expect(partyOf(s, 2)).toMatchObject({ phase: 'out', defends: { threatDay: SUMMER } });
    s = stepJourney(s, back, [], w).state;
    expect(partyOf(s, 2)?.phase).toBe('returning');
    expect(partyOf(s, 2)?.defends).toBeUndefined();
  });

  it('dokud na mapě stojí nepřítel rodu h2, den nepřítele se posouvá a domů nejdou', () => {
    // sekáči odešli, jiná skupina rodu h2 stojí dál na mapě
    const presences = [
      presence('j2', 7, 'h2', FAR, [11, 12]),
      presence('j3', 1, 'h2', { x: 300, z: 300 }, [12]),
    ];
    const w = worldOf(presences);
    let s = stepJourney(defenders(), LAUNCH + 4, [], w).state;
    presences.shift();
    const back = firstTickOf(returnDayAfter(SUMMER));
    s = stepJourney(s, back + 10, [], w).state;
    expect(partyOf(s, 2)).toMatchObject({
      phase: 'out',
      defends: { threatDay: returnDayAfter(SUMMER) },
    });
  });

  it('rozkaz hráče převezme – Jdi, Útok i Stráž smažou obranu, domů sama nejde', () => {
    const go: JourneyCommand = { kind: 'order', order: { kind: 'go', pos: { x: 50, z: 50 } } };
    const strike: JourneyCommand = { kind: 'attack', target: CUTTERS };
    const guard: JourneyCommand = {
      kind: 'patrol',
      settings: { inward: { blocked: true, feeCoins: 0, ownPass: true }, outward: OPEN_DIRECTION },
    };
    for (const order of [go, strike, guard]) {
      const presences = [presence('j2', 7, 'h2', FAR, [11, 12])];
      const w = worldOf(presences);
      const start = defenders();
      let s = stepJourney(start, start.tick + 3, [command(start.tick + 2, 1, order)], w).state;
      expect(partyOf(s, 2)?.defends).toBeUndefined();
      presences.length = 0;
      s = stepJourney(s, firstTickOf(returnDayAfter(SUMMER)) + 5, [], w).state;
      expect(partyOf(s, 2)?.phase).toBe('out');
    }
  });

  it('předání záměrem do běžící výpravy – vojvoda zůstane ve své skupině', () => {
    const w = worldOf([presence('j2', 7, 'h2', FAR, [11, 12])]);
    const start = lordAtHome();
    const r = stepJourney(start, start.tick + 3, [command(start.tick + 2, 1, defence())], w);
    expect(partyOf(r.state, 1)?.defends).toBeUndefined();
    expect(partyOf(r.state, 2)).toMatchObject({ attack: CUTTERS, defends: { villageId: 'lhota' } });
    expect(r.villageEvents.filter((e) => e.body.kind === 'defence-joined')).toHaveLength(1);
  });

  it('vcelku = po 1 / 7 / 40 taktech přes JSON (předání, boj či odchod, návrat)', () => {
    const to = firstTickOf(returnDayAfter(SUMMER)) + 60;
    const intents = [command(LAUNCH + 3, 1, defence())];
    for (const presences of [[], [presence('j2', 7, 'h2', FAR, [11, 12])]]) {
      const w = worldOf(presences);
      const whole = stepJourney(lordAtHome(), to, intents, w);
      expect(whole.villageEvents.some((e) => e.body.kind === 'defence-joined')).toBe(true);
      // bez sekáčů útok skončí a druhý den jdou domů; se sekáči boj (`engaged` … `released`)
      const kinds = whole.villageEvents.map((e) => e.body.kind);
      if (presences.length === 0) expect(kinds).toContain('away-ends');
      else expect(whole.journeyCommands?.[0]?.body.kind).toBe('engaged');
      for (const chunk of [1, 7, 40]) {
        let current = lordAtHome();
        const events: JourneyStep['villageEvents'] = [];
        const commands: FightCommand[] = [];
        while (current.tick < to && !journeyFinished(current)) {
          const step = stepJourney(current, Math.min(to, current.tick + chunk), intents, w);
          events.push(...step.villageEvents);
          commands.push(...(step.journeyCommands ?? []));
          current = JSON.parse(JSON.stringify(step.state)) as JourneyState;
        }
        expect(current).toEqual(whole.state);
        expect(events).toEqual(whole.villageEvents);
        expect(commands).toEqual(whole.journeyCommands ?? []);
      }
    }
  });
});
