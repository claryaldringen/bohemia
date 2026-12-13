import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { packObstacles } from '../../../landscape';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';
import { makeLandscape } from '../../__tests__/placement-fixtures';
import { stateFingerprint } from '../../core/__tests__/village-golden-fixture';
import { foundVillage } from '../../core/actions';
import { advanceVillage } from '../../core/simulate';
import { decideRebuilds } from '../../core/simulate-build';
import { collapseDwellings } from '../../disasters/fire';
import { addStone, stoneOnHand } from '../../fortification/state/stone';
import { currentLord } from '../../people/dynasty';
import { villageManor, villageManorId } from '../../people/manor';
import { villageSeatId } from '../../people/seat';
import { DWELLINGS, MASON_CRAFTS } from '../../rules';
import type { Dwelling, Person, VillageState } from '../../types';
import { cancelConstruction } from '../cancel-construction';
import { repairNeedPerDay, wantsRebuild } from '../dwellings';
import { manorBuildProblem, MANOR_STANDS } from '../build-manor';
import { applyBuildIntent } from '../build-intent';
import { MANOR_STAYS, restoreStructure } from '../structure-use';
import { startStoneManor, startStoneManorRoof, stoneManorRoofProblem } from '../stone-manor';

// Kamenný dvorec – stavba v simulaci, dokončení, nechátrá, požár (manor.md – Druhy dvorce).

const YEAR = 365;
const landscape = makeLandscape();
const EMPTY = packObstacles([], 16, 15);

/**
 * Ves roku `year` s dvorcem se dvorem, hutí, stavbyvedoucím a lomem; s `lord` i s vojvodou
 * a dospělými muži navíc (rod sám stavět nechodí).
 */
function withLodgeAndQuarry(year: number, lord = false): VillageState {
  const day = dayIndexOf({ year, month: 3, day: 1 });
  const base = withBuiltFirstDwelling(
    foundVillage({
      seed: 5,
      day,
      dwellingPosition: { x: -90, z: -90, rotation: 0 },
      ...(lord ? { lord: {} } : {}),
    }),
  );
  const home = base.dwellings[0]!.id;
  let id = base.nextId;
  const masters: Person[] = MASON_CRAFTS.map((mason) => ({
    id: id++,
    bornDay: day - 30 * YEAR,
    dwellingId: home,
    sex: 'male',
    faith: 'christian',
    mason,
  }));
  const men: Person[] = Array.from({ length: lord ? 8 : 0 }, () => ({
    id: id++,
    bornDay: day - 30 * YEAR,
    dwellingId: home,
    sex: 'male',
    faith: 'christian',
  }));
  const dwellings: Dwelling[] = base.dwellings.map((d, i) =>
    i === 0
      ? {
          ...d,
          type: 'dvorec-srub',
          plot: { cell: { x: 4, y: 4 }, variant: 'center', yard: { x: 5, y: 4 } },
        }
      : d,
  );
  return {
    ...base,
    dwellings,
    nextId: id,
    people: [...base.people, ...masters, ...men],
    storesKg: base.storesKg + 200000,
    meatKg: 20000,
    legumesKg: 20000,
    woodLogs: 400,
    discoveries: { logHouse: 800, stoneManor: 950 },
    faith: { rodBaptizedDay: day - 90 },
    lodge: { circle: 'carolingian', invitedDay: day - 60 },
    quarries: [{ outcropId: 7, x: 300, z: 0, rotation: 0, builtDay: day - 10 }],
  };
}

function started(state: VillageState = withLodgeAndQuarry(1000)): VillageState {
  const r = startStoneManor(state, state.lastDay, landscape, EMPTY);
  if (!r.ok) throw new Error(r.reason);
  return r.state;
}

/** Kamenný dvorec a vedle něj dům, kam se lidé zachrání. */
function withStoneManorAndHouse(): VillageState {
  const s = withLodgeAndQuarry(1000, true);
  s.dwellings[0] = { ...s.dwellings[0]!, stone: true };
  s.dwellings.push({
    id: s.nextId++,
    type: 'polozemnice',
    builtDay: s.lastDay - 10,
    condition: 1,
    position: { x: 40, z: 40, rotation: 0 },
  });
  return s;
}

/** Kamenný dvorec po požáru – zdi stojí, nikdo v něm nebydlí. */
function burnt(): VillageState {
  const s = withStoneManorAndHouse();
  collapseDwellings(s, s.lastDay, [villageManor(s)!]);
  return s;
}

const manorDwelling = (s: VillageState): Dwelling => s.dwellings[0]!;

