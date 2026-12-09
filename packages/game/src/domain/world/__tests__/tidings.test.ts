import { describe, expect, it } from 'vitest';
import { TIDINGS } from '../rules-tidings';
import type { Discovery } from '../rules-discoveries';
import {
  carriedTidings,
  heardRaids,
  mergeTidings,
  ownPlague,
  resolveTidings,
  tidingKey,
  type Tiding,
  type TidingFact,
} from '../tidings';

const disc = (discovery: Discovery): TidingFact => ({ kind: 'discovery', discovery });
const vine = disc('vineyard');
const plague = (villageId: string, seen: number, sick: boolean): TidingFact => ({
  kind: 'plague',
  villageId,
  name: villageId,
  cell: null,
  seen,
  sick,
});
const raid = (x: number, day: number): TidingFact => ({ kind: 'raid', cell: { x, y: 0 }, day });

describe('zprávy – klíč (news.md – Co je zpráva)', () => {
  it('novinka podle jména, přepadení podle místa a dne, mor podle vsi', () => {
    expect(tidingKey(vine)).toBe('discovery:vineyard');
    expect(tidingKey({ kind: 'raid', cell: { x: 3, y: -2 }, day: 40 })).toBe('raid:3,-2:40');
    expect(tidingKey(plague('brod', 10, true))).toBe('plague:brod');
  });
});

describe('zprávy – sloučení (news.md – Pravidla)', () => {
  it('nová novinka od dne, známá se neučí znovu', () => {
    const a = mergeTidings(undefined, [vine], 100);
    expect(a.next).toEqual([{ fact: vine, since: 100 }]);
    expect(a.learned).toEqual([vine]);
    const b = mergeTidings(a.next, [vine], 200);
    expect(b.learned).toEqual([]);
    expect(b.next).toEqual(a.next);
  });

  it('srub přinese i vypletený dům', () => {
    const { next, learned } = mergeTidings(undefined, [disc('logHouse')], 5);
    expect(next.map((t) => tidingKey(t.fact))).toEqual([
      'discovery:logHouse',
      'discovery:wattleHouse',
    ]);
    expect(learned).toHaveLength(2);
    // známá předchůdkyně se neučí znovu a zůstane od svého dne
    const known: Tiding[] = [{ fact: disc('wattleHouse'), since: 2 }];
    const again = mergeTidings(known, [disc('logHouse')], 5);
    expect(again.learned).toEqual([disc('logHouse')]);
    expect(again.next.find((t) => tidingKey(t.fact) === 'discovery:wattleHouse')!.since).toBe(2);
  });

  it('mor: novější pozorování vyhrává, starší ne', () => {
    const sick = plague('brod', 10, true),
      healed = plague('brod', 40, false);
    const first = mergeTidings(undefined, [sick], 11).next;
    const updated = mergeTidings(first, [healed], 41);
    expect(updated.next).toEqual([{ fact: healed, since: 41 }]);
    expect(updated.learned).toEqual([healed]);
    expect(mergeTidings(mergeTidings(undefined, [healed], 41).next, [sick], 42).learned).toEqual(
      [],
    );
  });

  it('mor: při shodě dne vyhrává nemoc', () => {
    const healthy = plague('brod', 10, false),
      sick = plague('brod', 10, true);
    expect(mergeTidings(mergeTidings(undefined, [healthy], 11).next, [sick], 12).next).toEqual([
      { fact: sick, since: 12 },
    ]);
    expect(mergeTidings(mergeTidings(undefined, [sick], 11).next, [healthy], 12).learned).toEqual(
      [],
    );
    expect(mergeTidings(undefined, [sick, healthy], 11).next).toEqual(
      mergeTidings(undefined, [healthy, sick], 11).next,
    );
  });

  it('zastaralé přepadení a mor zmizí, ze slyšených i ze známých', () => {
    const day = 1000;
    const fresh = raid(1, day - TIDINGS.raidDays);
    const old = raid(2, day - TIDINGS.raidDays - 1);
    const heard = mergeTidings(
      undefined,
      [fresh, old, plague('a', day - TIDINGS.plagueDays - 1, true)],
      day,
    );
    expect(heard.next.map((t) => t.fact)).toEqual([fresh]);
    expect(heard.learned).toEqual([fresh]);
    const known: Tiding[] = [
      { fact: old, since: 10 },
      { fact: plague('b', day - TIDINGS.plagueDays - 1, false), since: 10 },
      { fact: plague('c', day - TIDINGS.plagueDays, true), since: 10 },
    ];
    expect(mergeTidings(known, [], day).next.map((t) => tidingKey(t.fact))).toEqual(['plague:c']);
  });

  it('strop 50 nejnovějších přepadení, pořadí vstupu nehraje roli', () => {
    const raids = Array.from({ length: TIDINGS.maxRaids + 5 }, (_, i) => raid(i, 100 + i));
    const day = 200;
    const forward = mergeTidings(undefined, raids, day);
    const backward = mergeTidings(undefined, [...raids].reverse(), day);
    expect(forward).toEqual(backward);
    expect(forward.next).toHaveLength(TIDINGS.maxRaids);
    expect(forward.next.some((t) => t.fact.kind === 'raid' && t.fact.day === 104)).toBe(false);
    expect(forward.next.some((t) => t.fact.kind === 'raid' && t.fact.day === 105)).toBe(true);
    const keys = forward.next.map((t) => tidingKey(t.fact));
    expect(keys).toEqual([...keys].sort());
  });

  it('vstup nemění', () => {
    const known: Tiding[] = [{ fact: plague('brod', 10, true), since: 11 }];
    const heard = [plague('brod', 40, false), disc('stoneBridge')];
    const before = JSON.stringify([known, heard]);
    mergeTidings(known, heard, 41);
    expect(JSON.stringify([known, heard])).toBe(before);
  });
});

