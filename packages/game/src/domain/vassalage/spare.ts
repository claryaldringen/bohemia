import { cattleForSale } from '../village/trade/cattle-trade';
import { craftCoverage } from '../village/crafts/crafts';
import { oxenTrainingTarget } from '../village/livestock/draft';
import { yearlyCommonLabor } from '../village/buildings/dwellings';
import { yearlyFieldNeed } from '../village/fields/field-food';
import { strawComingKg, villageHayKg, winterHayAvailable } from '../village/livestock/hay';
import { horsesWanted } from '../village/livestock/horse-breeding';
import { horsesForSale } from '../village/trade/horse-trade';
import { villageHorses } from '../village/livestock/horses';
import { surplusCows, winterHayNeedKg } from '../village/livestock/husbandry';
import { HORSE_GOODS } from '../village/trade/goods';
import { isTrained, oxPens } from '../village/livestock/oxen';
import { oxenOf } from '../village/livestock/pens';
import { ageGroup } from '../village/people/people';
import { NO_PEOPLE, emigrantGroups, emigrantList } from '../village/trade/people-trade';
import { NO_RESERVED } from '../village/trade/slaves';
import { tripFoodOwedKg } from '../village/trade/trip-food-owed';
import { SEED_KG_PER_HA } from '../village/rules/rules-fields';
import { stewardOutlook, type StewardOutlook } from '../village/steward/steward-outlook';
import type {
  CattleGood,
  CraftCoverage,
  Person,
  TradePeople,
  VillageState,
} from '../village/types';
import { stoneOnHand } from '../village/fortification/state/stone';
import { freeGrainKg } from '../village/fortification/state/refugees';
import { woodLogs } from '../village/forest/wood';
import { wineYearNeedL } from '../village/trade/wine-need';
import { roundGold } from '../village/trade/market-prices';
import { ironBarsKg } from '../village/crafts/iron';
import { smithBarsTargetKg } from '../village/crafts/crafts';
import type { MacroSpare } from './macro';
import { VASSALAGE } from './rules-vassalage';

// Výhled „kolik můžu postrádat“ (vassalage.md – Dávky, Výhled; výpočet návrh Clauda): co ves dnes
// má nad pojistku – osivo a jídlo na VASSALAGE.reserveYears ročních potřeb, seno na zimu stád,
// chovné jádro stád, jezdecký kůň každého muže rodu, lidé, bez kterých ves neudrží pole, a práce
// mimo osev a žně. Počítá se ze dnešních zásob (nejvíc vypovídá 1. 11. po výmlatu) a jen při
// otevření formuláře nebo dialogu (plán – Fáze 4, výkon výhledu). Lidé jsou nejvýš po druzích
// zvlášť (rodiny, muži, ženy berou z týchž lidí – nesčítají se), zboží se sčítá.

const DAYS_PER_YEAR = 365;
/** Tolerance proti chybám desetinných čísel. */
const EPSILON = 1e-9;

/** Obilí ve vsi (kg): zásoby a zrno nevymlácených snopů. */
export function grainOnHandKg(state: VillageState): number {
  return Math.max(0, state.storesKg) + Math.max(0, state.sheaves?.grainKg ?? 0);
}

/**
 * Pojistka obilí (kg): `VASSALAGE.reserveYears` ročních potřeb – jídlo z pole (`yearlyFieldNeed`)
 * a osivo na osev, který ves zvládne (menší z osevu podle půdy a podle práce – `stewardOutlook`).
 */
export function grainReserveKg(state: VillageState, day: number, outlook: StewardOutlook): number {
  const seedKg = Math.min(outlook.landHa, outlook.laborHa) * SEED_KG_PER_HA;
  return VASSALAGE.reserveYears * (yearlyFieldNeed(state, day) + seedKg);
}

/**
 * Obilí nad pojistku (kg) – zásoby bez `grainReserveKg` a bez obilí, které ves ještě sní místo masa,
 * sýra a luštěnin prodaných kupcům (`tripFoodOwedKg` – Martin 7. 12. 2026, Otázka 1 plánu kupecké
 * ekonomiky). Ves v hladu nedá nic.
 */
export function grainSpareKg(state: VillageState, day: number, outlook: StewardOutlook): number {
  if (state.hungry) return 0;
  const reserve = grainReserveKg(state, day, outlook) + tripFoodOwedKg(state, day);
  return Math.max(0, Math.floor(grainOnHandKg(state) - reserve + EPSILON));
}

/**
 * Obilí, které ves dá skupině výpravy vlastního rodu, pána nebo vazala s dohodou na cestu (groups.md
 * – bod 22; plán 2026-12-06-groups – Úloha B1b): obilí nad pojistku jako na prodej a dávky
 * (`grainSpareKg`), nejvýš volné obilí ve sýpce (`freeGrainKg` – snopy, osivo a zapečetěné jámy ne).
 * Počítá skupina výpravy ze stavu vsi i ves sama, když odběr dostane (`journey-food` se `spare`).
 */
