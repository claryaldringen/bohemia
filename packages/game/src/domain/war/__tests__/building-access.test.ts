import { describe, expect, it } from 'vitest';
import { TRADE_GOODS } from '../../village/trade/goods';
import { enterableBuildings } from '../../village/core/building-stores';
import { WAR } from '../rules-war';
import { MissingData } from '../tick-context';
import {
  atWarWith,
  buildingsAtHand,
  forgetTaken,
  loadTaken,
  stockAtHand,
  sumGoods,
  takeFromBuildings,
  wholeGoods,
} from '../building-access';
import { roomForPurchase } from '../journey-trade-load';
import { lootHome } from '../journey-raid';
import {
  after,
  chunksAgree,
  emptyOut,
  enemyVillage,
  NEAR,
  party,
  presenceIn,
  run,
  targetOf,
  DAY_TICKS,
  worldOf,
} from './capture-fixtures';

// Vybavení budov k dispozici (plán Dobývání budov – Úloha 2; building-capture.md – Vybavení budovy).

const manor = { kind: 'dwelling', dwellingId: 1 } as const;
const church = { kind: 'church', churchId: 50 } as const;

describe('buildingsAtHand', () => {
  it('za války jsou k dispozici všechny budovy bez cizích lidí; kostel s cizí skupinou ne, s lidmi rodu ano', () => {
    const v = enemyVillage();
    const s = party(4, NEAR);
    expect(buildingsAtHand(s, 'knezice', v, [])).toEqual(enterableBuildings(v));
    expect(buildingsAtHand(s, 'knezice', v, [presenceIn(church, 'h-knezice')])).not.toContainEqual(
      church,
    );
    expect(buildingsAtHand(s, 'knezice', v, [presenceIn(church, 'h-lhota')])).toContainEqual(
      church,
    );
    expect(buildingsAtHand(s, 'knezice', v, [presenceIn(manor, 'h-knezice')])).not.toContainEqual(
      manor,
    );
  });

  it('spící (vymřelá, opuštěná) ves nevydává nic – schránku nepřijme, vzaté by se zapomnělo', () => {
    const s = party(4, NEAR);
    expect(buildingsAtHand(s, 'knezice', { ...enemyVillage(), extinctDay: 1 }, [])).toEqual([]);
    expect(buildingsAtHand(s, 'knezice', { ...enemyVillage(), abandonedDay: 1 }, [])).toEqual([]);
  });

  it('poražení u dveří budovu neblokují', () => {
    const s = party(4, NEAR);
    const x = presenceIn(manor, 'h-knezice');
    s.doors = [{ villageId: 'knezice', dwellingId: 1, beaten: [targetOf(x)] }];
    expect(buildingsAtHand(s, 'knezice', enemyVillage(), [x])).toContainEqual(manor);
  });

  it('poražení v kostele kostel neblokují', () => {
    const s = party(4, NEAR);
    const x = presenceIn(church, 'h-knezice');
    s.churches = [{ villageId: 'knezice', churchId: 50, beaten: [targetOf(x)] }];
    expect(buildingsAtHand(s, 'knezice', enemyVillage(), [x])).toContainEqual(church);
  });
});

describe('wholeGoods', () => {
  it('kusové zboží a kusové suroviny dolů na celé, kg a víno beze změny, nuly vypadnou', () => {
    expect(
      wholeGoods({
        goods: { gold: 37.45, bows: 2.5, grain: 12.5, hides: 0.4 },
        raw: { arrowheads: 9.6, oreKg: 3.5, timber: 0.2 },
      }),
    ).toEqual({ goods: { gold: 37, bows: 2, grain: 12.5 }, raw: { arrowheads: 9, oreKg: 3.5 } });
  });
});

describe('atWarWith', () => {
  it('válka ano, mír a ves bez rodu ne, nenačtené – MissingData', () => {
    expect(atWarWith('knezice', worldOf(enemyVillage()))).toBe(true);
    expect(atWarWith('knezice', worldOf(enemyVillage(), { peace: true }))).toBe(false);
    const w = worldOf(enemyVillage());
    w.alarmOf = (id) => (id === 'zrzavy' ? { playerId: null, npc: false, houseId: null } : null);
    expect(atWarWith('zrzavy', w)).toBe(false);
    expect(() => atWarWith('knezice', w)).toThrow(MissingData);
  });
});

