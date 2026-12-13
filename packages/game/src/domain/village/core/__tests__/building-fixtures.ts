import { dayIndexOf } from '../../../calendar';
import { foundVillage } from '../actions';
import { defaultChurchDims } from '../../buildings/church-geometry';
import { ARROWS_PER_BUNDLE } from '../../trade/trade';
import type {
  CaptureRef,
  Church,
  Craft,
  Dwelling,
  Person,
  VillageState,
  Workshop,
} from '../../types';
import { withBuiltFirstDwelling, withoutSmallGame } from '../../__tests__/village-fixtures';

// Fixtura vsi s dvorcem, dílnami a kostelem pro testy zásob budov (plán Dobývání budov, úloha 1).

export const FOUNDED = dayIndexOf({ year: 500, month: 1, day: 1 });
export const DAY = dayIndexOf({ year: 510, month: 1, day: 15 });

export function workshop(craft: Craft, extra: Partial<Workshop> = {}): Workshop {
  return { craft, felling: null, fuelKg: 0, activity: 'producing', ...extra };
}

export function house(id: number, x: number, extra: Partial<Dwelling> = {}): Dwelling {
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

/**
 * Ves: dvorec (1), kovárny 5 a 6, uhlíř 7 (jeden vypálený milíř o jednom buku = 120 kg), rýžovník 8
 * a šperkař 9 a chalupa 2–4; kostel 50. Hřivny 40, uhlí kováře 20, zlato 10, mince 12, meče 2,
 * luky 3, 2 svazky šípů (= 2 × toulec šípů).
 */
export function manorVillage(): VillageState {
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

export const ref = (dwellingId: number): CaptureRef => ({ kind: 'dwelling', dwellingId });
