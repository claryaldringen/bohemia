import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { foundVillage } from '../../core/actions';
import { applyInboxDay, type VillageEventBody } from '../../core/inbox';
import { churchStock } from '../../core/church-stores';
import { churchFootprintWorld, defaultChurchDims } from '../../buildings/church-geometry';
import { burnCandles } from '../../wares/candles';
import { buryAtChurch, churchCoverage, priestDay } from '../../people/church-life';
import { communionTodayL } from '../../people/wine-drink';
import { DWELLING_FOOTPRINT_M } from '../../rules';
import { FIRE } from '../../rules/rules-disasters';
import { fireDay } from '../fire';
import { CHURCH_ROOFLESS, burnChurch } from '../church-fire';
import { applyCampaignReturn, noLoot, sumLoot } from '../../../war/raid-apply';
import type { Church, Dwelling, Person, VillageState } from '../../types';
import { DAY, kin, trackedVillage } from '../../__tests__/kin-fixtures';
import { withBuiltFirstDwelling, withoutSmallGame } from '../../__tests__/village-fixtures';

// Vyplenění a požár kostela ve vsi (plán 2026-12-10-church-attack – Úloha 3; groups.md – řádky
// 34, 55–56; Rozhodnutí plánu 9, Otázky 1 a 5 – návrh Clauda 10. 12. 2026): ves vidí jen události
// schránky `church-plunder` a `church-fire`; střecha se zřítí, svíčky a víno kostela shoří, oheň
// přeskočí na domy jako z hořícího domu a kostel bez střechy neslouží.

const FOUNDED = dayIndexOf({ year: 500, month: 1, day: 1 });
const WINTER = dayIndexOf({ year: 510, month: 1, day: 15 });
const WIDTH = DWELLING_FOOTPRINT_M.polozemnice.width;
const NOTHING = { waxKg: 0, wineL: 0 };

