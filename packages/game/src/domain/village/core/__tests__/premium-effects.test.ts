import { beforeAll, describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import {
  CURRENT_LAYER_VERSIONS,
  defaultAsset,
  generateAcceptedLandscape,
  hasPremiumAsset,
  obstaclesOf,
  premiumFeaturesOf,
  type Landscape,
} from '../../../landscape';
import { foundVillage } from '../actions';
import { newWorkshop, workCrafts, workshopLabor } from '../../crafts/crafts';
import { foundedState } from '../../steward/founding';
import { ORE_KG_PER_TOOL_KG, SMELT } from '../../crafts/iron-rates';
import { dugMaterialFactor, premiumDugSpot, premiumSites } from '../premium-effects';
import { NO_CRAFTS } from '../productivity';
import { CLAY, CRAFT_BASE, PREMIUM_EFFECTS } from '../../rules';
import { chooseDugSite, chooseOreSite } from '../../crafts/smith-supply';
import { builtTrail, villageTrails } from '../../trade/trail';
import type { Craft, Dwelling, OreSite, Person, VillageState } from '../../types';
import { freeVillageSite } from '../../people/village-site';
import { wildlifeLandAt } from '../../wildlife/wildlife-land';
import { wildlifeCaps } from '../../wildlife/wildlife';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';

// Účinky prémiových krajin a assetů „hned“ (premium-landscapes.md – Typy krajin, sloupec „Hned“;
// Kalibrace) přes existující mechaniky: bohatá ruda a dobrá hlína, honitba, stezka průsmyku. Assety
// leží na suché mapě bez typu (testy). Ves v krajině bez typu i assetů je bit po bitu stejná –
// hlídají zlaté otisky vsí.

const at = (year: number, month: number, day: number): number => dayIndexOf({ year, month, day });
const YEAR = 365.25;
const WINTER = at(601, 1, 10);
const SMITH = 51;
const POTTER = 52;

const person = (
  id: number,
  years: number,
  dwellingId: number,
  day: number,
  extra: Partial<Person> = {},
): Person => ({
  id,
  bornDay: day - Math.ceil(years * YEAR) - 10,
  dwellingId,
  ...extra,
});

/** Ves se čtyřmi dospělými v obydlí na `at`. */
function village(day: number, at = { x: 0, z: 0 }): VillageState {
  const s = withBuiltFirstDwelling(
    foundVillage({ seed: 5, day, dwellingPosition: { ...at, rotation: 0 } }),
  );
  s.people = [25, 25, 20, 19].map((age, i) =>
    person(2 + i, age, 1, day, { sex: i % 2 === 0 ? 'male' : 'female' }),
  );
  s.constructions = [];
  s.storesKg = 5_000;
  s.lastDay = day;
  s.nextId = 1000;
  s.crafts = { charcoalKg: 10_000, potteryKg: 0 };
  return s;
}

function addWorkshop(s: VillageState, craft: Craft, id: number, x = 40, z = 40): Dwelling {
  const dwelling: Dwelling = {
    id,
    type: CRAFT_BASE[craft],
    builtDay: s.lastDay,
    condition: 1,
    position: { x, z, rotation: 0 },
    workshop: newWorkshop(craft),
  };
  s.dwellings.push(dwelling);
  s.people.push(person(id * 10, 36, id, s.lastDay, { sex: 'male' }));
  s.people.push(person(id * 10 + 1, 30, id, s.lastDay, { sex: 'female' }));
  return dwelling;
}

const site = (rich: boolean): OreSite => ({
  x: 100,
  z: 0,
  minedKg: 0,
  day: WINTER,
  walkM: 100,
  ...(rich ? { rich: true as const } : {}),
});

/** Krajiny testu: asset na suché mapě bez typu, nebo horský průsmyk (prémiový průchod 1). */
type Fixture = 'iron-ore' | 'clay' | 'hunting-ground' | 'mountain-pass';
const landscapes = new Map<Fixture, Landscape>();
const premium = (key: Fixture): Landscape => landscapes.get(key)!;

beforeAll(() => {
  for (const asset of ['iron-ore', 'clay', 'hunting-ground'] as const) {
    const l = generateAcceptedLandscape(1, CURRENT_LAYER_VERSIONS, undefined, null, [
      defaultAsset(asset),
    ]).landscape;
    landscapes.set(asset, l);
  }
  landscapes.set(
    'mountain-pass',
    generateAcceptedLandscape(1, CURRENT_LAYER_VERSIONS, 'mountain-pass').landscape,
  );
}, 120_000);

it('assety testu se na suchou mapu vešly', () => {
  for (const asset of ['iron-ore', 'clay', 'hunting-ground'] as const) {
    expect(hasPremiumAsset(premium(asset), asset)).toBe(true);
    expect(premium(asset).premium).toBeUndefined();
  }
});

describe('bohatá železná ruda (premium-landscapes.md)', () => {
  it('krevel 37 % (Martin 4. 12. 2026) – do pece 0,4× rudy na kg houby, tavba 0,4× práce a uhlí', () => {
    expect(PREMIUM_EFFECTS.richOre).toBeCloseTo(0.15 / 0.375, 12);
    expect(SMELT.oreKgPerKg * PREMIUM_EFFECTS.richOre).toBeCloseTo(1 / 0.375, 12);
    // na kg nástrojů ≈ 13,3 kg bahenní rudy, z krevelu ≈ 5,3 kg
    expect(ORE_KG_PER_TOOL_KG * dugMaterialFactor({ rich: true }, 'ore')).toBeCloseTo(16 / 3, 12);
    const run = (rich: boolean): { bloom: number; ore: number; charcoal: number } => {
      const s = village(WINTER);
      const smith = addWorkshop(s, 'smith', SMITH);
      smith.workshop!.oreKg = 500;
      smith.workshop!.oreSite = site(rich);
      const charcoal = s.crafts!.charcoalKg;
      s.lastDay += 1;
      workCrafts(s, s.lastDay, null, NO_CRAFTS, 1);
      return {
        bloom: s.crafts!.bloomKg!,
        ore: 500 - smith.workshop!.oreKg!,
        charcoal: charcoal - s.crafts!.charcoalKg,
      };
    };
    const plain = run(false);
    const rich = run(true);
    expect(plain.bloom).toBeGreaterThan(0);
    expect(plain.ore).toBeCloseTo(plain.bloom * SMELT.oreKgPerKg, 9);
    expect(rich.ore).toBeCloseTo(rich.bloom * SMELT.oreKgPerKg * PREMIUM_EFFECTS.richOre, 9);
    // stejný den tavby protaví stejně rudy a spálí stejně uhlí – z krevelu 2,5× houby
    expect(rich.bloom).toBeCloseTo(plain.bloom / PREMIUM_EFFECTS.richOre, 9);
    expect(rich.ore).toBeCloseTo(plain.ore, 9);
    expect(rich.charcoal).toBeCloseTo(plain.charcoal, 9);
  });

  it('rudiště je na prvku assetu – bohaté, nevyčerpá se; hlína tu bohatá není', () => {
    const l = premium('iron-ore');
    const ore = premiumSites(l, 'iron-ore')[0]!;
    const home = freeVillageSite(l)!;
    const s = village(WINTER, home);
    const smith = addWorkshop(s, 'smith', SMITH, home.x + 20, home.z);
    const chosen = chooseOreSite(s, smith, WINTER, l, obstaclesOf(l))!;
    expect(chosen).toMatchObject({ rich: true });
    expect(Math.hypot(chosen.x - ore.x, chosen.z - ore.z)).toBeLessThan(0.01);
    // hrnčíř na rudišti nekope (místa dílen se nepřekrývají) a hlína tu bohatá není
    smith.workshop!.oreSite = chosen;
    const potter = addWorkshop(s, 'potter', POTTER, home.x - 20, home.z);
    expect(chooseDugSite(s, potter, WINTER, l, 'clay', obstaclesOf(l))?.rich).toBeUndefined();
  });
});

describe('rudiště horského průsmyku (premium-landscapes.md – Horské assety průsmyku)', () => {
  it('kovář v průsmyku kope na bohatém rudišti prvku z mapy', () => {
    const l = premium('mountain-pass');
    const ore = premiumSites(l, 'iron-ore')[0]!;
    expect(ore.outcrop).toBe(true);
    const spot = premiumDugSpot(l, 'ore')!;
    expect(Math.hypot(spot.x - ore.x, spot.z - ore.z)).toBeLessThan(0.01);
    expect(premiumDugSpot(l, 'clay')).toBeNull();
    expect(dugMaterialFactor({ rich: true }, 'ore')).toBe(PREMIUM_EFFECTS.richOre);
    const home = freeVillageSite(l)!;
    const s = village(WINTER, home);
    const smith = addWorkshop(s, 'smith', SMITH, home.x + 20, home.z);
    const chosen = chooseOreSite(s, smith, WINTER, l, obstaclesOf(l))!;
    expect(chosen).toMatchObject({ rich: true });
    expect(Math.hypot(chosen.x - ore.x, chosen.z - ore.z)).toBeLessThan(0.01);
  });
});

describe('dobrá keramická hlína (premium-landscapes.md)', () => {
  it('hrnčíř na bohatém hliništi potřebuje poloviční hlínu na kg keramiky', () => {
    const run = (rich: boolean): { pottery: number; clay: number } => {
      const s = village(WINTER);
      const potter = addWorkshop(s, 'potter', POTTER);
      potter.workshop!.clayKg = 300;
      potter.workshop!.fuelKg = 5_000;
      potter.workshop!.claySite = site(rich);
      s.lastDay += 1;
      workCrafts(s, s.lastDay, null, NO_CRAFTS, 1);
      return { pottery: s.crafts!.potteryKg, clay: 300 - potter.workshop!.clayKg! };
    };
    const plain = run(false);
    const rich = run(true);
    expect(rich.pottery).toBeGreaterThan(0);
    expect(rich.pottery).toBeCloseTo(plain.pottery, 9);
    expect(plain.clay).toBeCloseTo(plain.pottery * CLAY.kgPerPotteryKg, 9);
    expect(rich.clay).toBeCloseTo(rich.pottery * CLAY.kgPerPotteryKg * PREMIUM_EFFECTS.fineClay, 9);
  });

  it('hliniště je na prvku assetu', () => {
    const l = premium('clay');
    const clay = premiumSites(l, 'clay')[0]!;
    const home = freeVillageSite(l)!;
    const s = village(WINTER, home);
    const potter = addWorkshop(s, 'potter', POTTER, home.x + 20, home.z);
    expect(workshopLabor(s, WINTER + 1, POTTER, 0).craft).toBeGreaterThan(0);
    const chosen = chooseDugSite(s, potter, WINTER, l, 'clay', obstaclesOf(l))!;
    expect(chosen).toMatchObject({ rich: true });
    expect(Math.hypot(chosen.x - clay.x, chosen.z - clay.z)).toBeLessThan(0.01);
  });
});

describe('horský průsmyk se stezkou (premium-landscapes.md – Kostra světa)', () => {
  it('ves má od založení pevnou cestu po stezce a hotovou zemskou stezku v obou směrech', () => {
    const l = premium('mountain-pass');
    const obstacles = obstaclesOf(l);
    const route = premiumFeaturesOf(l)!.sites.find((s) => s.kind === 'route')!;
    expect(route.line!.length).toBeGreaterThan(1);
    const dwelling = freeVillageSite(l, obstacles)!;
    const founded = foundedState(9, { landscape: l, obstacles, today: WINTER, dwelling });
    expect(founded.ok).toBe(true);
    const s = founded.ok ? founded.state : null!;
    const trails = villageTrails(s);
    expect(trails).toHaveLength(2);
    expect(trails[0]!.direction).not.toBe(trails[1]!.direction);
    for (const trail of trails) {
      expect(builtTrail(s, trail.direction)).toBe(trail);
      expect(trail.pieces.length).toBeGreaterThan(0);
      for (const piece of trail.pieces) {
        const road = s.roads!.roads.find((r) => r.id === piece.roadId)!;
        // stezka kostry je vyšlapaná cesta (Martin 4. 12. 2026) – bez úpravy, hatě, lávky a průseku
        expect(road.grade).toBe('trodden');
        expect(road.swath).toBeFalsy();
      }
    }
    // v krajině bez typu ves stezku nemá
    const plain = generateAcceptedLandscape(1, CURRENT_LAYER_VERSIONS).landscape;
    const home = freeVillageSite(plain)!;
    const average = foundedState(9, { landscape: plain, today: WINTER, dwelling: home });
    expect(average.ok && villageTrails(average.state)).toEqual([]);
  });
});

describe('honitba – hojná zvěř a průsmyk (premium-landscapes.md, wildlife.md – Honitba)', () => {
  it('les celé honitby uživí jelení a prasata ještě jednou a přidá lišku; bez assetu nic', () => {
    const landOf = (l: Landscape): ReturnType<typeof wildlifeLandAt> => {
      const founded = foundedState(9, {
        landscape: l,
        today: WINTER,
        dwelling: freeVillageSite(l)!,
      });
      if (!founded.ok) throw new Error('ves nevznikla');
      return wildlifeLandAt(l, founded.state);
    };
    for (const type of ['hunting-ground', 'mountain-pass'] as const) {
      const land = landOf(premium(type));
      // honitba má aspoň 60 ha (i za 1 km), les bez honitby se nemění
      expect(land.huntHa).toBeGreaterThan(55);
      const without = wildlifeCaps({ ...land, huntHa: undefined }, 0);
      const caps = wildlifeCaps(land, 0);
      expect(caps.deer - without.deer).toBeCloseTo((land.huntHa! * 5) / 100, 9);
      expect(caps.boar - without.boar).toBeCloseTo((land.huntHa! * 5) / 100, 9);
      expect(caps.foxes - without.foxes).toBe(Math.ceil(land.huntHa! / 100));
      expect(caps.wolves).toBe(without.wolves);
    }
    const plain = generateAcceptedLandscape(1, CURRENT_LAYER_VERSIONS).landscape;
    expect(landOf(plain)).not.toHaveProperty('huntHa');
  });
});
