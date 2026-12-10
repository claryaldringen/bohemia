import { describe, expect, it } from 'vitest';
import { FORTIFICATIONS } from '../../village/rules/rules-fortifications';
import type { NewVillageEvent } from '../../village/core/inbox';
import { battleTick, type BattleState } from '../battle';
import type { FightCommand } from '../campaign-types';
import { doorQueue } from '../church-door-fight';
import { journeyFinished, stepJourney } from '../journey';
import type { JourneyChurch, JourneyState, PartyPresence } from '../journey-types';
import { inFight } from '../orders';
import { WAR } from '../rules-war';
import { tickRandom } from '../ticks';
import { attacker, battle, defender, field, fighter } from './battle-fixtures';
import {
  DOOR,
  held,
  IN_CHURCH,
  knezice,
  ofKind,
  party,
  presence,
  run,
  withFacts,
} from './church-fixtures';

// Boj u dveří kostela (groups.md – řádek 56; plán 2026-12-10-church-attack – Rozhodnutí plánu 6,
// Úloha 9): po vyražení dveří se bojuje jako v boji skupin s lidmi v kostele, ale u dveří naráz jen
// `WAR.churchDoor.attackers` útočníků (1 – Otázka 3, do odpovědi doporučení) proti
// `FORTIFICATIONS.defense.gateMen` obráncům (2 – jako brána palisády); ostatní čekají (`waiting`) –
// nikdo na ně neútočí a oni nikoho. Padne-li, vzdá-li se či uteče muž u dveří, nastoupí další
// v pořadí (útočníci podle pořadí, obránci napřed muži rodu). Výhoda úzkého vchodu je jen fronta.

const ATTACKERS = WAR.churchDoor.attackers;
const DEFENDERS = FORTIFICATIONS.defense.gateMen;

/** Kdo stojí u dveří (na nohou a nečeká) – id bojovníků strany. */
const atDoor = (b: BattleState, side: 'attack' | 'defend'): string[] =>
  b.fighters.filter((f) => f.side === side && inFight(f) && !f.waiting).map((f) => f.id);

/** Útočníci `n` (ozbrojení vesničané) západně od dveří, obránci `ids` u dveří (`line` – muži rodu). */
function doorBattle(n: number, ids: number[], line: number[] = [], strength = 0.4): BattleState {
  return battle({
    attackers: Array.from({ length: n }, (_, i) =>
      attacker(i + 1, { x: -12 - 2 * Math.floor(i / 5), z: ((i % 5) - 2) * 2 }, { armed: true }),
    ),
    defenders: ids.map((id, k) =>
      defender(id, { x: 0, z: k - 1 }, { armed: true, strength, line: line.includes(id) }),
    ),
  });
}

/**
 * Boj s frontou u dveří do konce (nejvýš `ticks` taktů): před každým taktem `doorQueue`, po něm
 * kontrola – u dveří nejvýš `ATTACKERS` a `DEFENDERS`, čekající nikdo nezasáhl, nikdo na ně nemířil
 * a nepohnuli se (pokud dál stojí ve frontě).
 */
function fightAtDoor(b: BattleState, ticks: number): void {
  const f = field();
  for (let t = 1; t <= ticks && b.outcome === 'ongoing'; t++) {
    doorQueue(b);
    expect(atDoor(b, 'attack').length).toBeLessThanOrEqual(ATTACKERS);
    expect(atDoor(b, 'defend').length).toBeLessThanOrEqual(DEFENDERS);
    const waiting = b.fighters.filter((x) => x.waiting).map((x) => ({ ...x, pos: { ...x.pos } }));
    battleTick(b, f, tickRandom(7, t, 'battle'));
    for (const w of waiting) {
      const now = fighter(b, w.id);
      expect(now.health).toBe(w.health);
      expect(now.aim).toBeNull();
      expect(b.fighters.some((x) => x.aim === w.id)).toBe(false);
      if (now.state === 'fight') expect(now.pos).toEqual(w.pos);
    }
  }
}

