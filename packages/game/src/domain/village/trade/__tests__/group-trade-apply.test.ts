import { describe, expect, it } from 'vitest';
import { START, horseVillage } from '../../__tests__/horse-fixtures';
import { applyInboxDay, type VillageEvent, type VillageEventBody } from '../../core/inbox';
import type { VillageState } from '../../types';

// Schránka vsi – těla obchodu skupiny (plán 2026-12-11-group-trade, Úloha 4; Rozhodnutí plánu 3, 4
// a 10): hostitel dostane zboží a mince a ubere prodané nejvýš do zásoby, rod platí nejvýš do mincí
// vsi, domovská ves dostane mince za prodej; kronika obou stran. Idempotenci (`ref`) drží úložiště
// schránky a těla se neuklízejí (`PRUNED_INBOX_KINDS`).

const day = START;

function village(coins: number, storesKg = 1000): VillageState {
  const s = horseVillage([]);
  s.storesKg = storesKg;
  s.coins = coins;
  return s;
}

function event(seq: number, body: VillageEventBody): VillageEvent {
  return { id: `e${seq}`, villageId: 'v1', day, seq, body };
}

describe('schránka vsi – obchod skupiny', () => {
  it('hostitel dostane zboží a mince, ubere prodané', () => {
    const s = village(10, 1000);
    const chronicle = applyInboxDay(s, day, [
      event(1, {
        kind: 'group-trade',
        journeyId: 'j1',
        give: { grain: 100 },
        take: { grain: 40 },
        coins: 7,
      }),
    ]);
    expect(s.storesKg).toBe(1060);
    expect(s.coins).toBe(17);
    expect(chronicle).toEqual([
      { day, kind: 'group-trade', sold: { grain: 100 }, bought: { grain: 40 }, coins: 7 },
    ]);
  });

  it('hostitel už zboží nemá – ubere nejvýš, co má', () => {
    const s = village(10, 30);
    applyInboxDay(s, day, [
      event(1, { kind: 'group-trade', journeyId: 'j1', give: {}, take: { grain: 100 }, coins: 0 }),
    ]);
    expect(s.storesKg).toBe(0);
  });

  it('mince hostitele ubudou nejvýš na 0', () => {
    const s = village(5);
    applyInboxDay(s, day, [
      event(1, { kind: 'group-trade', journeyId: 'j1', give: {}, take: {}, coins: -20 }),
    ]);
    expect(s.coins ?? 0).toBe(0);
  });

  it('rod zaplatí – mince ubudou nejvýš na 0, zbytek nikomu; kronika', () => {
    const s = village(8);
    const chronicle = applyInboxDay(s, day, [
      event(1, { kind: 'group-trade-paid', journeyId: 'j1', coins: 20 }),
    ]);
    expect(s.coins ?? 0).toBe(0);
    expect(chronicle).toEqual([{ day, kind: 'group-trade', sold: {}, bought: {}, coins: -20 }]);
  });

  it('domovská ves dostane mince za prodej', () => {
    const s = village(8);
    const chronicle = applyInboxDay(s, day, [
      event(1, { kind: 'group-trade-earned', journeyId: 'j1', coins: 12 }),
    ]);
    expect(s.coins).toBe(20);
    expect(chronicle).toEqual([{ day, kind: 'group-trade', sold: {}, bought: {}, coins: 12 }]);
  });

  it('ves bez mincí a zásob – bez pádu', () => {
    const s = village(0, 0);
    delete s.coins;
    expect(() =>
      applyInboxDay(s, day, [
        event(1, {
          kind: 'group-trade',
          journeyId: 'j1',
          give: { grain: 5 },
          take: { grain: 5 },
          coins: -3,
        }),
        event(2, { kind: 'group-trade-paid', journeyId: 'j1', coins: 3 }),
      ]),
    ).not.toThrow();
    expect(s.storesKg).toBe(5);
    expect(s.coins ?? 0).toBe(0);
  });

  it('mince vsí nikdy nevzrostou nad to, co z rodu odešlo (invariant)', () => {
    const host = village(30);
    const home = village(100);
    // rod zaplatil 40 (domů ubylo 40), host přijal 40 – domovské vsi ubude nejvýš tolik, kolik má
    applyInboxDay(home, day, [event(1, { kind: 'group-trade-paid', journeyId: 'j1', coins: 40 })]);
    applyInboxDay(host, day, [
      event(2, { kind: 'group-trade', journeyId: 'j1', give: {}, take: {}, coins: 40 }),
    ]);
    expect((home.coins ?? 0) + (host.coins ?? 0)).toBe(130);
  });

  it('zboží, které skupina neobchoduje (dobytek, lidé), ves nezmění a nespadne', () => {
    const s = village(8);
    const before = structuredClone(s);
    expect(() =>
      applyInboxDay(s, day, [
        event(1, {
          kind: 'group-trade',
          journeyId: 'j1',
          give: { cows: 1, hay: 5 },
          take: { cows: 1, hay: 5 },
          coins: 0,
        }),
      ]),
    ).not.toThrow();
    expect(s).toEqual(before);
  });
});