export function grainForTravelKg(state: VillageState, day: number): number {
  const outlook = stewardOutlook(state, day, craftCoverage(state, day));
  return Math.min(grainSpareKg(state, day, outlook), freeGrainKg(state));
}

/**
 * Seno nad zimu stád (kg): zásoba bez sena, které ves na zimu potřebuje (`winterHayNeedKg` –
 * stáda, voli a koně), navýšeného o ztráty ve stohu (`winterHayAvailable`). Sláma jen ta, kterou
 * ves na zimu opravdu má (`strawComingKg` – stoh a snopy před výmlatem, jako porážka 1. 11.), ne
 * loňský výmlat z plánu seče. Totéž seno nabízí ves na trhu (`marketStance` – markets.md,
 * Rozhodnutí plánu mostů, bod 6, Seno je zboží trhu).
 */
export function haySpareKg(state: VillageState, day: number, coverage: CraftCoverage): number {
  const keep = winterHayAvailable(1);
  const need =
    keep > 0 ? winterHayNeedKg(state, day, coverage.tools, strawComingKg(state)) / keep : Infinity;
  return Math.max(0, Math.floor(villageHayKg(state) - need + EPSILON));
}

/**
 * Dobytek nad chovné jádro (kusy): krávy nad chovné a na telata do výcviku (`surplusCows`), voli
 * nad počet, který ves chce na rádla a vozy (`oxenTrainingTarget`) – napřed mladí, pak vycvičení,
 * které ves smí prodat (`cattleForSale` – doma, mimo posledních let služby).
 */
export function cattleSpare(state: VillageState, day: number): Record<CattleGood, number> {
  let oxen = 0;
  let young = 0;
  for (const pen of oxPens(state)) {
    for (const ox of oxenOf(pen)) {
      oxen++;
      if (!isTrained(ox, day)) young++;
    }
  }
  const spareOxen = Math.max(0, oxen - oxenTrainingTarget(state));
  const youngOxen = Math.min(young, spareOxen);
  const trainedOxen = Math.min(cattleForSale(state, 'trainedOxen', day), spareOxen - youngOxen);
  return { cows: surplusCows(state, day), youngOxen, trainedOxen };
}

/**
 * Koně nad chovné jádro (kusy): koně bez jezdce, které ves smí prodat (`horsesForSale` – hřebec
 * zůstane), nejvýš nad koně, které ves chce (`horsesWanted` – jezdecký kůň každého muže rodu,
 * chovné klisny a hříbata pro budoucí jezdce).
 */
function horsesSpare(state: VillageState, day: number): number {
  const wanted = horsesWanted(state, day);
  const keep = wanted.riding + wanted.mares + wanted.foals;
  const free = HORSE_GOODS.reduce((sum, good) => sum + horsesForSale(state, good, day), 0);
  return Math.max(0, Math.min(free, villageHorses(state).length - keep));
}

/** Dospělí (16 let až stáří) mezi lidmi. */
function adultsOf(people: readonly Person[], day: number): number {
  return people.reduce((n, p) => n + (ageGroup(p, day) === 'adult' ? 1 : 0), 0);
}

/**
 * Lidé, bez kterých ves pole udrží: když práce v oknech setí stačí na víc pole, než ves má
 * (`stewardOutlook` – osev podle práce nad osevem podle půdy), smí dát takový díl dospělých, o kolik
 * práce přebývá. Kdo odejde, vybere výměna lidí (`emigrantGroups` – z nejvíc přeplněného domu, muži
 * rodu a jejich ženy ne); rodiny, dokud jejich dospělí nepřesáhnou díl. Ves bez pole nedá nikoho.
 * Totéž nabízí ves na trhu (`marketStance` – markets.md, Rozhodnutí plánu 3, bod 10).
 */
export function peopleSpare(
  state: VillageState,
  day: number,
  outlook: StewardOutlook,
): TradePeople {
  const { landHa, laborHa } = outlook;
  const share = landHa > 0 && laborHa > landHa ? 1 - landHa / laborHa : 0;
  const budget = Math.floor(adultsOf(state.people, day) * share + EPSILON);
  if (budget <= 0) return { ...NO_PEOPLE };
  const families = familiesWithin(state, day, budget);
  const men = emigrantGroups(state, day, { ...NO_PEOPLE, men: budget }).men.length;
  const women = emigrantGroups(state, day, { ...NO_PEOPLE, women: budget }).women.length;
  return { families, men, women };
}

/**
 * Kolik rodin ve výběru `emigrantGroups` se vejde, než jejich dospělí přesáhnou `budget` (bez
 * rezervovaných otroků `reserved`).
 */