describe('fronta u dveří (doorQueue)', () => {
  it('u dveří bojuje 1 útočník proti 2 obráncům, ostatní čekají a nikdo na ně neútočí', () => {
    const b = doorBattle(5, [1, 2, 3, 4], [3, 4]);
    doorQueue(b);
    expect(atDoor(b, 'attack')).toEqual(['a:1']);
    // napřed muži rodu (jako na věž), pak ostatní v pořadí
    expect(atDoor(b, 'defend')).toEqual(['d:3', 'd:4']);
    expect(
      b.fighters
        .filter((x) => x.waiting)
        .map((x) => x.id)
        .sort(),
    ).toEqual(['a:2', 'a:3', 'a:4', 'a:5', 'd:1', 'd:2']);
    fightAtDoor(b, 4000);
    expect(b.outcome).not.toBe('ongoing');
  });

  it('padlý, vzdaný či utíkající nahradí další v pořadí (obránci napřed muži rodu)', () => {
    const b = doorBattle(3, [1, 2, 3, 4], [3, 4]);
    doorQueue(b);
    fighter(b, 'a:1').state = 'down';
    const yielded = fighter(b, 'd:3');
    yielded.state = 'fled';
    yielded.surrendered = true;
    doorQueue(b);
    expect(atDoor(b, 'attack')).toEqual(['a:2']);
    // muž rodu d:4 a po něm první z ostatních (v pořadí bojovníků)
    expect(atDoor(b, 'defend')).toEqual(['d:1', 'd:4']);
    // kdo leží nebo odešel, nečeká
    expect(fighter(b, 'a:1').waiting).toBeUndefined();
    expect(fighter(b, 'd:3').waiting).toBeUndefined();
    fighter(b, 'd:4').state = 'flee';
    doorQueue(b);
    expect(atDoor(b, 'defend')).toEqual(['d:1', 'd:2']);
    expect(fighter(b, 'd:4').waiting).toBeUndefined();
    expect(fighter(b, 'a:3').waiting).toBe(true);
  });

  it('20 útočníků proti 4 obráncům – v žádném taktu víc než 1 a 2 u dveří', () => {
    const b = doorBattle(20, [1, 2, 3, 4], [1], 1);
    fightAtDoor(b, 20000);
    expect(b.outcome).not.toBe('ongoing');
  });
});

/** Záznam výpravy o kostele 50 Kněžic. */
const jobOf = (s: JourneyState): JourneyChurch | undefined =>
  s.churches?.find((c) => c.villageId === 'knezice' && c.churchId === 50);

/** Lidé Kněžic 1 (muž, kněz) a 2 (žena) zavření v kostele (výprava j2). */
const locked = (): PartyPresence[] => [presence('j2', [1, 2])];

/** Po jednom taktu do otevření boje u dveří (nejvýš `n` taktů). */
function untilFight(
  world: Parameters<typeof stepJourney>[3],
  from: JourneyState,
  n: number,
): { state: JourneyState; commands: FightCommand[] } {
  let state = from;
  const commands: FightCommand[] = [];
  for (let i = 0; i < n && (state.fights ?? []).length === 0; i++) {
    const step = stepJourney(state, state.tick + 1, [], world);
    expect(step.waiting).toBeNull();
    state = step.state;
    commands.push(...(step.journeyCommands ?? []));
  }
  return { state, commands };
}

const kinds = (commands: readonly FightCommand[], journeyId = 'j2'): string[] =>
  commands.filter((c) => c.journeyId === journeyId).map((c) => c.body.kind);

