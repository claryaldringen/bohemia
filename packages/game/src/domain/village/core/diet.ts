import { dateOfDayIndex, dayIndexOf, isLeapYear } from '../../calendar';
import { fieldFoodShare } from '../fields/field-food';
import { applesSpoiled, daysUntilAppleRot } from './food';
import { grainKeepInput } from '../fields/grain-pits';
import { villageApplesKg } from '../buildings/orchard';
import {
  DAIRY,
  cheeseFromMilk,
  dairyDams,
  milkEnergyBetween,
  villageCheeseKg,
  type MilkYield,
} from '../livestock/dairy';
import { legumeEnergy, legumeStorageLossPerYear, villageLegumesKg } from '../fields/legumes';
import { ageGroup, foodNeedPerDay, guestFoodNeedPerDay } from '../people/people';
import { NO_CRAFTS, storageLossPerYear } from './productivity';
import { APPLE_FOOD_VALUE, LEGUMES, WINE } from '../rules';
import { HONEY } from '../rules/rules-wares';
import type { ChronicleEvent, DietDay, Person, VillageState } from '../types';
import { sheavesOutlook } from '../fields/threshing';
import { daysUntilFoodHarvest } from './year-plan';
import { winterEstimateLosses } from '../disasters/disasters';
import { villageSlaughterMeatKg } from './meat-stocks';

export { takeVillageMeatKg, villageSlaughterMeatKg } from './meat-stocks';

// Strava – obilí, luštěniny, maso, mléko a sýr, vejce, ovoce a med (diet.md). Energie (v obilních
// ekvivalentech) a bílkoviny proti potřebě: nasycení = pokrytí energie × kvalita stravy
// z bílkovin a ovoce (Martin 18. 10. 2026: maso a mléko kvůli bílkovinám – 1,6 g na kg tělesné
// váhy). Pořadí jídla bez stropů (diet.md – Strava po vrstvách a porážka celý rok; Martin
// 18. 11. 2026: „První se musí jíst, to, co se nejdřív zkazí, protože obilí lze skladovat“,
// „Strop bych úplně zrušil, je to zbytečný výpočet navíc. Pořadí jídla je jasné: 1. maso (a to
// i ryby a drobná zvěř) 2. ovoce … 3. luštěniny 4. obilí“, „Mléko, sýr a vejce se musí jíst
// čerstvé, takže to dej na stejnou úroveň jako maso. Med … Dej ho v pořadí za obilí“): co se
// kazí, se jí hned – jen zásoba uzeného z porážky 1. 11. rovným dílem do zkažení („Uzené
// rozlož“) –, šetří se jen obilí (a v hladu med) rovným dílem do sklizně (`eatDiet`).
// Hladem se umírá jen z nedostatku energie (population.md – Hlad a vymření), bílkoviny a ovoce
// řídí porody a štěstí.

/**
 * diet.md – Pravidla: energie v kg obilí na kg (maso ≈ 2 000, vejce ≈ 1 430 kcal/kg proti obilí
 * 3 400; mléko a sýr – dairy.ts; ovoce APPLE_FOOD_VALUE; luštěniny LEGUMES.energy); kvalita stravy
 * 0,60 + 0,34 × pokrytí bílkovin + 0,06 × pokrytí ovoce (nejvýš 1 – samo obilí ≈ 0,8); ovoce plně
 * při 5 % energie; ovoce přidá štěstí +5; maso štěstí až +3 – plně od 20 % energie z masa, méně
 * poměrně (Martin 18. 10. 2026: „maso bude mírně zvyšovat štěstí“, čísla návrh Clauda); zásoba
 * masa se uzí a suší – ztratí 20 % ročně (návrh Clauda, Martin) – a 1. 9. se zbytek zkazí
 * (MEAT_SPOIL_DAY). Stropy podílů energie (maso 40 %, ovoce 25 %, mléko a sýr 30 %, luštěniny
 * 25 %) jsou zrušené (diet.md – Strava po vrstvách a porážka celý rok; Martin 18. 11. 2026: „Strop
 * bych úplně zrušil, je to zbytečný výpočet navíc.“) – nikdo nesní víc, než je jeho potřeba
 * energie, a samo obilí ani samo ovoce dál nenasytí plně kvůli kvalitě stravy.
 */
export const DIET = {
  meatEnergy: 0.6,
  energy: { eggs: 0.42 },
  quality: { base: 0.6, protein: 0.34, fruit: 0.06 },
  fruitShare: 0.05,
  fruitHappiness: 5,
  meatHappiness: { max: 3, fullShare: 0.2 },
  meatLossPerYear: 0.2,
} as const;

/**
 * diet.md – Bílkoviny (Martin: 1,6 g na kg tělesné váhy denně; tělesná váha a obsah bílkovin podle
 * rešerše 2026-10-18-dairy-protein.md): průměrná tělesná váha skupin (kg), bílkoviny v kg na kg
 * potraviny (obilí směs, uzené maso, sýr, vejce).
 */
export const PROTEIN = {
  gPerKgBody: 1.6,
  bodyKg: { child: 20, adult: 60, elder: 58 },
  perKg: {
    grain: 0.1,
    meat: 0.17,
    cheese: DAIRY.cheeseProtein,
    eggs: 0.125,
    legumes: LEGUMES.protein,
  },
} as const;

/** Porážka (diet.md – listopad): 1. 11. ráno, před jídlem dne. */
export const SLAUGHTER_DAY = { month: 11, day: 1 } as const;
/**
 * diet.md – Trvanlivost masa (Martin 19. 10. 2026: „uzené maso určitě také nevydrží 3 roky“;
 * datum návrh Clauda podle rešerše research/2026-10-19-herds-hay-meat.md): uzené a sušené maso
 * z podzimní porážky vydrží přes zimu a jaro a šetří se na žně – 1. 9. ráno se zbytek zkazí
 * (v létě žlukne tuk a maso napadá hmyz; soli bylo málo).
 */
const MEAT_SPOIL_DAY = { month: 9, day: 1 } as const;

const COMMON_YEAR_DAYS = 365;
/** Maso se uzí rovnoměrně po dnech – za rok ubude DIET.meatLossPerYear. */
export const DAILY_MEAT_KEEP = (1 - DIET.meatLossPerYear) ** (1 / COMMON_YEAR_DAYS);
/** Sýr se suší a zraje – za rok ubude DAIRY.cheeseLossPerYear. */
export const DAILY_CHEESE_KEEP = (1 - DAIRY.cheeseLossPerYear) ** (1 / COMMON_YEAR_DAYS);

/** Denní podíl zásoby luštěnin, který zbude po ztrátě skladováním (nádoby od hrnčíře – crafts.md). */
export function legumeKeepPerDay(potteryCoverage: number): number {
  return (1 - legumeStorageLossPerYear(potteryCoverage)) ** (1 / COMMON_YEAR_DAYS);
}

/** Energie masa v kg obilí. */
export function meatEnergy(kg: number): number {
  return kg * DIET.meatEnergy;
}

/** Energie ovoce (jablek) v kg obilí. */
export function fruitEnergy(kg: number): number {
  return kg * APPLE_FOOD_VALUE;
}

/** Energie medu v kg obilí (HONEY.energyPerKg). */
export function honeyEnergy(kg: number): number {
  return kg * HONEY.energyPerKg;
}

/** Energie vína v kg obilí (`WINE.energyPerL` – wine.md, K čemu víno je). */
export function wineEnergy(litres: number): number {
  return litres * WINE.energyPerL;
}

/** Potřeba bílkovin člověka za den (kg) – 1,6 g na kg tělesné váhy jeho skupiny. */
export function proteinNeedPerDay(person: Person, day: number): number {
  return (PROTEIN.bodyKg[ageGroup(person, day)] * PROTEIN.gPerKgBody) / 1000;
}

/** Štěstí z masa (diet.md – Luštěniny, Martin): až +3 podle podílu energie z masa. */
export function meatHappiness(meatShare: number): number {
  const { max, fullShare } = DIET.meatHappiness;
  return max * Math.min(1, Math.max(0, meatShare) / fullShare);
}

/** Kvalita stravy 0,6–1 z pokrytí bílkovin a ovoce (0–1, ořízne se). */
export function dietQuality(proteinCoverage: number, fruitCoverage: number): number {
  const clamp = (v: number): number => Math.min(1, Math.max(0, v));
  const { base, protein, fruit } = DIET.quality;
  return Math.min(1, base + protein * clamp(proteinCoverage) + fruit * clamp(fruitCoverage));
}

/**
 * Co se dnes snědlo (kg; mléko v litrech, `milkProteinKg` a `milkEnergy` = bílkoviny a energie
 * vypitého mléka – podle druhů).
 */
export interface Eaten {
  grainKg: number;
  /** Maso celkem (kg) – uzené i čerstvé. */
  meatKg: number;
  /**
   * Z toho čerstvé maso dne (kg – zimní porážka, ryby a drobná zvěř; diet.md, Porážka v zimě);
   * chybí = žádné.
   */
  freshMeatKg?: number;
  fruitKg: number;
  milkL: number;
  milkProteinKg: number;
  milkEnergy: number;
  cheeseKg: number;
  eggsKg: number;
  legumesKg: number;
  /** Med z klátů (kg) – jen energie, bez bílkovin a bez vlivu na kvalitu stravy. */
  honeyKg: number;
  /**
   * Z toho pevný příděl medu (kg – `DietInput.honeyRationKg`; jí ho všichni stejně – diet.md, Kdo
   * dostane co); zbytek je med navíc v hladu (Med v hladu – po vrstvách za obilím). Chybí = žádný.
   */
  honeyRationKg?: number;
  /**
   * Víno vypité dnes (l – `DietInput.wineL`; pijí ho jen ti, kdo ho dostali – `drinkWine`): jen
   * energie, bez bílkovin a bez vlivu na kvalitu stravy. Chybí = žádné.
   */
  wineL?: number;
}

