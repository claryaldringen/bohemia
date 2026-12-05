import { describe, expect, it } from 'vitest';
import { CATTLE_PLAGUE, PLAGUE, type VillageState } from '@bohemia/game';
import { cattleDeadBy, sceneCattleDead, scenePlague } from '../plague-view';

// Mor a dobytčí mor pro scénu (disasters.md – Co hráč vidí a ve scéně): jen stav dne.

type PlagueState = Pick<VillageState, 'plague' | 'dwellings' | 'people'>;

const DAY = 5000;
const dwelling = (id: number, x: number): never =>
  ({ id, type: 'zemnice', position: { x, z: 4, rotation: 0.5 } }) as never;
const state = (extra: Partial<PlagueState> = {}): PlagueState => ({
  dwellings: [dwelling(1, 0), dwelling(2, 20)],
  people: [],
  ...extra,
});

describe('mor ve scéně (scenePlague)', () => {
  it('bez moru a bez karantény nic', () => {
    expect(scenePlague(state(), DAY)).toBeNull();
  });

  it('nemocný dům je vidět od dne onemocnění do uzdravení, zdravý ne', () => {
    const plague = {
      since: DAY - 3,
      source: 'forced' as const,
      sick: { 1: DAY + 5, 2: DAY + PLAGUE.sickDays + 1 },
      done: [],
      dead: 0,
    };
    const view = scenePlague(state({ plague }), DAY)!;
    // dům 2 onemocní zítra, dům 1 už je nemocný
    expect(view.sick.map((h) => [h.id, h.x, h.z, h.rotation])).toEqual([[1, 0, 4, 0.5]]);
    expect(scenePlague(state({ plague }), DAY + 1)!.sick.map((h) => h.id)).toEqual([1, 2]);
    // po uzdravení domu 1 zbývá dům 2
    expect(scenePlague(state({ plague }), DAY + 5)!.sick.map((h) => h.id)).toEqual([2]);
  });

  it('tábor: lidé čekající za zavřenou vsí, nejvýš dvanáct postav', () => {
    const waiting = (id: number, untilDay: number): never =>
      ({ id, away: { kind: 'quarantine', untilDay } }) as never;
    const people = [
      ...Array.from({ length: 15 }, (_, i) => waiting(10 + i, DAY + 10)),
      waiting(99, DAY - 1), // už doma
    ];
    const view = scenePlague(state({ people }), DAY)!;
    expect(view.sick).toEqual([]);
    expect(view.camp).toEqual({ people: 12, seed: 10 });
    // všichni doma – žádný tábor
    expect(scenePlague(state({ people }), DAY + 10)).toBeNull();
  });
});

describe('uhynulý skot ve scéně (sceneCattleDead)', () => {
  const cattle = (sick: { penId: number; since: number; cows: number; oxen: number }[]) => ({
    cattlePlague: { from: 1, until: 99, infectDay: {}, sick, dead: { cows: 0, oxen: 0 } },
  });

  it('bez dobytčího moru nic, v den nákazy ještě nikdo neuhynul', () => {
    expect(sceneCattleDead({}, DAY)).toBeNull();
    expect(sceneCattleDead(cattle([{ penId: 3, since: DAY, cows: 10, oxen: 2 }]), DAY)).toBeNull();
  });

  it('kusy z posledních dvou dní leží, starší jsou zahrabané', () => {
    const sick = [{ penId: 3, since: DAY - 10, cows: 20, oxen: 0 }];
    const [d] = sceneCattleDead(cattle(sick), DAY)!;
    const total = cattleDeadBy(20, 10);
    const buried = cattleDeadBy(20, 8);
    expect(d).toEqual({ penId: 3, lying: total - buried, buried });
    expect(d!.lying).toBeGreaterThan(0);
    expect(d!.buried).toBeGreaterThan(0);
  });

  it('po třech týdnech už nic neleží a všech 80 % je zahrabaných (nejvýš osm mohyl)', () => {
    const sick = [{ penId: 3, since: DAY - 40, cows: 30, oxen: 0 }];
    const [d] = sceneCattleDead(cattle(sick), DAY)!;
    expect(d!.lying).toBe(0);
    expect(d!.buried).toBe(8);
    expect(cattleDeadBy(30, 40)).toBe(Math.round(30 * CATTLE_PLAGUE.deathShare));
  });

  it('skot bez ohrady (záporné id) se ve scéně nekreslí', () => {
    const sick = [{ penId: -1, since: DAY - 10, cows: 0, oxen: 8 }];
    expect(sceneCattleDead(cattle(sick), DAY)).toBeNull();
  });
});
