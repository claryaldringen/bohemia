import { describe, expect, it } from 'vitest';
import type { Fighter } from '../battle';
import { CAPTIVES, WAR } from '../rules-war';
import { isArmed, yieldsNow } from '../yield';
import { attacker, battle, defender, fighter } from './battle-fixtures';

// Kdo se v boji vzdá (groups.md – řádek 43; war.md – Vzdaní, zajetí a výkupné – Kdo se vzdá sám):
// neozbrojený, jakmile ho dostihne ozbrojený nepřítel; ozbrojený pod 50 zdraví; poslední muž rodu
// doma nikdy; jezdec s volnou cestou uteče.

const REACH = WAR.combat.meleeM;

/** Boj: ozbrojený útočník `a:0` na `foeAt`, obránce `d:1` na počátku (`o` – jeho vlastnosti). */
function duel(
  foeAt: { x: number; z: number },
  o: Parameters<typeof defender>[2] = {},
): { me: Fighter; foes: readonly Fighter[] } {
  const b = battle({
    attackers: [attacker(0, foeAt, { armed: true })],
    defenders: [defender(1, { x: 0, z: 0 }, o)],
  });
  return { me: fighter(b, 'd:1'), foes: b.fighters };
}

describe('yieldsNow (groups.md – řádek 43)', () => {
  it('žena bez zbraně se vzdá, jakmile je ozbrojený nepřítel na dosah úderu', () => {
    const near = duel({ x: REACH - 0.5, z: 0 }, { atHouseOnly: true, strength: 0.1 });
    expect(isArmed(near.me)).toBe(false);
    expect(yieldsNow(near.me, near.foes, REACH)).toBe(true);
    const far = duel({ x: REACH + 5, z: 0 }, { atHouseOnly: true, strength: 0.1 });
    expect(yieldsNow(far.me, far.foes, REACH)).toBe(false);
  });

  it('neozbrojený nepřítel nikoho nezajme', () => {
    const b = battle({
      attackers: [attacker(0, { x: 1, z: 0 })],
      defenders: [defender(1, { x: 0, z: 0 }, { atHouseOnly: true })],
    });
    expect(yieldsNow(fighter(b, 'd:1'), b.fighters, REACH)).toBe(false);
  });

  it('ozbrojený muž se brání do 50 zdraví – s 51 ne, se 49 se vzdá', () => {
    const { me, foes } = duel({ x: 1, z: 0 }, { armed: true });
    expect(isArmed(me)).toBe(true);
    me.health = CAPTIVES.yieldHealth + 1;
    expect(yieldsNow(me, foes, REACH)).toBe(false);
    me.health = CAPTIVES.yieldHealth - 1;
    expect(yieldsNow(me, foes, REACH)).toBe(true);
  });

  it('poslední muž rodu doma se nevzdá nikdy', () => {
    const { me, foes } = duel({ x: 1, z: 0 }, { armed: true, line: true, lastLine: true });
    me.health = 20;
    expect(yieldsNow(me, foes, REACH)).toBe(false);
  });

  it('jezdec s volnou cestou se nevzdá – uteče', () => {
    const { me, foes } = duel({ x: 1, z: 0 }, { armed: true, mounted: true });
    me.health = 20;
    me.state = 'flee';
    me.fleeTo = { x: -100, z: 0 };
    expect(yieldsNow(me, foes, REACH)).toBe(false);
    // pěšák na útěku se vzdá, když ho dostihnou
    me.mounted = false;
    expect(yieldsNow(me, foes, REACH)).toBe(true);
  });

  it('kdo leží nebo je pryč z bojiště, se nevzdává', () => {
    const { me, foes } = duel({ x: 1, z: 0 }, { atHouseOnly: true });
    me.state = 'down';
    expect(yieldsNow(me, foes, REACH)).toBe(false);
    me.state = 'fled';
    expect(yieldsNow(me, foes, REACH)).toBe(false);
  });
});
