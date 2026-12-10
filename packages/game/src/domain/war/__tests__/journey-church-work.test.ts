import { describe, expect, it } from 'vitest';
import { churchWorkAt } from '../journey-church';
import type { JourneyChurch, JourneyState } from '../journey-types';
import { CELL, DOOR, FAR, held, knezice, NAVE, run, worldOf } from './church-fixtures';

// Pohled na útok na kostel (plán 2026-12-10-church-attack – Úloha 10): co muži hloučku u kostela
// dělají – vyrážejí dveře, nesou žebřík (fáze a nosič), nebo dnes zapálili střechu šípy či po
// žebříku. Scéna (Úloha 12) podle toho kreslí práci; pohled jen čte stav výpravy.

const AT = { cell: { ...CELL }, door: { ...DOOR }, roof: { ...NAVE } };
/** Okraj lesa, ke kterému jde nosič žebříku. */
const WOOD = { x: -700, z: 200 };
/** V dostřelu od středu lodi (40 m). */
const IN_RANGE = { x: NAVE.x, z: NAVE.z + 40 };

function withChurch(s: JourneyState, fields: Omit<JourneyChurch, 'villageId' | 'churchId'>): void {
  s.churches = [{ villageId: 'knezice', churchId: 50, ...fields }];
}

describe('churchWorkAt – dveře (Úloha 8)', () => {
  it('hlouček u zavřených dveří, na kterých se pracuje – dveře a střed lodi', () => {
    const s = held();
    withChurch(s, { doorManHours: 2 });
    expect(churchWorkAt(s, s.groups[0]!)).toEqual({ kind: 'door', at: DOOR, roof: NAVE });
  });

  it('daleko od dveří, jen ranění, vyražené dveře a bez záznamu – nic', () => {
    const far = held({ at: FAR });
    withChurch(far, { doorManHours: 2 });
    expect(churchWorkAt(far, far.groups[0]!)).toBeNull();
    const hurt = held();
    withChurch(hurt, { doorManHours: 2 });
    for (const m of hurt.members) m.wounded = true;
    expect(churchWorkAt(hurt, hurt.groups[0]!)).toBeNull();
    const broken = held();
    withChurch(broken, { doorManHours: 12, doorBroken: true });
    expect(churchWorkAt(broken, broken.groups[0]!)).toBeNull();
    const none = held();
    expect(churchWorkAt(none, none.groups[0]!)).toBeNull();
  });
});

describe('churchWorkAt – žebřík (Úloha 5)', () => {
  it('nosič: k lesu a výroba u lesa, pak nese žebřík ke dveřím; jiný hlouček nic', () => {
    const s = held();
    const g = s.groups[0]!;
    // druhý hlouček skupiny – muž 4
    s.groups.push({ ...structuredClone(g), id: 9 });
    s.members[3]!.group = 9;
    withChurch(s, { ladder: { groupId: g.id, phase: 'fetch', forest: { ...WOOD } } });
    expect(churchWorkAt(s, g)).toEqual({ kind: 'ladder', phase: 'fetch', at: WOOD, roof: NAVE });
    expect(churchWorkAt(s, s.groups[1]!)).toBeNull();
    withChurch(s, { ladder: { groupId: g.id, phase: 'make', forest: { ...WOOD }, ticksLeft: 3 } });
    expect(churchWorkAt(s, g)).toEqual({ kind: 'ladder', phase: 'make', at: WOOD, roof: NAVE });
    withChurch(s, { ladder: { groupId: g.id, phase: 'carry', forest: { ...WOOD } } });
    expect(churchWorkAt(s, g)).toEqual({ kind: 'ladder', phase: 'carry', at: DOOR, roof: NAVE });
    // nosič nemá nikoho schopného – žebřík leží, hlouček nic nenese
    for (const m of s.members) if (m.group === g.id) m.wounded = true;
    expect(churchWorkAt(s, g)).toBeNull();
  });

  it('dnes zapálil střechu po žebříku – žebřík u zdi a muž na střeše, i po konci útoku; zítra nic', () => {
    const s = held();
    const g = s.groups[0]!;
    withChurch(s, {
      litDay: s.day,
      at: AT,
      ladder: { groupId: g.id, phase: 'carry', forest: { ...WOOD } },
    });
    delete s.parties[0]!.attack;
    expect(churchWorkAt(s, g)).toEqual({ kind: 'ladder', phase: 'up', at: DOOR, roof: NAVE });
    // nosič odešel od zdi – nic
    const away = structuredClone(s);
    away.groups[0]!.pos = { ...FAR };
    expect(churchWorkAt(away, away.groups[0]!)).toBeNull();
    s.churches![0]!.litDay = s.day - 1;
    expect(churchWorkAt(s, g)).toBeNull();
  });
});

describe('churchWorkAt – zápalné šípy (Úloha 4)', () => {
  it('střelci v dostřelu dnes zapálili střechu – střed lodi a počet střelců; zítra nic', () => {
    const s = held({ at: IN_RANGE, line: [1, 2] });
    withChurch(s, { litDay: s.day, arrows: true, at: AT });
    delete s.parties[0]!.attack;
    const g = s.groups[0]!;
    expect(churchWorkAt(s, g)).toEqual({ kind: 'arrows', at: NAVE, roof: NAVE, archers: 2 });
    s.churches![0]!.litDay = s.day - 1;
    expect(churchWorkAt(s, g)).toBeNull();
  });

  it('mimo dostřel, bez střelce a starší záznam bez místa – nic', () => {
    const far = held({ at: { x: NAVE.x, z: NAVE.z + 100 }, line: [1] });
    withChurch(far, { litDay: far.day, arrows: true, at: AT });
    expect(churchWorkAt(far, far.groups[0]!)).toBeNull();
    const plain = held({ at: IN_RANGE });
    withChurch(plain, { litDay: plain.day, arrows: true, at: AT });
    expect(churchWorkAt(plain, plain.groups[0]!)).toBeNull();
    const old = held({ at: IN_RANGE, line: [1] });
    withChurch(old, { litDay: old.day, arrows: true });
    delete old.parties[0]!.attack;
    expect(churchWorkAt(old, old.groups[0]!)).toBeNull();
  });

  it('střelec zapálí střechu v kroku výpravy – pohled ukáže šípy v témže dni', () => {
    const world = worldOf(knezice());
    let s = held({ line: [1] });
    for (let i = 0; i < 400 && s.churches?.[0]?.litDay === undefined; i++) {
      s = run(world, s, 1).state;
    }
    expect(s.churches![0]!).toMatchObject({ litDay: s.day, arrows: true, at: AT });
    const archer = s.groups.find((g) => g.id === s.members[0]!.group)!;
    expect(churchWorkAt(s, archer)).toMatchObject({ kind: 'arrows', roof: NAVE, archers: 1 });
  });
});
