import { describe, expect, it } from 'vitest';
import type { NewVillageEvent } from '../../village/core/inbox';
import type { CampaignMap, CampaignWorld } from '../campaign-types';
import { journeyFinished, stepJourney } from '../journey';
import type { JourneyChurch, JourneyState } from '../journey-types';
import { ladderMakeTicks } from '../ladders';
import { dist2 } from '../orders';
import { WAR } from '../rules-war';
import { hoursPerTick } from '../ticks';
import { world as clock } from './campaign-fixtures';
import {
  bodiesOf,
  DOOR,
  EAST,
  FAR,
  FOREST_MAP,
  forested,
  held,
  knezice,
  ofKind,
  river,
  run,
  TARGET_MAP,
  worldOf,
} from './church-fixtures';

// Žebřík na střechu kostela (groups.md – řádek 55; plán 2026-12-10-church-attack – Rozhodnutí plánu
// 3, Úloha 5): nemá-li skupina střelce, jeden hlouček dojde k nejbližšímu dosažitelnému okraji
// hustého lesa, za 4 mužohodiny vyrobí žebřík (`ladderMakeTicks` – jako žebřík na hradbu), donese ho
// ke zdi kostela a v taktu příchodu střecha chytne (šindel bez doby práce – Martin 9. 12. 2026). Bez
// lesa i bez střelce útok skončí.

/** Záznam výpravy o kostele 50 Kněžic. */
const jobOf = (s: JourneyState): JourneyChurch | undefined =>
  s.churches?.find((c) => c.villageId === 'knezice' && c.churchId === 50);

/** Takty výroby žebříku jedním mužem (4 mužohodiny) ve světě testů. */
const MAKE = ladderMakeTicks(hoursPerTick(clock));

interface Trace {
  state: JourneyState;
  events: NewVillageEvent[];
  /** První takt, na jehož konci je žebřík ve fázi `make` / `carry` (−1 – nebyl). */
  makeTick: number;
  carryTick: number;
  /** Takt, ve kterém přišla událost `church-fire` (−1 – nepřišla). */
  firedTick: number;
}

/** Po jednom taktu až `n` taktů, nebo do zapálení (`church-fire`); fáze žebříku po taktech. */
function trace(world: CampaignWorld, from: JourneyState, n: number): Trace {
  let state = from;
  const events: NewVillageEvent[] = [];
  let makeTick = -1;
  let carryTick = -1;
  let firedTick = -1;
  for (let i = 0; i < n && firedTick < 0 && !journeyFinished(state); i++) {
    const step = stepJourney(state, state.tick + 1, [], world);
    expect(step.waiting).toBeNull();
    state = step.state;
    events.push(...step.villageEvents);
    const phase = jobOf(state)?.ladder?.phase;
    if (phase === 'make' && makeTick < 0) makeTick = state.tick;
    if (phase === 'carry' && carryTick < 0) carryTick = state.tick;
    if (step.villageEvents.some((e) => e.body.kind === 'church-fire')) firedTick = state.tick;
  }
  return { state, events, makeTick, carryTick, firedTick };
}

/** Kněžice s řekou bez brodu mezi kostelem a východním břehem (`EAST`) a lesem na obou březích. */
const RIVER_FOREST_MAP: CampaignMap = {
  landscape: { ...forested(), rivers: [river()] },
  obstacles: null,
  villageIds: ['knezice'],
};

describe('žebřík z lesa – bez střelce (Rozhodnutí plánu 3)', () => {
  it('hlouček dojde k lesu, za 4 h vyrobí žebřík, donese ho ke kostelu – v taktu příchodu střecha chytne', () => {
    const world = worldOf(knezice(), FOREST_MAP);
    const from = held();
    const carrier = from.groups[0]!.id;
    const r = trace(world, from, 3000);
    // napřed plenění u dveří, pak žebřík
    expect(ofKind({ ...r, attacks: [] }, 'church-plunder')).toHaveLength(1);
    expect(r.makeTick).toBeGreaterThan(from.tick);
    // výroba trvá právě `ladderMakeTicks` taktů (první takt u lesa se počítá)
    expect(r.carryTick - r.makeTick + 1).toBe(MAKE);
    expect(r.firedTick).toBeGreaterThan(r.carryTick);
    const job = jobOf(r.state)!;
    expect(job.ladder).toEqual({
      groupId: carrier,
      phase: 'carry',
      forest: { x: expect.any(Number), z: expect.any(Number) },
    });
    // les je na západě (okraj hustého lesa ≈ 180 m od dveří)
    expect(job.ladder!.forest.x).toBeLessThan(-700);
    expect(job.arrows).toBeUndefined();
    expect(job.litDay).toBe(r.state.day);
    expect(bodiesOf({ ...r, attacks: [] }, 'church-fire')).toEqual([
      { kind: 'church-fire', journeyId: 'j1', churchId: 50, left: { waxKg: 0, wineL: 0 } },
    ]);
    // nosič stojí se žebříkem u zdi kostela (u dveří – `WAR.burn.reachM`)
    const g = r.state.groups.find((x) => x.id === carrier)!;
    expect(dist2(g.pos, DOOR)).toBeLessThanOrEqual(WAR.burn.reachM ** 2);
    expect(r.state.parties[0]!.attack).toBeUndefined();
  });

  it('během výroby hlouček stojí u lesa a ticksLeft ubývá po taktu', () => {
    const world = worldOf(knezice(), FOREST_MAP);
    const r = trace(world, held(), 3000);
    expect(r.makeTick).toBeGreaterThan(0);
    // znovu do prvního taktu výroby
    let state = held();
    while (state.tick < r.makeTick) state = stepJourney(state, state.tick + 1, [], world).state;
    const job = jobOf(state)!;
    expect(job.ladder).toMatchObject({ phase: 'make', ticksLeft: MAKE - 1 });
    const g = state.groups.find((x) => x.id === job.ladder!.groupId)!;
    expect(dist2(g.pos, job.ladder!.forest)).toBeLessThanOrEqual(WAR.burn.reachM ** 2);
    const next = stepJourney(state, state.tick + 1, [], world).state;
    expect(jobOf(next)!.ladder!.ticksLeft).toBe(MAKE - 2);
  });

  it('se střelcem šípy – žebřík se nedělá', () => {
    const r = run(worldOf(knezice(), FOREST_MAP), held({ line: [1] }), 600);
    expect(ofKind(r, 'church-fire')).toHaveLength(1);
    const job = jobOf(r.state)!;
    expect(job.arrows).toBe(true);
    expect(job.ladder).toBeUndefined();
  });

  it('bez lesa a bez střelce útok skončí – žádný žebřík', () => {
    const r = run(worldOf(knezice(), TARGET_MAP), held(), 600);
    expect(ofKind(r, 'church-plunder')).toHaveLength(1);
    expect(ofKind(r, 'church-fire')).toEqual([]);
    expect(jobOf(r.state)!.ladder).toBeUndefined();
    expect(r.state.parties[0]!.attack).toBeUndefined();
  });

  it('kostel za řekou bez brodu – žebřík ne (les je jen na tomto břehu), šípy ano', () => {
    const world = worldOf(knezice(), RIVER_FOREST_MAP);
    const none = run(world, held({ at: EAST }), 600);
    expect(ofKind(none, 'church-plunder')).toEqual([]);
    expect(ofKind(none, 'church-fire')).toEqual([]);
    expect(none.state.churches).toBeUndefined();
    expect(none.state.parties[0]!.attack).toBeUndefined();
    const bow = run(world, held({ at: EAST, line: [1] }), 600);
    expect(ofKind(bow, 'church-fire')).toHaveLength(1);
    expect(jobOf(bow.state)).toMatchObject({ arrows: true });
    expect(jobOf(bow.state)!.ladder).toBeUndefined();
  });
});

