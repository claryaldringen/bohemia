import {
  CARAVANS,
  CLAY,
  CRAFT_PRODUCTION,
  FELLING_MAN_DAYS_PER_TREE,
  FERTILITY,
  FOOD_NEED_KG_PER_YEAR,
  GOLD,
  HIVES,
  IRON,
  MARKET,
  MERCHANTS,
  PANNING,
  PREMIUM_EFFECTS,
  SEED_KG_PER_HA,
  SMITH_SUPPLY,
  TRADE_GOOD_VALUES,
  VILLAGE_WOOD,
  YIELD_BASE_KG_PER_HA,
} from '../../village/rules';
import { FORTIFICATIONS } from '../../village/rules/rules-fortifications';
import { DISCOVERY_YEARS } from '../../world/rules-discoveries';
import {
  HUNT,
  SMALL_GAME,
  WILDLIFE_CAPS,
  WILDLIFE_LAND,
  WILDLIFE_YEAR,
} from '../../village/rules/rules-wildlife';
import { detExp, length2 } from '../det-math';
import { riversOf } from '../skeleton/rivers';
import { CLIMB_SLOPE, SLOPE_GRID_PER_TILE, slopeGridHeight } from '../steep';
import type { SkeletonSlice } from '../skeleton/types';
import { promontoriesOf, SURFACE_CODES, type Landscape, type Promontory } from '../types';
import { wetMaskOf } from '../wetlands';
import { tileCenterWorld } from '../world';
import type { PremiumAsset, StockAsset } from './assets';
import { hasOakForest } from './catalog';
import { premiumAssetSitesOf } from './generate';
import { CHERNOZEM } from './soil-forest';
import { beeTreeSpots } from './trees';
import { goldPlacerSites } from './water';

// Hodnota mapy (premium-landscapes.md – Kalibrace, Změřeno 2. 12. 2026 – hodnota map; návrh Clauda):
// kg obilí za rok s vahou času, spočítaná z hotové krajiny – úrodná půda za celou mapu, louky,
// les, voda, obrana plošiny (ušetřená hradba) a obchod (odhad mýta) – a hodnota assetů podle
// velikosti. Generátor z ní dorovná prémiovou mapu assety na cíl (`calibrate.ts`); měřicí skript
// (`measure-premium-value.ts`) ji volá. Převody jsou u konstant s odkazy na pravidla vsi.

/**
 * Čísla hodnoty mapy (premium-landscapes.md – Kalibrace; návrh Clauda 2. 12. 2026, nejistá čísla
 * rozhodne Martin).
 */
export const PREMIUM_VALUE = {
  /**
   * Cíl dorovnání – medián hodnoty říční nivy bez assetů (Martin 2. 12. 2026: „Ideálně na
   * nivu“): 24 679 kg na 48 mapách nivy s obchodem z toku dálkových karavan
   * (`measure-premium-value.ts 48`, Kalibrace – Změřeno 4. 12. 2026 – obchod z toku karavan; plán
   * mostů, Úloha 4b), zaokrouhleno 24 700; dřív 25 700 (25 711 – 4 karavany × objížďka úseku).
   * Od 16. 12. 2026 17 700: kláda, kámen a kůže mají hodnotu své práce (markets.md – Ves neprodá pod
   * cenou práce), medián nivy na týchž mapách tím klesl o 6 971 kg (Přeměřeno 16. 12. 2026).
   */
  targetKg: 17_700,
  /** Váha času τ (let) a délka hry od startu (Kalibrace – Váha času). */
  tauYears: 200,
  horizonYears: 1000,
  /** Klád za rok, které ves spotřebuje – víc dřeva cenu nemá (návrh Clauda, nejisté). */
  woodDemandLogs: 200,
  /** Brod zavře povodeň (disasters.md – Povodeň potoka): ≈ 57 % let po 3 dny. */
  fordClosedShare: (0.57 * 3) / 365,
  /** Obrana plošiny: okno hledání hradby kolem obrysu plošiny (m). */
  wallMarginM: 150,
  /**
   * Zrcadlo čísel vsi, která by import z hospodaření vsi zacyklil (generátor krajiny → ves →
   * krajina; hlídá test `calibrate.test.ts`): cena jídla v práci typické vsi
   * (`TYPICAL_FOOD_COSTS` – čd na kg obilí a sena, diet.md – Rovnovážné hospodaření), výnos sena
   * z hektaru a denní seno vola (`HAY.yieldKgPerHa`, `HAY.dailyKg.ox`).
   */
  village: { grainManDaysPerKg: 0.472, hayManDaysPerKg: 0.039, hayKgPerHa: 1500, oxHayKgPerDay: 6 },
} as const;

/**
 * Mapa, kterou vede stezka s brodem (niva, Skalní meandr na místě „brod“) – povodeň brod občas
 * zavře. Na řece bez stezky obchod není (výřez bez objížďky).
 */
const FORD_TYPES: ReadonlySet<string> = new Set(['river-floodplain', 'meander-spur']);

// ── Převody ──────────────────────────────────────────────────────────────────────────────────

const { tauYears: TAU, horizonYears: HORIZON } = PREMIUM_VALUE;
const END_WEIGHT = detExp(-HORIZON / TAU);
/** Součet vah let 0 … konec (spojitě) – jednorázová částka na ekvivalent za rok se dělí tímto. */
const WEIGHT_SUM = TAU * (1 - END_WEIGHT);

