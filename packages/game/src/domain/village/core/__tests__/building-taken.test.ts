import { describe, expect, it } from 'vitest';
import { looseGrainKg } from '../../fields/grain-pits';
import { addCraftRaw } from '../../crafts/craft-raw';
import { villageGoodStock } from '../../trade/trade';
import type { VillageState } from '../../types';
import { applyBuildingTaken, mergeBuildingTaken } from '../building-taken';
import { buildingStock } from '../building-stores';
import { DAY, manorVillage, ref } from './building-fixtures';

// Schránka vzatého vybavení budovy (plán Dobývání budov, úloha 1).

/** Ves s jednou zapečetěnou jámou s `kg` zrna (zrno v jámě je ve `storesKg`). */
function withSealedPit(state: VillageState, kg: number): VillageState {
  state.grainPits = [
    {
      id: 90,
      x: 0,
      z: 0,
      capacityKg: kg,
      grainKg: kg,
      state: 'sealed',
      dugDay: DAY - 100,
      filledDay: DAY - 50,
    },
  ];
  return state;
}

describe('applyBuildingTaken', () => {
  it('dvorec – mince, meče a obilí ubudou, zbytek je dál vsi', () => {
    const s = manorVillage();
    const ev = applyBuildingTaken(s, DAY, {
      journeyId: 'j',
      building: ref(1),
      goods: { coins: 5, swords: 2, grain: 20 },
    });
    expect(s.coins).toBe(7);
    expect(villageGoodStock(s, 'swords', DAY)).toBe(0);
    expect(s.storesKg).toBeCloseTo(4980);
    expect(ev).toEqual([
      {
        day: DAY,
        kind: 'building-taken',
        building: ref(1),
        what: 'manor',
        goods: { coins: 5, swords: 2, grain: 20 },
      },
    ]);
  });

  it('chce víc, než ves má – ubude a do kroniky jde jen to, co měla', () => {
    const s = manorVillage();
    const ev = applyBuildingTaken(s, DAY, {
      journeyId: 'j',
      building: ref(1),
      goods: { coins: 50 },
    });
    expect(s.coins ?? 0).toBe(0);
    expect(ev[0]).toMatchObject({ goods: { coins: 12 } });
  });

  it('kovárna – hřivny ze zásoby vsi, ruda z dílny, houba ze zásob řemesel', () => {
    const s = manorVillage();
    applyBuildingTaken(s, DAY, {
      journeyId: 'j',
      building: ref(5),
      goods: { ironBars: 20 },
      raw: { oreKg: 30, bloomKg: 3 },
    });
    expect(s.crafts?.ironBarsKg).toBe(20);
    expect(s.dwellings.find((d) => d.id === 5)!.workshop!.oreKg).toBe(0);
    expect(s.crafts?.bloomKg).toBe(3);
  });

  it('uhlíř – uhlí z jeho milířů, uhlí kováře beze změny', () => {
    const s = manorVillage();
    const kg = buildingStock(s, DAY, ref(7)).goods.charcoal ?? 0;
    expect(kg).toBeGreaterThan(0);
    applyBuildingTaken(s, DAY, { journeyId: 'j', building: ref(7), goods: { charcoal: kg } });
    expect(buildingStock(s, DAY, ref(7)).goods.charcoal ?? 0).toBe(0);
    expect(s.crafts?.charcoalKg).toBe(20);
  });

  it('kostel – svíčky a víno', () => {
    const s = manorVillage();
    applyBuildingTaken(s, DAY, {
      journeyId: 'j',
      building: { kind: 'church', churchId: 50 },
      goods: { wax: 2, wine: 10 },
    });
    expect(s.wares?.waxKg).toBe(1);
    expect(s.wineL).toBe(290);
  });

  it('zrno ze zapečetěných jam nebere', () => {
    const s = withSealedPit(manorVillage(), 1000);
    const loose = looseGrainKg(s);
    applyBuildingTaken(s, DAY, { journeyId: 'j', building: ref(1), goods: { grain: 99999 } });
    expect(s.storesKg).toBeCloseTo(5000 - loose);
  });

  it('budova nestojí – nic, bez kroniky', () => {
    const s = manorVillage();
    expect(
      applyBuildingTaken(s, DAY, { journeyId: 'j', building: ref(99), goods: { coins: 5 } }),
    ).toEqual([]);
    expect(s.coins).toBe(12);
  });

  it('snědené – zápis s eaten; dva zápisy téhož dne a budovy – jeden řádek', () => {
    const s = manorVillage();
    const a = applyBuildingTaken(s, DAY, {
      journeyId: 'j',
      building: ref(2),
      goods: { grain: 5 },
      eaten: true,
    });
    const b = applyBuildingTaken(s, DAY, {
      journeyId: 'j',
      building: ref(2),
      goods: { grain: 3 },
      eaten: true,
    });
    expect(mergeBuildingTaken([...a, ...b])).toEqual([
      {
        day: DAY,
        kind: 'building-taken',
        building: ref(2),
        what: 'dwelling',
        goods: { grain: 8 },
        eaten: true,
      },
    ]);
  });
});

describe('addCraftRaw', () => {
  it('kořist doma – houba a hroty do zásob řemesel, ruda do první kovárny, bez hrnčíře se hlína uloží', () => {
    const s = manorVillage();
    expect(addCraftRaw(s, { bloomKg: 2, arrowheads: 10, oreKg: 5, clayKg: 40 })).toEqual({
      bloomKg: 2,
      arrowheads: 10,
      oreKg: 5,
      clayKg: 40,
    });
    expect(s.crafts?.bloomKg).toBe(8);
    expect(s.crafts?.arrowheads).toBe(10);
    expect(s.dwellings.find((d) => d.id === 5)!.workshop!.oreKg).toBe(35);
    expect(s.rawStore).toEqual({ clayKg: 40 });
  });
});
