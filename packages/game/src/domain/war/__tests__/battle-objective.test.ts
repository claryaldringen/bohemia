import { describe, expect, it } from 'vitest';
import { OFFICIAL_WORLD } from '../../calendar';
import { village } from '../../village/__tests__/kin-fixtures';
import type { Fortification } from '../../village/fortification/types';
import {
  battleForts,
  battleTick,
  battleWalls,
  type BattleField,
  type BattleState,
} from '../battle';
import { objectiveDone, objectiveSpots, type BattleObjective } from '../battle-objective';
import { FORTIFICATIONS } from '../../village/rules/rules-fortifications';
import type { GroupAssault } from '../campaign-types';
import { marchGrid, type Pos } from '../march-grid';
import { WAR } from '../rules-war';
import { hoursPerTick, tickRandom } from '../ticks';
import {
  DAY,
  attacker,
  battle,
  defender,
  forestSouth,
  fortOf,
  land,
  palisade,
  run,
} from './battle-fixtures';

// Boj s cílem hloučku (plán 2026-12-10-wooden-fire – Úloha 3; groups.md – Útok na dřevěné stavby,
// Rozhodnutí plánu 2–8): hlouček s cílem úseku či brány prolamuje jen jeho díly, střelci stojí
// v dostřelu, u ohrady jde nestřelec průchodem a zapálí. Bez cíle se boj nemění.

/** Bojiště na louce s opevněním `forts`; dříví vsi `fuel`. */
function fieldOf(
  forts: Fortification[],
  o: { forest?: (tx: number, ty: number) => boolean; fuel?: Pos[] } = {},
): BattleField {
  const landscape = land(o.forest);
  const v = village([], [], { fortifications: forts, lastDay: DAY });
  return {
    grid: marchGrid(landscape, null, v, { day: DAY }),
    geo: landscape,
    forts: battleForts(landscape, forts),
    day: DAY,
    hoursPerTick: hoursPerTick(OFFICIAL_WORLD),
    ...(o.fuel ? { fuel: o.fuel } : {}),
  };
}

/** Díl palisády, jehož střed je nejblíž bodu `p`. */
function segmentNear(f: BattleField, p: Pos): number {
  let best = -1;
  let bestD = Infinity;
  for (const s of f.forts[0]!.shapes) {
    const l = s.line;
    const mx = l.x + (l.dx * l.length) / 2;
    const mz = l.z + (l.dz * l.length) / 2;
    const d = (mx - p.x) ** 2 + (mz - p.z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = s.index;
    }
  }
  return best;
}

const SOUTH: Pos = { x: 0, z: -30 };
const WEST: Pos = { x: -30, z: 0 };
const NORTH: Pos = { x: 0, z: 30 };
const EAST: Pos = { x: 30, z: 0 };

/** Útočníci z jihu, jeden obránce doma uprostřed; skupina 0 má cíl `objective`. */
function start(
  f: BattleField,
  objective: BattleObjective | undefined,
  o: { men?: number; assault?: GroupAssault; defenders?: boolean } = {},
): BattleState {
  const b = battle({
    attackers: Array.from({ length: o.men ?? 4 }, (_, i) => attacker(i, { x: 0, z: -100 })),
    defenders:
      o.defenders === false
        ? []
        : [defender(1, { x: 0, z: 0 }, { atHouseOnly: true, strength: 0.1 })],
    field: f,
  });
  const g = b.groups[0]!;
  if (objective) g.objective = objective;
  if (o.assault) g.assault = o.assault;
  return b;
}

const wallOf = (segments: number[]): BattleObjective => ({
  kind: 'wall',
  fortificationId: 1,
  segments,
});

