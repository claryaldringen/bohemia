import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import type { TidingFact } from '../../../world/tidings';
import type { VillageState } from '../../types';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';
import { foundVillage } from '../actions';
import { villageDigest } from '../digest';
import { discoveriesDay, discoveryDayOf, knowsDiscovery } from '../discoveries';
import { applyInboxDay, type VillageEvent } from '../inbox';
import { advanceVillage } from '../simulate';
import { hearTidings, tidingsToCarry } from '../tidings';

const date = (year: number, month: number, day: number): number => dayIndexOf({ year, month, day });
const APR1_852 = date(852, 4, 1);
const vine: TidingFact = { kind: 'discovery', discovery: 'vineyard' };
const mint: TidingFact = { kind: 'discovery', discovery: 'mint' };
const raid: TidingFact = { kind: 'raid', cell: { x: 2, y: 1 }, day: APR1_852 - 10 };
const sick: TidingFact = {
  kind: 'plague',
  villageId: 'brod',
  name: 'Brod',
  cell: null,
  seen: APR1_852 - 5,
  sick: true,
};

/** Nejmenší ves pro pravidla znalosti – jen to, co čtou. */
function known(over: Partial<VillageState>): VillageState {
  return { lastDay: APR1_852, chronicle: [], ...over } as VillageState;
}

describe('ves zná novinku ze zprávy (news.md – Objevy z ciziny)', () => {
  it('zpráva ze dne 1. 4. 852 předběhne rok 860 z mapy', () => {
    const state = known({
      discoveries: { vineyard: 860 },
      tidings: [{ fact: vine, since: APR1_852 }],
    });
    expect(discoveryDayOf(state, 'vineyard')).toBe(APR1_852);
    expect(knowsDiscovery(state, 'vineyard', APR1_852 - 1)).toBe(false);
    expect(knowsDiscovery(state, 'vineyard', APR1_852)).toBe(true);
  });

  it('pozdější zpráva rok z mapy neposune', () => {
    const state = known({
      discoveries: { vineyard: 851 },
      tidings: [{ fact: vine, since: APR1_852 }],
    });
    expect(discoveryDayOf(state, 'vineyard')).toBe(date(851, 1, 1));
  });

  it('ves bez zpráv i roků zná vinici od 1. 1. 850', () => {
    expect(discoveryDayOf({}, 'vineyard')).toBe(date(850, 1, 1));
    expect(knowsDiscovery({}, 'vineyard', date(850, 1, 1) - 1)).toBe(false);
    expect(knowsDiscovery({}, 'vineyard', date(850, 1, 1))).toBe(true);
  });

  it('1. 1. 860 kronika nezapíše vinici, kterou ves zná ze zprávy', () => {
    const fromTiding = known({
      discoveries: { vineyard: 860 },
      tidings: [{ fact: vine, since: APR1_852 }],
    });
    discoveriesDay(fromTiding, date(860, 1, 1));
    expect(fromTiding.chronicle).toEqual([]);
    const fromMap = known({ discoveries: { vineyard: 860 } });
    discoveriesDay(fromMap, date(860, 1, 1));
    expect(fromMap.chronicle).toEqual([
      { day: date(860, 1, 1), kind: 'discovery', discovery: 'vineyard' },
    ]);
  });
});

describe('příjem zpráv (news.md – Pravidla)', () => {
  it('kronika jen pro naučenou novinku a přepadení, mor ne', () => {
    const state = known({ discoveries: { vineyard: 860 } });
    hearTidings(state, [vine, raid, sick], APR1_852, 'merchants');
    expect(state.chronicle).toEqual([
      { day: APR1_852, kind: 'tiding', fact: vine, source: 'merchants' },
      { day: APR1_852, kind: 'tiding', fact: raid, source: 'merchants' },
    ]);
    expect(state.tidings).toHaveLength(3);
    hearTidings(state, [vine, raid], APR1_852 + 1, 'trip');
    expect(state.chronicle).toHaveLength(2);
  });

  it('novinku, kterou ves už zná z roku mapy, kronika nezapíše', () => {
    const state = known({ discoveries: { vineyard: 851 } });
    hearTidings(state, [vine], APR1_852, 'merchants');
    expect(state.chronicle).toEqual([]);
    expect(state.tidings).toEqual([{ fact: vine, since: APR1_852 }]);
  });

  it('nositel dostane zprávy známé do dne odchodu', () => {
    const state = known({ tidings: [{ fact: vine, since: APR1_852 }] });
    expect(tidingsToCarry(state, APR1_852 - 1)).toEqual([]);
    expect(tidingsToCarry(state, APR1_852)).toEqual([vine]);
    expect(tidingsToCarry({}, APR1_852)).toEqual([]);
  });

  it('souhrn nese zprávy známé do dne vsi, bez zpráv nic', () => {
    expect(villageDigest(village()).tidings).toBeUndefined();
  });
});

function village(): VillageState {
  return withBuiltFirstDwelling(
    foundVillage({ seed: 7, day: APR1_852 - 3, dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
  );
}

describe('zprávy ze schránky – dopočet', () => {
  const start = village();
  const d = start.lastDay + 3;
  const end = start.lastDay + 8;
  const events: VillageEvent[] = [
    {
      id: 'e1',
      villageId: 'v1',
      day: d,
      seq: 1,
      body: { kind: 'tidings', tidings: [mint, raid], source: 'merchants' },
    },
  ];
  const whole = advanceVillage(start, end, null, null, events);
  const tidingEntries = (s: VillageState): unknown[] =>
    s.chronicle.filter((e) => e.kind === 'tiding');

  it('ves se zprávu dozví v den události, kronika jednou', () => {
    expect(knowsDiscovery(whole, 'mint', d - 1)).toBe(false);
    expect(knowsDiscovery(whole, 'mint', d)).toBe(true);
    expect(whole.tidings).toEqual([
      { fact: mint, since: d },
      { fact: raid, since: d },
    ]);
    expect(tidingEntries(whole)).toEqual([
      { day: d, kind: 'tiding', fact: mint, source: 'merchants' },
      { day: d, kind: 'tiding', fact: raid, source: 'merchants' },
    ]);
    expect(villageDigest(whole).tidings).toEqual(whole.tidings);
  });

  it('po dnech s JSON = vcelku', () => {
    let chunked = village();
    while (chunked.lastDay < end) {
      chunked = JSON.parse(
        JSON.stringify(advanceVillage(chunked, chunked.lastDay + 1, null, null, events)),
      ) as VillageState;
    }
    expect(JSON.stringify(chunked)).toBe(JSON.stringify(whole));
    expect(tidingEntries(chunked)).toHaveLength(2);
  });

  it('applyInboxDay – zprávy z události se zapíšou do stavu', () => {
    const state = village();
    applyInboxDay(state, d, events);
    expect(state.tidings).toEqual([
      { fact: mint, since: d },
      { fact: raid, since: d },
    ]);
  });
});
