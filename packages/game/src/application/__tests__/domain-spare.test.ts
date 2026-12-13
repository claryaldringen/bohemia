import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../domain/calendar';
import { villageBalance, villageSpare } from '../../domain/vassalage/spare';
import { noMacroGoods } from '../../domain/vassalage/macro';
import { foundVillage } from '../../domain/village/core/actions';
import { withBuiltFirstDwelling } from '../../domain/village/__tests__/village-fixtures';
import type { VillageState } from '../../domain/village/types';
import { domainSpareOutlook, type HouseSpareDeps } from '../house-spare';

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
): HouseSpareDeps {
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
  } as unknown as HouseSpareDeps;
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

  it('roční přebytek se zatím nepočítá – hodnoty jsou null', async () => {
    const out = await domainSpareOutlook(deps(village(), 0, true, village()), {
      playerId: 'p',
      mode: 'yearly',
    });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.mode).toBe('yearly');
    expect(out.spare).toBeNull();
    expect(out.villages.map((v) => v.spare)).toEqual([null, null]);
  });
});
