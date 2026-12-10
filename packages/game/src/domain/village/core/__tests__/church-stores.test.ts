import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { foundVillage } from '../actions';
import { churchStock, churchWineShare } from '../church-stores';
import { houseShares } from '../house-stores';
import { defaultChurchDims } from '../../buildings/church-geometry';
import { drinkingNeedL } from '../../trade/wine-need';
import type { Church, ChurchType, Dwelling, Person, VillageState } from '../../types';
import { withBuiltFirstDwelling, withoutSmallGame } from '../../__tests__/village-fixtures';

// Svíčky a víno v kostele (plán 2026-12-10-church-attack – Otázka 1, návrh Clauda 10. 12. 2026):
// jako zásoby domu podle toho, kdo co spotřebuje – kostel drží díl vosku podle svých svíček a díl
// vína podle přijímání; domy mají víno bez dílu kostelů.

const FOUNDED = dayIndexOf({ year: 500, month: 1, day: 1 });
const WINTER = dayIndexOf({ year: 510, month: 1, day: 15 });

function house(id: number, x: number, type: Dwelling['type'] = 'polozemnice'): Dwelling {
  return { id, type, builtDay: FOUNDED, condition: 1, position: { x, z: 0, rotation: 0 } };
}

function adult(id: number, dwellingId: number, sex: 'male' | 'female', spouseId?: number): Person {
  return {
    id,
    bornDay: WINTER - 30 * 365,
    dwellingId,
    sex,
    ...(spouseId === undefined ? {} : { spouseId }),
  };
}

function church(type: ChurchType = 'chancel', extra: Partial<Church> = {}): Church {
  return {
    id: 50,
    type,
    dims: defaultChurchDims(type),
    position: { x: 300, z: 0, rotation: 0 },
    finishedDay: FOUNDED,
    // kněz – vesničan 3 (stačí, že žije)
    priestId: 3,
    ...extra,
  };
}

/** Ves: dvorec (1) s rodem vojvody, dvě chalupy, 3 kg vosku a 300 l vína; kostel podle zadání. */
function churchVillage(churches: Church[] = [church()]): VillageState {
  const base = withBuiltFirstDwelling(
    foundVillage({ seed: 11, day: FOUNDED, dwellingPosition: { x: -500, z: 0, rotation: 0 } }),
  );
  base.dwellings = [house(1, 0, 'dvorec'), house(2, 40), house(3, 80)];
  base.manorId = 1;
  base.people = [
    adult(1, 1, 'male', 2),
    adult(2, 1, 'female', 1),
    adult(3, 2, 'male'),
    adult(4, 2, 'female'),
    adult(5, 3, 'male'),
    adult(6, 3, 'female'),
  ];
  base.storesKg = 5000;
  base.grainPits = [];
  delete base.reservedSeedKg;
  delete base.livestock;
  delete base.slaughterMeatKg;
  base.wineL = 300;
  base.wares = { hides: 0, sheepFurs: 0, wildFurs: 0, honeyKg: 0, waxKg: 3 };
  if (churches.length > 0) base.churches = churches;
  return withoutSmallGame(base);
}

describe('svíčky a víno kostela (churchStock)', () => {
  it('svíčky podle spotřeby: kostel 2 kg ročně, dvorec 1 kg, ves 3 kg → v kostele 2 kg', () => {
    expect(churchStock(churchVillage(), WINTER, 50).waxKg).toBeCloseTo(2, 9);
    // bazilika pálí 4 kg ročně – z 5 kg vosku drží 4 kg
    const basilica = churchVillage([church('basilica')]);
    basilica.wares!.waxKg = 5;
    expect(churchStock(basilica, WINTER, 50).waxKg).toBeCloseTo(4, 9);
  });

  it('víno podle přijímání: 10 l ročně proti pití → podíl přijímání ÷ (přijímání + pití)', () => {
    const state = churchVillage();
    const drink = drinkingNeedL(state, WINTER);
    expect(drink).toBeGreaterThan(0);
    const share = 10 / (10 + drink);
    expect(churchWineShare(state, WINTER)).toBeCloseTo(share, 12);
    expect(churchStock(state, WINTER, 50).wineL).toBeCloseTo(300 * share, 9);
  });

  it('víno domů + kostelů = víno vsi (ves s kostelem i bez)', () => {
    for (const churches of [[church()], [church(), { ...church(), id: 51 }], []]) {
      const state = churchVillage(churches);
      const houses = [...houseShares(state, WINTER).values()].reduce((s, x) => s + x.wineL, 0);
      expect(houses + churchWineShare(state, WINTER)).toBeCloseTo(1, 12);
      const inChurches = churches.reduce((s, c) => s + churchStock(state, WINTER, c.id).wineL, 0);
      expect(inChurches).toBeCloseTo(300 * churchWineShare(state, WINTER), 9);
    }
    expect(churchWineShare(churchVillage([]), WINTER)).toBe(0);
  });

  it('kostel bez kněze, bez střechy nebo neznámý – nic; vosk a víno jsou celé domů', () => {
    const none = { waxKg: 0, wineL: 0 };
    const noPriest = churchVillage([church('chancel', { priestId: undefined })]);
    expect(churchStock(noPriest, WINTER, 50)).toEqual(none);
    expect(churchWineShare(noPriest, WINTER)).toBe(0);
    const burned = churchVillage([church('chancel', { roofBurnedDay: WINTER - 1 })]);
    expect(churchStock(burned, WINTER, 50)).toEqual(none);
    expect(churchWineShare(burned, WINTER)).toBe(0);
    expect(churchStock(churchVillage(), WINTER, 99)).toEqual(none);
  });
});