/** Ekvivalent za rok proudu `perYear`, který začne v roce `fromYear` od startu hráče. */
export function streamFrom(perYear: number, fromYear: number): number {
  return (perYear * (detExp(-fromYear / TAU) - END_WEIGHT)) / (1 - END_WEIGHT);
}

/** Ekvivalent za rok proudu `perYear` od startu po `years` let. */
export function streamFor(perYear: number, years: number): number {
  return (perYear * (1 - detExp(-years / TAU))) / (1 - END_WEIGHT);
}

/** Ekvivalent za rok jednorázové částky v roce `atYear` od startu. */
function lumpAt(kg: number, atYear: number): number {
  return (kg * detExp(-atYear / TAU)) / WEIGHT_SUM;
}

/**
 * Člověkoden v kg obilí – cena jídla v práci typické vsi (`TYPICAL_FOOD_COSTS.grainPerKg`,
 * diet.md – Rovnovážné hospodaření): 1 ÷ 0,472 ≈ 2,1 kg. Návrh Clauda; den řemeslníka na trhu je
 * 4 kg (markets.md – Rozhodnutí plánu 3, bod 9) – nejisté, rozhodne Martin.
 */
export const KG_PER_MAN_DAY = 1 / PREMIUM_VALUE.village.grainManDaysPerKg;
/** Kg sena v kg obilí – poměr cen jídla v práci (`hayPerKg ÷ grainPerKg`, ≈ 0,083). */
const HAY_IN_GRAIN =
  PREMIUM_VALUE.village.hayManDaysPerKg / PREMIUM_VALUE.village.grainManDaysPerKg;
const MEAT = TRADE_GOOD_VALUES.meat.valueKg;
/** Kůže (trade.md – `TRADE_GOOD_VALUES.hides`); úlovek dá jednu kůži (návrh Clauda). */
const HIDE = TRADE_GOOD_VALUES.hides.valueKg;
/** Gram zlata v kg obilí: mince = `GOLD.coinGrams` g = `MARKET.grainKgPerCoin` kg obilí. */
export const GOLD_GRAM_KG = MARKET.grainKgPerCoin / GOLD.coinGrams;

/** Přílohová soustava (fields.md; `FERTILITY`): kolik let z cyklu se seje a průměrná úrodnost. */
function fallowCycle(): { sownShare: number; meanShare: number } {
  let share = FERTILITY.fallowReady;
  let sown = 0;
  let sum = 0;
  while (share >= FERTILITY.sowableMin - 1e-9) {
    sum += share;
    sown++;
    share -= FERTILITY.sowDepletion;
  }
  let fallow = 0;
  while (share < FERTILITY.fallowReady - 1e-9) {
    share += FERTILITY.fallowRecovery;
    fallow++;
  }
  return { sownShare: sown / (sown + fallow), meanShare: sum / sown };
}
const CYCLE = fallowCycle();

/**
 * Úrodná půda: čisté obilí za rok z hektaru úrodnosti `f` v přílohové soustavě – hrubá úroda
 * (`grossYieldPerHa`: 760 × (0,4 + 0,6 × úrodnost)) při průměrné úrodnosti let osevu, bez osiva
 * (`SEED_KG_PER_HA`), krát podíl let osevu (3 z 11). Práce se neodečítá (hrubá hodnota půdy).
 */
export function fieldKgPerHa(f: number): number {
  const gross = YIELD_BASE_KG_PER_HA * (0.4 + (0.6 * f * CYCLE.meanShare) / 100);
  return CYCLE.sownShare * (gross - SEED_KG_PER_HA);
}

/** Louka (mokrá louka – jen seno): `HAY.yieldKgPerHa` sena × cena sena v obilí. */
const MEADOW_KG_PER_HA = PREMIUM_VALUE.village.hayKgPerHa * HAY_IN_GRAIN;

/**
 * Dřevo: les dorůstá plnou hustotou `VILLAGE_WOOD.treesPerHa` za `fullYears` let → klád za rok na
 * ha; kláda má hodnotu `TRADE_GOOD_VALUES.logs` bez kácení a dovozu (`FELLING_MAN_DAYS_PER_TREE`), ves jich ale spotřebuje jen
 * `woodDemandLogs` za rok.
 */
const LOGS_PER_HA_YEAR = VILLAGE_WOOD.treesPerHa / VILLAGE_WOOD.fullYears;
const LOG_NET = TRADE_GOOD_VALUES.logs.valueKg - FELLING_MAN_DAYS_PER_TREE * KG_PER_MAN_DAY;

/** Lov na stropu (wildlife.md; `WILDLIFE_CAPS`, `WILDLIFE_YEAR`, `HUNT.meatKg`): kg obilí za ha lesa. */
function gameKgPerForestHa(): { deer: number; boar: number } {
  const d = WILDLIFE_CAPS.deerShare;
  const total = d.stags + d.hinds + d.calves;
  const deerCap = WILDLIFE_CAPS.deerPer100Ha / 100;
  const hinds = (deerCap * d.hinds) / total;
  const adults = (deerCap * (d.stags + d.hinds)) / total;
  // udržitelný úlovek = přírůstek kolouchů − přirozený úbytek dospělých (bez vlků)
  const deerHarvest = hinds * WILDLIFE_YEAR.calvesPerHind - adults * WILDLIFE_YEAR.deerLoss;
  const deerMeat = (d.stags * HUNT.meatKg.stag + d.hinds * HUNT.meatKg.hind) / (d.stags + d.hinds);
  const boarCap = WILDLIFE_CAPS.boarPer100Ha / 100;
  const boarAdults = boarCap * WILDLIFE_CAPS.boarAdultShare;
  const boarHarvest = boarAdults * (WILDLIFE_YEAR.pigletsPerAdult - WILDLIFE_YEAR.boarLoss);
  return {
    deer: deerHarvest * (deerMeat * MEAT + HIDE),
    boar: boarHarvest * (HUNT.meatKg.boar * MEAT + HIDE),
  };
}
const GAME = gameKgPerForestHa();
/** Ryby: strop `fishKgPerHa`, ročně nejvýš `fishMaxYieldShare` stropu, jedlý podíl, maso. */
const FISH_KG_PER_WATER_HA =
  WILDLIFE_CAPS.fishKgPerHa * SMALL_GAME.fishMaxYieldShare * SMALL_GAME.fish.edible * MEAT;