const NOTHING: Eaten = {
  grainKg: 0,
  meatKg: 0,
  fruitKg: 0,
  milkL: 0,
  milkProteinKg: 0,
  milkEnergy: 0,
  cheeseKg: 0,
  eggsKg: 0,
  legumesKg: 0,
  honeyKg: 0,
};

/** Nic nesnědeno – nový objekt, do kterého se smí připisovat (`tierMeal`). */
export function nothingEaten(): Eaten {
  return { ...NOTHING };
}

/**
 * Jídlo dne z toho, co se snědlo, proti potřebě energie (kg obilí za den) a bílkovin (kg za den):
 * energie, bílkoviny, kvalita stravy, nasycení a podíly zdrojů na energii. Bez potřeby (nikdo
 * nejí) plné nasycení.
 */
export function dietOf(needPerDay: number, proteinNeedKg: number, eaten: Eaten): DietDay {
  if (needPerDay <= 0) {
    return {
      energy: 1,
      protein: 1,
      diversity: 1,
      satiation: 1,
      shares: { grain: 0, meat: 0, dairy: 0, eggs: 0, fruit: 0, legumes: 0 },
    };
  }
  const fresh = eaten.freshMeatKg ?? 0;
  // med jen když se jedl – vsi bez medu podíl nepřibude (převod `withoutForeignGoods`)
  const honey = honeyEnergy(eaten.honeyKg) / needPerDay;
  // víno jen když se pilo – ves bez vína podíl nemá (wine.md – K čemu víno je)
  const wine = wineEnergy(eaten.wineL ?? 0) / needPerDay;
  const shares = {
    grain: eaten.grainKg / needPerDay,
    meat: meatEnergy(eaten.meatKg) / needPerDay,
    ...(fresh > 0 ? { freshMeat: meatEnergy(fresh) / needPerDay } : {}),
    dairy: (eaten.milkEnergy + eaten.cheeseKg * DAIRY.cheeseEnergy) / needPerDay,
    eggs: (eaten.eggsKg * DIET.energy.eggs) / needPerDay,
    fruit: fruitEnergy(eaten.fruitKg) / needPerDay,
    legumes: legumeEnergy(eaten.legumesKg) / needPerDay,
    ...(honey > 0 ? { honey } : {}),
    ...(wine > 0 ? { wine } : {}),
  };
  const energy = Math.min(
    1,
    shares.grain +
      shares.meat +
      shares.dairy +
      shares.eggs +
      shares.fruit +
      shares.legumes +
      honey +
      wine,
  );
  const proteinKg = proteinKgOf(eaten);
  const protein = proteinNeedKg > 0 ? Math.min(1, proteinKg / proteinNeedKg) : 1;
  const diversity = dietQuality(protein, shares.fruit / DIET.fruitShare);
  return { energy, protein, diversity, satiation: energy * diversity, shares };
}

/** Bílkoviny snědeného jídla (kg – PROTEIN.perKg, mléko podle druhu). */
function proteinKgOf(eaten: Eaten): number {
  return (
    eaten.grainKg * PROTEIN.perKg.grain +
    eaten.meatKg * PROTEIN.perKg.meat +
    eaten.cheeseKg * PROTEIN.perKg.cheese +
    eaten.eggsKg * PROTEIN.perKg.eggs +
    eaten.legumesKg * PROTEIN.perKg.legumes +
    eaten.milkProteinKg
  );
}

/**
 * Snědené maso po původu (kg; součet je `Eaten.meatKg`) – rozpis nasycení (diet.md – Co hráč vidí;
 * Martin 6. 12. 2026): čerstvé maso z porážky (zabíjačka, letní kus, nouzová porážka), uzené (z
 * porážky, koně, voli, nákup a ostatní), ryby a zvěřina (oka, lov, hlídky polí) čerstvé i uzené.
 */
export interface EatenMeat {
  freshKg: number;
  smokedKg: number;
  fishKg: number;
  gameKg: number;
}

/** Snědené maso bez původu: čerstvé maso dne je čerstvé maso, zbytek uzené (ryby a zvěřina 0). */
function meatWithoutOrigin(eaten: Eaten): EatenMeat {
  const freshKg = Math.max(0, eaten.freshMeatKg ?? 0);
  return {
    freshKg,
    smokedKg: Math.max(0, eaten.meatKg - freshKg),
    fishKg: 0,
    gameKg: 0,
  };
}

/**
 * Kolik nasycení (0–1) tvoří která potravina – rozpis u nasycení v horní liště (diet.md – Co hráč
 * vidí; Martin 6. 12. 2026: „co luštěniny, ryby, zvěřina, ovoce, med, čerstvé maso atd.?“). Maso po
 * původu (`EatenMeat`), mléko a sýr zvlášť; med a víno jen energie. Co se nejedlo, má 0.
 */
export interface SatiationParts {
  grain: number;
  legumes: number;
  freshMeat: number;
  smokedMeat: number;
  fish: number;
  game: number;
  milk: number;
  cheese: number;
  eggs: number;
  fruit: number;
  honey: number;
  wine: number;
}

/**
 * Rozdělí nasycení dne na potraviny (diet.md – Co hráč vidí, rozdělení návrh Clauda): nasycení
 * = E × (0,60 + 0,34 × P + 0,06 × F) = 0,60 × E + 0,34 × E × P + 0,06 × E × F, díl potraviny = 0,60 ×
 * její podíl na energii + 0,34 × E × její podíl na pokrytí bílkovin + 0,06 × E × pokrytí ovoce (jen
 * ovoce). Oříznutá energie i bílkoviny se dělí poměrně (podíl na E = podíl na součtu energie × E,
 * na P podle kg bílkovin), takže součet dílů je nasycení. Maso se dělí po původu podle kg (`meat` –
 * `mealMeatOrigin`; bez něj čerstvé a uzené), mléko a sýr podle své energie a bílkovin. Bez potřeby
 * bílkovin (P = 1, nikdo je nejedl) jde díl bílkovin podle energie; nikdo nejí → samé nuly.
 */
export function satiationParts(
  diet: DietDay,
  eaten: Eaten,
  meat: EatenMeat = meatWithoutOrigin(eaten),
): SatiationParts {
  const { shares } = diet;
  const meatKg = meat.freshKg + meat.smokedKg + meat.fishKg + meat.gameKg;
  // maso má na kg stejnou energii i bílkoviny – podíl masa se dělí podle kg
  const meatShare = (kg: number): number => (meatKg > 0 ? (shares.meat * kg) / meatKg : 0);
  const milkEnergy = Math.max(0, eaten.milkEnergy);
  const cheeseEnergy = Math.max(0, eaten.cheeseKg) * DAIRY.cheeseEnergy;
  const dairyShare = (part: number): number =>
    milkEnergy + cheeseEnergy > 0 ? (shares.dairy * part) / (milkEnergy + cheeseEnergy) : 0;
  const energy: SatiationParts = {
    grain: shares.grain,
    legumes: shares.legumes ?? 0,
    freshMeat: meatShare(meat.freshKg),
    smokedMeat: meatShare(meat.smokedKg),
    fish: meatShare(meat.fishKg),
    game: meatShare(meat.gameKg),
    milk: dairyShare(milkEnergy),
    cheese: dairyShare(cheeseEnergy),
    eggs: shares.eggs,
    fruit: shares.fruit,
    honey: shares.honey ?? 0,
    wine: shares.wine ?? 0,
  };
  const protein: SatiationParts = {
    grain: eaten.grainKg * PROTEIN.perKg.grain,
    legumes: eaten.legumesKg * PROTEIN.perKg.legumes,
    freshMeat: meat.freshKg * PROTEIN.perKg.meat,
    smokedMeat: meat.smokedKg * PROTEIN.perKg.meat,
    fish: meat.fishKg * PROTEIN.perKg.meat,
    game: meat.gameKg * PROTEIN.perKg.meat,
    milk: eaten.milkProteinKg,
    cheese: eaten.cheeseKg * PROTEIN.perKg.cheese,
    eggs: eaten.eggsKg * PROTEIN.perKg.eggs,
    fruit: 0,
    honey: 0,
    wine: 0,
  };
  const keys = Object.keys(energy) as (keyof SatiationParts)[];
  const energyTotal = keys.reduce((total, key) => total + energy[key], 0);
  const proteinTotal = keys.reduce((total, key) => total + protein[key], 0);
  const { base, protein: proteinWeight, fruit: fruitWeight } = DIET.quality;
  const fruitCoverage = Math.min(1, Math.max(0, shares.fruit / DIET.fruitShare));
  // bílkoviny po potravinách podle kg; nikdo je nejedl (a potřeba žádná) → podle energie
  const proteinBy = proteinTotal > 0 ? protein : energy;
  const proteinByTotal = proteinTotal > 0 ? proteinTotal : energyTotal;
  const parts = { ...energy };
  let sum = 0;
  for (const key of keys) {
    const e = energyTotal > 0 ? (energy[key] / energyTotal) * diet.energy : 0;
    const p = proteinByTotal > 0 ? (proteinBy[key] / proteinByTotal) * diet.protein : 0;
    const f = key === 'fruit' ? fruitCoverage : 0;
    parts[key] = base * e + proteinWeight * diet.energy * p + fruitWeight * diet.energy * f;
    sum += parts[key];
  }
  // kvalita stravy je nejvýš 1 – kdyby váhy přesáhly 1, součet dílů se srovná na nasycení
  const scale = sum > 0 ? diet.satiation / sum : 0;
  for (const key of keys) parts[key] *= scale;
  return parts;
}