function house(id: number, x: number, type: Dwelling['type'] = 'polozemnice'): Dwelling {
  return {
    id,
    type,
    builtDay: FOUNDED,
    condition: 1,
    position: { x, z: 0, rotation: 0 },
    plainShape: true,
  };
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

const CHURCH: Church = {
  id: 50,
  type: 'chancel',
  dims: defaultChurchDims('chancel'),
  position: { x: 300, z: 0, rotation: 0 },
  finishedDay: FOUNDED,
  priestId: 3,
};

/** Nejvýchodnější bod obrysu kostela (x) – dům za ním leží ve známé vzdálenosti od obrysu. */
const CHURCH_EAST = Math.max(
  ...churchFootprintWorld(CHURCH.type, CHURCH.dims, CHURCH.position)
    .flat()
    .map((p) => p.x),
);

/** Dům `id` východně od kostela, obrysy `gapM` od sebe. */
const besideChurch = (id: number, gapM: number): Dwelling =>
  house(id, CHURCH_EAST + gapM + WIDTH / 2);

/** Ves s dvorcem, dvěma chalupami daleko od kostela, 3 kg vosku a 300 l vína. */
function churchVillage(seed = 11, extra: Dwelling[] = []): VillageState {
  const base = withBuiltFirstDwelling(
    foundVillage({ seed, day: FOUNDED, dwellingPosition: { x: -500, z: 0, rotation: 0 } }),
  );
  base.dwellings = [house(1, 0, 'dvorec'), house(2, 40), house(3, 80), ...extra];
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
  base.weatherSeed = 12345;
  base.wineL = 300;
  base.wares = { hides: 0, sheepFurs: 0, wildFurs: 0, honeyKg: 0, waxKg: 3 };
  base.churches = [{ ...CHURCH }];
  return withoutSmallGame(base);
}

function deliver(
  state: VillageState,
  ...bodies: VillageEventBody[]
): ReturnType<typeof applyInboxDay> {
  const events = bodies.map((body, i) => ({
    id: `e${i}`,
    villageId: 'v',
    day: WINTER,
    seq: i + 1,
    body,
  }));
  return applyInboxDay(state, WINTER, events);
}

const fire = (left?: { waxKg: number; wineL: number }): VillageEventBody => ({
  kind: 'church-fire',
  journeyId: 'j1',
  churchId: 50,
  ...(left ? { left } : {}),
});

describe('vyplenění kostela (church-plunder)', () => {
  it('ves přijde o vosk a víno, nejvýš co má; kronika „Nepřítel vyplenil kostel.“', () => {
    const state = churchVillage();
    const chronicle = deliver(state, {
      kind: 'church-plunder',
      journeyId: 'j1',
      churchId: 50,
      waxKg: 1.5,
      wineL: 8,
    });
    expect(state.wares!.waxKg).toBeCloseTo(1.5, 9);
    expect(state.wineL).toBeCloseTo(292, 9);
    expect(chronicle).toEqual([
      { day: WINTER, kind: 'church-plundered', churchId: 50, waxKg: 1.5, wineL: 8 },
    ]);
    // víc, než ves má, nevezmou
    const poor = churchVillage();
    const taken = deliver(poor, {
      kind: 'church-plunder',
      journeyId: 'j1',
      churchId: 50,
      waxKg: 10,
      wineL: 1000,
    });
    expect(poor.wares!.waxKg).toBe(0);
    expect(poor.wineL).toBe(0);
    expect(taken).toEqual([expect.objectContaining({ waxKg: 3, wineL: 300 })]);
    // nic – žádný zápis
    expect(
      deliver(churchVillage(), {
        kind: 'church-plunder',
        journeyId: 'j1',
        churchId: 50,
        ...NOTHING,
      }),
    ).toEqual([]);
  });
});

describe('požár kostela (church-fire)', () => {
  it('střecha se zřítí, svíčky a víno kostela shoří; druhá událost téhož dne nic', () => {
    const state = churchVillage();
    const stock = churchStock(state, WINTER, 50);
    expect(stock.waxKg).toBeGreaterThan(0);
    expect(stock.wineL).toBeGreaterThan(0);
    const chronicle = deliver(state, fire(), fire());
    expect(state.churches![0]!.roofBurnedDay).toBe(WINTER);
    expect(state.wares!.waxKg).toBeCloseTo(3 - stock.waxKg, 9);
    expect(state.wineL).toBeCloseTo(300 - stock.wineL, 9);
    expect(chronicle).toEqual([
      {
        day: WINTER,
        kind: 'church-burned',
        churchId: 50,
        lostWaxKg: stock.waxKg,
        lostWineL: stock.wineL,
      },
    ]);
  });

  it('vypleněný kostel (left) shoří jen s tím, co v něm zůstalo', () => {
    const empty = churchVillage();
    expect(deliver(empty, fire(NOTHING))).toEqual([
      { day: WINTER, kind: 'church-burned', churchId: 50 },
    ]);
    expect(empty.wares!.waxKg).toBe(3);
    expect(empty.wineL).toBe(300);
    expect(empty.churches![0]!.roofBurnedDay).toBe(WINTER);
    const some = churchVillage();
    deliver(some, fire({ waxKg: 0.5, wineL: 2 }));
    expect(some.wares!.waxKg).toBeCloseTo(2.5, 9);
    expect(some.wineL).toBeCloseTo(298, 9);
  });

  it('kostel, který nestojí nebo už vyhořel, nehoří znovu', () => {
    const gone = churchVillage();
    gone.churches = [];
    expect(deliver(gone, fire())).toEqual([]);
    expect(gone.wineL).toBe(300);
    const burned = churchVillage();
    burned.churches = [{ ...CHURCH, roofBurnedDay: WINTER - 5 }];
    expect(deliver(burned, fire())).toEqual([]);
    expect(burned.churches[0]!.roofBurnedDay).toBe(WINTER - 5);
    expect(burned.wineL).toBe(300);
  });

  it('dům do 6 m chytne losem jako od hořícího domu (70 %), do 12 m 40 %, dál nikdy', () => {
    const rate = (gapM: number): number => {
      let caught = 0;
      const runs = 400;
      for (let seed = 1; seed <= runs; seed++) {
        const state = churchVillage(seed, [besideChurch(9, gapM)]);
        deliver(state, fire());
        if (state.disasters?.arson?.dwellingIds.includes(9)) caught++;
      }
      return caught / runs;
    };
    expect(rate(3)).toBeGreaterThan(FIRE.jumps[0].chance - 0.07);
    expect(rate(3)).toBeLessThan(FIRE.jumps[0].chance + 0.07);
    expect(rate(9)).toBeGreaterThan(FIRE.jumps[1].chance - 0.07);
    expect(rate(9)).toBeLessThan(FIRE.jumps[1].chance + 0.07);
    expect(rate(20)).toBe(0);
  });

  it('dům, na který oheň přeskočil, hoří týž den jako zapálený nepřítelem', () => {
    let seed = 1;
    let state = churchVillage(seed, [besideChurch(9, 1)]);
    deliver(state, fire());
    while (!state.disasters?.arson?.dwellingIds.includes(9)) {
      state = churchVillage(++seed, [besideChurch(9, 1)]);
      deliver(state, fire());
    }
    const [burn] = fireDay(state, WINTER, null, null, 0);
    expect(burn).toMatchObject({ kind: 'fire', arson: true, startedDwellingId: 9 });
    expect(state.dwellings.some((d) => d.id === 9)).toBe(false);
  });
});

describe('kostel bez střechy neslouží', () => {
  /** Vojvoda, 10 křesťanů a kostel s knězem (vesničan 100); `roofBurnedDay` podle zadání. */
  function served(roofBurnedDay?: number): VillageState {
    const state = trackedVillage([{ id: 10, age: 40, sex: 'male' }], undefined, {
      faith: { rodBaptizedDay: DAY - 100 },
      storesKg: 1e6,
      wineL: 100,
      wares: { hides: 0, sheepFurs: 0, wildFurs: 0, honeyKg: 0, waxKg: 100 },
      churches: [
        {
          ...CHURCH,
          position: { x: 0, z: 0, rotation: 0 },
          finishedDay: DAY - 1000,
          priestId: 100,
          ...(roofBurnedDay === undefined ? {} : { roofBurnedDay }),
        },
      ],
    });
    for (let i = 0; i < 10; i++) {
      state.people.push({
        ...kin({ id: 100 + i, age: 30, sex: 'male', home: 2 + (i % 2) }),
        faith: 'christian',
      });
    }
    return state;
  }

  it('pokrytí 0, svíčky nepálí, přijímání 0, pohřeb na starém hřbitově', () => {
    expect(churchCoverage(served()).coverage).toBeGreaterThan(0);
    expect(churchCoverage(served(DAY - 10))).toEqual({ coverage: 0, decorated: 0 });
    expect(burnCandles(served(), DAY).churchKg).toBeGreaterThan(0);
    expect(burnCandles(served(DAY - 10), DAY).churchKg).toBe(0);
    expect(communionTodayL(served())).toBeGreaterThan(0);
    expect(communionTodayL(served(DAY - 10))).toBe(0);
    const dead = (s: VillageState): Person => s.people.find((p) => p.id === 105)!;
    const roofed = served();
    expect(buryAtChurch(roofed, DAY, dead(roofed))).toBe(true);
    const roofless = served(DAY - 10);
    expect(buryAtChurch(roofless, DAY, dead(roofless))).toBe(false);
    expect(roofless.churches![0]!.graves).toBeUndefined();
  });

  it('kněz zůstává; nový kněz do vyhořelého kostela nepřijde', () => {
    const state = served(DAY - 10);
    priestDay(state, DAY);
    expect(state.churches![0]!.priestId).toBe(100);
    // kněz zemřel a nový měl dorazit včera – do vyhořelého kostela nepřijde
    state.people = state.people.filter((p) => p.id !== 100);
    const { priestId: _dead, ...rest } = state.churches![0]!;
    void _dead;
    state.churches = [{ ...rest, priestArrivalDay: DAY - 1 }];
    const before = state.people.length;
    priestDay(state, DAY);
    expect(state.people.length).toBe(before);
    expect(state.churches[0]!.priestId).toBeUndefined();
    // se střechou by přišel
    const roofed = served();
    roofed.people = roofed.people.filter((p) => p.id !== 100);
    const { priestId: _gone, ...kept } = roofed.churches![0]!;
    void _gone;
    roofed.churches = [{ ...kept, priestArrivalDay: DAY - 1 }];
    priestDay(roofed, DAY);
    expect(roofed.churches[0]!.priestId).toBeDefined();
  });
});

describe('vosk z kořisti doma', () => {
  it('campaign-return s voskem přidá do zásoby vosku (ves bez zboží ho založí)', () => {
    const v = churchVillage();
    delete v.wares;
    applyCampaignReturn(v, WINTER, {
      campaignId: 'c1',
      back: [],
      wounded: [],
      fallen: [],
      loot: { ...noLoot(), waxKg: 4, wineL: 6 },
    });
    const waxOf = (s: VillageState): number | undefined => s.wares?.waxKg;
    expect(waxOf(v)).toBe(4);
    expect(v.wineL).toBe(306);
    expect(sumLoot({ ...noLoot(), waxKg: 1 }, { ...noLoot(), waxKg: 2 }).waxKg).toBe(3);
    expect(sumLoot(noLoot(), noLoot()).waxKg).toBeUndefined();
  });
});

describe('Zapálit kostel hráčem (plán 2026-12-12-dismantle-burn – Úloha 4)', () => {
  it('střecha shoří hned, svíčky a víno s ní, kronika s own; podruhé „už nemá střechu“', () => {
    const state = churchVillage();
    const stock = churchStock(state, WINTER, 50);
    const r = burnChurch(state, WINTER, 50);
    if (!r.ok) throw new Error(r.reason);
    expect(state.churches![0]!.roofBurnedDay).toBeUndefined();
    expect(r.state.churches![0]!.roofBurnedDay).toBe(WINTER);
    expect(r.state.wares!.waxKg).toBeCloseTo(3 - stock.waxKg, 9);
    expect(r.state.chronicle.at(-1)).toMatchObject({
      kind: 'church-burned',
      churchId: 50,
      own: true,
    });
    expect(burnChurch(r.state, WINTER, 50)).toEqual({ ok: false, reason: CHURCH_ROOFLESS });
  });

  it('dům u kostela chytne následující den jako zapálený vlastními lidmi', () => {
    const near = [besideChurch(9, 1), besideChurch(10, 2), besideChurch(11, 3)];
    const r = burnChurch(churchVillage(11, near), WINTER, 50);
    if (!r.ok) throw new Error(r.reason);
    const arson = r.state.disasters?.arson;
    expect(arson?.day).toBe(WINTER + 1);
    expect(arson?.dwellingIds.length).toBeGreaterThan(0);
    expect(arson?.own).toEqual(arson?.dwellingIds);
  });
});