/**
 * Hradba hradiště: val s příkopem a palisáda na něm (fortifications.md – Cena, Životnost a údržba;
 * návrh Clauda – typické opevnění hradiště od roku 500). Stavba hned, palisáda se přestaví každých
 * `lifeYears` let, údržba ročně; čd na 100 m → kg obilí na metr za rok s vahou času.
 */
function wallKgPerMYear(): number {
  const c = FORTIFICATIONS.costPer100M;
  const build = c.rampart.laborManDays + c.palisade.laborManDays;
  const life = FORTIFICATIONS.lifeYears.palisade;
  let rebuild = 0;
  for (let t = life; t < HORIZON; t += life) rebuild += detExp(-t / TAU);
  const upkeep =
    FORTIFICATIONS.upkeepPer100MYear.palisade + FORTIFICATIONS.upkeepPer100MYear.rampart;
  const perYear100 = (build + c.palisade.laborManDays * rebuild) / WEIGHT_SUM + upkeep;
  return (perYear100 * KG_PER_MAN_DAY) / 100;
}
const WALL_KG_PER_M = wallKgPerMYear();

/**
 * Den karavany v kg obilí (markets.md – Mýto a cesty karavan, Martin 2. 12. 2026: „karavana a její
 * zvířata musí něco jíst“): lidé jedí obilí (`FOOD_NEED_KG_PER_YEAR.adult`), soumaři seno jako
 * vůl (`HAY.dailyKg.ox`).
 */
export const CARAVAN_DAY_KG =
  (CARAVANS.people * FOOD_NEED_KG_PER_YEAR.adult) / 365 +
  CARAVANS.animals * PREMIUM_VALUE.village.oxHayKgPerDay * HAY_IN_GRAIN;

// ── Hodnota assetů ───────────────────────────────────────────────────────────────────────────

/** Rok startu světa (calendar.md) – roky hry assetů se počítají od něj (Kalendář světa). */
const WORLD_FIRST_YEAR = 500;

/**
 * Hodnota assetů a meze velikosti (premium-landscapes.md – Kalibrace, Hodnota assetů; návrh
 * Clauda 2. 12. 2026; roky podle toho, od kdy asset hra opravdu využívá – T2f 4. 12. 2026).
 * Velikost podle `PREMIUM_ASSET_INFO.unit`: brtě a náplavy počet, ložisko zlata podíl, lom, ruda
 * a hlína násobek ročního výnosu na prodej (kámen, hřivny, keramika – místo v krajině se nemění;
 * velikost dnes ves nečte: rudiště a hliniště assetu se nevyčerpají, lom láme na zakázku),
 * honitba místo (hodnota podle jejího lesa), černozem hektary (jen odříznutý nováček).
 */