/** Vstup jídla dne – zásoby na konci včerejška, dnešní mléko a vejce, potřeba a výhled. */
export interface DietInput {
  grainKg: number;
  /**
   * Denní podíl zásob obilí, který zbude po ztrátách skladováním (production-chains.md – Obilné
   * jámy – `grainStoresKeep`: zapečetěné jámy ztrácí méně); bez údaje podle nádob jako dřív.
   */
  grainKeepPerDay?: number;
  /**
   * Nevymlácené snopy, které ves vymlátí (kg zrna – production-chains.md, Humno; `sheavesOutlook`):
   * výhled do sklizně s nimi počítá, jí se jen vymlácené obilí (`grainKg`). Bez údaje žádné.
   */
  sheavesGrainKg?: number;
  /** Totéž u luštěnin (kg) – výhled do sklizně s nimi počítá. Bez údaje žádné. */
  sheavesLegumesKg?: number;
  /**
   * Zásoba uzeného masa (kg) celá – i se zásobou z porážky 1. 11. (`slaughterMeatKg`). Ostatní
   * uzené (zbytky čerstvého, lov, hlídky, koně, voli, nouzová porážka) se jí hned za čerstvým
   * masem, do plné potřeby.
   */
  meatKg: number;
  /**
   * Z toho zásoba z porážky 1. 11. (kg, nejvýš `meatKg` – diet.md, Pořadí jídla; Martin
   * 18. 11. 2026: „Uzené rozlož“): jí se jen svým dílem do konce masa (`daysToMeatEnd`), v hladu
   * do sklizně, je-li dřív (`eatDiet`), až po mléku, vejcích, čerstvém a ostatním uzeném. Bez údaje
   * žádná.
   */
  slaughterMeatKg?: number;
  fruitKg: number;
  /**
   * Čerstvé maso dne (kg – porážka v zimě i v létě, ryby a drobná zvěř; diet.md, Strava po vrstvách
   * a porážka celý rok): jí se před uzeným (`meatKg`); co se nesní, se udí – přidá se k ostatnímu
   * uzenému. Bez údaje žádné.
   */
  freshMeatKg?: number;
  /**
   * Čerstvé maso z porážky od zítřka do sklizně (energie v kg obilí – v zimě čekající kusy, v létě
   * maso pro rod vojvody; `freshMeatAheadEnergy`) – výhled s ním počítá. Bez údaje žádné.
   */
  freshAheadEnergy?: number;
  /**
   * Ryby, které ves ještě chytí od zítřka do sklizně (energie v kg obilí – `fishAheadKg`, nejvýš
   * zbytek letošní kvóty) – výhled s nimi počítá; dnešní úlovek je v čerstvém mase dne
   * (`freshMeatKg`). Bez údaje žádné.
   */
  fishAheadEnergy?: number;
  /** Zásoba sýra (kg). */
  cheeseKg?: number;
  /** Dnes nadojené mléko (l), jeho bílkoviny (kg) a energie (kg obilí). */
  milkL?: number;
  milkProteinKg?: number;
  milkEnergy?: number;
  /** Dnes snesená vejce (kg) – jí se čerstvá, co se nesní, zkazí se. */
  eggsKg?: number;
  /** Zásoba luštěnin (kg). */
  legumesKg?: number;
  /** Zásoba medu (kg – zboží vsi i s dnešním medem z klátů); bez údaje žádná. */
  honeyKg?: number;
  /**
   * Pevný příděl medu za den (kg – `villageHoneyRationKg`, hides-honey.md – Klát u obydlí): jí se
   * z toho, co je, zbytek zůstane v zásobě – když jídla do sklizně dost není, jí se i zásoba
   * (`eatDiet`, Med v hladu). Bez údaje žádný.
   */
  honeyRationKg?: number;
  /**
   * Víno, které lidé dnes vypili (l – `drinkWine`, bez přijímání): jeho energie jde napřed do
   * dnešního jídla jako pevný příděl (wine.md – K čemu víno je; Rozhodnutí plánu vína, bod 7) –
   * jen dnešní energie, výhled do sklizně s ním nepočítá (víno není chléb). Bez údaje žádné.
   */
  wineL?: number;
  /** Potřeba energie vsi za den (kg obilí). */
  needPerDay: number;
  /** Potřeba bílkovin vsi za den (kg); bez údaje bílkoviny pokryté. */
  proteinNeedPerDay?: number;
  /** Dní do sklizně včetně dneška (přídělový systém – `daysUntilFoodHarvest`). */
  daysToHarvest: number;
  /** Dní, kdy ještě jde jíst ovoce, včetně dneška (`daysUntilAppleRot`); 0 = žádné. */
  daysToRot: number;
  /**
   * Dní, kdy se ještě jí maso, včetně dneška (`daysUntilMeatEnd` – do zkažení, v září a říjnu
   * do porážky): zásoba z porážky 1. 11. se do konce sní rovným dílem – denně zásoba ÷ tyto dny
   * (v hladu ÷ dny do sklizně, je-li dřív), poslední den zbytek –, ostatní maso (čerstvé i uzené)
   * aspoň tímto tempem (tempo proti zkažení – `eatDiet`).
   */
  daysToMeatEnd: number;
  /**
   * Mléko, které stáda dají od zítřka do sklizně (energie v kg obilí, za den nejvýš potřeba –
   * `milkEnergyBetween`) – výhled s ním počítá (fields.md – Osev podle stravy). Bez údaje žádné.
   */
  milkAheadEnergy?: number;
  /** Pokrytí nádobami 0–1 – ztráty zásob obilí (crafts.md). */
  potteryCoverage: number;
}

/** Výsledek jídla dne – zásoby po jídle, jídlo dne a výhled energie do sklizně. */
export interface DietResult {
  grainKg: number;
  /** Uzené po jídle celé (i se zásobou z porážky 1. 11.). */
  meatKg: number;
  /** Z toho zásoba z porážky 1. 11. po jídle (kg). */
  slaughterMeatKg: number;
  fruitKg: number;
  /** Zásoba sýra po jídle – i se sýrem z dnešního přebytku mléka. */
  cheeseKg: number;
  /** Kolik sýra dnes přibylo z mléka, které se nevypilo (kg). */
  cheeseMadeKg: number;
  /** Zásoba luštěnin po jídle (kg). */
  legumesKg: number;
  /** Zásoba medu po jídle (kg) – nekazí se. */
  honeyKg: number;
  /** Co ves dnes snědla celkem (kg; mléko v litrech) – v pořadí jídla, čerstvé maso zvlášť. */
  eaten: Eaten;
  diet: DietDay;
  /**
   * Příděl energie do sklizně podle výhledu 0–1 – průměr do sklizně; co se kazí, se dnes může jíst
   * rychleji (tempo proti zkažení). Pod 1 ves hladoví.
   */
  outlook: number;
  /**
   * Obilí, které po dnešním jídle zbude navíc do sklizně (kg, i se snopy; po ztrátách skladováním do
   * žní, jí-li se rovným dílem) – lidé jedí napřed, z něj dostanou obilí koně (horses.md – Krmení);
   * 0, když ves šetří.
   */
  grainSpareKg: number;
  /** Dní do sklizně, se kterými výhled počítal (`DietInput.daysToHarvest`, nejméně 1). */
  daysToHarvest: number;
}

/** Denní podíl zásob obilí, který zbude po ztrátách skladováním (jako v `eatDiet`). */
export function grainKeepPerDay(
  input: Pick<DietInput, 'grainKeepPerDay' | 'potteryCoverage'>,
): number {
  return input.grainKeepPerDay ?? (1 - storageLossPerYear(input.potteryCoverage)) ** (1 / 365);
}

/**
 * Podíl dnešního obilí (po dnešní ztrátě), který se sní, když se jí rovným dílem `count` dní od
 * dne `from` (0 = dnes) a zbytek do té doby dál ztrácí skladováním (`keep` – `grainKeepPerDay`):
 * kilo snědené za j dní potřebuje dnes keep^−j kg, podíl je tedy count ÷ Σ keep^−j. Výhled do
 * sklizně tak počítá se ztrátami do žní stejným pravidlem, jakým vzniknou (fields.md – Přídělový systém; Martin
 * 15. 11. 2026) – příděl je od začátku přesný a nekloní se.
 */
function grainEatenShare(keep: number, from: number, count: number): number {
  if (keep >= 1 || count <= 0) return 1;
  const grow = 1 / keep;
  // Σ grow^j pro j = from … from + count − 1 = grow^from × (grow^count − 1) ÷ (grow − 1)
  return (count * (grow - 1)) / (grow ** from * (grow ** count - 1));
}

/**
 * Zásoby dne po ztrátách a jídlo mimo obilí (energie v kg obilí) – sdílí ho `eatDiet`
 * i `grainAheadForOutlookKg`, výhled a obrácený výhled tak souhlasí (návrh Clauda).
 */