describe('kamenný dvorec – stavba', () => {
  it('stavba v simulaci: po střeše je dvorec kamenný, lidé zůstanou, kronika', () => {
    const s = started();
    const manorId = villageManorId(s)!;
    const people = s.people.filter((p) => p.dwellingId === manorId).map((p) => p.id);
    const end = advanceVillage(s, s.lastDay + 6 * YEAR, EMPTY, landscape);
    const m = villageManor(end)!;
    expect(m).toMatchObject({ type: 'dvorec-srub', stone: true, condition: 1 });
    expect(end.constructions.some((c) => c.kind === 'stone-manor')).toBe(false);
    expect(
      end.people.filter((p) => people.includes(p.id)).every((p) => p.dwellingId === m.id),
    ).toBe(true);
    expect(end.chronicle).toContainEqual(
      expect.objectContaining({
        kind: 'construction-finished',
        constructionKind: 'stone-manor',
        dwellingId: m.id,
      }),
    );
  });

  it('vcelku = po kouscích 1 / 7 / 40 dní', () => {
    const s = started();
    const whole = advanceVillage(s, s.lastDay + 400, EMPTY, landscape);
    for (const step of [1, 7, 40]) {
      let c = s;
      while (c.lastDay < s.lastDay + 400) {
        c = advanceVillage(c, Math.min(s.lastDay + 400, c.lastDay + step), EMPTY, landscape);
      }
      expect(stateFingerprint(c)).toBe(stateFingerprint(whole));
    }
  });

  it('vcelku = po kouscích 1 / 7 / 40 dní až do dokončení stavby (≈ 870 dní)', () => {
    const s = started();
    const to = s.lastDay + 900;
    const whole = advanceVillage(s, to, EMPTY, landscape);
    expect(villageManor(whole)!.stone).toBe(true);
    for (const step of [1, 7, 40]) {
      let c = s;
      while (c.lastDay < to)
        c = advanceVillage(c, Math.min(to, c.lastDay + step), EMPTY, landscape);
      expect(stateFingerprint(c)).toBe(stateFingerprint(whole));
    }
  }, 120_000);

  it('kamenný dvorec nechátrá – ani po 200 letech se nepřestaví, oprava 0', () => {
    const base = withLodgeAndQuarry(1000);
    const m = { ...villageManor(base)!, type: 'dvorec-srub' as const, stone: true as const };
    expect(wantsRebuild(m, m.builtDay + 200 * YEAR)).toBe(false);
    expect(repairNeedPerDay(m, m.builtDay + 200 * YEAR)).toBe(0);
  });

  it('během přestavby na kámen se dožilý dvorec nepřestavuje', () => {
    const s = started();
    const late = s.lastDay + Math.ceil(DWELLINGS[villageManor(s)!.type].lifespanYears * YEAR) + 1;
    decideRebuilds(s, late, null, null);
    expect(
      s.constructions.some((c) => c.kind === 'rebuild' && c.dwellingId === villageManorId(s)),
    ).toBe(false);
  });

  it('zrušení vrátí nezazděný kámen; shoří-li dvorec, staveniště zanikne a kámen se vrátí', () => {
    const base = withLodgeAndQuarry(1000);
    addStone(base, 30, base.dwellings[0]!.position);
    const s = started(base);
    const site = s.constructions.find((c) => c.kind === 'stone-manor')!;
    expect(site.stoneManor!.stoneFromPileM3).toBeGreaterThan(0);
    const back = stoneOnHand(s) + site.stoneManor!.stoneFromPileM3;
    const cancelled = cancelConstruction(s, s.lastDay, site.id);
    expect(stoneOnHand(cancelled)).toBeCloseTo(back, 6);
    const fire = structuredClone(s);
    fire.dwellings.push({
      id: fire.nextId++,
      type: 'polozemnice',
      builtDay: fire.lastDay - 10,
      condition: 1,
      position: { x: 40, z: 40, rotation: 0 },
    });
    collapseDwellings(fire, fire.lastDay, [villageManor(fire)!]);
    expect(fire.constructions.some((c) => c.kind === 'stone-manor')).toBe(false);
    expect(stoneOnHand(fire)).toBeCloseTo(back, 6);
  });
});