export const ASSET_VALUE = {
  /** Brtě: med a vosk ročně na strom (`HIVES`, trade.md). */
  beeTreeKg:
    HIVES.honeyKgPerYear * TRADE_GOOD_VALUES.honey.valueKg +
    HIVES.waxKgPerYear * TRADE_GOOD_VALUES.wax.valueKg,
  /**
   * Náplavy rýžuje jeden vyučený rýžovník (řemeslník s dílnou – gold.md, Pravidla 1) každý den
   * sezóny: duben až říjen (`PANNING.months`) = 214 dní. Návrh Clauda 19. 12. 2026.
   */
  placerSeasonDays: 214,
  /**
   * Hluboké zlato – plánovaná hodnota (hornictví hra zatím nemá): kg zlata v celém ložisku
   * (podíl 1); přijde s novinkou `deepGold` v roce, kdy ji mapa sídla pozná (discoveries.md –
   * Kalibrace krajiny; Martin 4. 12. 2026: „Hlubinné zlato dej od roku 1100“ – prostřední rok).
   */
  deepGold: { kgAtFullShare: 50 },
  /**
   * Lom: m³ kamene ročně (`TRADE_GOOD_VALUES.stone`) od první stavby z kamene – roštové hradby
   * (novinka `cribWall`, prostřední rok 790 = 290. rok hry; rok mapy sídla – discoveries.md). Lom
   * jde stavět od začátku, ale dřív kámen nikdo nespotřebuje: trh ho jen nabízí (nikdo ho neshání)
   * a kupci ho nechtějí.
   */
  quarry: { m3PerYear: 30 },
  /**
   * Bohatá ruda (krevel): ročně `barsKgPerYear` hřiven, které ves sama zpracuje, od začátku – za kg
   * úspora tavby z krevelu proti bahenní rudě (`RICH_ORE_SAVING_KG`). Kg hřiven: vybavení Vlkova
   * (34 lidí) – kovář vykoval ≈ 70 kg nástrojů za dva roky (crafts.md – Vlkov – před a po) = 35 kg
   * nástrojů ročně × 1,2 kg hřiven (`IRON.barsPerToolKg`); kování vozů (3 kg na dvoukolák za
   * 10 let – `CART_IRON`, `CARTS.lifespanYears`) je pod 1 kg. Prodej hřiven sousedním kovářům se
   * nepočítá: kovář z bahenní rudy koupí, jen když ušetří víc (≈ 11,2 čd na kg – tavba, uhlí, ruda)
   * než platba 45 kg obilí – v typické vsi (≈ 0,47 čd na kg obilí) ≈ 21 čd, tedy jen ves
   * s levným obilím (návrh Clauda; T2g 4. 12. 2026).
   */
  ironOre: { barsKgPerYear: 42 },
  /**
   * Dobrá hlína: ročně `potteryKgPerYear` keramiky na prodej od začátku (keramika je zboží od
   * začátku, `TRADE_GOOD_VALUES.pottery`), čistě za kg podle pravidel hrnčíře (`POTTERY_NET_KG`).
   * Jemnou keramiku s příplatkem hra nemá – hlína assetu dělá obyčejnou keramiku z poloviční hlíny.
   */
  clay: { potteryKgPerYear: 500 },
  /** Honitba: typický les honitby (ha) – odhad před položením; po položení skutečný les. */
  huntingHaTypical: 105,
  /**
   * Meze velikosti assetu `[nejmenší, největší]` (návrh Clauda; T2b2 2. 12. 2026 – brtě 40, ruda
   * a hlína 2,5: soutoku a části meandrů zásoba s mezemi 32 a 2 nestačila – premium-landscapes.md,
   * Dorovnání assety).
   */
  sizes: {
    'bee-trees': [8, 40],
    'gold-placers': [3, 6],
    gold: [1 / 3, 1],
    'hunting-ground': [1, 1],
    quarry: [0.5, 2],
    'iron-ore': [0.5, 2.5],
    clay: [0.5, 2.5],
    chernozem: [10, 80],
  } satisfies Record<StockAsset, readonly [number, number]>,
} as const;

/** Lov navíc v honitbě – kg obilí za ha jejího lesa (wildlife.md – Honitba). */
const HUNT_KG_PER_HA = (GAME.deer + GAME.boar) * WILDLIFE_CAPS.huntingGround.deerBoarTimes;
/**
 * Jeden náplav (gold.md – Výnos klesá se zbytkem náplavu, 6. 12. 2026): rýžovník rýžuje vždy na
 * nejbohatším náplavu, takže náplavy mapy ubývají společně – výnos dne je `gPerManDay` × zbytek ÷
 * plný náplav a pod `minYieldG` se nerýžuje (≈ 6 % zlata zůstane). Rok po roce: zlato roku bez
 * práce rýžovníka, s vahou času; mapa se středním počtem náplavů (`sizes`), hodnota na jeden.
 * Do 19. 12. 2026 se náplav počítal jako 1 500 g za 5 let po člověkodni na gram (264 kg).
 */
const PLACER_KG = ((): number => {
  const placers = (ASSET_VALUE.sizes['gold-placers'][0] + ASSET_VALUE.sizes['gold-placers'][1]) / 2;
  const fullG = PANNING.placerG * placers;
  const days = ASSET_VALUE.placerSeasonDays;
  const keep = detExp((-days * PANNING.gPerManDay) / fullG);
  let share = 1;
  let total = 0;
  for (let year = 0; year < HORIZON && PANNING.gPerManDay * share >= PANNING.minYieldG; year++) {
    const next = share * keep;
    const kg = fullG * (share - next) * GOLD_GRAM_KG - days * KG_PER_MAN_DAY;
    total += kg * detExp(-(year + 0.5) / TAU);
    share = next;
  }
  return total / WEIGHT_SUM / placers;
})();
/**
 * Roky novinek mapy sídla, které mění hodnotu assetů (discoveries.md – Kalibrace krajiny): hlubinné
 * zlato a roštová hradba (první stavba z kamene lomu). Výřez sídla je nese (`SkeletonSlice.
 * discoveryYears`); chybí – prostřední roky (`DISCOVERY_YEARS`).
 */
export interface AssetYears {
  readonly deepGold: number;
  readonly cribWall: number;
}

/** Prostřední roky novinek – krajina bez místa ve světě (testy, vývojová stránka, starší sídla). */
const MEDIAN_ASSET_YEARS: AssetYears = {
  deepGold: DISCOVERY_YEARS.deepGold,
  cribWall: DISCOVERY_YEARS.cribWall,
};

/** Rok hry (od startu světa) herního roku `year`; dřív než start = 0. */
function gameYear(year: number): number {
  return Math.max(0, year - WORLD_FIRST_YEAR);
}

/** Celé hluboké ložisko (podíl 1), když mapa pozná hlubinné zlato v roce `year`. */
function deepGoldKg(year: number): number {
  return lumpAt(
    ASSET_VALUE.deepGold.kgAtFullShare * 1000 * (GOLD_GRAM_KG - KG_PER_MAN_DAY),
    gameYear(year),
  );
}