describe('cíl úseku – jen díly úseku', () => {
  it('hlouček prolamuje jen díl úseku – i když je brána otevřená; žebřík ani přelezení nikdy', () => {
    const f = fieldOf([palisade(true)], { forest: forestSouth });
    const west = segmentNear(f, WEST);
    const b = start(f, wallOf([west]));
    let climbed = false;
    run(b, f, 3000, () => {
      if (b.fighters.some((x) => x.state === 'climb') || (b.ladders?.length ?? 0) > 0)
        climbed = true;
    });
    expect(climbed).toBe(false);
    expect(b.breaches.length).toBeGreaterThan(0);
    expect(b.breaches.every((x) => x.segment === west && x.spot === 'wall')).toBe(true);
    expect(b.breaches.some((x) => x.progress.breached)).toBe(true);
  });

  it('prolamující nepřestanou, když má opevnění otvor jinde (otevřená brána)', () => {
    const f = fieldOf([palisade(true)], { forest: forestSouth });
    const west = segmentNear(f, WEST);
    const b = start(f, wallOf([west]));
    // brána zůstává otevřená (otevřeli ji obránci) – otvor je v opevnění po celý boj
    b.openedGates = [`0:${palisade(true).gates[0]!.segment}`];
    expect(battleWalls(f, b).openings[0]!.length).toBeGreaterThan(0);
    let worked = 0;
    run(b, f, 400, () => {
      if (b.fighters.some((x) => x.state === 'breach')) worked++;
    });
    expect(worked).toBeGreaterThan(100);
  });

  it('díl prolomený předem se nepočítá – cílem je jen stojící díl', () => {
    const fort = palisade(false);
    const f0 = fieldOf([fort]);
    const west = segmentNear(f0, WEST);
    const north = segmentNear(f0, NORTH);
    const pre: Fortification = {
      ...fort,
      segments: fort.segments.map((s) => (s.index === north ? { ...s, breachedDay: 0 } : s)),
    };
    const f = fieldOf([pre], { forest: forestSouth });
    const b = start(f, wallOf([west, north]));
    expect([...objectiveSpots(battleWalls(f, b), f, b.groups[0]!.objective!)]).toEqual([
      `0:${west}:wall`,
    ]);
    run(b, f, 3000);
    expect(b.breaches.map((x) => x.segment)).toEqual([west]);
    expect(objectiveDone(b, f, battleWalls(f, b), b.groups[0]!)).toBe(true);
  });

  it('12 nestřelců, úsek o 3 dílech – tři místa po 4 mužích; 13. čeká a nastoupí za padlého', () => {
    const f = fieldOf([palisade(true)], { forest: forestSouth });
    const segs = [WEST, NORTH, EAST].map((p) => segmentNear(f, p));
    const b = start(f, wallOf(segs), { men: 13 });
    run(b, f, 200);
    const working = (key: string): number =>
      b.fighters.filter((x) => x.state === 'breach' && x.breachAt === key).length;
    expect(b.breaches.length).toBe(3);
    for (const br of b.breaches) expect(working(br.key)).toBe(4);
    const idle = b.fighters.filter((x) => x.side === 'attack' && x.state === 'fight');
    expect(idle.length).toBe(1);
    const waiting = idle[0]!;
    expect(waiting.breachAt).toBeNull();
    // jeden z pracujících padne – čekající za něj nastoupí
    const fallen = b.fighters.find((x) => x.state === 'breach')!;
    fallen.state = 'down';
    fallen.breachAt = null;
    run(b, f, 2);
    expect(waiting.state).toBe('breach');
    expect(working(waiting.breachAt!)).toBe(4);
  });

  it('postup nejrychlejší z ničících – oheň s lesem, bez otepí odkopat; volba hráče platí', () => {
    const fort = palisade(false);
    const methodOf = (o: Parameters<typeof fieldOf>[1], assault?: GroupAssault): string => {
      const f = fieldOf([fort], o);
      const b = start(f, wallOf([segmentNear(f, SOUTH)]), assault ? { assault } : {});
      run(b, f, 400);
      return b.breaches[0]!.method;
    };
    expect(methodOf({ forest: forestSouth })).toBe('burn');
    expect(methodOf({})).toBe('dig');
    expect(methodOf({ forest: forestSouth }, 'cut')).toBe('cut');
  });

  it('boj s cílem nevyhraje útočník, dokud cíl stojí – ani když obránci chybí', () => {
    const f = fieldOf([palisade(true)], { forest: forestSouth });
    const west = segmentNear(f, WEST);
    const b = start(f, wallOf([west]), { defenders: false });
    let early = false;
    run(b, f, 4000, () => {
      if (b.outcome !== 'ongoing' && !objectiveDone(b, f, battleWalls(f, b), b.groups[0]!))
        early = true;
    });
    expect(early).toBe(false);
    expect(b.breaches.some((x) => x.progress.breached)).toBe(true);
  });
});

