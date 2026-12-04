import { describe, expect, it } from 'vitest';
import { NOV1, Y1, json, village } from '../../__tests__/abandonment-fixtures';
import { abandonmentCheck, abandonmentDay, structureCondition } from '../../buildings/abandonment';
import { fullRepairManDays, repairOf, startRepair } from '../../buildings/repair';
import { advanceVillage } from '../../core/simulate';
import { woodLogs } from '../../forest/wood';
import { bridgeBuildLabor, bridgeRepairLogs, standingBridges } from '../bridge';
import { STRUCTURE_REPAIR, WOODEN_BRIDGE } from '../../rules';
import type { Bridge, VillageState } from '../../types';

// Chátrání a oprava dřevěného mostu (bridges.md – Dál návrh Clauda; plán Mosty, mýto a karavany –
// Úloha 13): dřevo hnije od dokončení, roční kontrola založí opravu za klády a práci vsi, bez
// oprav se po `WOODEN_BRIDGE.lifeYears` letech most zřítí.

const LIFE_DAYS = WOODEN_BRIDGE.lifeYears * 365.25;
const ENDS: Bridge['ends'] = [
  [0, 100],
  [0, 130],
];

/** Ves s dřevěným mostem dostavěným před rokem a se `logs` kládami. */
function withBridge(logs: number, kind: Bridge['kind'] = 'wood'): VillageState {
  const s = village();
  s.bridges = [
    {
      id: 50,
      kind,
      ends: [[...ENDS[0]], [...ENDS[1]]],
      builtDay: Y1 - 365,
      ...(kind === 'wood' ? { wear: { condition: 1, abandonedDay: Y1 - 365 } } : {}),
    },
  ];
  s.woodLogs = logs;
  s.lastDay = Y1;
  return s;
}

describe('chátrání a oprava dřevěného mostu', () => {
  it('stav dřeva klesá rovnoměrně od dokončení a za životnost došel', () => {
    const wear = withBridge(0).bridges![0]!.wear;
    expect(structureCondition(wear, 'bridge', Y1 - 365)).toBe(1);
    expect(structureCondition(wear, 'bridge', Y1)).toBeCloseTo(1 - 1 / WOODEN_BRIDGE.lifeYears, 2);
    expect(structureCondition(wear, 'bridge', Y1 - 365 + LIFE_DAYS)).toBeCloseTo(0, 6);
  });

  it('cena opravy: podíl práce stavby bez kácení a klád podle chybějícího stavu', () => {
    const s = withBridge(10);
    const bridge = s.bridges![0]!;
    const full = STRUCTURE_REPAIR.share.bridge * bridgeBuildLabor(bridge);
    expect(fullRepairManDays(s, { structure: 'bridge', id: 50 })).toBeCloseTo(full, 6);
    // 30 m = 30 klád stavby, plná oprava polovina; ze stavu 1/15 chybí 14/15
    expect(bridgeRepairLogs(bridge, 0)).toBe(15);
    expect(bridgeRepairLogs(bridge, 14 / 15)).toBe(1);
  });

  it('roční kontrola založí opravu: vezme klády z hromady, práce vsi most opraví a kronika to zapíše', () => {
    const s = withBridge(10);
    abandonmentCheck(s, Y1, new Map());
    const repair = repairOf(s, { structure: 'bridge', id: 50 })!;
    expect(repair).toBeDefined();
    expect(woodLogs(s)).toBe(9); // chybí 1/15 → jedna kláda
    const missing = 1 - structureCondition(withBridge(0).bridges![0]!.wear, 'bridge', Y1);
    expect(repair.cost).toBeCloseTo(
      fullRepairManDays(s, { structure: 'bridge', id: 50 }) * missing,
      6,
    );
    const after = advanceVillage(s, Y1 + 60, null);
    expect(after.constructions.filter((c) => c.kind === 'repair')).toEqual([]);
    const bridge = after.bridges![0]!;
    expect(bridge.goneDay).toBeUndefined();
    expect(structureCondition(bridge.wear, 'bridge', Y1 + 60)).toBeGreaterThan(0.98);
    expect(
      after.chronicle.filter((e) => e.kind === 'structure-repaired' && e.structure === 'bridge'),
    ).toHaveLength(1);
  });

  it('bez klád se oprava nezačne a po životnosti se most zřítí', () => {
    const s = withBridge(0);
    abandonmentCheck(s, Y1, new Map());
    expect(repairOf(s, { structure: 'bridge', id: 50 })).toBeUndefined();
    const end = Y1 - 365 + Math.ceil(LIFE_DAYS);
    expect(abandonmentDay(json(s), end - 1, null)).toEqual([]);
    const events = abandonmentDay(s, end, null);
    expect(events).toEqual([
      { day: end, kind: 'bridge-lost', bridgeId: 50, bridge: 'wood', cause: 'decayed' },
    ]);
    expect(standingBridges(s)).toEqual([]);
    expect(s.bridges![0]).toMatchObject({ goneDay: end, gone: 'decayed' });
    // zřícený most se neopravuje
    startRepair(s, end, { structure: 'bridge', id: 50 }, 0);
    expect(s.constructions).toEqual([]);
  });

  it('kamenný most nechátrá', () => {
    const s = withBridge(10, 'stone');
    abandonmentCheck(s, NOV1(700), new Map());
    expect(abandonmentDay(s, NOV1(700), null)).toEqual([]);
    expect(s.bridges![0]!.wear).toBeUndefined();
    expect(s.constructions).toEqual([]);
  });

  it('bez zaznamenaného stavu (starší ves) začne dřevo hnít od dokončení', () => {
    const s = withBridge(0);
    delete s.bridges![0]!.wear;
    abandonmentCheck(s, Y1, new Map());
    expect(s.bridges![0]!.wear).toEqual({ condition: 1, abandonedDay: Y1 - 365 });
  });
});