/** Lom (podíl 1), když mapa pozná roštovou hradbu v roce `year`. */
function quarryKg(year: number): number {
  return streamFrom(
    ASSET_VALUE.quarry.m3PerYear * (TRADE_GOOD_VALUES.stone.valueKg - KG_PER_MAN_DAY),
    gameYear(year),
  );
}
/**
 * Úspora vsi s krevelem proti bahenní rudě na kg hřiven v kg obilí (crafts.md – Kovář – houba,
 * hřivny a vybavení; Martin 4. 12. 2026 – bahenní ruda 15 %, krevel 37 %, práce a uhlí tavby podle
 * rudy v peci): na kg hřiven 1,67 kg houby, tavba z krevelu ušetří (1 − `PREMIUM_EFFECTS.richOre`)
 * = 60 % práce tavby (3 čd na kg houby), uhlí (20 kg – pálení `CRAFT_PRODUCTION.charcoalKgPerManDay`)
 * a kopání rudy (6,67 kg – `SMITH_SUPPLY.oreKgPerManDay`) ≈ 5,1 čd × `KG_PER_MAN_DAY` ≈ 10,8 kg.
 * Měchař (syn od 10) se nepočítá.
 */
export const RICH_ORE_SAVING_KG = ((): number => {
  const bloomPerBar = 1 / IRON.barsPerBloomKg;
  const bloomPerTool = IRON.barsPerToolKg / IRON.barsPerBloomKg;
  const smeltDays = (CRAFT_PRODUCTION.toolManDaysPerKg * IRON.labor.smelt) / bloomPerTool;
  const smeltCharcoal = (CRAFT_PRODUCTION.toolCharcoalKgPerKg * IRON.charcoal.smelt) / bloomPerTool;
  const oreKg = 1 / IRON.bloomPerOreKg;
  const perBloomDays =
    smeltDays +
    smeltCharcoal / CRAFT_PRODUCTION.charcoalKgPerManDay +
    oreKg / SMITH_SUPPLY.oreKgPerManDay;
  return bloomPerBar * (1 - PREMIUM_EFFECTS.richOre) * perBloomDays * KG_PER_MAN_DAY;
})();
/**
 * Kg keramiky na prodej čistě v kg obilí podle pravidel hrnčíře (crafts.md – Výroba, Hlína
 * hrnčíře): keramika (`TRADE_GOOD_VALUES.pottery` 3) − práce 1 čd − palivo strom na 500 kg (strom
 * = kláda `TRADE_GOOD_VALUES.logs`) − kopání poloviční hlíny (`PREMIUM_EFFECTS.fineClay` × 1,5 kg,
 * `CLAY.kgPerManDay`) ≈ 0,8 kg.
 */
export const POTTERY_NET_KG =
  TRADE_GOOD_VALUES.pottery.valueKg -
  (CRAFT_PRODUCTION.potteryManDaysPerKg +
    (CLAY.kgPerPotteryKg * PREMIUM_EFFECTS.fineClay) / CLAY.kgPerManDay) *
    KG_PER_MAN_DAY -
  TRADE_GOOD_VALUES.logs.valueKg / CRAFT_PRODUCTION.potteryKgPerTree;
const IRON_KG = ASSET_VALUE.ironOre.barsKgPerYear * RICH_ORE_SAVING_KG;
const CLAY_KG = ASSET_VALUE.clay.potteryKgPerYear * POTTERY_NET_KG;

/** Hodnota jednotky velikosti assetu (kg obilí za rok s vahou času). */
const UNIT_KG: Readonly<Record<PremiumAsset, number>> = {
  'bee-trees': ASSET_VALUE.beeTreeKg,
  'gold-placers': PLACER_KG,
  gold: deepGoldKg(MEDIAN_ASSET_YEARS.deepGold),
  'hunting-ground': HUNT_KG_PER_HA * ASSET_VALUE.huntingHaTypical,
  quarry: quarryKg(MEDIAN_ASSET_YEARS.cribWall),
  'iron-ore': IRON_KG,
  clay: CLAY_KG,
  // černozem: +`CHERNOZEM.bonus` bodů úrodnosti na hektaru pole (přílohová soustava)
  chernozem: fieldKgPerHa(CHERNOZEM.bonus) - fieldKgPerHa(0),
  // obchodní stezka přes brod: obchod za mapu objížďky karavany za rok (velikost z toku karavan
  // jejího místa – `skeletonAssets`; jako `mapValue.trade` nivy a meandru)
  trail: MERCHANTS.daysPerCell * CARAVAN_DAY_KG * (1 - PREMIUM_VALUE.fordClosedShare),
};

/** Zlato – na trhu se mění za mince (Kalibrace – zlata střídmě). */
export function isGoldAsset(asset: PremiumAsset): boolean {
  return asset === 'gold' || asset === 'gold-placers';
}

/**
 * Hodnota assetu velikosti `size` před položením (kg obilí za rok s vahou času); hlubinné zlato
 * a lom podle roků novinek mapy sídla `years` (discoveries.md – Kalibrace krajiny).
 */
export function assetValue(
  asset: PremiumAsset,
  size: number,
  years: AssetYears = MEDIAN_ASSET_YEARS,
): number {
  if (years !== MEDIAN_ASSET_YEARS) {
    if (asset === 'gold') return deepGoldKg(years.deepGold) * size;
    if (asset === 'quarry') return quarryKg(years.cribWall) * size;
  }
  return UNIT_KG[asset] * size;
}

/**
 * Hodnota assetů položených v krajině: brtě a náplavy podle toho, kolik jich pravidlo místa
 * skutečně položilo, honitba podle lesa honitby (`huntForestHa`), černozem a obchodní stezka 0
 * (jsou v úrodné půdě a obchodu `mapValue`), ostatní podle velikosti.
 */