interface DietPlan {
  need: number;
  /** Dní do sklizně včetně dneška (nejméně 1). */
  days: number;
  /**
   * Zásoby po dnešní ztrátě (kg): ostatní uzené maso (bez zásoby z porážky 1. 11.), zásoba
   * z porážky 1. 11., sýr, luštěniny; čerstvé maso, jablka a med dne.
   */
  meat: number;
  slaughter: number;
  fresh: number;
  fruit: number;
  cheese: number;
  legumes: number;
  honey: number;
  /** Dnešní mléko – litry, bílkoviny (kg) a energie. */
  milkL: number;
  milkProtein: number;
  milkEnergy: number;
  /** Dnešní vejce (kg) a jejich energie. */
  eggs: number;
  eggsEnergy: number;
  /** Energie ovoce, které jde dnes jíst (po zkažení 0). */
  fruitToday: number;
  /**
   * Nejvýš kolik ovoce (energie) se za den sní (diet.md – Pořadí jídla; Martin 22. 11. 2026):
   * do 5 % potřeby energie vždy (`fruitAlways`) a tempo proti zkažení (co by do zkažení zbylo),
   * v hladu i jablka k přídělu (`hungerFruit`), nad to jen ovoce navíc, které nahradí obilí a luštěniny, jež ves k bílkovinám nepotřebuje
   * (`fruitSpare`). Bez potřeby bílkovin bez omezení.
   */
  fruitMost: number;
  /** Ovoce, se kterým výhled do sklizně počítá (energie – nejvýš `fruitMost` za dny do zkažení). */
  fruitAhead: number;
  /**
   * Jídlo mimo obilí a med do sklizně (energie): dnešní mléko (nejvýš potřeba dne – zbytek je sýr),
   * vejce dnes i dalších dnů, čerstvé maso dne i z porážky do sklizně, ryby od zítřka, mléko stád
   * do sklizně, ostatní uzené nejvýš potřeba a ovoce nejvýš `fruitMost` za dny do zkažení, zásoba z porážky 1. 11.
   * svým dílem (nejvýš potřeba dne) za dny výhledu do konce masa i se ztrátou uzením, sýr
   * a luštěniny (i snopy) po ztrátách – celé nejvýš potřeba za dny do sklizně.
   */
  aheadEnergy: number;
  /**
   * Tempo proti zkažení (energie za den – návrh Clauda): ovoce ÷ dny do zkažení (i nad 5 % potřeby –
   * co by zbylo, ves sní rovným dílem), maso (ostatní
   * uzené i dnešní čerstvé) ÷ dny do konce masa; `spoilPace` – i s vejci dne a nutným dílem zásoby
   * z porážky 1. 11. celkem: kolik se dnes aspoň sní, aby se vejce, ovoce a maso stihly sníst
   * rovným dílem do zkažení.
   */
  fruitPace: number;
  meatPace: number;
  spoilPace: number;
  /**
   * Co ze zásoby z porážky 1. 11. se musí sníst dnes, jinak se zkazí (energie – Martin 18. 11. 2026:
   * „Pokud bude přebytek masa, ať klidně všichni jedí jenom maso, pokud se tím zabrání jeho
   * zkažení“): zásoba nad plnou potřebu za zbývající dny do konce masa (bez dneška), nejvýš plná
   * potřeba – jí se v tempu proti zkažení, před mlékem (návrh Clauda 18. 11. 2026).
   */
  slaughterMust: number;
  /**
   * Díl zásoby z porážky 1. 11. dnes (energie – diet.md, Pořadí jídla; Martin 18. 11. 2026: „Uzené
   * rozlož“): zásoba po dnešní ztrátě ÷ dny do konce masa, v hladu ÷ dny do sklizně, je-li dřív
   * (`dietPlan` – `untilHarvest`), poslední den zbytek. Jí se až po mléku, vejcích, čerstvém
   * a ostatním uzeném, do plné potřeby (i nad dnešní příděl); nad něj se nejí, co se nevejde,
   * zůstane v zásobě (návrh Clauda).
   */
  slaughterShare: number;
  /** Pevný příděl medu dnes (kg), do sklizně (energie – jen na dny, kdy zásoba vydrží). */
  honeyEaten: number;
  honeyUntilHarvest: number;
  /** Energie celé zásoby medu – jídlo jako obilí, když jídla do sklizně není dost. */
  honeyAll: number;
  /** Víno vypité dnes (l – `DietInput.wineL`) – jen jídlo dne, výhled s ním nepočítá. */
  wine: number;
}

/**
 * Kolik dílů zásoby uzeného se sní za `count` dní od dneška, když díl každý den ubude o ztrátu
 * uzením (`DAILY_MEAT_KEEP`): Σ keep^j pro j = 0 … count − 1 (geometrická řada) – díl dnes = 1.
 */
function keptDays(count: number): number {
  if (count <= 0) return 0;
  return (1 - DAILY_MEAT_KEEP ** count) / (1 - DAILY_MEAT_KEEP);
}

/**
 * Ovoce, které se za den sní vždy (energie – diet.md, Pořadí jídla; Martin 22. 11. 2026: „Ano“ na
 * otázku „Mají jablka nahrazovat obilí jen tak, aby lidé nepřišli o bílkoviny?“): do 5 % potřeby
 * energie (`DIET.fruitShare` – plné ovoce v kvalitě stravy). Nad to jen ovoce navíc (`fruitSpare`).
 * Bez potřeby bílkovin (vstup bez údaje – bílkoviny pokryté) bez omezení.
 */
function fruitAlways(input: DietInput): number {
  return (input.proteinNeedPerDay ?? 0) > 0
    ? DIET.fruitShare * Math.max(0, input.needPerDay)
    : Infinity;
}

/**
 * Zásoby dne po ztrátách a jídlo mimo obilí do sklizně (`eatDiet`) – na zásobě obilí nezávisí.
 * `untilHarvest` – ves je v hladu: díl zásoby z porážky 1. 11. do sklizně, je-li dřív než konec
 * masa (diet.md – V hladu do sklizně). `fruitExtra` – ovoce navíc nad 5 % potřeby za den
 * (`fruitSpare`); `hungerFruit` – jablka nad 5 % potřeby za den, která ves v hladu jí k přídělu
 * (`hungerFruit`) – i v tempu proti zkažení; bez nich se ovoce jí a do výhledu počítá nejvýš 5 %
 * potřeby (`fruitAlways`).
 */
function dietPlan(
  input: DietInput,
  untilHarvest = false,
  fruitExtra = 0,
  hungerFruit = 0,
): DietPlan {
  // uzené celé po dnešní ztrátě – z něj zásoba z porážky 1. 11. (nejvýš celé) a ostatní uzené
  const smoked = Math.max(0, input.meatKg) * DAILY_MEAT_KEEP;
  const slaughter = Math.min(smoked, Math.max(0, input.slaughterMeatKg ?? 0) * DAILY_MEAT_KEEP);
  const meat = smoked - slaughter;
  const fresh = Math.max(0, input.freshMeatKg ?? 0);
  const fruit = Math.max(0, input.fruitKg);
  const cheese = Math.max(0, input.cheeseKg ?? 0) * DAILY_CHEESE_KEEP;
  const legumes = Math.max(0, input.legumesKg ?? 0) * legumeKeepPerDay(input.potteryCoverage);
  const honey = Math.max(0, input.honeyKg ?? 0);
  const milkEnergy = Math.max(0, input.milkEnergy ?? 0);
  const eggs = Math.max(0, input.eggsKg ?? 0);
  const eggsEnergy = eggs * DIET.energy.eggs;
  const need = input.needPerDay;
  const days = Math.max(1, input.daysToHarvest);
  const rotDays = Math.max(0, input.daysToRot);
  const meatDays = Math.max(1, input.daysToMeatEnd);
  const fruitToday = rotDays > 0 ? fruitEnergy(fruit) : 0;
  // ovoce do 5 % potřeby vždy, v hladu i jablka k přídělu, nad to jen navíc podle bílkovin
  // (diet.md – Pořadí jídla)
  // jablka, která by do dne zkažení zbyla, ves sní rovným dílem do zkažení i nad 5 % (tempo proti
  // zkažení – Martin 22. 11. 2026: „Pokud shnijí ta, co lidé nasbírali (utratili za ně práci) je
  // to špatně“; návrh Clauda: ves bez nádob po úmrtí nebo odchodu), pravidlo bílkovin platí až nad
  // toto tempo
  const rotPace = rotDays > 0 ? fruitToday / rotDays : 0;
  const fruitPaceMost = Math.max(fruitAlways(input), rotPace) + Math.max(0, hungerFruit);
  const fruitMost = fruitPaceMost + Math.max(0, fruitExtra);
  const fruitAhead = Math.min(fruitToday, Math.min(need, fruitMost) * Math.min(days, rotDays));
  // díl zásoby z porážky 1. 11. – rovným dílem do konce masa, v hladu do sklizně, je-li dřív
  // (návrh Clauda 22. 11. 2026 – Martin: „vyprodukovat co nejvíce za co nejmenší množství práce“);
  // poslední den (dny 1) zbytek
  const slaughterShare =
    meatEnergy(slaughter) / (untilHarvest ? Math.min(days, meatDays) : meatDays);
  // co se kazí, jen kolik se do zkažení stihne sníst plnou potřebou; zásoba z porážky 1. 11. svým
  // dílem do konce výhledu i se ztrátou uzením (díl ubývá s ní – `keptDays`), díl nejvýš potřeba
  // dne (víc se nesní); mléko stád do sklizně za den nejvýš potřeba (`milkEnergyBetween`), čerstvé
  // maso z porážky – v zimě nejvýš potřeba za dny zimy, v létě potřeba rodu vojvody
  // (`freshMeatAheadEnergy`) –, ryby od zítřka nejvýš do kvóty (`fishAheadKg`; dnešní jsou
  // v čerstvém mase dne)
  const ahead =
    Math.min(milkEnergy, need) +
    eggsEnergy * days +
    meatEnergy(fresh) +
    Math.max(0, input.freshAheadEnergy ?? 0) +
    Math.max(0, input.fishAheadEnergy ?? 0) +
    Math.max(0, input.milkAheadEnergy ?? 0) +
    Math.min(meatEnergy(meat), need * Math.min(days, meatDays)) +
    Math.min(slaughterShare, need) * keptDays(Math.min(days, meatDays)) +
    fruitAhead +
    cheese * DAIRY.cheeseEnergy +
    legumeEnergy(legumes + Math.max(0, input.sheavesLegumesKg ?? 0));
  // vejce dnes, ovoce do zkažení (nejvýš 5 % potřeby, v hladu i s jablky k přídělu), maso
  // (ostatní uzené i čerstvé) do konce masa rovným dílem
  const fruitPace = Math.min(rotPace, fruitPaceMost);
  const meatPace = meatEnergy(meat + fresh) / meatDays;
  // ze zásoby z porážky 1. 11. dnes napřed, co by se jinak zkazilo – co nad plnou potřebu za
  // zbývající dny do konce masa přebývá (poslední den celý zbytek), nejvýš plná potřeba
  const slaughterMust = Math.min(
    Math.max(0, need),
    Math.max(0, meatEnergy(slaughter) - Math.max(0, need) * (meatDays - 1)),
  );
  // med pevným přídělem z toho, co je (hides-honey.md – Klát u obydlí); do sklizně jen, dokud
  // zásoba vydrží – med, který klády dají do žní, výhled nezná. Když jídla do sklizně není dost,
  // je celá zásoba jídlo jako obilí (`honeyAll` – Med v hladu)
  const honeyEaten = Math.min(honey, Math.max(0, input.honeyRationKg ?? 0));
  const honeyDays = honeyEaten > 0 ? honey / honeyEaten : 0;
  return {
    need,
    days,
    meat,
    slaughter,
    fresh,
    fruit,
    cheese,
    legumes,
    honey,
    milkL: Math.max(0, input.milkL ?? 0),
    milkProtein: Math.max(0, input.milkProteinKg ?? 0),
    milkEnergy,
    eggs,
    eggsEnergy,
    fruitToday,
    fruitMost,
    fruitAhead,
    aheadEnergy: Math.min(need * days, ahead),
    fruitPace,
    meatPace,
    spoilPace: eggsEnergy + fruitPace + meatPace + slaughterMust,
    slaughterMust,
    slaughterShare,
    honeyEaten,
    honeyUntilHarvest: honeyEnergy(honeyEaten) * Math.min(days, honeyDays),
    honeyAll: honeyEnergy(honey),
    wine: Math.max(0, input.wineL ?? 0),
  };
}

