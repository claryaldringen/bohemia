import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { foundVillage } from '../actions';
import { isCaptured, outOfUse } from '../../buildings/disused';
import { buildingStock } from '../building-stores';
import { churchStock } from '../church-stores';
import { houseStock } from '../house-stores';
import { defaultChurchDims } from '../../buildings/church-geometry';
import { CAPTURE } from '../../rules';
import { ARROWS_PER_BUNDLE } from '../../trade/trade';
import type {
  BuildingCapture,
  BuildingGoods,
  CaptureRef,
  Church,
  Craft,
  Dwelling,
  Person,
  VillageState,
  Workshop,
} from '../../types';
import { withBuiltFirstDwelling, withoutSmallGame } from '../../__tests__/village-fixtures';

// Zásoby budovy (plán Dobývání budov, úloha 1; building-capture.md – Co se vyplení): jídlo domu jako
// dnes, dílna navíc výrobky svého řemesla (sdílená zásoba vsi stejným dílem mezi stojící dílny),
// dvorec mince a zbroj, kostel svíčky a víno; obsazená budova drží `captured.held`.

const FOUNDED = dayIndexOf({ year: 500, month: 1, day: 1 });
const DAY = dayIndexOf({ year: 510, month: 1, day: 15 });

function workshop(craft: Craft, extra: Partial<Workshop> = {}): Workshop {
  return { craft, felling: null, fuelKg: 0, activity: 'producing', ...extra };
}

function house(id: number, x: number, extra: Partial<Dwelling> = {}): Dwelling {
  return {
    id,
    type: 'polozemnice',
    builtDay: FOUNDED,
    condition: 1,
    position: { x, z: 0, rotation: 0 },
    ...extra,
  };
}

function adult(id: number, dwellingId: number, sex: 'male' | 'female'): Person {
  return { id, bornDay: DAY - 30 * 365, dwellingId, sex };
}

function church(): Church {
  return {
    id: 50,
    type: 'chancel',
    dims: defaultChurchDims('chancel'),
    position: { x: 300, z: 0, rotation: 0 },
    finishedDay: FOUNDED,
    priestId: 3,
  };
}

function capture(held: BuildingGoods): BuildingCapture {
  return { houseId: 'rod-cizi', journeyId: 'vyprava-1', day: DAY - 1, held };
}

/**
 * Ves: dvorec (1), kovárny 5 a 6, uhlíř 7 (jeden vypálený milíř o jednom buku = 120 kg), rýžovník 8
 * a šperkař 9 a chalupa 2–4; kostel 50. Hřivny 40, uhlí kováře 20, zlato 10, mince 12, meče 2,
 * luky 3, 2 svazky šípů (= 2 × toulec šípů).
 */
function manorVillage(): VillageState {
  const base = withBuiltFirstDwelling(
    foundVillage({ seed: 11, day: FOUNDED, dwellingPosition: { x: -500, z: 0, rotation: 0 } }),
  );
  base.dwellings = [
    house(1, 0, { type: 'dvorec' }),
    house(2, 40),
    house(3, 80),
    house(4, 120),
    house(5, 160, { workshop: workshop('smith', { oreKg: 30 }) }),
    house(6, 200, { workshop: workshop('smith', { oreKg: 10 }) }),
    house(7, 240, {
      workshop: workshop('burner', {
        kilns: [
          {
            site: null,
            trees: [{ id: null, cost: 1 }],
            stage: 'draw',
            prepared: 1,
            done: 0,
          },
        ],
      }),
    }),
    house(8, 280, { workshop: workshop('panner') }),
    house(9, 320, { workshop: workshop('jeweller') }),
  ];
  base.manorId = 1;
  base.people = [
    adult(1, 1, 'male'),
    adult(2, 1, 'female'),
    adult(3, 2, 'male'),
    adult(4, 2, 'female'),
    adult(5, 3, 'male'),
    adult(6, 3, 'female'),
    adult(7, 4, 'male'),
    adult(8, 4, 'female'),
    adult(9, 5, 'male'),
    adult(10, 6, 'male'),
    adult(11, 7, 'male'),
    adult(12, 8, 'male'),
    adult(13, 9, 'male'),
  ];
  base.storesKg = 5000;
  base.grainPits = [];
  delete base.reservedSeedKg;
  delete base.livestock;
  delete base.slaughterMeatKg;
  base.wineL = 300;
  base.wares = { hides: 0, sheepFurs: 0, wildFurs: 0, honeyKg: 0, waxKg: 3 };
  base.crafts = { charcoalKg: 20, potteryKg: 0, ironBarsKg: 40, bloomKg: 6, woodToolsKg: 0 };
  base.gold = 10;
  base.coins = 12;
  base.arms = { swords: 2, bows: 3, arrows: 2 * ARROWS_PER_BUNDLE };
  base.churches = [church()];
  return withoutSmallGame(base);
}