describe('boj u dveří ve výpravě (Rozhodnutí plánu 6)', () => {
  it('po vyražení se otevře boj s lidmi v kostele – obránci dostanou engaged', () => {
    const world = withFacts(knezice(), locked());
    const open = untilFight(world, held(), 4000);
    expect(jobOf(open.state)?.doorBroken).toBe(true);
    const [fight] = open.state.fights!;
    expect(fight!.door).toEqual({ ...IN_CHURCH, at: DOOR });
    expect(fight!.target).toEqual(party('j2'));
    expect(kinds(open.commands)).toEqual(['engaged']);
    // u dveří 1 útočník proti oběma obráncům, ostatní 3 čekají
    const b = fight!.battle;
    expect(atDoor(b, 'attack')).toHaveLength(1);
    expect(b.fighters.filter((x) => x.side === 'attack' && x.waiting)).toHaveLength(3);
    // útok na kostel trvá – boj ho nezmění
    expect(open.state.parties[0]!.attack?.kind).toBe('church');
  });

  it('obránci padnou či se vzdají → kořist a zapálení', () => {
    const world = withFacts(knezice(), locked());
    const r = run(world, held({ line: [1] }), 6000);
    const losses = r.commands.find((c) => c.body.kind === 'army-losses');
    expect(losses?.body).toMatchObject({ kind: 'army-losses', party: 0, turnHome: true });
    // žena se vzdá hned, jak ji ozbrojený dostihne – zajetí jako v boji skupin
    expect(losses?.body).toMatchObject({ captured: [2] });
    expect(ofKind(r, 'captives-taken').map((e) => e.body)).toEqual([
      expect.objectContaining({ taken: [expect.objectContaining({ personId: 2 })] }),
    ]);
    expect(ofKind(r, 'church-plunder')).toHaveLength(1);
    expect(ofKind(r, 'church-fire')).toHaveLength(1);
    const job = jobOf(r.state)!;
    expect(job).toMatchObject({ doorBroken: true, plundered: true, beaten: [party('j2')] });
    // co z obránců zůstalo v kostele (podle faktů), dostane kouř
    expect(kinds(r.commands)).toContain('smoke-out');
    expect(r.state.fights).toBeUndefined();
  });

  it('útočníci prohrají → domů, kostel se neplení ani nezapálí', () => {
    const world = withFacts(knezice(), locked());
    const weak = held();
    // pod 50 zdraví se ozbrojený vzdá, jakmile ho ozbrojený dostihne (groups.md, řádek 43)
    for (const m of weak.members) m.health = 40;
    const r = run(world, weak, 6000);
    const losses = r.commands.find((c) => c.body.kind === 'army-losses');
    expect(losses?.body).toMatchObject({ turnHome: false });
    expect(ofKind(r, 'church-plunder')).toEqual([]);
    expect(ofKind(r, 'church-fire')).toEqual([]);
    expect(journeyFinished(r.state) || r.state.parties.every((p) => p.phase !== 'out')).toBe(true);
    expect(r.state.parties.every((p) => p.attack === undefined)).toBe(true);
  });

  it('jiná skupina zapálí střechu během boje → fronta zmizí, zbytek vyjde a bojuje venku', () => {
    const facts = locked();
    const world = withFacts(knezice(), facts);
    const open = untilFight(world, held({ men: 6 }), 4000).state;
    expect(open.fights![0]!.door).toBeDefined();
    // vykouřili je – stojí venku u dveří
    facts.splice(0, facts.length, presence('j2', [1, 2], false));
    const next = run(world, open, 1).state;
    const [fight] = next.fights ?? [];
    expect(fight).toBeDefined();
    expect(fight!.door).toBeUndefined();
    expect(fight!.battle.fighters.some((x) => x.waiting)).toBe(false);
    const r = run(world, next, 4000);
    expect(r.state.fights).toBeUndefined();
    expect(ofKind(r, 'church-plunder')).toEqual([]);
  });

  it('boj skupin bez dveří beze změny – nikdo nečeká', () => {
    const world = withFacts(knezice(), [presence('j2', [1, 2], false)]);
    let state = held({ men: 6 }, null);
    state.parties[0]!.attack = party('j2');
    let opened = false;
    for (let i = 0; i < 4000 && !journeyFinished(state); i++) {
      state = stepJourney(state, state.tick + 1, [], world).state;
      for (const fight of state.fights ?? []) {
        opened = true;
        expect(fight.door).toBeUndefined();
        expect(fight.battle.fighters.some((x) => x.waiting)).toBe(false);
      }
      if (opened && state.fights === undefined) break;
    }
    expect(opened).toBe(true);
  });
});

describe('vcelku = po kouscích (Review Focus 3)', () => {
  it('boj u dveří po 1 / 7 / 40 taktech přes JSON dá týž stav a tytéž události', () => {
    const world = withFacts(knezice(), locked());
    const from = held({ line: [1] });
    const open = untilFight(world, structuredClone(from), 4000).state;
    const done = run(world, structuredClone(open), 6000);
    expect(done.firedTick).toBeGreaterThan(open.tick);
    for (const end of [open.tick + 5, open.tick + 60, done.firedTick + 3]) {
      const whole = stepJourney(structuredClone(from), end, [], world);
      for (const chunk of [1, 7, 40]) {
        let state: JourneyState = structuredClone(from);
        const events: NewVillageEvent[] = [];
        const commands: FightCommand[] = [];
        while (state.tick < end) {
          const step = stepJourney(state, Math.min(end, state.tick + chunk), [], world);
          events.push(...step.villageEvents);
          commands.push(...(step.journeyCommands ?? []));
          state = JSON.parse(JSON.stringify(step.state)) as JourneyState;
        }
        expect(state).toEqual(JSON.parse(JSON.stringify(whole.state)));
        expect(events).toEqual(whole.villageEvents);
        expect(commands).toEqual(whole.journeyCommands ?? []);
      }
    }
  });
});
