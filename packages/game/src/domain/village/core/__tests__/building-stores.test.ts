import { describe, expect, it } from 'vitest';
import { buildingKind, buildingStock, enterableBuildings } from '../building-stores';
import { churchStock } from '../church-stores';
import { houseStock } from '../house-stores';
import { CAPTURE } from '../../rules';
import { DAY, house, manorVillage, ref, workshop } from './building-fixtures';

// Zásoby budovy (plán Dobývání budov, úloha 1; building-capture.md – Vybavení budovy): jídlo domu
// jako dnes, dílna navíc výrobky svého řemesla (sdílená zásoba vsi stejným dílem mezi stojící
// dílny), dvorec mince a zbroj, kostel svíčky a víno.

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
    s.dwellings = s.dwellings.filter((d) => d.id !== 5 && d.id !== 6);
    const manor = buildingStock(s, DAY, ref(1));
    expect(manor.goods).toMatchObject({ ironBars: 40, charcoal: 20 });
    expect(manor.raw).toEqual({ bloomKg: 6 });
  });
});

describe('CAPTURE', () => {
  it('suroviny dílny, které nejsou zboží, drží kovář, hrnčíř, lukař a tesař', () => {
    expect(CAPTURE.craftRaw.smith).toEqual(['oreKg', 'bloomKg']);
    expect(CAPTURE.craftRaw.potter).toEqual(['clayKg']);
    expect(CAPTURE.craftRaw.bowyer).toEqual(['arrowheads']);
    expect(CAPTURE.craftRaw.carpenter).toEqual(['timber']);
    expect(CAPTURE.npcOrder).toEqual(['church', 'manor', 'workshop', 'dwelling']);
  });
});

describe('pořadí a druh budov', () => {
  it('pořadí budov – kostel, dvorec, dílny, obydlí, v každém druhu podle id', () => {
    expect(enterableBuildings(manorVillage())).toEqual([
      { kind: 'church', churchId: 50 },
      ref(1),
      ref(5),
      ref(6),
      ref(7),
      ref(8),
      ref(9),
      ref(2),
      ref(3),
      ref(4),
    ]);
    expect(buildingKind(manorVillage(), ref(1))).toBe('manor');
    expect(buildingKind(manorVillage(), ref(5))).toBe('workshop');
  });

  it('bez osiva – jako plenění domu', () => {
    const s = manorVillage();
    s.reservedSeedKg = 400;
    expect(buildingStock(s, DAY, ref(2), { withoutSeed: true }).goods.grain).toBeCloseTo(
      houseStock(s, DAY, 2, { withoutSeed: true }).grainKg,
    );
  });

  it('kostel bez střechy se nepočítá', () => {
    const s = manorVillage();
    s.churches = [{ ...s.churches![0]!, roofBurnedDay: DAY - 1 }];
    expect(enterableBuildings(s).some((b) => b.kind === 'church')).toBe(false);
  });
});