export function placedAssetsValue(l: Landscape): number {
  let total = 0;
  for (const { asset, size } of l.assets ?? []) total += placedAssetValue(l, asset, size);
  return total;
}

function placedAssetValue(l: Landscape, asset: PremiumAsset, size: number): number {
  switch (asset) {
    case 'bee-trees':
      return beeTreeSpots(l).length * ASSET_VALUE.beeTreeKg;
    case 'gold-placers':
      return (goldPlacerSites(l)?.length ?? 0) * PLACER_KG;
    case 'hunting-ground':
      return huntForestHa(l) * HUNT_KG_PER_HA;
    case 'chernozem':
      // je už v úrodnosti krajiny – počítá ji úrodná půda (`mapValue`)
      return 0;
    case 'trail':
      // obchod stezky kostry počítá hodnota mapy (`mapValue.trade` z toku karavan výřezu)
      return 0;
    default:
      return assetValue(asset, size, l.skeleton?.discoveryYears);
  }
}

// ── Hodnota mapy ─────────────────────────────────────────────────────────────────────────────

/** Hodnota mapy po složkách (kg obilí za rok s vahou času) a měřené veličiny. */
export interface MapValue {
  readonly land: number;
  readonly meadows: number;
  readonly forest: number;
  readonly water: number;
  readonly defense: number;
  readonly trade: number;
  readonly fieldHa: number;
  readonly meanFertility: number;
  readonly plateauHa: number;
  readonly wallFullM: number;
  readonly wallM: number;
}

/** Součet složek hodnoty mapy (bez assetů). */
export function mapValueTotal(v: MapValue): number {
  return v.land + v.meadows + v.forest + v.water + v.defense + v.trade;
}

/**
 * Mapy objížďky karavan za rok – kolik dní cesty dají karavany mapy dohromady za mýto (plán mostů –
 * Rozhodnutí plánu 22; premium-landscapes.md – Kalibrace, Dálkové karavany): z toku dálkových
 * karavan výřezu (`caravanDetourMaps` – Σ objížděk karavan, které mapou ročně projedou). Výřez bez
 * toku (sídla uložená dřív, mapa za hranicí) počítá jako dřív – `MERCHANTS.passesPerYear` karavan
 * × objížďka úseku (`trailDetourMaps`), takže krajina uložených sídel vyjde stejně; bez stezky 0.
 */
export function tradeDetourMapsPerYear(slice: SkeletonSlice | null | undefined): number {
  if (slice?.caravanDetourMaps !== undefined) return slice.caravanDetourMaps;
  const detour = slice?.trailDetourMaps;
  return detour === undefined ? 0 : detour * MERCHANTS.passesPerYear;
}

/**
 * Hodnota mapy bez assetů (premium-landscapes.md – Kalibrace – Změřeno 2. 12. 2026): úrodná půda
 * za celou mapu (louka mimo mokřad a neprůchodný svah), mokré louky na seno, les (dřevo do
 * spotřeby vsi a lov do 1 km), voda (ryby do 1 km), obrana prémiové plošiny (ušetřená hradba)
 * a obchod (mýto nejvýš cena objížďky – `tradeDetourMapsPerYear` z toku karavan výřezu).
 */
export function mapValue(l: Landscape): MapValue {
  const ha = (l.cellSizeM * l.cellSizeM) / 10_000;
  const steep = steepCells(l);
  const wet = wetMaskOf(l);
  let land = 0;
  let fieldHa = 0;
  let fertSum = 0;
  let meadowHa = 0;
  let forestHa = 0;
  for (let i = 0; i < l.size * l.size; i++) {
    const s = l.surface[i];
    if (s === SURFACE_CODES.water) continue;
    if (s === SURFACE_CODES.forest) {
      forestHa += ha;
      continue;
    }
    if (wet[i]) {
      meadowHa += ha;
      continue;
    }
    if (steep[i]) continue;
    fieldHa += ha;
    fertSum += l.fertility[i]! * ha;
    land += fieldKgPerHa(l.fertility[i]!) * ha;
  }
  const wl = reachLand(l);
  const wood = Math.min(forestHa * LOGS_PER_HA_YEAR, PREMIUM_VALUE.woodDemandLogs) * LOG_NET;
  const game = wl.forestHa * (GAME.deer + GAME.boar);
  // lužní les nivy (tvar mapy, ne asset) – prasata `oakForest.boarTimes`×
  const oak = hasOakForest(l)
    ? wl.forestHa * GAME.boar * (WILDLIFE_CAPS.oakForest.boarTimes - 1)
    : 0;
  const p = plateauOf(l);
  let wallFullM = 0;
  let wallM = 0;
  if (p) {
    wallFullM = shortestWall(l, p, null);
    wallM = shortestWall(l, p, barrierMask(l, steep));
  }
  const fordShare = l.premium && FORD_TYPES.has(l.premium) ? PREMIUM_VALUE.fordClosedShare : 0;
  const trade =
    tradeDetourMapsPerYear(l.skeleton) * MERCHANTS.daysPerCell * CARAVAN_DAY_KG * (1 - fordShare);
  return {
    land,
    meadows: meadowHa * MEADOW_KG_PER_HA,
    forest: wood + game + oak,
    water: wl.waterHa * FISH_KG_PER_WATER_HA,
    defense: Math.max(0, wallFullM - wallM) * WALL_KG_PER_M,
    trade,
    fieldHa,
    meanFertility: fieldHa > 0 ? fertSum / fieldHa : 0,
    plateauHa: p?.areaHa ?? 0,
    wallFullM,
    wallM,
  };
}