/**
 * Kolik kg ze zásoby `kg` s energií `energy` se sní, sní-li se z ní energie `eaten` – celá zásoba
 * přesně (zbytek nezůstane jen z chyb zaokrouhlení).
 */
function eatenKg(kg: number, energy: number, eaten: number): number {
  if (energy <= 0 || eaten <= 0) return 0;
  return eaten >= energy ? kg : (kg * eaten) / energy;
}

/**
 * Nejmenší obilí do sklizně (kg zrna – zásoby po dnešní ztrátě a snopy, které ves vymlátí), se
 * kterým výhled `eatDiet` dá příděl energie aspoň `outlook` (0–1) – s celou ostatní stravou
 * vstupu (`dietPlan` – mléko dne i stád do sklizně, vejce, čerstvé maso i ze zimní porážky,
 * ostatní uzené, zásoba z porážky 1. 11. svým dílem – pod plným přídělem do sklizně –, ovoce, sýr
 * a luštěniny). Pod plným přídělem
 * je celá zásoba medu jídlo jako obilí (hides-honey.md – Med v hladu), plný příděl počítá jen
 * s pevným přídělem medu do sklizně – ves pak jí dosyta bez zásoby medu. Přesně obrácený výhled
 * `eatDiet` (fields.md – Osivo ze zásob, přežívací zásoba), i se ztrátami skladováním do žní
 * (`grainEatenShare`). Platí pro cíl pod 1 (v hladu); plný příděl `eatDiet` dá i s menším obilím
 * přes díl zásoby z porážky do sklizně, cíl 1 tu tedy dává horní odhad, ne nejmenší obilí. Pod
 * plným přídělem se všemi jablky, která ves do zkažení sní (v hladu jablka k přídělu –
 * `hungerFruit`; pod plným přídělem jich do něj vždy chybí víc, než jich je), cíl 1 jen s jablky
 * do 5 % (`fruitAlways`) – při plném přídělu výhled počítá i s ovocem navíc (`fruitSpare`), i tím
 * je cíl 1 horní odhad.
 */
export function grainAheadForOutlookKg(input: DietInput, outlook: number): number {
  const target = Math.min(1, outlook);
  if (input.needPerDay <= 0 || target <= 0) return 0;
  // pod plným přídělem je ves v hladu – zásoba z porážky 1. 11. dílem do sklizně jako v `eatDiet`
  // (s ním výhled vyjde výš než s dílem do konce masa, se kterým `eatDiet` hlad pozná)
  const { need, days, aheadEnergy, honeyAll, honeyUntilHarvest } = dietPlan(
    input,
    target < 1,
    0,
    target < 1 ? Infinity : 0,
  );
  const honey = target < 1 ? honeyAll : honeyUntilHarvest;
  const eaten = target * need * days - aheadEnergy - honey;
  return Math.max(0, eaten) / grainEatenShare(grainKeepPerDay(input), 0, days);
}

/** Výhled do sklizně (`eatDiet`). */
interface HarvestOutlook {
  /** Příděl energie do sklizně 0–1. */
  outlook: number;
  /** Obilí navíc do sklizně (kg) – jen při plném přídělu bez zásoby medu. */
  grainSpareKg: number;
  /** V hladu podíl medu na dnešním obilí a medu (celá zásoba je jídlo jako obilí); null = pevný příděl. */
  honeyShare: number | null;
}

/**
 * Výhled do sklizně z jídla mimo obilí `plan` a obilí, které se do sklizně opravdu sní
 * (`aheadEaten`): stačí-li s pevným přídělem medu na plnou potřebu, příděl je plný a obilí navíc
 * dostanou koně; jinak je celá zásoba medu jídlo jako obilí (hides-honey.md – Med v hladu; Martin
 * 15. 11. 2026: „Ano – jsou to kalorie jako každé jiné.“) – jí se s obilím jedním přídělem, med
 * svým podílem na obilí a medu, které se do sklizně snědí (med se nekazí). Doplní-li med, co
 * chybí, ves jí dosyta a zbytek medu zůstane, jinak příděl = (jídlo mimo obilí + obilí + celý med)
 * ÷ potřeba do sklizně.
 */
function harvestOutlook(plan: DietPlan, aheadEaten: number): HarvestOutlook {
  const { need, days, aheadEnergy, honeyUntilHarvest, honeyAll } = plan;
  // obilí, které s jídlem mimo obilí a pevným přídělem medu dá do sklizně plnou potřebu
  const grainNeed = need * days - aheadEnergy - honeyUntilHarvest;
  if (aheadEaten >= grainNeed) {
    return { outlook: 1, grainSpareKg: aheadEaten - grainNeed, honeyShare: null };
  }
  const honeyNeed = need * days - aheadEnergy - aheadEaten;
  if (honeyAll >= honeyNeed) {
    return { outlook: 1, grainSpareKg: 0, honeyShare: honeyNeed / (aheadEaten + honeyNeed) };
  }
  return {
    outlook: (aheadEnergy + aheadEaten + honeyAll) / (need * days),
    grainSpareKg: 0,
    honeyShare: honeyAll > 0 ? honeyAll / (aheadEaten + honeyAll) : 0,
  };
}

/**
 * Jeden den jídla vsi (diet.md – Strava po vrstvách a porážka celý rok; Martin 18. 11. 2026:
 * „První se musí jíst, to, co se nejdřív zkazí, protože obilí lze skladovat“, „Pokud bude
 * přebytek masa, ať klidně všichni jedí jenom maso, pokud se tím zabrání jeho zkažení“, „Strop
 * bych úplně zrušil“, „Uzené rozlož“): ztráty zásob (obilí podle nádob a jam, maso uzením, sýr
 * sušením, luštěniny), výhled do sklizně a jídlo dne bez stropů.
 *
 * - Výhled: jídlo mimo obilí do sklizně (`dietPlan` – `aheadEnergy`, zásoba z porážky 1. 11. svým
 *   dílem) a obilí do
 *   sklizně (i snopy) po ztrátách skladováním do dne, kdy se sní (`grainEatenShare`). Stačí-li
 *   s pevným přídělem medu na plnou potřebu, příděl je plný a obilí navíc dostanou koně
 *   (`grainSpareKg`). Jinak je celá zásoba medu jídlo jako obilí (hides-honey.md – Med v hladu):
 *   doplní-li, co chybí, ves jí dosyta, jinak příděl = (jídlo mimo obilí + obilí + celý med) ÷
 *   potřeba do sklizně (`harvestOutlook`).
 * - V hladu do sklizně (diet.md; návrh Clauda 22. 11. 2026): nedá-li výhled s dílem zásoby
 *   z porážky 1. 11. do konce masa plný příděl, je díl zásoba ÷ dny do sklizně, je-li sklizeň dřív
 *   než konec masa – výhled se s ním spočte znovu a jídlo dne jí tentýž díl. Rozhoduje výhled
 *   s dnešním dílem, ne s dílem do sklizně (ten zvedne výhled třeba až na plný – bez kruhu); díl do
 *   sklizně výhled jen zvedá, ves tak nikdy nejí méně než dřív a nic nečeká na dobu po sklizni.
 * - V hladu jablka k přídělu (diet.md – Pořadí jídla; návrh Clauda k Martinovu 22. 11. 2026):
 *   nedá-li výhled s jablky do 5 % potřeby plný příděl, jsou jablka nad 5 % jídlo – výhled s nimi
 *   počítá, nejvýš kolik do plné potřeby do sklizně chybí, a jídlo dne je jí rovným dílem do
 *   zkažení (`hungerFruit`). Obilí, které ušetří, ves do sklizně sní – bílkoviny neubudou.
 *   Rozhoduje výhled s jablky do 5 % (bez kruhu).
 * - Dnes se sní příděl × potřeba, ale aspoň tempem proti zkažení – vejce dnes, ovoce do zkažení
 *   a maso (čerstvé a ostatní uzené) do konce rovným dílem – a nejvýš celá potřeba (návrh Clauda:
 *   co by se zkazilo, sní ostatní).
 * - Složení: pevný příděl medu (jí se, i když obilí stačí – návrh Clauda, jinak by med nikdy nedal
 *   štěstí), pak tempo proti zkažení – i v hojnosti, ať nic, co jde sníst, nepřijde nazmar; nad
 *   plnou potřebu se krátí od nejtrvanlivějšího (maso, ovoce, vejce naposled; návrh Clauda); na
 *   konci tempa i nutný díl zásoby z porážky 1. 11. (`slaughterMust` – co by se jinak zkazilo) –,
 *   pak zbytek v pořadí mléko, vejce, čerstvé maso, ostatní uzené, zbytek dílu zásoby z porážky
 *   1. 11. (`slaughterShare` – zásoba ÷ dny do konce masa, do plné potřeby i nad dnešní příděl, nad
 *   díl ne; co se nevejde, zůstane v zásobě – návrh Clauda 18. 11. 2026), sýr, ovoce, luštěniny a obilí
 *   (nejvýš vymlácená zásoba). V hladu je místo pevného přídělu med za obilím – podílem na obilí
 *   a medu, které se do sklizně snědí, obojí tak vyjde na den sklizně. Nevypité mléko se zpracuje
 *   na sýr, nesnědené čerstvé maso se vyudí (k ostatnímu uzenému), nesnědená vejce se zkazí.
 */