function familiesWithin(
  state: VillageState,
  day: number,
  budget: number,
  reserved: ReadonlySet<number> = NO_RESERVED,
): number {
  let families = 0;
  let adults = 0;
  const want = { ...NO_PEOPLE, families: budget };
  for (const family of emigrantGroups(state, day, want, reserved).families) {
    adults += adultsOf(family.people, day);
    if (adults > budget) break;
    families++;
  }
  return families;
}

/**
 * Co ves nabídne na trhu z dílu `peopleSpare` (markets.md – Rozhodnutí plánu 3, bod 10; návrh
 * Clauda): na trhu se rodiny, muži a ženy sčítají (kupec je může chtít všechny), takže dospělí
 * všech druhů dohromady nepřesáhnou rozpočet. Napřed rodiny, ze zbytku svobodní muži a pak ženy
 * v pořadí `emigrantGroups` (každý další druh z lidí bez předchozích). Kdo odejde, vybere
 * `emigrantGroups` se stejnými počty – nabídka, kontrola výpravy i odchod souhlasí.
 * `reserved` – otroci z nabídky vsi (`offeredSlaveIds`, markets.md – Rozhodnutí plánu 5, bod 8):
 * odejdou jako zboží, takže se jejich dospělí (jako v rozpočtu) od rozpočtu odečtou (nejvýš na 0),
 * rodiny, muži a ženy se vybírají bez nich a práci vsi `keepLabor` kontroluje i bez nich. Chybí =
 * prázdná, výsledek beze změny.
 */
export function peopleOffer(
  state: VillageState,
  day: number,
  outlook: StewardOutlook,
  reserved: ReadonlySet<number> = NO_RESERVED,
): TradePeople {
  const { landHa, laborHa } = outlook;
  const share = landHa > 0 && laborHa > landHa ? 1 - landHa / laborHa : 0;
  const offered = reserved.size > 0 ? state.people.filter((p) => reserved.has(p.id)) : [];
  const budget = Math.floor(adultsOf(state.people, day) * share + EPSILON) - adultsOf(offered, day);
  if (budget <= 0) return { ...NO_PEOPLE };
  const families = familiesWithin(state, day, budget, reserved);
  const taken = emigrantGroups(state, day, { ...NO_PEOPLE, families }, reserved).families;
  let rest = budget - taken.reduce((n, f) => n + adultsOf(f.people, day), 0);
  const men = emigrantGroups(state, day, { families, men: rest, women: 0 }, reserved).men.length;
  rest -= men;
  const women = emigrantGroups(state, day, { families, men, women: rest }, reserved).women.length;
  return keepLabor(state, day, { families, men, women }, reserved);
}

/**
 * Práce ubývá rychleji než počet lidí (odcházejí nejvíc přeplnění dospělí), takže po odchodu by ves
 * mohla mít půdy víc než práce a hned druhý den by lidi shánět zpět. Z nabídky se proto ubírá
 * (napřed ženy, pak muži, nakonec rodiny), dokud ves bez odcházejících – i bez rezervovaných otroků
 * `reserved`, kteří odejdou jako zboží – práci na půdu stačí. Kdo z nabídky otroků odejde, rozhodl
 * hráč; ubírá se jen z volných lidí.
 */
function keepLabor(
  state: VillageState,
  day: number,
  offer: TradePeople,
  reserved: ReadonlySet<number>,
): TradePeople {
  const left = { ...offer };
  for (;;) {
    const leaving = emigrantList(emigrantGroups(state, day, left, reserved)).flatMap((g) =>
      g.people.map((p) => p.id),
    );
    if (leaving.length === 0) return left;
    const gone = new Set([...leaving, ...reserved]);
    const rest = { ...state, people: state.people.filter((p) => !gone.has(p.id)) };
    const after = stewardOutlook(rest, day, craftCoverage(rest, day));
    if (!(after.landHa > after.laborHa)) return left;
    if (left.women > 0) left.women--;
    else if (left.men > 0) left.men--;
    else left.families--;
  }
}

/**
 * Robota (člověkodni za rok): společná práce vsi – co zbude po potřebných úlohách, tedy i po osevu
 * a žních (`yearlyCommonLabor`, roční průměr na den) – za rok, bez práce, kterou ještě chtějí
 * rozestavěné stavby.
 */
function laborDaysSpare(state: VillageState): number {
  const building = state.constructions.reduce((sum, c) => sum + Math.max(0, c.cost - c.done), 0);
  return Math.max(0, Math.floor(yearlyCommonLabor(state) * DAYS_PER_YEAR - building + EPSILON));
}

/**
 * Kámen: celé m³ na hromadách kamení (návrh Clauda). Rozestavěné hradby si kámen vzaly z hromad
 * hned při zahájení (`fortStonePlan`) a lámání na zakázku běží v jejich ceně, takže nad potřebu
 * rozestavěných staveb je prostě všechno, co leží na hromadách.
 */