/**
 * Krajina zvěře do `WILDLIFE_LAND.reachM` od středu mapy bez vsi – les v celcích od
 * `minPatchHa` a voda (jako `wildlifeLandAtCenter` ve vsi – wildlife.md, Kde zvěř žije; zrcadlo
 * kvůli cyklu importů, hlídá test).
 */
export function reachLand(l: Landscape): { forestHa: number; waterHa: number } {
  const { size } = l;
  const cellHa = (l.cellSizeM * l.cellSizeM) / 10_000;
  const reach2 = WILDLIFE_LAND.reachM * WILDLIFE_LAND.reachM;
  const forest = new Uint8Array(size * size);
  let water = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const c = tileCenterWorld(l, x, y);
      if (c.x * c.x + c.z * c.z > reach2) continue;
      const s = l.surface[y * size + x];
      if (s === SURFACE_CODES.water) water++;
      else if (s === SURFACE_CODES.forest) forest[y * size + x] = 1;
    }
  }
  const minTiles = Math.ceil(WILDLIFE_LAND.minPatchHa / cellHa);
  const seen = new Uint8Array(size * size);
  const stack: number[] = [];
  let kept = 0;
  for (let start = 0; start < forest.length; start++) {
    if (!forest[start] || seen[start]) continue;
    let members = 0;
    seen[start] = 1;
    stack.push(start);
    while (stack.length > 0) {
      const i = stack.pop()!;
      members++;
      const x = i % size;
      const y = (i - x) / size;
      const near = [
        x > 0 ? i - 1 : -1,
        x < size - 1 ? i + 1 : -1,
        y > 0 ? i - size : -1,
        y < size - 1 ? i + size : -1,
      ];
      for (const n of near) {
        if (n < 0 || !forest[n] || seen[n]) continue;
        seen[n] = 1;
        stack.push(n);
      }
    }
    if (members >= minTiles) kept += members;
  }
  return { forestHa: kept * cellHa, waterHa: water * cellHa };
}

/** Les honitby (ha) – políčka lesa uvnitř obrysů prvků honitby (wildlife.md – Honitba, mapa bez vsi). */
export function huntForestHa(l: Landscape): number {
  const sites = premiumAssetSitesOf(l, 'hunting-ground') ?? [];
  const { size } = l;
  let count = 0;
  for (const site of sites) {
    const outline = site.outline;
    if (!outline || outline.length < 3) continue;
    const poly = outline.map(([x, z]) => ({ x, y: z }));
    for (let i = 0; i < size * size; i++) {
      if (l.surface[i] !== SURFACE_CODES.forest) continue;
      const c = tileCenterWorld(l, i % size, Math.floor(i / size));
      if (pointInPolygon(c.x, c.z, poly)) count++;
    }
  }
  return (count * l.cellSizeM * l.cellSizeM) / 10_000;
}

/** Plošina prémiového typu (ostrožna, terasa nivy); krajina bez ní null. */
function plateauOf(l: Landscape): Promontory | null {
  const type = l.premium;
  if (type === undefined) return null;
  return (
    promontoriesOf(l).find(
      (q) =>
        (q.kind as string) === type ||
        (type === 'river-floodplain' && q.kind === 'floodplain-terrace'),
    ) ?? null
  );
}

/**
 * Neprůchodná políčka: aspoň polovina bodů mřížky sklonu ≥ `CLIMB_SLOPE` (body kolem středu
 * políčka). Sklon jako `slopeAtGrid` – výšky bodů mřížky (`slopeGridHeight`, mimo mřížku
 * oříznuté) se spočtou jednou.
 */
function steepCells(l: Landscape): Uint8Array {
  const { size } = l;
  const per = SLOPE_GRID_PER_TILE;
  const n = (size - 1) * per + 1;
  const heights = new Float64Array(n * n);
  for (let gj = 0; gj < n; gj++) {
    for (let gi = 0; gi < n; gi++) heights[gj * n + gi] = slopeGridHeight(l, gi, gj);
  }
  const h = (gi: number, gj: number): number =>
    heights[Math.min(n - 1, Math.max(0, gj)) * n + Math.min(n - 1, Math.max(0, gi))]!;
  const step2 = (2 * l.cellSizeM) / per;
  const out = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let count = 0;
      for (let b = 0; b < per; b++) {
        for (let a = 0; a < per; a++) {
          const gi = x * per + a - per / 2;
          const gj = y * per + b - per / 2;
          const gx = (h(gi + 1, gj) - h(gi - 1, gj)) / step2;
          const gz = (h(gi, gj + 1) - h(gi, gj - 1)) / step2;
          if (length2(gx, gz) >= CLIMB_SLOPE) count++;
        }
      }
      if (count * 2 >= per * per) out[y * size + x] = 1;
    }
  }
  return out;
}

function pointInPolygon(
  px: number,
  py: number,
  poly: readonly { x: number; y: number }[],
): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > py !== b.y > py && px < ((b.x - a.x) * (py - a.y)) / (b.y - a.y) + a.x)
      inside = !inside;
  }
  return inside;
}