describe('cíl brány', () => {
  it('prolamují se vrata – vypálená brána', () => {
    const f = fieldOf([palisade(true)], { forest: forestSouth });
    const gate = palisade(true).gates[0]!.segment;
    const b = start(f, { kind: 'gate', fortificationId: 1, segment: gate }, { assault: 'burn' });
    const g = b.groups[0]!;
    expect(objectiveDone(b, f, battleWalls(f, b), g)).toBe(false);
    run(b, f, 3000);
    expect(b.breaches.every((x) => x.spot === 'gate' && x.segment === gate)).toBe(true);
    expect(b.breaches[0]!.method).toBe('burn');
    expect(b.breaches[0]!.progress.breached).toBe(true);
    expect(objectiveDone(b, f, battleWalls(f, b), g)).toBe(true);
  });
});

describe('střelci s cílem', () => {
  it('neprolamují – stojí venku v dostřelu místa prolomení', () => {
    const f = fieldOf([palisade(true)], { forest: forestSouth });
    const west = segmentNear(f, WEST);
    const b = battle({
      attackers: Array.from({ length: 4 }, (_, i) =>
        attacker(i, { x: 0, z: -150 }, { bow: true, line: true, quiver: 10 }),
      ),
      defenders: [defender(1, { x: 0, z: 0 }, { atHouseOnly: true, strength: 0.1 })],
      field: f,
    });
    b.groups[0]!.objective = wallOf([west]);
    run(b, f, 600);
    expect(b.breaches).toEqual([]);
    const spot = battleWalls(f, b).spots[0]!.find((s) => s.key === `0:${west}:wall`)!;
    for (const a of b.fighters.filter((x) => x.side === 'attack')) {
      expect(a.state).toBe('fight');
      expect((a.pos.x - spot.at.x) ** 2 + (a.pos.z - spot.at.z) ** 2).toBeLessThanOrEqual(
        WAR.combat.bowMaxM ** 2 + 1,
      );
      // venku – mimo čtverec palisády
      expect(Math.max(Math.abs(a.pos.x), Math.abs(a.pos.z))).toBeGreaterThan(30);
    }
  });

  it('ostřelují obránce na hradbě – šípy ubývají, prolamovat nejdou', () => {
    const f = fieldOf([fortOf('walkway')]);
    const west = segmentNear(f, WEST);
    const b = battle({
      attackers: Array.from({ length: 3 }, (_, i) =>
        attacker(i, { x: -100, z: 0 }, { bow: true, line: true, quiver: 10 }),
      ),
      defenders: [
        defender(
          1,
          { x: -29, z: 0 },
          { post: { x: -29, z: 0 }, onWall: true, strength: 0.1, atHouseOnly: false },
        ),
      ],
      field: f,
    });
    b.groups[0]!.objective = wallOf([west]);
    run(b, f, 600);
    expect(b.fighters.filter((x) => x.side === 'attack').some((x) => (x.quiver ?? 10) < 10)).toBe(
      true,
    );
    expect(b.breaches).toEqual([]);
  });

  it('střelec bez šípů je nestřelec – prolamuje', () => {
    const f = fieldOf([palisade(true)], { forest: forestSouth });
    const west = segmentNear(f, WEST);
    const b = battle({
      attackers: [attacker(0, { x: 0, z: -100 }, { bow: true, line: true, quiver: 0 })],
      defenders: [defender(1, { x: 0, z: 0 }, { atHouseOnly: true, strength: 0.1 })],
      field: f,
    });
    b.groups[0]!.objective = wallOf([west]);
    run(b, f, 400);
    expect(b.breaches.length).toBe(1);
  });
});

describe('cíl světla (ohrada)', () => {
  const PEN: Pos = { x: 0, z: 0 };
  const light: BattleObjective = { kind: 'light', pos: PEN };

  it('nestřelec dojde otevřenou branou a zapálí; hlouček pak má `lit`', () => {
    const f = fieldOf([palisade(true)]);
    const b = start(f, light, { men: 2, defenders: false });
    // obránci bránu otevřeli (jinak se při příchodu útočníků zavře – `closeGates`)
    b.openedGates = [`0:${palisade(true).gates[0]!.segment}`];
    const g = b.groups[0]!;
    expect(objectiveDone(b, f, battleWalls(f, b), g)).toBe(false);
    run(b, f, 3000);
    expect(g.lit).toBeDefined();
    expect(objectiveDone(b, f, battleWalls(f, b), g)).toBe(true);
    expect(b.breaches).toEqual([]);
  });

  it('za zavřenou hradbou nepřeleze ani neprolomí – stojí a nezapálí', () => {
    const f = fieldOf([palisade(false)], { forest: forestSouth });
    const b = start(f, light, { men: 2, defenders: false });
    run(b, f, 1500);
    expect(b.groups[0]!.lit).toBeUndefined();
    expect(b.breaches).toEqual([]);
    expect(b.fighters.every((x) => x.state === 'fight')).toBe(true);
  });
});