export function eatDiet(input: DietInput): DietResult {
  const keep = grainKeepPerDay(input);
  const grain = input.grainKg * keep;
  const first = dietPlan(input);
  // snopy, které ves vymlátí – výhled do sklizně s nimi počítá, jí se jen vymlácené
  // (production-chains.md – Humno)
  const ahead = grain + Math.max(0, input.sheavesGrainKg ?? 0);
  if (first.need <= 0) {
    // nikdo nejí – mléko na sýr
    const made = cheeseFromMilk(first.milkProtein);
    return {
      grainKg: grain,
      meatKg: first.meat + first.slaughter + first.fresh,
      slaughterMeatKg: first.slaughter,
      fruitKg: first.fruit,
      cheeseKg: first.cheese + made,
      cheeseMadeKg: made,
      legumesKg: first.legumes,
      honeyKg: first.honey,
      eaten: nothingEaten(),
      diet: dietOf(0, 0, NOTHING),
      outlook: 1,
      grainSpareKg: ahead,
      daysToHarvest: first.days,
    };
  }
  // obilí, které se do sklizně opravdu sní – zbytek zásob mezitím ubude skladováním (rovným dílem
  // od dneška; fields.md – Přídělový systém)
  const aheadEaten = ahead * grainEatenShare(keep, 0, first.days);
  let plan = first;
  let view = harvestOutlook(first, aheadEaten);
  // ovoce nad 5 % potřeby jen místo obilí a luštěnin, které ves k bílkovinám nepotřebuje (diet.md –
  // Pořadí jídla; Martin 22. 11. 2026) – bez potřeby bílkovin bez omezení
  const proteinNeed = Math.max(0, input.proteinNeedPerDay ?? 0);
  const limited = Number.isFinite(first.fruitMost) && first.fruitToday > 0;
  // při plném přídělu výhled počítá i s ovocem navíc, které ves dnes sní (obilí navíc dostanou
  // koně); v hladu s jablky k přídělu (níž)
  let spare = 0;
  let served: Served | null = null;
  if (limited && view.outlook >= 1) {
    served = serveMeal(first, view, grain, first.fruitMost);
    spare = fruitSpare(served, proteinNeed);
    if (spare > 0) {
      plan = dietPlan(input, false, spare);
      view = harvestOutlook(plan, aheadEaten);
      served = null;
    }
  }
  // v hladu (výhled s dnešním dílem nedá plný příděl) zásoba z porážky 1. 11. dílem do sklizně,
  // je-li dřív než konec masa – výhled i jídlo dne s tímtéž dílem (diet.md – V hladu do sklizně)
  const hungry =
    view.outlook < 1 &&
    first.slaughter > 0 &&
    Math.max(1, input.daysToHarvest) < Math.max(1, input.daysToMeatEnd);
  // plán, ze kterého se čte celé jídlo dne (až po rozhodnutí o hladu – díl `slaughterShare`)
  if (hungry) {
    plan = dietPlan(input, true);
    view = harvestOutlook(plan, aheadEaten);
  }
  // v hladu (výhled s jablky do 5 % nedá plný příděl) jablka nad 5 % k přídělu – výhled s nimi
  // počítá a jídlo dne je jí rovným dílem do zkažení; dá-li s nimi výhled plný příděl, ves
  // nehladoví ani neporáží v nouzi (diet.md – Pořadí jídla)
  if (limited && view.outlook < 1) {
    const extra = hungerFruit(input, plan, hungry, aheadEaten);
    if (extra > 0) {
      plan = dietPlan(input, hungry, 0, extra);
      view = harvestOutlook(plan, aheadEaten);
    }
  }
  // jídlo dne: s ovocem do 5 % potřeby (v hladu i s jablky k přídělu), a nedorovná-li jeho energii
  // nic jiného nebo má-li ves bílkovin nazbyt, s ovocem navíc (`fruitSpare`) – při plném přídělu
  // je spočtené výš
  let fruitMost = plan.fruitMost;
  if (limited && spare === 0) {
    fruitMost += fruitSpare(served ?? serveMeal(plan, view, grain, fruitMost), proteinNeed);
  }
  served = serveMeal(plan, view, grain, fruitMost);
  const { need, meat, slaughter, fresh, fruit, cheese, legumes, honey, milkProtein } = plan;
  const { eaten } = served;
  // z mléka, které se nevypilo, je sýr
  const made = cheeseFromMilk(milkProtein * (1 - served.drunkShare));
  return {
    // poslední den před sklizní se snědí celé zásoby – ořez chyb zaokrouhlení pod nulu
    grainKg: Math.max(0, grain - eaten.grainKg),
    // co se z čerstvého masa nesnědlo, se udí – k ostatnímu uzenému
    meatKg:
      Math.max(0, meat - served.smokedKg) +
      Math.max(0, slaughter - served.slaughterKg) +
      Math.max(0, fresh - served.freshKg),
    slaughterMeatKg: Math.max(0, slaughter - served.slaughterKg),
    fruitKg: Math.max(0, fruit - eaten.fruitKg),
    cheeseKg: Math.max(0, cheese - eaten.cheeseKg) + made,
    cheeseMadeKg: made,
    legumesKg: Math.max(0, legumes - eaten.legumesKg),
    // med se nekazí – zbytek se hromadí
    honeyKg: Math.max(0, honey - eaten.honeyKg),
    eaten,
    diet: dietOf(need, proteinNeed, eaten),
    outlook: Math.min(1, view.outlook),
    grainSpareKg: view.grainSpareKg,
    daysToHarvest: plan.days,
  };
}

/**
 * Jablka nad 5 % potřeby, která ves v hladu sní k přídělu (energie za den – diet.md, Pořadí jídla;
 * návrh Clauda k Martinovu 22. 11. 2026 – v hladu ves obilí do sklizně sní tak jako tak, jablka
 * místo něj tak bílkoviny neuberou): ta, se kterými výhled s jablky do 5 % (`plan`) nepočítá,
 * nejvýš kolik do plné potřeby do sklizně chybí (s celou zásobou medu – `harvestOutlook`), rovným
 * dílem na dny do zkažení (nejvýš do sklizně). Výhled i jídlo dne s nimi počítají stejně.
 */
function hungerFruit(
  input: DietInput,
  plan: DietPlan,
  untilHarvest: boolean,
  aheadEaten: number,
): number {
  const days = Math.min(plan.days, Math.max(0, input.daysToRot));
  if (days <= 0) return 0;
  const all = dietPlan(input, untilHarvest, 0, Infinity);
  const missing = plan.need * plan.days - plan.aheadEnergy - aheadEaten - plan.honeyAll;
  return Math.max(0, Math.min(all.fruitAhead - plan.fruitAhead, missing)) / days;
}

/** Jídlo dne v pořadí jídla vsi (`serveMeal`) – co se snědlo a co z dnešní energie zbylo. */
interface Served {
  eaten: Eaten;
  /** Díl dnešního mléka, který se vypil (0–1). */
  drunkShare: number;
  /** Snědené maso (kg) – čerstvé, ostatní uzené a ze zásoby z porážky 1. 11. */
  freshKg: number;
  smokedKg: number;
  slaughterKg: number;
  /** Energie obilí (v hladu i s medem, který se jí s obilím) – ovoce navíc ji smí nahradit. */
  grainPart: number;
  /** Dnešní energie, kterou nedorovnalo nic (vymlácené obilí došlo) – ovoce navíc ji smí doplnit. */
  unmet: number;
}

