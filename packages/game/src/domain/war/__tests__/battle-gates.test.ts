import { describe, expect, it } from 'vitest';
import { battleTick, battleWalls, fortPassages, type BattleState } from '../battle';
import { tickRandom } from '../ticks';
import { attacker, battle, defender, field, fighter, palisade, run } from './battle-fixtures';

// Boj začne s branami, jak je hráč nebo správce nechal (fortifications.md – Kdo zavírá bránu;
// plán 2026-12-12-gate-control – Úloha 3): brána se v boji sama nezavře, zavřená ve stavu vsi je
// zavřená od prvního taktu, změna stavu uprostřed boje platí od dalšího taktu, brány otevřené
// obránci (útěk, probíjení) zůstanou otevřené.

/** Klíč brány palisády `<opevnění>:<úsek>`. */
const GATE = `0:${palisade(true).gates[0]!.segment}`;

/** Čtyři útočníci jižně od palisády, slabý obránce u domu uvnitř. */
function assault(): BattleState {
  return battle({
    attackers: Array.from({ length: 4 }, (_, i) => attacker(i, { x: 0, z: -100 })),
    defenders: [defender(1, { x: 0, z: 0 }, { atHouseOnly: true, strength: 0.1 })],
  });
}

describe('brány v boji (fortifications.md – Kdo zavírá bránu)', () => {
  it('otevřená brána – útočníci projdou bez prolomení, brána se před nimi nezavře', () => {
    const f = field([palisade(true)]);
    const b = assault();
    run(b, f, 3000, () => expect(b.closedGates).toEqual([]));
    expect(b.breaches).toEqual([]);
    expect(b.outcome).toBe('attackers');
  });

  it('brána zavřená hráčem je zavřená od prvního taktu (i stěny před ním)', () => {
    const f = field([palisade(true, true)]);
    const b = assault();
    expect(battleWalls(f, b).openings[0]).toEqual([]);
    battleTick(b, f, tickRandom(7, 1, 'battle'));
    expect(b.closedGates).toEqual([GATE]);
  });

  it('zavřená uprostřed boje – od dalšího taktu; kdo stál v bráně, zůstane na své straně', () => {
    const open = field([palisade(true)]);
    const shut = field([palisade(true, true)]);
    const b = battle({
      attackers: [attacker(0, { x: 0, z: -100 })],
      defenders: [defender(1, { x: 0, z: 0 }, { atHouseOnly: true, strength: 0.1 })],
    });
    run(b, open, 1);
    expect(b.closedGates).toEqual([]);
    // útočník právě stojí v bráně těsně vně (čára brány je z = −30), když ji hráč zavře
    fighter(b, 'a:0').pos = { x: 0, z: -30.5 };
    run(b, shut, 40);
    expect(b.closedGates).toEqual([GATE]);
    expect(fighter(b, 'a:0').pos.z).toBeLessThan(-30);
    // tentýž útočník otevřenou branou projde
    const c = battle({
      attackers: [attacker(0, { x: 0, z: -30.5 })],
      defenders: [defender(1, { x: 0, z: 0 }, { atHouseOnly: true, strength: 0.1 })],
    });
    run(c, open, 40);
    expect(fighter(c, 'a:0').pos.z).toBeGreaterThan(-30);
  });

  it('otevřená uprostřed boje – z `closedGates` zmizí', () => {
    const b = assault();
    run(b, field([palisade(true, true)]), 1);
    expect(b.closedGates).toEqual([GATE]);
    run(b, field([palisade(true)]), 1);
    expect(b.closedGates).toEqual([]);
  });

  it('brána otevřená obránci (útěk, probíjení) zůstane otevřená, i když je ve stavu zavřená', () => {
    const f = field([palisade(true, true)]);
    const b = assault();
    b.openedGates = [GATE];
    run(b, f, 1);
    expect(b.closedGates).toEqual([]);
    expect(battleWalls(f, b).openings[0]!.length).toBeGreaterThan(0);
  });

  it('zbořená brána zavřená není (mezera)', () => {
    const fort = palisade(true, true);
    fort.gates[0]!.demolishedDay = 1;
    const b = assault();
    run(b, field([fort]), 1);
    expect(b.closedGates).toEqual([]);
  });

  it('průchody NPC velitele: otevřená brána je průchod za 0 h, zavřená ne', () => {
    const at = { x: 0, z: -100 };
    const open = fortPassages(field([palisade(true)]), assault(), at, 4);
    expect(open.some((p) => p.method === 'open' && p.hours === 0)).toBe(true);
    const shut = fortPassages(field([palisade(true, true)]), assault(), at, 4);
    expect(shut.some((p) => p.method === 'open')).toBe(false);
  });
});