describe('cíl sekání (modla, svatyně)', () => {
  const IDOL: Pos = { x: 20, z: 0 };
  const chop: BattleObjective = { kind: 'chop', id: 60, structure: 'idol', pos: IDOL };

  it('modla padne po 2 mužohodinách sekání – nejvýš 4 muži, žádné otepi ani hoření', () => {
    const f = fieldOf([]);
    const b = start(f, chop, { men: 6, defenders: false });
    const g = b.groups[0]!;
    expect(objectiveDone(b, f, battleWalls(f, b), g)).toBe(false);
    let most = 0;
    for (let t = 1; t <= 3000 && !objectiveDone(b, f, battleWalls(f, b), g); t++) {
      battleTick(b, f, tickRandom(7, t, 'battle'));
      most = Math.max(most, b.fighters.filter((x) => x.state === 'breach').length);
    }
    expect(objectiveDone(b, f, battleWalls(f, b), g)).toBe(true);
    expect(most).toBe(FORTIFICATIONS.assault.maxMen);
    expect(b.breaches).toHaveLength(1);
    const br = b.breaches[0]!;
    expect(br.method).toBe('cut');
    expect(br.need).toEqual({
      fill: 0,
      fuel: 0,
      burn: 0,
      work: FORTIFICATIONS.assault.manHours.cutFence,
    });
    expect(g.lit).toBeUndefined();
  });

  it('s jedním mužem trvá déle než se čtyřmi – mužohodiny, ne takty', () => {
    const ticks = (men: number): number => {
      const f = fieldOf([]);
      const b = start(f, chop, { men, defenders: false });
      const g = b.groups[0]!;
      let t = 0;
      while (t < 6000 && !objectiveDone(b, f, battleWalls(f, b), g)) {
        t++;
        battleTick(b, f, tickRandom(7, t, 'battle'));
      }
      return t;
    };
    expect(ticks(1)).toBeGreaterThan(ticks(4));
  });

  it('střelec nesekne – stojí v dostřelu', () => {
    const f = fieldOf([]);
    const b = battle({
      attackers: Array.from({ length: 2 }, (_, i) =>
        attacker(i, { x: 0, z: -100 }, { bow: true, line: true, quiver: 10 }),
      ),
      defenders: [],
      field: f,
    });
    b.groups[0]!.objective = chop;
    run(b, f, 1500);
    expect(b.breaches).toEqual([]);
    expect(b.fighters.every((x) => x.state === 'fight')).toBe(true);
  });
});

describe('bez cíle jako dnes', () => {
  it('hlouček bez cíle v témže boji prolamuje nejbližší místo, hlouček s cílem svůj díl', () => {
    const f = fieldOf([palisade(false)], { forest: forestSouth });
    const west = segmentNear(f, WEST);
    const b = battle({
      attackers: [
        ...Array.from({ length: 4 }, (_, i) => attacker(i, { x: 0, z: -100 })),
        ...Array.from({ length: 4 }, (_, i) => attacker(10 + i, { x: 0, z: -100 }, { group: 1 })),
      ],
      defenders: [defender(1, { x: 0, z: 0 }, { atHouseOnly: true, strength: 0.1 })],
      field: f,
    });
    b.groups.find((g) => g.id === 0)!.objective = wallOf([west]);
    run(b, f, 600);
    const mine = b.fighters.filter((x) => x.group === 0 && x.state === 'breach');
    expect(mine.every((x) => x.breachAt === `0:${west}:wall`)).toBe(true);
    // hlouček bez cíle prolamuje (nebo přelézá) u jižní hradby, ne na díle cíle
    expect(b.breaches.some((x) => x.segment !== west)).toBe(true);
  });
});

describe('po kouscích', () => {
  it('boj s cílem po taktech přes JSON = vcelku', () => {
    const f = fieldOf([palisade(true)], { forest: forestSouth });
    const west = segmentNear(f, WEST);
    const whole = start(f, wallOf([west]));
    run(whole, f, 500);
    let piece = start(f, wallOf([west]));
    for (let t = 1; t <= 500; t++) {
      battleTick(piece, f, tickRandom(7, t, 'battle'));
      if (t % 7 === 0) piece = JSON.parse(JSON.stringify(piece)) as BattleState;
    }
    expect(JSON.parse(JSON.stringify(piece))).toEqual(JSON.parse(JSON.stringify(whole)));
  });
});
