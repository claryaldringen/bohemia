import { describe, expect, it } from 'vitest';
import { FOOD_NEED_KG_PER_YEAR } from '../../village/rules/rules-fields';
import { MARKET } from '../../village/rules/rules-market';
import type { Pos } from '../march-grid';
import {
  PATROL_BLOCKED_REASON,
  PATROL_TOLL_REASON,
  routeMaps,
  routePatrols,
  routeTolls,
  tripDayCoins,
  type RoutePatrol,
  type RoutePatrols,
} from '../patrol-route';
import { OPEN_DIRECTION, patrolKey, type PatrolDirection, type PatrolPoint } from '../patrol-types';

// Hlídky na cestě výpravy bez chůze (docs/design/patrols.md – Rozhodnutí plánu 7; plán
// 2026-12-05-patrols – Úloha 10): úsečky po mapách cesty, výroky na cestě tam i zpět a rozhodnutí
// – zaplatit, objet, nebo nejet.

const blocked = (feeCoins: number, ownPass = true): PatrolDirection => ({
  blocked: true,
  feeCoins,
  ownPass,
});

/** Hlídka vsi `village` na mapě `cell` v bodě `pos` (dohled 150 m), cíl směru `target`. */
function point(o: {
  journey: string;
  village: string;
  cell: { x: number; y: number };
  pos?: Pos;
  target?: Pos;
  inward?: PatrolDirection;
  outward?: PatrolDirection;
}): PatrolPoint {
  return {
    key: patrolKey(o.journey, 1),
    journeyId: o.journey,
    homeVillageId: o.village,
    houseId: `h:${o.village}`,
    playerId: `p:${o.village}`,
    partyId: 1,
    groupId: 1,
    cell: o.cell,
    pos: o.pos ?? { x: 0, z: 0 },
    sightM: 150,
    target: o.target ?? { x: 0, z: 0 },
    settings: { inward: o.inward ?? OPEN_DIRECTION, outward: o.outward ?? OPEN_DIRECTION },
  };
}

/** Cesta z (0,0) do (2,0): domov, mezimapa, cíl. */
const MAPS = routeMaps({ x: 0, y: 0 }, { x: 2, y: 0 });
const HOME_GATE: Pos = { x: 100, z: 0 };

describe('routeMaps', () => {
  it('domov napřed, pak mapy cesty k cíli; táž mapa jen ona', () => {
    expect(MAPS).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 0 },
    ]);
    expect(routeMaps({ x: 3, y: 1 }, { x: 3, y: 1 })).toEqual([{ x: 3, y: 1 }]);
  });
});

describe('routePatrols', () => {
  it('hlídka na mezimapě: cesta tam i zpět ji potká, mimo dohled ne', () => {
    const near = point({ journey: 'j', village: 'x', cell: { x: 1, y: 0 }, inward: blocked(4) });
    const far = point({
      journey: 'k',
      village: 'x',
      cell: { x: 1, y: 0 },
      pos: { x: 0, z: 500 },
      inward: blocked(4),
      outward: blocked(4),
    });
    const met = routePatrols([near, far], MAPS, { from: HOME_GATE, to: null }, 'h');
    // hlídka stojí na cíli směru (střed mapy bez vsi) – dovnitř v obou cestách
    expect(met).toEqual([
      { key: 'j:1', villageId: 'x', leg: 'there', mapIndex: 1, verdict: { kind: 'fee', coins: 4 } },
      { key: 'j:1', villageId: 'x', leg: 'back', mapIndex: 1, verdict: { kind: 'fee', coins: 4 } },
    ]);
  });

  it('doma od branky dvorce: ven je cesta tam, dovnitř cesta zpět; vlastní hlídka bez průchodu', () => {
    const own = point({
      journey: 'j',
      village: 'h',
      cell: { x: 0, y: 0 },
      pos: { x: 300, z: 0 },
      target: HOME_GATE,
      outward: blocked(0, false),
    });
    const met = routePatrols([own], MAPS, { from: HOME_GATE, to: null }, 'h');
    expect(met).toEqual([
      { key: 'j:1', villageId: 'h', leg: 'there', mapIndex: 0, verdict: { kind: 'blocked' } },
      { key: 'j:1', villageId: 'h', leg: 'back', mapIndex: 0, verdict: { kind: 'free' } },
    ]);
  });

  it('cesta zpět jde od cíle domů – pořadí map obrácené', () => {
    const home = point({ journey: 'a', village: 'x', cell: { x: 0, y: 0 }, pos: { x: 500, z: 0 } });
    const end = point({ journey: 'b', village: 'y', cell: { x: 2, y: 0 }, pos: { x: -500, z: 0 } });
    const met = routePatrols([end, home], MAPS, { from: { x: 0, z: 0 }, to: { x: 0, z: 0 } }, 'h');
    expect(met.map((p) => `${p.leg}:${p.mapIndex}:${p.key}`)).toEqual([
      'there:0:a:1',
      'there:2:b:1',
      'back:2:b:1',
      'back:0:a:1',
    ]);
  });
});