describe('kdo žebřík vyrábí a nese', () => {
  it('napadená skupina (engaged) nevyrábí ani nenese', () => {
    const world = worldOf(knezice(), FOREST_MAP);
    const r = trace(world, held(), 3000);
    let state = held();
    while (state.tick < r.makeTick) state = stepJourney(state, state.tick + 1, [], world).state;
    state.parties[0]!.engaged = { journeyId: 'j2', fightId: 1 };
    const left = jobOf(state)!.ladder!.ticksLeft;
    const after = stepJourney(state, state.tick + 1, [], world).state;
    expect(jobOf(after)!.ladder!.ticksLeft).toBe(left);
    // nosič se žebříkem u dveří – napadený nezapálí
    const at = held();
    at.churches = [
      {
        villageId: 'knezice',
        churchId: 50,
        plundered: true,
        left: { waxKg: 0, wineL: 0 },
        ladder: { groupId: at.groups[0]!.id, phase: 'carry', forest: { x: -726.25, z: 43.75 } },
      },
    ];
    const engaged = structuredClone(at);
    engaged.parties[0]!.engaged = { journeyId: 'j2', fightId: 1 };
    const e = run(world, engaged, 1);
    expect(ofKind(e, 'church-fire')).toEqual([]);
    expect(e.state.parties[0]!.attack).toBeDefined();
    // bez boje v tom taktu střecha chytne
    const free = run(world, at, 1);
    expect(bodiesOf(free, 'church-fire')).toEqual([
      { kind: 'church-fire', journeyId: 'j1', churchId: 50, left: { waxKg: 0, wineL: 0 } },
    ]);
  });

  it('nosič padne – žebřík nese další muž hloučku; bez schopného muže útok skončí', () => {
    const world = worldOf(knezice(), FOREST_MAP);
    const r = trace(world, held(), 3000);
    const carrying = (): JourneyState => {
      let state = held();
      while (state.tick < r.carryTick) state = stepJourney(state, state.tick + 1, [], world).state;
      return state;
    };
    // padnou muži 2–4 – žebřík donese vojvoda (muž 1) téhož hloučku
    const fallen = carrying();
    for (const m of fallen.members.slice(1)) m.status = 'fallen';
    const f = trace(world, fallen, 3000);
    expect(f.firedTick).toBe(r.firedTick);
    expect(jobOf(f.state)!.ladder!.groupId).toBe(fallen.groups[0]!.id);
    // i vojvoda raněný – nikdo schopný, střecha nechytne
    const none = carrying();
    for (const m of none.members.slice(1)) m.status = 'fallen';
    none.members[0]!.wounded = true;
    const n = trace(world, none, 600);
    expect(n.firedTick).toBe(-1);
    expect(n.state.parties[0]!.attack).toBeUndefined();
  });
});

describe('vcelku = po kouscích (Review Focus 3)', () => {
  it('plenění, cesta k lesu, výroba, nesení a zapálení: tytéž události a týž stav (1 / 7 / 40)', () => {
    const world = worldOf(knezice(), FOREST_MAP);
    const from = held({ at: FAR });
    const whole = run(world, structuredClone(from), 1500, 1500);
    expect(ofKind(whole, 'church-plunder')).toHaveLength(1);
    expect(ofKind(whole, 'church-fire')).toHaveLength(1);
    expect(jobOf(whole.state)!.ladder?.phase).toBe('carry');
    for (const chunk of [1, 7, 40]) {
      const r = run(world, structuredClone(from), 1500, chunk);
      expect(r.state).toEqual(whole.state);
      expect(r.events).toEqual(whole.events);
    }
  });
});
