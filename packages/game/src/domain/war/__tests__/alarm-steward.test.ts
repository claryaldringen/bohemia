import { describe, expect, it } from 'vitest';
import type { GridCell } from '../../village/people/world-grid';
import type { AlarmOwner } from '../alarm-types';
import { alarmTaken } from '../evacuation';
import { raidHost, member, world } from './war-fixtures';
import type { RaidHost } from '../raid-host';

// Kdo rozhoduje při varování (war.md – Varování, poslové a útěk do hradiště; Hráč ve vsi a mimo
// ni; plán 2026-11-14 – Úloha 5, 5b): NPC rody a ves, kde vojvoda není doma (i v zajetí tažení),
// rozhodnou pravidlem správce hned. Ves s vojvodou doma – i se zapnutým správcem – se zeptá, zda
// je hráč u hry (`askedTick`), a čeká na odpověď (záměr `alarm-presence`): hráč u hry rozhoduje
// sám, bez přítomnosti déle než 1 herní den (`absentTicks`) rozhodne správce – i po volbě hráče.
// Vzdáním vojvody varování vsi končí. Ves A (políčko 1, 0) má dům
// u východního okraje mapy (x = 800 m) a hájek 35 m severně od něj; hradiště C (2, 0) s palisádou
// je soused na východě, ves D (2, 1) patří do domény C. Vojsko vyjde ze západního okraje mapy A.

const A: GridCell = { x: 1, y: 0 };
/** Ves A hráče p2 – vojvoda tu nežije (vlastník bez `lordId`). */
const PLAYER: AlarmOwner = { playerId: 'p2', npc: false, houseId: 'h2' };
/** Ves A hráče p2 s vojvodou doma – hráčův muž je muž rodu 2 (35 let). */
const LORD_HOME: AlarmOwner = { ...PLAYER, lordId: 2 };

/**
 * Vojsko (30 mužů) stojí u západního okraje mapy A (`fromX`) a táhne k vsi A (nebo daleko na
 * západ – `away`); ves ho tam viděla a dozví se o něm v prvním počítaném taktu (`warnTick`).
 */
function approaching(owner: AlarmOwner, fromX = -900, away = false, few = false): RaidHost {
  const target = away
    ? { villageId: 'knezice', cell: { x: -3, y: 0 }, pos: { x: 0, z: 0 } }
    : { villageId: 'a', cell: { ...A }, pos: { x: 700, z: 0 } };
  // `few` – jediný pěší útočník: dva muži A mají 1,5× jeho sílu (groups.md, řádek 53)
  const members = [member(1, 0, few ? false : true)];
  if (!few) for (let i = 2; i <= 30; i++) members.push(member(i, 1, false));
  const s = raidHost({ liveCommand: false, foodKg: 400, members, target });
  s.phase = 'marching';
  for (const g of s.groups) {
    g.cell = { ...A };
    g.pos = { x: fromX, z: 0 };
    g.goal = structuredClone(target);
    g.route = away ? [0, -1, -2, -3].map((x) => ({ x, y: 0 })) : [];
    g.arrived = false;
  }
  s.alarm = {
    villages: [
      {
        villageId: 'a',
        owner,
        seenTick: s.tick,
        seenAt: { cell: { ...A }, pos: { x: fromX, z: 0 } },
        warnTick: s.tick + 1,
        by: 'villager',
        hosts: ['c'],
      },
    ],
    messengers: [],
    flights: [],
    nextRef: 0,
  };
  return s;
}

describe('zajatý vojvoda a vzdání (plán 2026-11-14 – Úloha 5b)', () => {
  it('alarmTaken – zajatí a odvedení tažení z té vsi nejsou doma (Ruling 6)', () => {
    const s = approaching(LORD_HOME);
    s.captives.push(
      { villageId: 'a', personId: 5 },
      { villageId: 'c', personId: 1 },
      { villageId: 'a', personId: 2 },
    );
    expect([...alarmTaken(s, 'a', s.day, world).people].sort()).toEqual([2, 5]);
    expect([...alarmTaken(s, 'c', s.day, world).people]).toEqual([1]);
    expect(alarmTaken(s, 'd', s.day, world).people.size).toBe(0);
  });
});