/** Výrok hlídky na cestě. */
const met = (
  key: string,
  villageId: string,
  leg: 'there' | 'back',
  mapIndex: number,
  coins: number | 'blocked',
): RoutePatrol => ({
  key,
  villageId,
  leg,
  mapIndex,
  verdict: coins === 'blocked' ? { kind: 'blocked' } : { kind: 'fee', coins },
});

const BUDGET = { coins: 10, dayCoins: 0.1, detourDays: 1 };

describe('routeTolls', () => {
  it('den výpravy: lidé × denní obilí dospělého ÷ kurz mince', () => {
    expect(tripDayCoins(4)).toBeCloseTo(
      (4 * FOOD_NEED_KG_PER_YEAR.adult) / 365 / MARKET.grainKgPerCoin,
      12,
    );
  });

  it('zastavení vlastní hlídkou – nejede', () => {
    const route: RoutePatrols = { lastMap: 2, met: [met('j:1', 'h', 'back', 1, 'blocked')] };
    expect(routeTolls(route, BUDGET)).toEqual({ ok: false, reason: PATROL_BLOCKED_REASON });
  });

  it('na cílové a domovské mapě platí; táž hlídka tam i zpět jednou se součtem', () => {
    const route: RoutePatrols = {
      lastMap: 2,
      met: [
        met('m:1', 'm', 'there', 2, 3),
        met('m:1', 'm', 'back', 2, 3),
        met('d:1', 'd', 'back', 0, 2),
      ],
    };
    expect(routeTolls(route, BUDGET)).toEqual({
      ok: true,
      tollCoins: 8,
      tollPaid: [
        { villageId: 'm', key: 'm:1', coins: 6 },
        { villageId: 'd', key: 'd:1', coins: 2 },
      ],
      detourThere: 0,
      detourBack: 0,
      detourMaps: { there: [], back: [] },
    });
  });

  it('na cílové mapě bez mincí nejede', () => {
    const route: RoutePatrols = { lastMap: 1, met: [met('m:1', 'm', 'there', 1, 11)] };
    expect(routeTolls(route, BUDGET)).toEqual({ ok: false, reason: PATROL_TOLL_REASON });
  });

  it('mezimapu dražší než objížďka objede – den navíc na té cestě', () => {
    const route: RoutePatrols = { lastMap: 2, met: [met('x:1', 'x', 'there', 1, 1)] };
    expect(routeTolls(route, BUDGET)).toEqual({
      ok: true,
      tollCoins: 0,
      tollPaid: [],
      detourThere: 1,
      detourBack: 0,
      detourMaps: { there: [1], back: [] },
    });
  });

  it('mezimapu levnější než objížďka zaplatí, nestačí-li mince, objede', () => {
    const route: RoutePatrols = {
      lastMap: 3,
      met: [met('x:1', 'x', 'there', 1, 2), met('y:1', 'y', 'back', 2, 2)],
    };
    const rich = { coins: 3, dayCoins: 5, detourDays: 1 };
    expect(routeTolls(route, rich)).toEqual({
      ok: true,
      tollCoins: 2,
      tollPaid: [{ villageId: 'x', key: 'x:1', coins: 2 }],
      detourThere: 0,
      detourBack: 1,
      detourMaps: { there: [], back: [2] },
    });
  });

  it('dvě hlídky na jedné mezimapě – rozhoduje součet', () => {
    const route: RoutePatrols = {
      lastMap: 2,
      met: [met('x:1', 'x', 'there', 1, 2), met('y:1', 'y', 'there', 1, 2)],
    };
    expect(routeTolls(route, { coins: 10, dayCoins: 3, detourDays: 1 })).toMatchObject({
      ok: true,
      tollCoins: 0,
      detourThere: 1,
    });
  });

  it('volno ani poplatek 0 nic nestojí', () => {
    const route: RoutePatrols = {
      lastMap: 1,
      met: [{ key: 'm:1', villageId: 'm', leg: 'there', mapIndex: 1, verdict: { kind: 'free' } }],
    };
    expect(routeTolls(route, BUDGET)).toEqual({
      ok: true,
      tollCoins: 0,
      tollPaid: [],
      detourThere: 0,
      detourBack: 0,
      detourMaps: { there: [], back: [] },
    });
  });

  it('objeté mezimapy tam i zpět – indexy routeMaps', () => {
    const route: RoutePatrols = {
      lastMap: 2,
      met: [met('x:1', 'x', 'there', 1, 1), met('x:1', 'x', 'back', 1, 1)],
    };
    const result = routeTolls(route, BUDGET);
    expect(result).toMatchObject({ ok: true, detourThere: 1, detourBack: 1 });
    expect(result.ok && result.detourMaps).toEqual({ there: [1], back: [1] });
  });
});