describe('kamenný dvorec – požár a nová střecha', () => {
  it('shořelý kamenný dvorec – zdi stojí, sídlo na domě vojvody', () => {
    const s = burnt();
    const m = manorDwelling(s);
    expect(s.dwellings).toContain(m);
    expect(m.roofBurnedDay).toBe(s.lastDay);
    expect(m.stone).toBe(true);
    expect(s.people.some((p) => p.dwellingId === m.id)).toBe(false);
    expect(villageManorId(s)).toBeNull();
    const house = s.dwellings[1]!;
    expect(currentLord(s)!.dwellingId).toBe(house.id);
    expect(villageSeatId(s)).toBe(house.id);
  });

  it('nová střecha – dvorec zase slouží', () => {
    const s = burnt();
    const m = manorDwelling(s);
    const r = startStoneManorRoof(s, s.lastDay, EMPTY);
    if (!r.ok) throw new Error(r.reason);
    const site = r.state.constructions.find((c) => c.kind === 'stone-manor')!;
    expect(site.stoneManor!.roofOnly).toBe(true);
    // jen střecha: bez zdiva a vápna
    expect(site.cost).toBeLessThan(
      started().constructions.find((c) => c.kind === 'stone-manor')!.cost,
    );
    const end = advanceVillage(r.state, r.state.lastDay + 3 * YEAR, EMPTY, landscape);
    const done = end.dwellings.find((d) => d.id === m.id)!;
    expect(done.roofBurnedDay).toBeUndefined();
    expect(done.stone).toBe(true);
    expect(villageManorId(end)).toBe(m.id);
    expect(villageSeatId(end)).toBe(m.id);
    expect(currentLord(end)!.dwellingId).toBe(m.id);
    expect(end.constructions.some((c) => c.kind === 'stone-manor')).toBe(false);
  });

  it('záměr stone-manor-roof jde přes applyBuildIntent jako startStoneManorRoof', () => {
    const s = burnt();
    const r = applyBuildIntent(s, s.lastDay, landscape, EMPTY, { kind: 'stone-manor-roof' });
    if (!r.ok) throw new Error(r.reason);
    expect(r.state.constructions.find((c) => c.kind === 'stone-manor')!.stoneManor!.roofOnly).toBe(
      true,
    );
    const ok = withStoneManorAndHouse();
    expect(
      applyBuildIntent(ok, ok.lastDay, landscape, EMPTY, { kind: 'stone-manor-roof' }).ok,
    ).toBe(false);
  });

  it('Vrátit na vyhořelý kamenný dvorec nejde – čeká na novou střechu', () => {
    const s = burnt();
    const m = manorDwelling(s);
    m.disusedDay = s.lastDay;
    const r = restoreStructure(s, s.lastDay, { structure: 'dwelling', id: m.id });
    expect(r).toEqual({ ok: false, reason: MANOR_STAYS });
  });

  it('nová střecha nejde na dvorci se střechou ani při běžící stavbě', () => {
    const ok = withStoneManorAndHouse();
    expect(startStoneManorRoof(ok, ok.lastDay, EMPTY).ok).toBe(false);
    const b = burnt();
    // vyhořelý dvorec drží roli – druhý dvorec se nestaví
    expect(manorBuildProblem(b)).toBe(MANOR_STANDS);
    const r = startStoneManorRoof(b, b.lastDay, EMPTY);
    if (!r.ok) throw new Error(r.reason);
    expect(startStoneManorRoof(r.state, r.state.lastDay, EMPTY).ok).toBe(false);
  });

  it('ves bez huti s vyhořelým kamenným dvorcem postaví střechu a dvorec zase slouží', () => {
    const s = burnt();
    delete s.lodge;
    s.people = s.people.filter((p) => p.mason === undefined);
    expect(stoneManorRoofProblem(s)).toBeNull();
    const r = startStoneManorRoof(s, s.lastDay, EMPTY);
    if (!r.ok) throw new Error(r.reason);
    const end = advanceVillage(r.state, r.state.lastDay + 3 * YEAR, EMPTY, landscape);
    const done = end.dwellings.find((d) => d.id === manorDwelling(s).id)!;
    expect(done.roofBurnedDay).toBeUndefined();
    expect(villageManorId(end)).toBe(done.id);
    expect(end.constructions.some((c) => c.kind === 'stone-manor')).toBe(false);
  });

  it('nová střecha: vcelku = po kouscích 1 / 7 / 40 dní', () => {
    const s = burnt();
    const r = startStoneManorRoof(s, s.lastDay, EMPTY);
    if (!r.ok) throw new Error(r.reason);
    const to = r.state.lastDay + 400;
    const whole = advanceVillage(r.state, to, EMPTY, landscape);
    for (const step of [1, 7, 40]) {
      let c = r.state;
      while (c.lastDay < to)
        c = advanceVillage(c, Math.min(to, c.lastDay + step), EMPTY, landscape);
      expect(stateFingerprint(c)).toBe(stateFingerprint(whole));
    }
  }, 60_000);

  it('zrušení nové střechy: staveniště zmizí, dvorec zůstane vyhořelý, dřevo se vrátí', () => {
    const s = burnt();
    const r = startStoneManorRoof(s, s.lastDay, EMPTY);
    if (!r.ok) throw new Error(r.reason);
    const site = r.state.constructions.find((c) => c.kind === 'stone-manor')!;
    const cancelled = cancelConstruction(r.state, r.state.lastDay, site.id);
    expect(cancelled.constructions.some((c) => c.kind === 'stone-manor')).toBe(false);
    expect(cancelled.dwellings.find((d) => d.id === manorDwelling(s).id)!.roofBurnedDay).toBe(
      s.lastDay,
    );
    expect(cancelled.woodLogs).toBe(s.woodLogs);
  });
});