const ref = (dwellingId: number): CaptureRef => ({ kind: 'dwelling', dwellingId });

describe('buildingStock', () => {
  it('obydlí – jídlo jako dnes', () => {
    const s = manorVillage();
    const g = buildingStock(s, DAY, ref(3)).goods;
    const food = houseStock(s, DAY, 3);
    expect(g.grain).toBeCloseTo(food.grainKg);
    expect(g.legumes ?? 0).toBeCloseTo(food.legumesKg);
    expect(g.wine ?? 0).toBeCloseTo(food.wineL);
    expect(g.grain).toBeGreaterThan(0);
    expect(g.coins).toBeUndefined();
    expect(g.ironBars).toBeUndefined();
    expect(buildingStock(s, DAY, ref(3)).raw).toBeUndefined();
  });

  it('dvě kovárny – každá polovinu hřiven a uhlí u kovárny, rudu svou', () => {
    const s = manorVillage();
    expect(buildingStock(s, DAY, ref(5))).toMatchObject({
      goods: { ironBars: 20, charcoal: 10 },
      raw: { oreKg: 30, bloomKg: 3 },
    });
    expect(buildingStock(s, DAY, ref(6))).toMatchObject({
      goods: { ironBars: 20, charcoal: 10 },
      raw: { oreKg: 10, bloomKg: 3 },
    });
  });

  it('uhlíř – uhlí svých milířů', () =>
    expect(buildingStock(manorVillage(), DAY, ref(7)).goods.charcoal).toBe(120));

  it('zlato – rýžovník a šperkař stejným dílem', () => {
    const s = manorVillage();
    expect(buildingStock(s, DAY, ref(8)).goods.gold).toBe(5);
    expect(buildingStock(s, DAY, ref(9)).goods.gold).toBe(5);
  });

  it('ves bez lukaře – luky a šípy ve dvorci', () =>
    expect(buildingStock(manorVillage(), DAY, ref(1)).goods).toMatchObject({
      bows: 3,
      arrowBundles: 2,
    }));

  it('dvorec – mince a zbroj', () =>
    expect(buildingStock(manorVillage(), DAY, ref(1)).goods).toMatchObject({
      coins: 12,
      swords: 2,
    }));

  it('lukař ve vsi – luky a šípy má jeho dílna, ne dvorec', () => {
    const s = manorVillage();
    s.dwellings.push(house(10, 360, { workshop: workshop('bowyer') }));
    expect(buildingStock(s, DAY, ref(10)).goods).toMatchObject({ bows: 3, arrowBundles: 2 });
    expect(buildingStock(s, DAY, ref(1)).goods.bows).toBeUndefined();
  });

  it('dvorec ve vsi bez dílen zlata, kováře a lukaře drží každou sdílenou zásobu jen jednou', () => {
    const s = manorVillage();
    s.dwellings = s.dwellings.filter(
      (d) => d.workshop === undefined || d.workshop.craft === 'burner',
    );
    s.crafts = { ...s.crafts!, arrowheads: 9 };
    const manor = buildingStock(s, DAY, ref(1));
    expect(manor.goods.gold).toBe(10);
    expect(manor.goods).toMatchObject({ ironBars: 40, charcoal: 20, bows: 3, arrowBundles: 2 });
    expect(manor.raw).toEqual({ bloomKg: 6, arrowheads: 9 });
  });

  it('kostel – svíčky a víno jako dnes', () => {
    const s = manorVillage();
    const stock = churchStock(s, DAY, 50);
    expect(stock.waxKg).toBeGreaterThan(0);
    expect(buildingStock(s, DAY, { kind: 'church', churchId: 50 }).goods).toEqual({
      wax: stock.waxKg,
      wine: stock.wineL,
    });
  });

  it('obsazená kovárna se do dílu nepočítá', () => {
    const s1 = manorVillage();
    s1.dwellings.find((d) => d.id === 6)!.captured = capture({ goods: { ironBars: 20 } });
    expect(buildingStock(s1, DAY, ref(5)).goods.ironBars).toBe(40);
    expect(buildingStock(s1, DAY, ref(5)).goods.charcoal).toBe(20);
  });

  it('obsazená budova – co v ní zůstalo', () => {
    const s2 = manorVillage();
    const s2held: BuildingGoods = { goods: { ironBars: 7, grain: 12.5 }, raw: { oreKg: 4 } };
    s2.dwellings.find((d) => d.id === 6)!.captured = capture(s2held);
    const got = buildingStock(s2, DAY, ref(6));
    expect(got).toEqual(s2held);
    // kopie – změna výsledku nesmí změnit uložený stav
    got.goods.ironBars = 0;
    expect(s2.dwellings.find((d) => d.id === 6)!.captured!.held.goods.ironBars).toBe(7);
  });

  it('obsazený kostel – co v něm zůstalo', () => {
    const s = manorVillage();
    s.churches = [{ ...church(), captured: capture({ goods: { wax: 1 } }) }];
    expect(buildingStock(s, DAY, { kind: 'church', churchId: 50 })).toEqual({ goods: { wax: 1 } });
  });

  it('budova, která nestojí, nedrží nic', () => {
    const s = manorVillage();
    expect(buildingStock(s, DAY, ref(99))).toEqual({ goods: {} });
    expect(buildingStock(s, DAY, { kind: 'church', churchId: 99 })).toEqual({ goods: {} });
  });

  it('zrno, které lidé odnesli při útěku, se odečte', () => {
    const s = manorVillage();
    const full = buildingStock(s, DAY, ref(3)).goods.grain!;
    const kept = buildingStock(s, DAY, ref(3), { keptGrainKg: 500 }).goods.grain!;
    expect(kept).toBeCloseTo(houseStock(s, DAY, 3, { keptGrainKg: 500 }).grainKg);
    expect(kept).toBeLessThan(full);
  });

  it('opuštěná kovárna se do dílu také nepočítá', () => {
    const s = manorVillage();
    s.dwellings.find((d) => d.id === 6)!.disusedDay = DAY - 5;
    expect(buildingStock(s, DAY, ref(5)).goods.ironBars).toBe(40);
  });

  it('bez stojící kovárny hřivny a houba leží ve dvorci', () => {
    const s = manorVillage();
    for (const id of [5, 6]) {
      s.dwellings.find((d) => d.id === id)!.captured = capture({ goods: {} });
    }
    const manor = buildingStock(s, DAY, ref(1));
    expect(manor.goods).toMatchObject({ ironBars: 40, charcoal: 20 });
    expect(manor.raw).toEqual({ bloomKg: 6 });
  });
});

describe('isCaptured a outOfUse', () => {
  it('obsazená i opuštěná budova se nepoužívá', () => {
    const held = capture({ goods: {} });
    expect(isCaptured(undefined)).toBe(false);
    expect(isCaptured({})).toBe(false);
    expect(isCaptured({ captured: held })).toBe(true);
    expect(outOfUse(undefined)).toBe(false);
    expect(outOfUse({})).toBe(false);
    expect(outOfUse({ disusedDay: 3 })).toBe(true);
    expect(outOfUse({ captured: held })).toBe(true);
  });
});

describe('CAPTURE', () => {
  it('suroviny dílny, které nejsou zboží, drží kovář, hrnčíř, lukař a tesař', () => {
    expect(CAPTURE.craftRaw.smith).toEqual(['oreKg', 'bloomKg']);
    expect(CAPTURE.craftRaw.potter).toEqual(['clayKg']);
    expect(CAPTURE.craftRaw.bowyer).toEqual(['arrowheads']);
    expect(CAPTURE.craftRaw.carpenter).toEqual(['timber']);
    expect(CAPTURE.npcOrder).toEqual(['workshop', 'manor', 'dwelling']);
  });
});