function stoneSpare(state: VillageState): number {
  return Math.max(0, Math.floor(stoneOnHand(state) + EPSILON));
}

/**
 * Víno: celé litry nad roční potřebu (pití dnešních lidí a přijímání – `wineYearNeedL`; návrh
 * Clauda, Martin 3. 12. 2026: víno smí vazal odvádět pánovi). Ves bez vína nemá nic.
 */
function wineSpare(state: VillageState, day: number): number {
  const stock = state.wineL ?? 0;
  if (stock <= 0) return 0;
  return Math.max(0, Math.floor(stock - wineYearNeedL(state, day) + EPSILON));
}

/** Mince: všechny, které ves má (celé kusy; Martin 5. 12. 2026: „Ať se odvádějí i mince“). */
function coinsSpare(state: VillageState): number {
  return Math.max(0, Math.floor(state.coins ?? 0));
}

/** Zlato: všechno v zásobě v celých gramech (zlomek pod gram zůstane vsi; gold.md). */
function goldSpare(state: VillageState): number {
  return Math.max(0, Math.floor(roundGold(state.gold ?? 0)));
}

/**
 * Železné hřivny: celá kg nad zásobu, kterou kovář drží (`smithBarsTargetKg` – rok obnovy
 * vybavení a zakázky kování; tutéž míru bere nabídka hřiven na trhu, `marketStance`).
 */
function ironBarsSpare(state: VillageState, day: number): number {
  return Math.max(0, Math.floor(ironBarsKg(state) - smithBarsTargetKg(state, day) + EPSILON));
}

/**
 * Kolik ves v den `day` může ročně postrádat, aniž by ji to položilo (vassalage.md – Výhled):
 * obilí, seno, dobytek, koně, klády a kámen (celá hromada – pojistka na ně není) nad pojistku, lidé
 * a robota. Bez dopravy – tu přidá `houseSpare`. Vstupní stav nemění.
 */
export function villageSpare(state: VillageState, day: number): MacroSpare {
  const coverage = craftCoverage(state, day);
  const outlook = stewardOutlook(state, day, coverage);
  return {
    grainKg: grainSpareKg(state, day, outlook),
    hayKg: haySpareKg(state, day, coverage),
    cattle: cattleSpare(state, day),
    horses: horsesSpare(state, day),
    logs: Math.max(0, Math.floor(woodLogs(state) + EPSILON)),
    stoneM3: stoneSpare(state),
    wineL: wineSpare(state, day),
    coins: coinsSpare(state),
    goldG: goldSpare(state),
    ironBarsKg: ironBarsSpare(state, day),
    people: peopleSpare(state, day, outlook),
    laborDays: laborDaysSpare(state),
  };
}

/**
 * Bilance vsi pro záložku Doména (Martin 13. 12. 2026: „některé vsi měly záporný přebytek“): stejné
 * vzorce jako `villageSpare`, jen bez ořezu na nulu tam, kde záporná hodnota dává smysl – obilí
 * (zásoby a zrno snopů bez pojistky, i ve vsi v hladu), seno (zásoba bez zimní potřeby), víno nad
 * roční potřebu, hřivny nad zásobu kováře a robota po odečtení rozestavěných staveb. Kusy
 * k prodeji, klády, kámen, mince, zlato a lidé zůstávají na nule a víc. Pro nabídky dávek se
 * nepoužívá (ty berou `villageSpare`). Vstupní stav nemění.
 */
export function villageBalance(state: VillageState, day: number): MacroSpare {
  const coverage = craftCoverage(state, day);
  const outlook = stewardOutlook(state, day, coverage);
  const spare = villageSpare(state, day);
  const keep = winterHayAvailable(1);
  const hayNeed = keep > 0 ? winterHayNeedKg(state, day, coverage.tools) / keep : Infinity;
  const building = state.constructions.reduce((sum, c) => sum + Math.max(0, c.cost - c.done), 0);
  const wineStock = state.wineL ?? 0;
  return {
    ...spare,
    grainKg: Math.floor(
      grainOnHandKg(state) -
        (grainReserveKg(state, day, outlook) + tripFoodOwedKg(state, day)) +
        EPSILON,
    ),
    hayKg: Number.isFinite(hayNeed) ? Math.floor(villageHayKg(state) - hayNeed + EPSILON) : 0,
    wineL: wineStock > 0 ? Math.floor(wineStock - wineYearNeedL(state, day) + EPSILON) : 0,
    ironBarsKg: Math.floor(ironBarsKg(state) - smithBarsTargetKg(state, day) + EPSILON),
    laborDays: Math.floor(yearlyCommonLabor(state) * DAYS_PER_YEAR - building + EPSILON),
  };
}
