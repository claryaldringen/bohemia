import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { foundVillage } from '../../core/actions';
import { advanceVillage } from '../../core/simulate';
import { summarizeVillage } from '../../core/summary';
import { SMALL_GAME, WILDLIFE_CAPS } from '../../rules/rules-wildlife';
import { smallGameDay, smallGameOutlookKg } from '../small-game';
import { withWildlife, wildlifeYearDay } from '../wildlife';
import type { SmallGameState, VillageState } from '../../types';

// Výhled nasycení s odhadem zítřejšího úlovku (diet.md – Co hráč vidí; Martin 8. 12. 2026: „Ano“
// k návrhu Clauda): zítřejší ryby a oka se chytají až z volné práce zítřka – výhled je odhadne
// průměrem úlovku posledních 7 dní. Jen pohled – simulace úlovek posledních dní nečte.

const at = (year: number, month: number, day: number): number => dayIndexOf({ year, month, day });
const SUMMER = at(601, 7, 10);
const WINTER = at(601, 1, 10);

/** Ves se zvěří na stropu (výchozí krajina: voda 2,5 ha, 2 tůně, 120 ha luk) založená v den `day`. */
function village(day: number): VillageState {
  return withWildlife(
    foundVillage({ seed: 7, day, dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
    null,
  );
}

type Recent = NonNullable<SmallGameState['recent']>;

function withRecent(s: VillageState, recent: Recent): VillageState {
  s.wildlife!.smallGame = {
    today: null,
    year: { fishKg: 0, hares: 0, meatKg: 0, days: 0 },
    recent,
  };
  return s;
}

/** Ryby `kg` masa denně za posledních 7 dní před dnem `day` (dnešek je `day − 1`). */
const fishWeek = (day: number, kg: number): Recent =>
  Array.from({ length: SMALL_GAME.outlookDays }, (_, i) => ({
    day: day - 1 - i,
    kind: 'fish' as const,
    meatKg: kg,
  }));

describe('odhad zítřejšího úlovku – průměr posledních 7 dní', () => {
  it('ryby: úlovek ve 7 dnech před zítřkem ÷ 7, starší dny a jiný druh se nepočítají', () => {
    const tomorrow = SUMMER + 1;
    const s = withRecent(village(SUMMER), [
      { day: tomorrow - 8, kind: 'fish', meatKg: 100 },
      { day: tomorrow - 7, kind: 'fish', meatKg: 7 },
      { day: tomorrow - 3, kind: 'fish', meatKg: 7 },
      { day: tomorrow - 2, kind: 'snare', meatKg: 50 },
      { day: tomorrow - 1, kind: 'fish', meatKg: 14 },
    ]);
    expect(smallGameOutlookKg(s, tomorrow)).toEqual({ fishKg: 4, gameKg: 0 });
  });

  it('oka v zimě: maso zajíců je zvěřina', () => {
    const tomorrow = WINTER + 1;
    const s = withRecent(village(WINTER), [
      { day: tomorrow - 1, kind: 'snare', meatKg: 7 },
      { day: tomorrow - 2, kind: 'snare', meatKg: 7 },
    ]);
    expect(smallGameOutlookKg(s, tomorrow)).toEqual({ fishKg: 0, gameKg: 2 });
  });

  it('zítra se nechytá (ryby na polovině stropu) → odhad 0', () => {
    const tomorrow = SUMMER + 1;
    const s = withRecent(village(SUMMER), fishWeek(tomorrow, 7));
    s.wildlife!.fishKg =
      s.wildlife!.land.waterHa * WILDLIFE_CAPS.fishKgPerHa * SMALL_GAME.minStockShare;
    expect(smallGameOutlookKg(s, tomorrow)).toEqual({ fishKg: 0, gameKg: 0 });
  });

  it('ves bez úlovku a bez zvěře → 0', () => {
    const s = village(SUMMER);
    expect(smallGameOutlookKg(s, SUMMER + 1)).toEqual({ fishKg: 0, gameKg: 0 });
    delete s.wildlife;
    expect(smallGameOutlookKg(s, SUMMER + 1)).toEqual({ fishKg: 0, gameKg: 0 });
  });
});

describe('úlovek posledních dní ve stavu vsi', () => {
  it('chytání dne zapíše maso dne a drží jen posledních 7 dní; bez úlovku část zmizí', () => {
    const s = village(SUMMER);
    const meat: number[] = [];
    for (let d = 0; d < 10; d++) {
      const before = s.wildlife!.smallGame?.year.meatKg ?? 0;
      smallGameDay(s, SUMMER + d, 5);
      meat.push(s.wildlife!.smallGame!.year.meatKg - before);
    }
    expect(meat.every((kg) => kg > 0)).toBe(true);
    const recent = s.wildlife!.smallGame!.recent ?? [];
    expect(recent.map((r) => [r.day, r.kind])).toEqual(
      meat.slice(3).map((_, i) => [SUMMER + 3 + i, 'fish']),
    );
    recent.forEach((r, i) => expect(r.meatKg).toBeCloseTo(meat[3 + i]!, 9));
    // bez volné práce se nechytá – staré dny vypadnou, po týdnu část stavu zmizí
    smallGameDay(s, SUMMER + 12, 0);
    expect(s.wildlife!.smallGame!.recent?.map((r) => r.day)).toEqual([
      SUMMER + 6,
      SUMMER + 7,
      SUMMER + 8,
      SUMMER + 9,
    ]);
    smallGameDay(s, SUMMER + 20, 0);
    expect(s.wildlife!.smallGame!.recent).toBeUndefined();
  });

  it('1. 5. (nový rok kvóty) úlovek posledních dní zůstane', () => {
    const may = at(601, 5, 1);
    const s = withRecent(village(may - 1), fishWeek(may, 7));
    wildlifeYearDay(s, may, null);
    expect(s.wildlife!.smallGame!.recent).toEqual(fishWeek(may, 7));
  });

  it('simulace úlovek posledních dní nečte – ves s ním žije stejně jako bez něj', () => {
    const day = at(601, 7, 1);
    const strip = (s: VillageState): VillageState => {
      const copy = structuredClone(s);
      if (copy.wildlife?.smallGame) delete copy.wildlife.smallGame.recent;
      return copy;
    };
    const plain = advanceVillage(village(day), day + 20, null);
    const marked = advanceVillage(
      withRecent(village(day), [{ day: day - 1, kind: 'fish', meatKg: 500 }]),
      day + 20,
      null,
    );
    expect(plain.wildlife?.smallGame?.year.meatKg ?? 0).toBeGreaterThan(0);
    expect(strip(marked)).toStrictEqual(strip(plain));
  });
});

describe('výhled nasycení (lišta) s odhadem úlovku', () => {
  it('rybařící ves: řádek Ryby z odhadu a nasycení vyšší o odhad', () => {
    const plain = summarizeVillage(village(SUMMER), SUMMER);
    const fishing = summarizeVillage(withRecent(village(SUMMER), fishWeek(SUMMER + 1, 7)), SUMMER);
    expect(plain.satiationParts.fish).toBe(0);
    expect(fishing.satiationParts.fish).toBeGreaterThan(0);
    expect(fishing.satiation).toBeGreaterThan(plain.satiation);
    const total = Object.values(fishing.satiationParts).reduce((sum, part) => sum + part, 0);
    expect(total).toBeCloseTo(fishing.satiation, 12);
  });

  it('ves bez úlovku posledních 7 dní: výhled beze změny', () => {
    const plain = summarizeVillage(village(SUMMER), SUMMER);
    const stale = summarizeVillage(
      withRecent(village(SUMMER), [{ day: SUMMER - 7, kind: 'fish', meatKg: 70 }]),
      SUMMER,
    );
    expect(stale.satiation).toBe(plain.satiation);
    expect(stale.satiationParts).toEqual(plain.satiationParts);
  });
});