/** Přírodní hradba: neprůchodný svah, nebo řeka mimo brod (brod a potok zavře hradba). */
function barrierMask(l: Landscape, steep: Uint8Array): Uint8Array {
  const { size } = l;
  const mask = new Uint8Array(size * size);
  for (let i = 0; i < size * size; i++) if (steep[i]) mask[i] = 1;
  const mark = (p: { x: number; y: number }, r: number, v: number): void => {
    for (let y = Math.floor(p.y - r); y <= Math.ceil(p.y + r); y++) {
      for (let x = Math.floor(p.x - r); x <= Math.ceil(p.x + r); x++) {
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        if (length2(x - p.x, y - p.y) > r) continue;
        const i = y * size + x;
        if (v === 1 && l.surface[i] !== SURFACE_CODES.water) continue;
        mask[i] = v;
      }
    }
  };
  const rivers = riversOf(l);
  for (const river of rivers) {
    for (const p of river) mark(p, Math.max(p.halfWidthLeft, p.halfWidthRight) + 0.7, 1);
  }
  // brod je průchozí (zavírá ho hradba) – přepíše řeku kolem mělčiny
  for (const river of rivers) {
    for (const p of river) {
      if (p.shallow) mark(p, Math.max(p.halfWidthLeft, p.halfWidthRight) + 2, 0);
    }
  }
  // brod nesmí zrušit sráz – vrátit strmá políčka
  for (let i = 0; i < size * size; i++) if (steep[i]) mask[i] = 1;
  return mask;
}

/**
 * Nejkratší uzavřená hradba kolem plošiny (m): smyčka po políčkách kolem obrysu, neprůchodná
 * políčka (`barrier`) jsou zadarmo (přírodní hradba), ostatní stojí délku kroku. Smyčka nesmí
 * vést přes vnitřek plošiny a musí ji obejít – paprsek od středu na východ přetne lichým počtem
 * (Dijkstra se stavem parity). Okno = obrys + `wallMarginM`.
 */
function shortestWall(l: Landscape, p: Promontory, barrier: Uint8Array | null): number {
  const { size, cellSizeM } = l;
  const xs = p.outline.map((q) => q.x);
  const ys = p.outline.map((q) => q.y);
  const m = Math.ceil(PREMIUM_VALUE.wallMarginM / cellSizeM);
  const x0 = Math.max(0, Math.floor(Math.min(...xs)) - m);
  const x1 = Math.min(size - 1, Math.ceil(Math.max(...xs)) + m);
  const y0 = Math.max(0, Math.floor(Math.min(...ys)) - m);
  const y1 = Math.min(size - 1, Math.ceil(Math.max(...ys)) + m);
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const inside = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (pointInPolygon(x + x0, y + y0, p.outline)) inside[y * w + x] = 1;
    }
  }
  const cx = Math.round(p.center.x) - x0;
  const cy = Math.round(p.center.y) - y0;
  const isBarrier = (x: number, y: number): boolean =>
    barrier !== null && barrier[(y + y0) * size + (x + x0)] === 1;
  // Přírodní hradba musí být souvislá přes strany políček: šikmý krok mezi dvěma neprůchodnými
  // políčky, která se dotýkají jen rohem, je mezera – ucpe ji kus hradby (délka políčka).
  const cost = (fx: number, fy: number, x: number, y: number): number => {
    const diag = fx !== x && fy !== y;
    if (!isBarrier(x, y)) return cellSizeM * (diag ? Math.SQRT2 : 1);
    if (!diag || !isBarrier(fx, fy)) return 0;
    return isBarrier(fx, y) || isBarrier(x, fy) ? 0 : cellSizeM;
  };
  const crosses = (ax: number, ay: number, bx: number, by: number): boolean =>
    ay <= cy !== by <= cy && Math.min(ax, bx) > cx;
  let best = Infinity;
  const dist = new Float64Array(w * h * 2);
  const settled = new Uint8Array(w * h * 2);
  const heap: number[] = [];
  const prio = (n: number): number => dist[n]!;
  const push = (n: number): void => {
    heap.push(n);
    let i = heap.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (prio(heap[parent]!) <= prio(heap[i]!)) break;
      [heap[parent], heap[i]] = [heap[i]!, heap[parent]!];
      i = parent;
    }
  };
  const pop = (): number => {
    const top = heap[0]!;
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const a = 2 * i + 1;
        const b = a + 1;
        let s = i;
        if (a < heap.length && prio(heap[a]!) < prio(heap[s]!)) s = a;
        if (b < heap.length && prio(heap[b]!) < prio(heap[s]!)) s = b;
        if (s === i) break;
        [heap[s], heap[i]] = [heap[i]!, heap[s]!];
        i = s;
      }
    }
    return top;
  };
  for (let sx = cx + 1; sx < w; sx++) {
    if (inside[cy * w + sx]) continue;
    dist.fill(Infinity);
    settled.fill(0);
    heap.length = 0;
    const start = (cy * w + sx) * 2;
    dist[start] = 0;
    push(start);
    const goal = start + 1;
    while (heap.length > 0) {
      const n = pop();
      if (settled[n]) continue;
      settled[n] = 1;
      if (n === goal || dist[n]! >= best) break;
      const cell = n >> 1;
      const parity = n & 1;
      const x = cell % w;
      const y = (cell - x) / w;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h || inside[ny * w + nx]) continue;
          const np = crosses(x, y, nx, ny) ? parity ^ 1 : parity;
          const m2 = (ny * w + nx) * 2 + np;
          const nd = dist[n]! + cost(x, y, nx, ny);
          if (nd < dist[m2]!) {
            dist[m2] = nd;
            push(m2);
          }
        }
      }
    }
    best = Math.min(best, dist[goal]!);
  }
  return Number.isFinite(best) ? best : 0;
}
