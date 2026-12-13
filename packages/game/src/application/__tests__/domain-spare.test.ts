import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../domain/calendar';
import { villageBalance, villageSpare } from '../../domain/vassalage/spare';
import { villageInventory } from '../../domain/vassalage/stock';
import { noMacroGoods, type MacroSpare } from '../../domain/vassalage/macro';
import { foundVillage } from '../../domain/village/core/actions';
import { withBuiltFirstDwelling } from '../../domain/village/__tests__/village-fixtures';
import type { VillageState } from '../../domain/village/types';
import { domainSpareOutlook, type DomainSpareDeps, type HouseSpareDeps } from '../house-spare';
import type { VillageYearLog } from '../villages';

// Přebytek domény (záložka Doména – Martin 13. 12. 2026): vlastní vsi rodu bez dopravy, bez dávek
// pánům.

const DAY = dayIndexOf({ year: 600, month: 11, day: 1 });

function village(): VillageState {
  const s = withBuiltFirstDwelling(
    foundVillage({ seed: 11, day: DAY, dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
  );
  s.lastDay = DAY;
  s.storesKg = 4_345;
  s.woodLogs = 3_655;
  return s;
}

function deps(
  state: VillageState,
  lordLogs: number,
  house = true,
  extra?: VillageState,
): HouseSpareDeps & DomainSpareDeps {
  const tribute = {
    ...noMacroGoods(),
    logs: lordLogs,
    people: { families: 0, men: 0, women: 0 },
    laborDays: 0,
  };
  return {
    houses: { activeOf: async () => (house ? { id: 'me' } : null) },
    settlements: { listActive: async () => [{ id: 's1', worldCell: { x: 1, y: 1 } }] },
    villages: {
      listBySettlement: async () => [
        ...(extra ? [{ id: 'v2', name: 'Zadní', state: extra }] : []),
        { id: 'v1', name: 'Přední', state },
      ],
    },
    vassalages: {
      activeOf: async () => [
        { vassalHouseId: 'me', lordHouseId: 'lord', terms: { tribute } },
        { vassalHouseId: 'son', lordHouseId: 'me', terms: { tribute } },
      ],
    },
    villageYears: { stocksOf: async () => [] },
  } as unknown as HouseSpareDeps & DomainSpareDeps;
}

describe('domainSpareOutlook', () => {
  it('sečte přebytek vsí rodu a odečte dávky pánům, ne vazalů', async () => {
    const s = village();
    const out = await domainSpareOutlook(deps(s, 10), { playerId: 'p' });
    expect(out.ok && out.spare?.logs).toBe(villageSpare(s, DAY).logs - 10);
  });

  it('bez živého rodu vrátí důvod', async () => {
    const out = await domainSpareOutlook(deps(village(), 0, false), { playerId: 'p' });
    expect(out.ok).toBe(false);
  });

  it('vrátí řádek každé živé vsi (seřazené podle jména) a součet po dávkách pánům', async () => {
    const a = village();
    const b = village();
    b.woodLogs = 100;
    const out = await domainSpareOutlook(deps(a, 10, true, b), { playerId: 'p' });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.villages.map((v) => v.name)).toEqual(['Přední', 'Zadní']);
    expect(out.villages[0]?.spare?.logs).toBe(villageSpare(a, DAY).logs);
    expect(out.villages[1]?.spare?.logs).toBe(villageSpare(b, DAY).logs);
    // řádky jsou hrubé, součet je po odečtu dávek pánům
    expect(out.spare?.logs).toBe(villageSpare(a, DAY).logs + villageSpare(b, DAY).logs - 10);
  });

  it('vymřelou ves mezi řádky nedá', async () => {
    const dead = village();
    dead.extinctDay = DAY;
    const out = await domainSpareOutlook(deps(village(), 0, true, dead), { playerId: 'p' });
    expect(out.ok && out.villages.map((v) => v.villageId)).toEqual(['v1']);
  });

  it('ves pod pojistkou má v Doméně záporné obilí, villageSpare u ní zůstane 0', async () => {
    const poor = village();
    poor.storesKg = 0;
    expect(villageSpare(poor, DAY).grainKg).toBe(0);
    const out = await domainSpareOutlook(deps(poor, 0), { playerId: 'p' });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.villages[0]?.spare?.grainKg).toBe(villageBalance(poor, DAY).grainKg);
    expect(out.villages[0]?.spare?.grainKg).toBeLessThan(0);
    // součet je bilance, schodek se neořízne
    expect(out.spare?.grainKg).toBe(villageBalance(poor, DAY).grainKg);
  });

  it('schodek jedné vsi se v součtu odečte od přebytku jiné', async () => {
    const poor = village();
    poor.storesKg = 0;
    const rich = village();
    const out = await domainSpareOutlook(deps(rich, 0, true, poor), { playerId: 'p' });
    expect(out.ok && out.spare?.grainKg).toBe(
      villageBalance(poor, DAY).grainKg + villageBalance(rich, DAY).grainKg,
    );
  });

  describe('roční přírůstek (Martin 13. 12. 2026: „prostě spočítej přírůstek obce za rok“)', () => {
    const stockOf = (grainKg: number, men: number): MacroSpare => ({
      ...noMacroGoods(),
      grainKg,
      people: { families: 1, men, women: 2 },
      laborDays: 100,
    });
    /** Deník vsí: zásoby na konci roku podle vsi a roku. */
    function withLog(
      base: DomainSpareDeps,
      log: Record<string, Record<number, MacroSpare>>,
      calls: unknown[][] = [],
    ): DomainSpareDeps {
      const villageYears: VillageYearLog = {
        stocksOf: async (ids, from, to) => {
          calls.push([[...ids].sort(), from, to]);
          return ids.flatMap((villageId) =>
            Object.entries(log[villageId] ?? {})
              .map(([year, stock]) => ({ villageId, year: Number(year), stock }))
              .filter((r) => r.year >= from && r.year <= to),
          );
        },
      };
      return { ...base, villageYears };
    }

    it('minulý rok: zásoby na konci roku − na konci předchozího, součet vsí', async () => {
      const calls: unknown[][] = [];
      const d = withLog(
        deps(village(), 10, true, village()),
        {
          v1: { 598: stockOf(1_000, 4), 599: stockOf(1_600, 5) },
          v2: { 598: stockOf(500, 3), 599: stockOf(300, 3) },
        },
        calls,
      );
      const out = await domainSpareOutlook(d, { playerId: 'p', mode: 'yearly', year: 599 });
      expect(out.ok).toBe(true);
      if (!out.ok) return;
      expect(out.mode).toBe('yearly');
      expect(out.year).toBe(599);
      expect(out.currentYear).toBe(600);
      expect(calls).toEqual([[['v1', 'v2'], 598, 599]]);
      const byId = new Map(out.villages.map((v) => [v.villageId, v.spare]));
      expect(byId.get('v1')?.grainKg).toBe(600);
      expect(byId.get('v1')?.people.men).toBe(1);
      expect(byId.get('v2')?.grainKg).toBe(-200);
      // součet je jen přírůstek vsí – dávky pánům se neodečítají (už odešly ze zásob)
      expect(out.spare?.grainKg).toBe(400);
      expect(out.spare?.people.men).toBe(1);
      expect(out.spare?.laborDays).toBe(0);
    });

    it('letos zatím: dnešní zásoby − konec předchozího roku; ves bez záznamu je prázdná', async () => {
      const a = village();
      const d = withLog(deps(a, 0, true, village()), { v1: { 599: stockOf(4_000, 1) } });
      const out = await domainSpareOutlook(d, { playerId: 'p', mode: 'yearly', today: DAY });
      expect(out.ok).toBe(true);
      if (!out.ok) return;
      expect(out.year).toBe(600);
      expect(out.currentYear).toBe(600);
      const now = villageInventory(a, DAY);
      const v1 = out.villages.find((v) => v.villageId === 'v1')?.spare;
      expect(v1?.grainKg).toBe(now.grainKg - 4_000);
      expect(v1?.logs).toBe(now.logs);
      expect(out.villages.find((v) => v.villageId === 'v2')?.spare).toBeNull();
      expect(out.spare?.grainKg).toBe(now.grainKg - 4_000);
    });

    it('rok bez záznamů: prázdné řádky i součet', async () => {
      const d = withLog(deps(village(), 0, true, village()), {});
      const out = await domainSpareOutlook(d, { playerId: 'p', mode: 'yearly', year: 550 });
      expect(out.ok).toBe(true);
      if (!out.ok) return;
      expect(out.spare).toBeNull();
      expect(out.villages.map((v) => v.spare)).toEqual([null, null]);
    });

    it('rok po letošku se počítá jako letošek', async () => {
      const d = withLog(deps(village(), 0), {});
      const out = await domainSpareOutlook(d, { playerId: 'p', mode: 'yearly', year: 900 });
      expect(out.ok && out.year).toBe(600);
    });
  });
});