/**
 * Jídlo dne podle plánu `plan` a výhledu `view` (`eatDiet`) s nejvýš `fruitMost` ovoce (energie):
 * dnes příděl × potřeba, ale aspoň tempem proti zkažení a nejvýš celá potřeba; pevný příděl medu,
 * tempo proti zkažení, pak pořadí jídla vsi a obilí (v hladu s medem) – `grain` = vymlácená zásoba
 * po dnešní ztrátě.
 */
function serveMeal(plan: DietPlan, view: HarvestOutlook, grain: number, fruitMost: number): Served {
  const { need, meat, slaughter, fresh, fruit, cheese, legumes, honey, milkProtein } = plan;
  const { outlook, honeyShare } = view;
  const { honeyEaten } = plan;
  // dnes příděl, ale aspoň tempem proti zkažení a nejvýš celá potřeba
  let left = Math.min(need, Math.max(outlook * need, plan.spoilPace));
  const start = left;
  // energie jídla, které jde dnes sníst (kg obilí) – co se z ní nesní, zůstane
  const full = {
    milk: plan.milkEnergy,
    eggs: plan.eggsEnergy,
    fresh: meatEnergy(fresh),
    smoked: meatEnergy(meat),
    slaughter: meatEnergy(slaughter),
    cheese: cheese * DAIRY.cheeseEnergy,
    fruit: plan.fruitToday,
    legumes: legumeEnergy(legumes),
  };
  const rest = { ...full };
  // víno vypité dnes napřed – pevný příděl jako med (wine.md – K čemu víno je; Rozhodnutí plánu
  // vína, bod 7): už je vypité, jeho energie dnes ubere ostatnímu jídlu (obilí)
  const wineE = wineEnergy(plan.wine);
  if (wineE > 0) left = Math.max(0, left - wineE);
  /** Sní z jídla `food` nejvýš `most` (energie) – nejvýš, kolik ho je a kolik dnes zbývá. */
  const eat = (food: keyof typeof full, most = Infinity): void => {
    const eaten = Math.min(rest[food], most, Math.max(0, left));
    rest[food] -= eaten;
    left -= eaten;
  };
  // pevný příděl medu jen při dostatku jídla (v hladu je celá zásoba jídlem za obilím)
  const rationE = honeyShare === null ? honeyEnergy(honeyEaten) : 0;
  const honeyRationE = Math.min(rationE, left);
  left -= honeyRationE;
  // napřed tempo proti zkažení – vejce dnes, ovoce do zkažení a maso do konce masa rovným dílem
  // (z čerstvého napřed, pak ostatní uzené); nevejde-li se do plné potřeby, krátí se od
  // nejtrvanlivějšího: maso, ovoce, vejce naposled (diet.md – „Nic se nezkazí, dokud to může někdo
  // sníst“; návrh Clauda)
  eat('eggs');
  eat('fruit', plan.fruitPace);
  eat('fresh', plan.meatPace);
  eat('smoked', plan.meatPace - (full.fresh - rest.fresh));
  // ze zásoby z porážky 1. 11. napřed, před mlékem, co by se jinak do konce masa nestihlo sníst
  // (Martin 18. 11. 2026: „ať klidně všichni jedí jenom maso, pokud se tím zabrání jeho zkažení“)
  eat('slaughter', plan.slaughterMust);
  // zbytek dnešní energie v pořadí jídla vsi – mléko a vejce napřed (nedají se uložit), čerstvé
  // a ostatní uzené maso hned (Martin 18. 11. 2026: „pokud se porazí kus, tak se prostě ihned
  // rozdělí a sní“). Totéž pořadí má předpověď `foodLastsDays` (food-lasts.ts); rozdělení
  // snědeného po vrstvách (`tierMeal` – tier-meal.ts, `LEVELS`) dává elitě napřed maso a mléko až
  // po něm – záměrně, množství je dané. Změna pořadí od Martina na všech třech místech.
  for (const food of ['milk', 'eggs', 'fresh', 'smoked'] as const) eat(food);
  // díl zásoby z porážky 1. 11. až po nich (Martin 18. 11. 2026: „První se musí jíst, to, co se
  // nejdřív zkazí“, „Uzené rozlož“) – do plné potřeby, i nad dnešní příděl (výhled s dílem
  // počítá); co se nevejde, zůstane v zásobě a díl dalších dnů se přepočte
  const shareLeft = plan.slaughterShare - (full.slaughter - rest.slaughter);
  const share = Math.max(0, Math.min(rest.slaughter, shareLeft, need - (start - left)));
  rest.slaughter -= share;
  left = Math.max(0, left - share);
  // sýr, ovoce nejvýš `fruitMost` za den (i s tempem proti zkažení), luštěniny
  eat('cheese');
  eat('fruit', fruitMost - (full.fruit - rest.fruit));
  eat('legumes');
  // obilí dorovná zbytek, v hladu s medem
  let honeyToday = eatenKg(honeyEaten, rationE, honeyRationE);
  let grainToday = left;
  if (honeyShare !== null) {
    honeyToday = Math.min(honey, (left * honeyShare) / HONEY.energyPerKg);
    grainToday = left - honeyEnergy(honeyToday);
  }
  grainToday = Math.max(0, Math.min(grain, grainToday));
  const honeyWithGrain = honeyShare !== null ? honeyEnergy(honeyToday) : 0;
  const unmet = Math.max(0, left - honeyWithGrain - grainToday);
  /** Kolik kg zásoby `kg` jídla `food` se dnes snědlo. */
  const kgOf = (food: keyof typeof full, kg: number): number =>
    eatenKg(kg, full[food], full[food] - rest[food]);
  const drunkShare = kgOf('milk', 1);
  const freshKg = kgOf('fresh', fresh);
  const smokedKg = kgOf('smoked', meat);
  const slaughterKg = kgOf('slaughter', slaughter);
  // pevný příděl medu ze snědeného – v hladu se jí s obilím celá zásoba, z ní nejdřív pevný příděl
  // (všem stejně), zbytek je med navíc (po vrstvách za obilím – diet.md, Kdo dostane co)
  const honeyRationKg = Math.min(honeyToday, honeyEaten);
  const eaten: Eaten = {
    grainKg: grainToday,
    meatKg: freshKg + smokedKg + slaughterKg,
    ...(freshKg > 0 ? { freshMeatKg: freshKg } : {}),
    fruitKg: kgOf('fruit', fruit),
    milkL: plan.milkL * drunkShare,
    milkProteinKg: milkProtein * drunkShare,
    milkEnergy: full.milk - rest.milk,
    cheeseKg: kgOf('cheese', cheese),
    eggsKg: kgOf('eggs', plan.eggs),
    legumesKg: kgOf('legumes', legumes),
    honeyKg: honeyToday,
    ...(honeyRationKg > 0 ? { honeyRationKg } : {}),
    ...(wineE > 0 ? { wineL: plan.wine } : {}),
  };
  return {
    eaten,
    drunkShare,
    freshKg,
    smokedKg,
    slaughterKg,
    grainPart: grainToday + honeyWithGrain,
    unmet,
  };
}

/**
 * Ovoce navíc nad 5 % potřeby (energie za den – diet.md, Pořadí jídla; Martin 22. 11. 2026: „Ano“
 * na otázku „Mají jablka nahrazovat obilí jen tak, aby lidé nepřišli o bílkoviny?“) z jídla dne
 * s ovocem do 5 % (`served`): napřed dnešní energie, kterou nic jiného nedorovnalo, pak obilí
 * (v hladu s medem – každý díl jako samo obilí, opatrně) a nakonec luštěniny, které ves
 * k bílkovinám nepotřebuje – bílkoviny nad potřebu ÷ bílkoviny v energii obilí, pak luštěnin.
 * Pokrytí bílkovin tak s ovocem navíc neklesne pod min(1, pokrytí s ovocem do 5 %).
 */
function fruitSpare(served: Served, proteinNeed: number): number {
  let surplus = Math.max(0, proteinKgOf(served.eaten) - proteinNeed);
  const fromGrain = Math.min(served.grainPart, surplus / PROTEIN.perKg.grain);
  surplus -= fromGrain * PROTEIN.perKg.grain;
  const legumesE = legumeEnergy(served.eaten.legumesKg);
  const legumeProtein = PROTEIN.perKg.legumes / legumeEnergy(1);
  const fromLegumes = legumesE > 0 ? Math.min(legumesE, Math.max(0, surplus) / legumeProtein) : 0;
  return served.unmet + fromGrain + fromLegumes;
}

/**
 * Dní do příštího výročního dne `target` (měsíc a den po únoru) bez jeho dne: den před ním → 1,
 * on sám → celý rok. Bez dayIndexOf za koncem světa (podzim 1499).
 */
function daysBefore(day: number, target: { month: number; day: number }): number {
  const { year, month, day: dayOfMonth } = dateOfDayIndex(day);
  const passed = month > target.month || (month === target.month && dayOfMonth >= target.day);
  const thisYear = dayIndexOf({ year, ...target });
  const next = passed ? thisYear + COMMON_YEAR_DAYS + (isLeapYear(year + 1) ? 1 : 0) : thisYear;
  return next - day;
}

/**
 * Dní do příští porážky bez jejího dne: 31. 10. → 1, 1. 11. (porážka už proběhla ráno) → celý
 * rok.
 */
export function daysUntilSlaughter(day: number): number {
  return daysBefore(day, SLAUGHTER_DAY);
}

/**
 * Dní, kdy se ještě jí maso, včetně dneška (diet.md – Trvanlivost masa): od porážky do zkažení
 * (31. 8. → 1, 1. 11. → 304), v září a říjnu (maso ze spřežení) do porážky.
 */
export function daysUntilMeatEnd(day: number): number {
  return Math.min(daysBefore(day, MEAT_SPOIL_DAY), daysUntilSlaughter(day));
}