describe('zprávy – co nositel nese (news.md – Pravidla)', () => {
  it('jen známé do dne, nezastaralé a bez vzdálenosti', () => {
    const near: TidingFact = { ...plague('brod', 10, true), cells: 3 } as TidingFact;
    const known: Tiding[] = [
      { fact: vine, since: 50 },
      { fact: near, since: 11 },
      { fact: raid(1, 1), since: 5 },
      { fact: disc('mint'), since: 60 },
    ];
    expect(carriedTidings(known, 50)).toEqual([vine, plague('brod', 10, true), raid(1, 1)]);
    expect(carriedTidings(known, 1 + TIDINGS.raidDays + 1)).toEqual(
      expect.not.arrayContaining([raid(1, 1)]),
    );
    expect(carriedTidings(undefined, 50)).toEqual([]);
  });
});

describe('resolveTidings – mor odesílatele a vzdálenost pro příjemce (plán zpráv – Úloha 6)', () => {
  const brod = { villageId: 'brod', name: 'Brod', cell: { x: 2, y: 0 } };
  const lhota = { villageId: 'lhota', cell: { x: 5, y: 1 } };
  const far: TidingFact = {
    kind: 'plague',
    villageId: 'hradec',
    name: 'Hradec',
    cell: { x: 9, y: 9 },
    seen: 30,
    sick: true,
    cells: 1,
  };

  it('mor vsi o sobě dostane odesílatele, každý mor vzdálenost od příjemce; jiné zprávy beze změny', () => {
    const facts = [ownPlague(40, true), far, vine];
    expect(resolveTidings(facts, brod, lhota)).toEqual([
      {
        kind: 'plague',
        villageId: 'brod',
        name: 'Brod',
        cell: { x: 2, y: 0 },
        seen: 40,
        sick: true,
        cells: 3,
      },
      { ...far, cells: 8 },
      vine,
    ]);
    expect(facts[0]).toEqual(ownPlague(40, true));
  });

  it('bez odesílatele mor vsi o sobě zmizí; o příjemci samotném zmizí; bez políčka bez vzdálenosti', () => {
    expect(resolveTidings([ownPlague(40, true), far], null, lhota)).toEqual([{ ...far, cells: 8 }]);
    expect(resolveTidings([far], brod, { villageId: 'hradec', cell: null })).toEqual([]);
    const bare = { ...far };
    if (bare.kind === 'plague') delete bare.cells;
    expect(resolveTidings([far], brod, null)).toEqual([bare]);
    expect(resolveTidings([far], brod, { villageId: 'lhota', cell: null })).toEqual([bare]);
  });
});

describe('přepadení, o kterých ví hráč (news.md – Co hráč vidí)', () => {
  const heard = (fact: TidingFact, since: number): Tiding => ({ fact, since });

  it('každé přepadení jednou – s vsí, kam zpráva došla první', () => {
    const villages = [
      { id: 'a', tidings: [heard(raid(3, 100), 120), heard(vine, 50)] },
      { id: 'b', tidings: [heard(raid(3, 100), 110), heard(raid(5, 200), 210)] },
    ];
    expect(heardRaids(villages, 300)).toEqual([
      { key: 'raid:3,0:100', cell: { x: 3, y: 0 }, day: 100, since: 110, villageId: 'b' },
      { key: 'raid:5,0:200', cell: { x: 5, y: 0 }, day: 200, since: 210, villageId: 'b' },
    ]);
  });

  it('při shodě dne první ves v pořadí', () => {
    const villages = [
      { id: 'a', tidings: [heard(raid(3, 100), 110)] },
      { id: 'b', tidings: [heard(raid(3, 100), 110)] },
    ];
    expect(heardRaids(villages, 300).map((r) => r.villageId)).toEqual(['a']);
    expect(heardRaids([...villages].reverse(), 300).map((r) => r.villageId)).toEqual(['b']);
  });

  it('jen platná – zastaralé (po roce) a zatím neslyšené ne', () => {
    const villages = [{ id: 'a', tidings: [heard(raid(3, 100), 110), heard(raid(4, 300), 320)] }];
    expect(heardRaids(villages, 100 + TIDINGS.raidDays).map((r) => r.key)).toEqual([
      'raid:3,0:100',
      'raid:4,0:300',
    ]);
    expect(heardRaids(villages, 101 + TIDINGS.raidDays).map((r) => r.key)).toEqual([
      'raid:4,0:300',
    ]);
    expect(heardRaids(villages, 319).map((r) => r.key)).toEqual(['raid:3,0:100']);
    expect(heardRaids([{ id: 'a' }], 300)).toEqual([]);
  });
});