describe('vzaté vybavení', () => {
  it('dvakrát týž den – podruhé jen zbytek; po zápisu vsi zase ze stavu vsi', () => {
    const v = enemyVillage();
    const s = party(4, NEAR);
    const out = emptyOut();
    takeFromBuildings(
      s,
      'knezice',
      stockAtHand(s, 'knezice', v, [manor]),
      { goods: { coins: 12 } },
      out,
    );
    expect(out.events.map((e) => e.body)).toEqual([
      { kind: 'building-taken', journeyId: s.id, building: manor, goods: { coins: 12 } },
    ]);
    expect(sumGoods(stockAtHand(s, 'knezice', v, [manor])).goods.coins ?? 0).toBe(0);
    const next = after(v, out.events, s.day + 1);
    s.day += 2;
    forgetTaken(s);
    expect(s.taken).toBeUndefined();
    expect(sumGoods(stockAtHand(s, 'knezice', next, [manor])).goods.coins ?? 0).toBe(0);
  });

  it('ves dopočtená k témuž dni – výprava nevezme dvakrát', () => {
    const v = enemyVillage();
    v.lastDay = party(1, NEAR).day;
    const s = party(4, NEAR);
    const out = emptyOut();
    takeFromBuildings(
      s,
      'knezice',
      stockAtHand(s, 'knezice', v, [manor]),
      { goods: { coins: 12 } },
      out,
    );
    // ves zná stav jen do dne výpravy – zápis na další den ještě nepřijala
    expect(sumGoods(stockAtHand(s, 'knezice', v, [manor])).goods.coins ?? 0).toBe(0);
    const next = after(v, out.events, s.day + 1);
    expect(sumGoods(stockAtHand(s, 'knezice', next, [manor])).goods.coins ?? 0).toBe(0);
  });

  it('odečte se v pořadí budov; ubere jen co v nich je, každé budově jedna událost', () => {
    const v = enemyVillage();
    const s = party(4, NEAR);
    const refs = [church, manor];
    const out = emptyOut();
    const wine = stockAtHand(s, 'knezice', v, [church])[0]!.goods.goods.wine!;
    expect(wine).toBeGreaterThan(0);
    const got = takeFromBuildings(
      s,
      'knezice',
      stockAtHand(s, 'knezice', v, refs),
      { goods: { wine: 5, coins: 50 } },
      out,
    );
    expect(got.goods).toEqual({ wine: 5, coins: 12 });
    expect(out.events.map((e) => e.body)).toEqual([
      expect.objectContaining({ building: church, goods: { wine: 5 } }),
      expect.objectContaining({ building: manor, goods: { coins: 12 } }),
    ]);
    expect(out.events.map((e) => e.ref)).toEqual([
      `journey:${s.id}:${s.tick}:0`,
      `journey:${s.id}:${s.tick}:1`,
    ]);
  });
});

describe('loadTaken', () => {
  it('mince celé, zboží do nosnosti, co se nevejde, zůstane', () => {
    const s = party(1, NEAR, { foodKg: 0 });
    const got = loadTaken(
      s,
      [s.groups[0]!.id],
      { goods: { coins: 12, ironBars: 40 } },
      TRADE_GOODS,
    );
    expect(got).toEqual({ goods: { coins: 12, ironBars: WAR.carryKg.man } });
    expect(s.herd?.goods).toEqual({ coins: 12, ironBars: WAR.carryKg.man });
  });

  it('obilí do jídla, ruda do nákladu stáda, domů v kořisti', () => {
    const s = party(2, NEAR, { foodKg: 0 });
    const got = loadTaken(
      s,
      [s.groups[0]!.id],
      { goods: { grain: 10 }, raw: { oreKg: 30 } },
      TRADE_GOODS,
    );
    expect(got).toEqual({ goods: { grain: 10 }, raw: { oreKg: 30 } });
    expect(s.herd?.raw).toEqual({ oreKg: 30 });
    expect(lootHome(s, s.groups[0]!, s.members, 0, false, emptyOut())?.raw).toEqual({
      oreKg: 30,
    });
  });

  it('po odvozu surovin skupina neunese víc než nosnost', () => {
    const s = party(1, NEAR, { foodKg: 0 });
    const g = [s.groups[0]!.id];
    const got = loadTaken(s, g, { goods: {}, raw: { oreKg: 40, bloomKg: 10 } }, TRADE_GOODS);
    expect(got.raw).toEqual({ oreKg: WAR.carryKg.man });
    expect(roomForPurchase(s, g)).toBe(0);
    expect(loadTaken(s, g, { goods: { ironBars: 5 } }, TRADE_GOODS)).toEqual({ goods: {} });
  });

  it('kusové zboží jde celými kusy, mince a zlato bez nosnosti', () => {
    const s = party(1, NEAR, { foodKg: 0 });
    const got = loadTaken(s, [s.groups[0]!.id], { goods: { swords: 40, gold: 7.5 } }, TRADE_GOODS);
    expect(got.goods.swords).toBe(Math.floor(WAR.carryKg.man / 1.5));
    expect(got.goods.gold).toBe(7.5);
  });

  it('stádo nese jen jeho hlouček – cizímu se zboží mimo kořist přeskočí', () => {
    const s = party(1, NEAR, { foodKg: 0 });
    s.herd = { group: 99, livestock: { sheep: 0, goat: 0, pig: 0, cow: 0 } };
    const got = loadTaken(s, [s.groups[0]!.id], { goods: { coins: 5, wine: 3 } }, TRADE_GOODS);
    expect(got).toEqual({ goods: { wine: 3 } });
  });
});

describe('výprava po kouscích', () => {
  it('forgetTaken zapomene jen starší dny', () => {
    const s = party(1, NEAR);
    s.taken = [
      { villageId: 'knezice', day: s.day - 1, goods: { coins: 1 } },
      { villageId: 'knezice', day: s.day, goods: { coins: 2 } },
    ];
    forgetTaken(s);
    expect(s.taken.map((t) => t.goods.coins)).toEqual([2]);
  });

  it('začátek dne zapomene vzaté starší než dnešek – po kouscích jako vcelku', () => {
    const s = party(2, NEAR);
    s.taken = [{ villageId: 'knezice', day: s.day - 1, goods: { coins: 1 } }];
    const w = (): ReturnType<typeof worldOf> => worldOf(enemyVillage(), { peace: true });
    expect(chunksAgree(w, s, DAY_TICKS + 3)).toBe(true);
    expect(run(w(), s, DAY_TICKS + 3).state.taken).toBeUndefined();
  });
});