/** Zkazí se v tento den ráno zbytek masa (1. 9.)? */
export function isMeatSpoilDay(day: number): boolean {
  const { month, day: dayOfMonth } = dateOfDayIndex(day);
  return month === MEAT_SPOIL_DAY.month && dayOfMonth === MEAT_SPOIL_DAY.day;
}

/**
 * Dní, kdy ještě jde jíst dnešní uzené maso bez další porážky, včetně dneška – do zkažení 1. 9.
 * ráno (diet.md – Trvanlivost masa): 31. 8. → 1, 1. 9. → 0 (zkazí se ráno), 2. 9. → do příštího
 * 1. 9.
 */
export function daysUntilMeatSpoil(day: number): number {
  return isMeatSpoilDay(day) ? 0 : daysBefore(day, MEAT_SPOIL_DAY);
}

/**
 * 1. 9. ráno (mutuje stav – diet.md, Trvanlivost masa): zbytek uzeného masa se zkazil. Vrátí
 * událost kroniky (od kila), nebo null.
 */
export function spoilMeat(state: VillageState, day: number): ChronicleEvent | null {
  const kg = state.meatKg ?? 0;
  if (!isMeatSpoilDay(day) || kg <= 0) return null;
  state.meatKg = 0;
  // zásoba z porážky 1. 11. je část uzeného – zkazila se s ním (číslo zůstává, převod je hotový)
  if (state.slaughterMeatKg !== undefined) state.slaughterMeatKg = 0;
  // i ryby a zvěřina v něm (evidence původu pro rozpis nasycení)
  delete state.meatOrigin;
  return kg >= 1 ? { day, kind: 'meat-spoiled', kg: Math.round(kg) } : null;
}

/**
 * Uzené do jídla dne `day` (kg) – celé a z toho zásoba z porážky 1. 11.; 1. 9. ráno se zkazilo
 * (diet.md – Trvanlivost masa). Výhled jídla (`villageMeal`) i jeho rozpis po původu masa.
 */
export function villageSmokedMeal(
  state: VillageState,
  day: number,
): { meatKg: number; slaughterMeatKg: number } {
  const spoiled = isMeatSpoilDay(day);
  return {
    meatKg: spoiled ? 0 : villageMeatKg(state),
    slaughterMeatKg: spoiled ? 0 : villageSlaughterMeatKg(state),
  };
}

/**
 * Potřeba energie vsi za den (kg obilí): lidé doma (kdo je pryč na čas, jí jinde) a hosté, kteří
 * jedí ze zásob vsi (rozhodnutí 11; vassalage.md – Lidé a robota: „jídlo jim dává pánova ves“).
 */
export function villageFoodNeed(
  state: Pick<VillageState, 'people' | 'guests'>,
  day: number,
): number {
  const home = state.people.reduce((sum, p) => sum + foodNeedPerDay(p, day), 0);
  return state.guests === undefined ? home : home + guestFoodNeedPerDay(state, day);
}

/** Pevný příděl medu jednoho jedlíka za den (kg – `HONEY.kgPerPersonYear` rovným dílem po dnech). */
export const HONEY_RATION_PER_DAY_KG = HONEY.kgPerPersonYear / COMMON_YEAR_DAYS;

/**
 * Pevný příděl medu vsi za den (kg – hides-honey.md, Klát u obydlí): HONEY.kgPerPersonYear za rok
 * na každého, kdo dnes jí ze zásob vsi – lidé doma a hosté jako `villageFoodNeed` (návrh Clauda) –,
 * rovným dílem po dnech roku.
 */
export function villageHoneyRationKg(
  state: Pick<VillageState, 'people' | 'guests'>,
  day: number,
): number {
  let eaters = 0;
  for (const person of state.people) if (foodNeedPerDay(person, day) > 0) eaters++;
  for (const guest of state.guests ?? []) if (guest.untilDay > day) eaters++;
  return eaters * HONEY_RATION_PER_DAY_KG;
}

/** Potřeba bílkovin vsi za den (kg). */
export function villageProteinNeed(state: Pick<VillageState, 'people'>, day: number): number {
  return state.people.reduce((sum, p) => sum + proteinNeedPerDay(p, day), 0);
}

/** Zásoba masa vsi (kg) – u vsí bez dobytka 0. */
export function villageMeatKg(state: Pick<VillageState, 'meatKg'>): number {
  return state.meatKg ?? 0;
}

/**
 * Dnešní díl zásoby z porážky 1. 11. (kg – diet.md, Pořadí jídla; Martin 18. 11. 2026: „Uzené
 * rozlož“) ze zásoby na konci včerejška jako jídlo dne mimo hlad (`eatDiet`, `villageMeal`):
 * zásoba po dnešní ztrátě uzením ÷ dny do konce masa (`daysUntilMeatEnd`), poslední den zbytek;
 * 1. 9. nic (zkazilo se ráno). V hladu jí ves díl do sklizně (`eatDiet`) – ten pozná až výhled
 * jídla dne; letní porážka rodu (`lordMeatShortKg`) počítá s tímto dílem (návrh Clauda).
 */
export function villageSlaughterShareKg(
  state: Pick<VillageState, 'meatKg' | 'slaughterMeatKg'>,
  day: number,
): number {
  if (isMeatSpoilDay(day)) return 0;
  return (villageSlaughterMeatKg(state) * DAILY_MEAT_KEEP) / Math.max(1, daysUntilMeatEnd(day));
}

/**
 * Jídlo dne `day` ze stavu na konci předchozího dne – bez změny stavu (stejně jako krok jídla
 * simulace; mléko a vejce dne bez ohledu na práci). 1. 3. ráno ovoce shnije, v nádobách později
 * (`potteryCoverage` – crafts.md), 1. 9. ráno maso.
 */
export function villageMeal(
  state: VillageState,
  day: number,
  potteryCoverage: number = NO_CRAFTS.pottery,
  fresh: {
    milk: MilkYield;
    eggsKg: number;
    /** Čerstvé maso dne z porážky (diet.md – Strava po vrstvách a porážka celý rok). */
    meatKg?: number;
    /**
     * Čerstvé maso z porážky od zítřka do sklizně (energie) – číslo, nebo podle dní výhledu do
     * sklizně (`freshMeatAheadEnergy`).
     */
    meatAheadEnergy?: number | ((daysToHarvest: number) => number);
    /**
     * Ryby, které ves ještě chytí od zítřka do sklizně (energie) – číslo, nebo podle dní výhledu
     * do sklizně (`fishAheadKg`; small-game.ts sem nejde – přes zboží importuje tento soubor).
     */
    fishAheadEnergy?: number | ((daysToHarvest: number) => number);
    /** Víno, které lidé ten den vypijí (l – `drinkWine`); bez údaje žádné. */
    wineL?: number;
  } = {
    milk: { liters: 0, proteinKg: 0, energy: 0 },
    eggsKg: 0,
  },
): DietResult {
  const need = villageFoodNeed(state, day);
  // jako simulace – ozim uživí srpen, když pokryje potřebu z pole (fields.md – Ozim a jař)
  const daysToHarvest = daysUntilFoodHarvest(
    state.season,
    state.parts,
    day,
    need * fieldFoodShare(state),
    // škoda zvěře a počasí, které už je vidět (disasters.md – Dopady, Úroda)
    winterEstimateLosses(state, day),
  );
  const sheaves = sheavesOutlook(state, day);
  return eatDiet({
    grainKg: state.storesKg,
    // zapečetěné obilné jámy ztrácí méně (production-chains.md – Obilné jámy)
    ...grainKeepInput(state, potteryCoverage),
    sheavesGrainKg: sheaves.grainKg,
    sheavesLegumesKg: sheaves.legumesKg,
    ...villageSmokedMeal(state, day),
    freshMeatKg: fresh.meatKg ?? 0,
    freshAheadEnergy:
      typeof fresh.meatAheadEnergy === 'function'
        ? fresh.meatAheadEnergy(daysToHarvest)
        : (fresh.meatAheadEnergy ?? 0),
    fishAheadEnergy:
      typeof fresh.fishAheadEnergy === 'function'
        ? fresh.fishAheadEnergy(daysToHarvest)
        : (fresh.fishAheadEnergy ?? 0),
    fruitKg: applesSpoiled(day, potteryCoverage) ? 0 : villageApplesKg(state),
    cheeseKg: villageCheeseKg(state),
    milkL: fresh.milk.liters,
    milkProteinKg: fresh.milk.proteinKg,
    milkEnergy: fresh.milk.energy,
    eggsKg: fresh.eggsKg,
    legumesKg: villageLegumesKg(state),
    // med z klátů pevným přídělem, v hladu i zásoba (hides-honey.md – Klát u obydlí, Med v hladu)
    honeyKg: state.wares?.honeyKg ?? 0,
    honeyRationKg: villageHoneyRationKg(state, day),
    ...((fresh.wineL ?? 0) > 0 ? { wineL: fresh.wineL } : {}),
    needPerDay: need,
    proteinNeedPerDay: villageProteinNeed(state, day),
    // výhled do sklizně s mlékem stád, jako simulace (fields.md – Osev podle stravy), za den nejvýš
    // potřeba; stáda přímo ze stavu – livestock.ts importuje tento soubor
    milkAheadEnergy: state.livestock
      ? milkEnergyBetween(
          dairyDams(state.livestock.herds, state.livestock.young),
          day + 1,
          day + daysToHarvest - 1,
          need,
        )
      : 0,
    daysToHarvest,
    daysToRot: daysUntilAppleRot(day, potteryCoverage),
    daysToMeatEnd: daysUntilMeatEnd(day),
    potteryCoverage,
  });
}
