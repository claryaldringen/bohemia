// Texty kroniky a pojmenování staveb pro panel.

import { Crop, type Discovery, type GridCell, type TidingSource } from '@bohemia/game';
import { raidWhere } from './raid-news';
import { listText, lootItems } from './loot-text';
import { accusativeOf } from './player-notices';
import { LEVY_UNITS } from './levy-labels';
import {
  CRAFT_PRODUCTS,
  ORCHARD,
  legacyNeighbourName,
  type CraftProduct,
  type FloodLevel,
  type SummerWeather,
  type WinterWeather,
  CART_NAMES,
  CRAFT_NAMES,
  dateOfDayIndex,
  type AbandonedStructure,
  type AwayKind,
  type ChronicleEstate,
  type ChronicleEvent,
  type PlagueSource,
  type HarvestStock,
  type ChronicleFortGate,
  type ChroniclePerson,
  type ChronicleLandmark,
  type ChronicleRoadEnd,
  type PenSpecies,
  type QuarryKind,
  type LandTaker,
  type ConstructionKind,
  type ConstructionSummary,
  type Craft,
  type CraftStocks,
  type Direction8,
  type MasonCraft,
  type NewcomerGroup,
  type ShipmentManifest,
  type TradeGoods,
  type TradePeople,
  type DwellingType,
  type SacredBuildingKind,
  type UsableStructure,
} from '@bohemia/game';

import { formatGameDate } from './game-date';
import { noticeChronicleText } from './notice-chronicle';

import {
  DIRECTION_NAMES,
  NEWCOMER_TEXTS,
  coinsText,
  goodsNames,
  goodsText,
  peopleText,
} from './trade-names';
import {
  fromVillage,
  inVillage,
  toVillage,
  villagersOf,
  withVillagersOf,
} from './village-name-cases';

import {
  formatAnimals,
  formatCells,
  formatGrams,
  formatHa,
  formatInteger,
  plural,
} from './village-format';

export const CHRONICLE_LENGTH = 8;

/**
 * Řemesla v rozhraní (crafts.md): ikona dílny (`public/icons/build/`), výrobek – ikona
 * (`public/icons/resources/`), název a zásoba ve `CraftStocks`.
 */
export const CRAFT_LOOKS: Record<
  Craft,
  { icon: string; product?: { icon: string; name: string; stock: keyof CraftStocks } }
> = {
  potter: { icon: 'hrncir', product: { icon: 'pottery', name: 'Keramika', stock: 'potteryKg' } },
  // production-chains.md – Kovář: v zásobě hřivny, nástroje jsou vybavení domácností
  smith: { icon: 'kovar', product: { icon: 'iron-bars', name: 'Hřivny', stock: 'ironBarsKg' } },
  burner: { icon: 'uhlir', product: { icon: 'charcoal', name: 'Uhlí', stock: 'charcoalKg' } },
  // wagons.md – Tesař: dřevěné nářadí (vozy ukazuje panel dílny zvlášť)
  carpenter: {
    icon: 'tesar',
    product: { icon: 'wood-tools', name: 'Dřevěné nářadí', stock: 'woodToolsKg' },
  },
  // plán 6: dílny zlata výrobek v `CraftStocks` nemají (zlato a šperky jsou jinde ve stavu)
  panner: { icon: 'ryzovnik' },
  jeweller: { icon: 'sperkar' },
  minter: { icon: 'mincovna' },
  // archery.md – Lukař: luky a šípy jsou ve vsi (`arms`), ne v `CraftStocks`
  bowyer: { icon: 'lukar' },
};

/** Názvy obydlí v 1. a 4. pádě. */
export const DWELLING_NAMES: Record<DwellingType, { nominative: string; accusative: string }> = {
  zemnice: { nominative: 'Zemnice', accusative: 'zemnici' },
  polozemnice: { nominative: 'Polozemnice', accusative: 'polozemnici' },
  vypleteny: { nominative: 'Vypletený dům', accusative: 'vypletený dům' },
  srub: { nominative: 'Srub', accusative: 'srub' },
  dvorec: { nominative: 'Dvorec', accusative: 'dvorec' },
  'dvorec-srub': { nominative: 'Dvorec', accusative: 'dvorec' },
};

/** Novinka v kronice – „Ves poznala …“ (4. pád; discoveries.md – Rozhraní). */
const DISCOVERY_NAMES: Record<Discovery, string> = {
  wattleHouse: 'vypletený dům',
  cribWall: 'roštovou hradbu',
  logHouse: 'roubený dům',
  woodenBridge: 'dřevěný most',
  chamberWall: 'komorovou hradbu',
  vineyard: 'pěstování révy',
  mint: 'ražbu mincí',
  threeField: 'trojpolí',
  deepGold: 'hlubinné dobývání zlata',
  stoneBridge: 'kamenný most',
  stoneManor: 'kamenný dvorec',
  rychta: 'rychta',
};

/**
 * Kdo zprávu přinesl – slovo jen v kronice (news.md – Co hráč vidí; plán zpráv – Úloha 1): přípona
 * novinky „Ves poznala … – přinesli kupci.“ a vypravěč přepadení „Kupci vyprávějí o přepadení
 * karavany“ (místo od vsi doplní `raidWhere` – plán zpráv, Úloha 8). Ves sama a stopy novinku
 * nepřinášejí – bez přípony.
 */
const TIDING_SOURCES: Record<TidingSource, { brought: string; told: string }> = {
  merchants: { brought: ' – přinesli kupci', told: 'Kupci vyprávějí o přepadení karavany' },
  trip: {
    brought: ' – přinesla výprava z trhu',
    told: 'Výprava z trhu vypráví o přepadení karavany',
  },
  messenger: { brought: ' – přinesl posel', told: 'Posel vypráví o přepadení karavany' },
  shipment: {
    brought: ' – přinesli vozkové se zásilkou',
    told: 'Vozkové se zásilkou vyprávějí o přepadení karavany',
  },
  group: { brought: ' – přinesla výprava', told: 'Výprava vypráví o přepadení karavany' },
  settlers: { brought: ' – přinesli osadníci', told: 'Osadníci vyprávějí o přepadení karavany' },
  movers: {
    brought: ' – přinesli přistěhovalí',
    told: 'Přistěhovalí vyprávějí o přepadení karavany',
  },
  guests: { brought: ' – přinesli hosté', told: 'Hosté vyprávějí o přepadení karavany' },
  refugee: {
    brought: ' – přinesl uprchlý kupec',
    told: 'Uprchlý kupec vypráví o přepadení karavany',
  },
  traces: { brought: '', told: 'Lidé našli stopy přepadené karavany' },
  abroad: { brought: ' z ciziny', told: 'Z ciziny přišla zpráva o přepadení karavany' },
  self: { brought: '', told: 'Lidé ze vsi viděli přepadení karavany' },
};

/**
 * Zpráva v kronice – novinka, nebo přepadení karavany s místem od vsi na políčku `cell` („– 3 mapy
 * na západ“; bez polohy vsi bez místa). Mor do kroniky nejde – text jen pro úplnost.
 */
function tidingText(
  event: Extract<ChronicleEvent, { kind: 'tiding' }>,
  cell: GridCell | null | undefined,
): string {
  const source = TIDING_SOURCES[event.source];
  switch (event.fact.kind) {
    case 'discovery':
      return `Ves poznala ${DISCOVERY_NAMES[event.fact.discovery]}${source.brought}.`;
    case 'raid':
      return `${source.told}${raidWhere(cell, event.fact.cell)}.`;
    case 'plague':
      return event.fact.sick
        ? `Lidé vyprávějí o moru ve vsi ${event.fact.name}.`
        : `Lidé vyprávějí, že ve vsi ${event.fact.name} mor není.`;
  }
}

/**
 * Postavení v kronice (Martin 15. 11. 2026: „sedlák“, „vojvodova žena“, „selka / kovářka“): muž,
 * žena a 2. pád („syn sedláka“). „Tesařka“ a „uhlířka“ jsou nejisté – opis (návrh Clauda).
 */
const ESTATE_TITLES: Record<
  ChronicleEstate['title'],
  { man: string; wife: string; genitive: string }
> = {
  voivode: { man: 'vojvoda', wife: 'vojvodova žena', genitive: 'vojvody' },
  farmer: { man: 'sedlák', wife: 'selka', genitive: 'sedláka' },
  smith: { man: 'kovář', wife: 'kovářka', genitive: 'kováře' },
  potter: { man: 'hrnčíř', wife: 'hrnčířka', genitive: 'hrnčíře' },
  carpenter: { man: 'tesař', wife: 'tesařova žena', genitive: 'tesaře' },
  burner: { man: 'uhlíř', wife: 'uhlířova žena', genitive: 'uhlíře' },
  panner: { man: 'rýžovník', wife: 'rýžovníkova žena', genitive: 'rýžovníka' },
  jeweller: { man: 'šperkař', wife: 'šperkařova žena', genitive: 'šperkaře' },
  minter: { man: 'mincíř', wife: 'mincířova žena', genitive: 'mincíře' },
  bowyer: { man: 'lukař', wife: 'lukařova žena', genitive: 'lukaře' },
  priest: { man: 'kněz', wife: 'žena kněze', genitive: 'kněze' },
  builder: { man: 'stavbyvedoucí', wife: 'žena stavbyvedoucího', genitive: 'stavbyvedoucího' },
  limeBurner: { man: 'vápeník', wife: 'žena vápeníka', genitive: 'vápeníka' },
  stonemason: { man: 'kameník', wife: 'žena kameníka', genitive: 'kameníka' },
  mason: { man: 'zedník', wife: 'žena zedníka', genitive: 'zedníka' },
  plasterer: { man: 'štukatér', wife: 'žena štukatéra', genitive: 'štukatéra' },
};

/** Hlavy domácností v množném čísle za číslem (2–4 / 5+): „2 sedláci“, „5 sedláků“. */
const HEADS_PLURAL: Partial<Record<ChronicleEstate['title'], readonly [string, string]>> = {
  farmer: ['sedláci', 'sedláků'],
  smith: ['kováři', 'kovářů'],
  potter: ['hrnčíři', 'hrnčířů'],
  carpenter: ['tesaři', 'tesařů'],
  burner: ['uhlíři', 'uhlířů'],
  panner: ['rýžovníci', 'rýžovníků'],
  jeweller: ['šperkaři', 'šperkařů'],
  minter: ['mincíři', 'mincířů'],
};

/** Příbuzný hlavy domácnosti – muž a žena („syn sedláka“, „matka vojvody“). */
const KIN_WORDS: Record<'parent' | 'child' | 'in-law' | 'grandchild', readonly [string, string]> = {
  parent: ['otec', 'matka'],
  child: ['syn', 'dcera'],
  'in-law': ['zeť', 'snacha'],
  grandchild: ['vnuk', 'vnučka'],
};

/** Člověk bez vztahu k hlavě domu podle věku: chlapec, vesničan, stařec (a ženy). */
const PLAIN_PEOPLE: Record<'child' | 'adult' | 'elder', readonly [string, string]> = {
  child: ['chlapec', 'dívka'],
  adult: ['vesničan', 'vesničanka'],
  elder: ['stařec', 'stařena'],
};

/**
 * Kdo – postavení a jméno v 1. pádě (Martin 15. 11. 2026: „sedlák Bořivoj“, „syn sedláka Bořivoje
 * Radim“; jména všech lidí – population.md, Jména: „selka Ludmila“): hlava domu, žena, příbuzný
 * hlavy; jiný člen domu jménem, jinak podle věku.
 */
function estateText(
  estate: ChronicleEstate,
  female: boolean,
  name: string | undefined,
  group: 'child' | 'adult' | 'elder' = 'adult',
): string {
  const title = ESTATE_TITLES[estate.title];
  const named = (text: string): string => (name === undefined ? text : `${text} ${name}`);
  switch (estate.kin) {
    case 'head':
    case 'wife':
      return named(female ? title.wife : title.man);
    case 'other':
      return name ?? PLAIN_PEOPLE[group][female ? 1 : 0];
    default: {
      const of =
        estate.headName === undefined
          ? title.genitive
          : `${title.genitive} ${genitiveOf(estate.headName)}`;
      return named(`${KIN_WORDS[estate.kin][female ? 1 : 0]} ${of}`);
    }
  }
}

/** Příbuzný hlavy domu – muž ve 2. pádě („hlavní manželkou syna vojvody“). */
const KIN_GENITIVES: Record<'parent' | 'child' | 'in-law' | 'grandchild', string> = {
  parent: 'otce',
  child: 'syna',
  'in-law': 'zetě',
  grandchild: 'vnuka',
};

/**
 * Muž – postavení a jméno ve 2. pádě (Martin 15. 11. 2026: „hlavní manželkou vojvody Lutobora“):
 * hlava domu, příbuzný hlavy („syna vojvody Lutobora Radima“), jiný člen domu jménem.
 */
function manEstateGenitive(estate: ChronicleEstate, name: string | undefined): string {
  const title = ESTATE_TITLES[estate.title];
  const named = (text: string): string =>
    name === undefined ? text : `${text} ${genitiveOf(name)}`;
  switch (estate.kin) {
    case 'head':
    case 'wife':
      return named(title.genitive);
    case 'other':
      return name === undefined ? 'muže rodu' : genitiveOf(name);
    default: {
      const of =
        estate.headName === undefined
          ? title.genitive
          : `${title.genitive} ${genitiveOf(estate.headName)}`;
      return named(`${KIN_GENITIVES[estate.kin]} ${of}`);
    }
  }
}

/**
 * 4. pád ženského jména („si vzal Dobravu“, „Libuši“): jména vesničanek končí na -a po tvrdé
 * nebo obojetné souhlásce, nebo na -e (`FEMALE_NAMES`, test celého seznamu). Jiný tvar je nejistý
 * – null (věta jméno opíše).
 */
export function feminineAccusative(name: string): string | null {
  if (/[^žščřcjďťň]a$/u.test(name)) return `${name.slice(0, -1)}u`;
  if (/[^aeiouyáéíóúůýě]e$/u.test(name)) return `${name.slice(0, -1)}i`;
  return null;
}

/**
 * Další žena muže rodu (Martin 15. 11. 2026: „Vojvoda Lutobor si vzal Dobravu.“): postavení
 * a jméno muže, jméno ženy ve 4. pádě; zápis bez ženy „… si vzal další ženu.“, starší zápis bez
 * postavení jen jménem muže.
 */
function extraWifeText(event: Extract<ChronicleEvent, { kind: 'extra-wife' }>): string {
  if (!event.estate) {
    return `${event.name ?? 'Muž rodu'} si vzal další ženu.`;
  }
  const man = capitalized(estateText(event.estate, false, event.name));
  // manželka ze skutečného souseda (plán 3): „… si vzal Dobravu z Lhoty.“
  const from = event.villageName === undefined ? '' : ` ${fromVillage(event.villageName)}`;
  if (event.wife === undefined) return `${man} si vzal další ženu${from}.`;
  const wife = feminineAccusative(event.wife);
  return wife === null
    ? `${man} si vzal další ženu jménem ${event.wife}${from}.`
    : `${man} si vzal ${wife}${from}.`;
}

/** Podmět zápisu o křtu: „Vojvoda Lutobor“; starší zápis bez postavení „Vojvoda“. */
function lordLine(event: { name?: string; estate?: ChronicleEstate }): string {
  return event.estate ? capitalized(estateText(event.estate, false, event.name)) : 'Vojvoda';
}

/**
 * Nová hlavní manželka (Martin 15. 11. 2026: „Dobrava se stala hlavní manželkou vojvody
 * Lutobora.“): jméno ženy, postavení a jméno muže ve 2. pádě; zápis bez ženy „… má novou hlavní
 * manželku.“, starší zápis bez postavení jen jménem muže.
 */
function mainWifeText(event: Extract<ChronicleEvent, { kind: 'main-wife' }>): string {
  if (!event.estate) return `${event.name ?? 'Muž rodu'} má novou hlavní manželku.`;
  if (event.wife === undefined) {
    return `${capitalized(estateText(event.estate, false, event.name))} má novou hlavní manželku.`;
  }
  return `${event.wife} se stala hlavní manželkou ${manEstateGenitive(event.estate, event.name)}.`;
}

/**
 * Zvěř lovu v 2. pádě („zahynul na lovu medvěda“, „zraněn na lovu bachyně“; hunting.md – Pravidla
 * 6). Kanec je „divočák“ jako ve starších zápisech, které jiné prase než `boar` neznaly.
 */
const PREY_GENITIVE: Record<QuarryKind, string> = {
  stag: 'jelena',
  hind: 'laně',
  boar: 'divočáka',
  sow: 'bachyně',
  wolf: 'vlka',
  bear: 'medvěda',
};

/** Věk na začátku věty o smrti: „Ve věku 64 let“, „Ve věku 1 roku“, „V prvním roce života“. */
function agePrefix(age: number): string {
  if (age < 1) return 'V prvním roce života';
  return age < 2 ? 'Ve věku 1 roku' : `Ve věku ${formatInteger(age)} let`;
}

/**
 * Úmrtí kronikářsky (Martin 15. 11. 2026: „Ve věku 64 let zemřel sedlák Bořivoj.“): věk, příčina
 * jen když nebyla stáří („zemřel hlady“, „padl v boji“, šelma), postavení a jméno. Starší zápisy
 * bez postavení: jméno muže rodu, jinak dítě, jeden z dospělých, jeden ze starších; bez věku
 * podmět napřed („Dítě zemřelo hlady.“).
 */
function deathLine(event: Extract<ChronicleEvent, { kind: 'death' }>): string {
  const female = event.estate?.female === true;
  const who = event.estate
    ? estateText(event.estate, female, event.name, event.group)
    : (event.name ?? OLD_DEATH_WHO[event.group]);
  // rod slovesa: žena, staré „dítě“ (střední), jinak muž
  const ending = female ? 'a' : !event.estate && !event.name && event.group === 'child' ? 'o' : '';
  const prey = PREY_GENITIVE[event.prey ?? 'boar'];
  const [verb, rest = ''] = ((): [string, string?] => {
    switch (event.cause) {
      case 'hunger':
        return ['zemřel', 'hlady'];
      case 'hunt':
        return ['zahynul', `na lovu ${prey}`];
      case 'flood':
        return ['utonul', 'při povodni'];
      case 'tornado':
        return ['zahynul', 've smršti'];
      case 'war':
        return ['padl', 'v boji'];
      case 'wounds':
        return ['zemřel', 'na rány'];
      case 'beast':
        return ['zahynul', 'na cestě'];
      case 'plague':
        return ['zemřel', 'na mor'];
      default:
        // přirozená smrt: starší stářím (příčinu nepsat), dítě a dospělý na nemoc – Martin
        // 15. 11. 2026 k „Ve věku 31 let zemřel jeden z dospělých.“: „neříkali jsme, že tam dáme
        // příčinu?“ (simulace nemoci nerozlišuje – návrh Clauda)
        return event.group === 'elder' ? ['zemřel'] : ['zemřel', 'na nemoc'];
    }
  })();
  const died = `${verb}${ending}${rest === '' ? '' : ` ${rest}`}`;

  // šelma (lord-control.md – Nebezpečí): „… – zabil ho medvěd.“
  const beast =
    event.cause !== 'beast'
      ? ''
      : ` – ${event.by === 'bear' ? 'zabil' : 'zabili'} ${female ? 'ji' : ending === 'o' ? 'je' : 'ho'} ${event.by === 'bear' ? 'medvěd' : 'vlci'}`;
  // bez věku (starší zápisy) podmět napřed: „Bořivoj padl v boji.“
  return event.age === undefined
    ? `${capitalized(who)} ${died}${beast}.${populationSentence(event.population)}`
    : `${agePrefix(event.age)} ${died} ${who}${beast}.${populationSentence(event.population)}`;
}

/**
 * Zásoba po sklizni (Martin 17. 11. 2026: „kolik té plodiny má vesnice celkem a na jak dlouho to
 * vystačí při současném počtu obyvatel“): „Obilí má ves 1 821 kg – při 60 lidech vystačí na 80
 * dní.“ Starší zápisy bez zásoby nic nepřidají.
 */
function stockSentence(subject: string, stock: HarvestStock | undefined): string {
  if (stock === undefined) return '';
  const have = `${subject} má ves ${formatInteger(stock.kg)} kg`;
  if (stock.days === null) return ` ${have}.`;
  const people = `${stock.people} ${plural(stock.people, 'člověku', 'lidech', 'lidech')}`;
  const lasts =
    stock.days === 0
      ? 'nevystačí ani na den'
      : `vystačí na ${formatInteger(stock.days)} ${plural(stock.days, 'den', 'dny', 'dní')}`;
  return ` ${have} – při ${people} ${lasts}.`;
}

/** Počet obyvatel po narození nebo úmrtí: „Ves má 61 obyvatel.“ */
function populationSentence(population: number | undefined): string {
  if (population === undefined) return '';
  return ` Ves má ${formatInteger(population)} ${plural(population, 'obyvatele', 'obyvatele', 'obyvatel')}.`;
}

/** Zemřelý ve starším zápisu bez postavení a jména. */
const OLD_DEATH_WHO: Record<'child' | 'adult' | 'elder', string> = {
  child: 'dítě',
  adult: 'jeden z dospělých',
  elder: 'jeden ze starších',
};

/**
 * Kdo se vrátil z tažení (Martin 15. 11. 2026: „Z tažení se vrátili sedlák Bořivoj a kovář
 * Radim.“, nad 3 „… a další 4“): postavení a jméno, stejné hlavy domů bez jména číslem („2 sedláci“),
 * jinak se opakované počítají do „dalších“. Dezertéři „Z tažení utekl domů …“.
 */
function campaignBackText(
  people: number,
  who: readonly ChroniclePerson[] | undefined,
  deserted: boolean,
): string {
  if (!who || who.length === 0) {
    return `Z tažení se ${plural(people, 'vrátil', 'vrátili', 'vrátilo')} ${peopleCountText(people)}.`;
  }
  const groups = new Map<string, { person: ChroniclePerson; text: string; count: number }>();
  for (const person of who) {
    const text = estateText(person.estate, person.estate.female === true, person.name);
    const group = groups.get(text);
    if (group) group.count++;
    else groups.set(text, { person, text, count: 1 });
  }
  const items = [...groups.values()];
  const shown = items.length <= 4 ? items : items.slice(0, 3);
  let rest = who.length;
  const texts = shown.map(({ person, text, count }) => {
    const heads =
      person.name === undefined && person.estate.kin === 'head' && !person.estate.female
        ? HEADS_PLURAL[person.estate.title]
        : undefined;
    if (count > 1 && heads) {
      rest -= count;
      return `${formatInteger(count)} ${count <= 4 ? heads[0] : heads[1]}`;
    }
    rest -= 1;
    return text;
  });
  if (rest > 0) texts.push(rest === 1 ? 'jeden další' : `další ${formatInteger(rest)}`);
  // shoda slovesa: jeden člověk podle pohlaví, „5 sedláků“ středním rodem, jinak množné číslo
  const only = texts.length === 1 ? shown[0]! : null;
  const ending =
    only === null || only.count > 1
      ? only !== null && only.count >= 5
        ? 'o'
        : 'i'
      : only.person.estate.female
        ? 'a'
        : '';
  return deserted
    ? `Z tažení utekl${ending} domů ${listText(texts)}.`
    : `Z tažení se vrátil${ending} ${listText(texts)}.`;
}

/**
 * Obnova sadu (Martin 15. 11. 2026): „{Vlkovští} vysadili 8 stromů, aby obnovili starý sad.“ –
 * stromy všech čtverců obnovených ten den (ORCHARD.treesPerSquare na čtverec), víc sadů „staré sady“.
 */
export function orchardRenewalText(villageName: string, squares: number, orchards = 1): string {
  const trees = squares * ORCHARD.treesPerSquare;
  return `${capitalized(villagersOf(villageName))} vysadili ${formatInteger(trees)} ${plural(trees, 'strom', 'stromy', 'stromů')}, aby obnovili ${orchards > 1 ? 'staré sady' : 'starý sad'}.`;
}

/** Stupeň vody povodně – kronika a popisky (disasters.md – Povodeň potoka). */
export const FLOOD_LEVEL_NAMES: Record<FloodLevel, string> = {
  small: 'Malá voda',
  five: 'Pětiletá voda',
  twenty: 'Dvacetiletá voda',
  hundred: 'Stoletá voda',
  twoHundred: 'Dvousetletá voda',
  fiveHundred: 'Pětisetletá voda',
  thousand: 'Tisíciletá voda',
};

/**
 * Stavba zničená vlastními lidmi nejrychlejším způsobem (Zapálit – demolition.md, Rozebrat
 * a Zapálit); hřbitov zapíše „Zaorali starý hřbitov.“ sám, obydlí a ohrada hoří.
 */
const STRUCTURE_DESTROYED_TEXTS: Record<UsableStructure, string> = {
  dwelling: 'Vesničané zničili obydlí.',
  pen: 'Vesničané zničili ohradu.',
  idol: 'Vesničané podťali modlu.',
  shrine: 'Vesničané podťali svatyni.',
  'threshing-floor': 'Vesničané rozkopali humno.',
  pier: 'Vesničané rozbili molo.',
  bridge: 'Vesničané přesekali pilíře dřevěného mostu.',
  'grain-pit': 'Vesničané zasypali obilnou jámu.',
  orchard: 'Vesničané vykáceli sad.',
  vineyard: 'Vesničané vykáceli vinici.',
  cemetery: 'Vesničané zaorali hřbitov.',
};

/** Zaniklý most (bridges.md – Povodeň, Kdo smí most zničit, Zničení ve válce). */
function bridgeLostText(event: Extract<ChronicleEvent, { kind: 'bridge-lost' }>): string {
  const bridge = event.bridge === 'stone' ? 'kamenný most' : 'dřevěný most';
  if (event.cause === 'flood') return `Povodeň strhla ${bridge}.`;
  // Útok skupiny na most (bridges.md – Zničení ve válce) – kamenný zničit nejde
  if (event.cause === 'cut') return 'Nepřítel přesekal pilíře dřevěného mostu.';
  if (event.cause === 'burned') return `Útočník zapálil ${bridge}.`;
  if (event.cause === 'decayed') return 'Zchátralý dřevěný most se zřítil.';
  return `${bridge[0]!.toUpperCase()}${bridge.slice(1)} je stržený.`;
}

/** Povodeň v kronice: stupeň vody, výška nad hladinou a co zatopila. */
function floodText(event: Extract<ChronicleEvent, { kind: 'flood' }>): string {
  const height = `${String(event.heightM).replace('.', ',')} m nad hladinou`;
  const parts = event.partIds.length;
  const fell = event.collapsedDwellingIds.length;
  const what = [
    ...(parts > 0 ? [`zatopené díly: ${parts}`] : []),
    ...(event.dwellingIds.length > 0 ? [`zatopené stavby: ${event.dwellingIds.length}`] : []),
    ...(fell > 0 ? [`zřícené: ${fell}`] : []),
  ];
  return `${FLOOD_LEVEL_NAMES[event.level]} – ${height}${what.length > 0 ? ` – ${what.join(', ')}` : ''}.`;
}

/**
 * Smršť v kronice (disasters.md – Smršť; hráči se říká „Smršť“, síla jen slovem – od F2 „Silná
 * smršť“): co zbořila, poničila, vyvrátila a položila.
 */
function tornadoText(event: Extract<ChronicleEvent, { kind: 'tornado' }>): string {
  const name = ['F0', 'F1'].includes(event.strength) ? 'Smršť' : 'Silná smršť';
  const fell = event.collapsedDwellingIds.length;
  const hurt = event.dwellingIds.length - fell;
  const what = [
    ...(fell > 0 ? [`zbořené stavby: ${fell}`] : []),
    ...(hurt > 0 ? [`poničené stavby: ${hurt}`] : []),
    ...(event.uprootedTrees > 0 ? [`vyvrácené stromy: ${event.uprootedTrees}`] : []),
    ...(event.partIds.length > 0 ? [`polehlé díly: ${event.partIds.length}`] : []),
  ];
  return `${name}${what.length > 0 ? ` – ${what.join(', ')}` : ''}.`;
}

/** Požár v kronice (disasters.md – Požár): kolik domů vyhořelo, česky se správným tvarem. */
function fireText(burned: number, collapsed: number = burned): string {
  const damaged = burned - collapsed;
  const gone =
    collapsed <= 0
      ? ''
      : collapsed === 1
        ? 'vyhořel jeden dům'
        : collapsed <= 4
          ? `vyhořely ${collapsed} domy`
          : `vyhořelo ${collapsed} domů`;
  const charred =
    damaged <= 0
      ? ''
      : damaged === 1
        ? collapsed > 0
          ? 'jeden ohořel'
          : 'jeden dům ohořel'
        : damaged <= 4
          ? collapsed > 0
            ? `${damaged} ohořely`
            : `ohořely ${damaged} domy`
          : collapsed > 0
            ? `${damaged} ohořelo`
            : `ohořelo ${damaged} domů`;
  return `Požár – ${[gone, charred].filter((t) => t !== '').join(', ')}.`;
}

/** Kroupy v kronice (disasters.md – Kroupy): potlučené díly a střechy. */
function hailText(parts: number, roofs: number): string {
  const what = [
    ...(parts > 0 ? [`potlučené díly: ${parts}`] : []),
    ...(roofs > 0 ? [`potlučené střechy: ${roofs}`] : []),
  ];
  return what.length > 0 ? `Kroupy – ${what.join(', ')}.` : 'Kroupy.';
}

/** Dostavěná řemeslná dílna – kronika (crafts.md). */
const WORKSHOP_FINISHED: Record<Craft, string> = {
  potter: 'Dostavěli hrnčířskou dílnu s pecí.',
  smith: 'Dostavěli kovárnu s výhní.',
  burner: 'Dostavěli uhlířovu zemnici s milířem.',
  carpenter: 'Dostavěli tesařskou dílnu s přístřeškem.',
  panner: 'Dostavěli rýžovníkovu zemnici.',
  jeweller: 'Dostavěli šperkařskou dílnu.',
  minter: 'Dostavěli mincovnu.',
  bowyer: 'Dostavěli lukařskou dílnu s přístřeškem.',
};

/** Druh ohrady ve 4. pádě množného čísla – „ohrada pro ovce“ (Martin 14. 11. 2026). */
const PEN_SPECIES_ACCUSATIVE: Record<PenSpecies, string> = {
  sheep: 'ovce',
  goat: 'kozy',
  pig: 'prasata',
  cattle: 'skot',
  team: 'voly',
  horse: 'koně',
};

/** „ pro ovce“; bez druhu nic. */
function penFor(species: PenSpecies | undefined): string {
  return species === undefined ? '' : ` pro ${PEN_SPECIES_ACCUSATIVE[species]}`;
}

/** Dostavěná ohrada (Martin 14. 11. 2026): „Byla postavena ohrada pro ovce.“, rozšíření zvlášť. */
function penFinishedText(species: PenSpecies | undefined, extended: boolean): string {
  if (extended) return `Ohrada${penFor(species)} byla rozšířena.`;
  return `Byla postavena ohrada${penFor(species)}.`;
}

/** Jabloně podél cesty (Martin 14. 11. 2026): „Podél cesty mezi dvorcem a kovárnou byly vysazeny jabloně.“ */
function roadApplesText(ends: readonly [ChronicleRoadEnd, ChronicleRoadEnd] | undefined): string {
  const between = ends ? roadBetween(ends) : null;
  return between === null
    ? 'Podél cesty byly vysazeny jabloně.'
    : `Podél cesty ${between} byly vysazeny jabloně.`;
}

/** Vylepšená cesta (Martin 15. 11. 2026): „Vojvoda Lutobor nechal vylepšit cestu mezi dvorcem a potokem.“ */
function roadUpgradeText(
  event: Extract<ChronicleEvent, { kind: 'construction-finished' }>,
): string {
  const who = event.bySteward
    ? 'Správce'
    : event.lord !== undefined
      ? `Vojvoda ${event.lord}`
      : undefined;
  if (who === undefined && !event.roadEnds) return 'Cesta byla vylepšena.';
  const between = event.roadEnds ? roadBetween(event.roadEnds) : null;
  return `${who ?? 'Vojvoda'} nechal vylepšit cestu${between === null ? '' : ` ${between}`}.`;
}

function finishedText(event: Extract<ChronicleEvent, { kind: 'construction-finished' }>): string {
  const { constructionKind: kind, craft, wagon } = event;
  if (event.manor) return 'Dvorec je dostavěný.';
  if (wagon) return 'Vozová cesta je hotová – vůz po ní jede rychleji.';
  if (craft && (kind === 'dwelling' || kind === 'rebuild')) {
    return kind === 'dwelling' ? WORKSHOP_FINISHED[craft] : 'Dokončili přestavbu dílny.';
  }
  if (kind === 'dwelling') return 'Dostavěli nové obydlí.';
  if (kind === 'idol') return 'Vztyčili dřevěnou modlu.';
  if (kind === 'shrine') return 'Svatyně je dostavěná – v ohništích hoří oheň.';
  if (kind === 'rebuild') return 'Dokončili přestavbu obydlí.';
  if (kind === 'manor-fence') return 'Plot dvora je dostavěný.';
  if (kind === 'cemetery') return 'Hřbitov je ohrazený – dá se do něj pohřbívat.';
  if (kind === 'orchard') return 'Sad je vysazený.';
  if (kind === 'pen') return penFinishedText(event.penSpecies, event.penExtended === true);
  if (kind === 'ard') return 'Vesničané vyrobili rádlo.';
  if (kind === 'road') return roadUpgradeText(event);
  if (kind === 'road-apples') return roadApplesText(event.roadEnds);
  if (kind === 'threshing-floor') return 'Humno je dostavěné – dá se na něm mlátit.';
  if (kind === 'pier') return 'Molo je dostavěné – dá se u něj kotvit.';
  if (kind === 'bridge') return 'Most je dostavěný.';
  if (kind === 'fortification') return 'Opevnění je dostavěné.';
  if (kind === 'quarry') return 'Lom je otevřený – dá se v něm lámat kámen.';
  if (kind === 'church') {
    // nová střecha vyhořelého kostela (plán 2026-12-10-church-attack, Otázka 5)
    return event.churchRoof ? 'Kostel má novou střechu.' : 'Kostel je dostavěný.';
  }
  if (kind === 'stone-manor') {
    // nová střecha shořelého kamenného dvorce (manor.md – Požár)
    return event.churchRoof ? 'Dvorec má novou střechu.' : 'Dvorec je kamenný.';
  }
  if (kind === 'quarrying') return 'Kámen je nalámaný a leží na hromadě u cesty.';
  return 'Pole je založené – dá se osévat.';
}

/** Zrušená stavba – kronika (cancel-construction.ts). */
function cancelledText(kind: ConstructionKind, craft?: Craft, species?: PenSpecies): string {
  if (kind === 'dwelling') return craft ? 'Stavba dílny se zrušila.' : 'Stavba obydlí se zrušila.';
  if (kind === 'idol') return 'Stavba modly se zrušila.';
  if (kind === 'shrine') return 'Stavba svatyně se zrušila.';
  if (kind === 'cemetery') return 'Zakládání hřbitova se zrušilo.';
  if (kind === 'orchard') return 'Výsadba sadu se zrušila.';
  if (kind === 'pen') return `Stavba ohrady${penFor(species)} se zrušila.`;
  if (kind === 'threshing-floor') return 'Stavba humna se zrušila.';
  if (kind === 'pier') return 'Stavba mola se zrušila.';
  if (kind === 'bridge') return 'Stavba mostu se zrušila.';
  if (kind === 'field') return 'Zakládání pole se zrušilo.';
  if (kind === 'fortification') return 'Stavba opevnění se zrušila – hotové úseky stojí.';
  if (kind === 'quarry') return 'Stavba lomu se zrušila.';
  if (kind === 'church') return 'Stavba kostela se zrušila.';
  if (kind === 'stone-manor') return 'Přestavba dvorce na kámen se zrušila.';
  if (kind === 'quarrying') return 'Lámání kamene se zrušilo – co se nalámalo, leží na hromadě.';
  return 'Stavba se zrušila.';
}

/** Pole nebo sad ustoupil stavbě obydlí – kronika (population.md – Obydlí na poli a v sadu). */
/** Komu pole či sad ustoupil (3. pád) – kronika (fields.md – Pole jako krajina). */
const LAND_TAKERS: Record<LandTaker, string> = {
  dwelling: 'stavbě obydlí',
  orchard: 'sadu',
  vineyard: 'vinici',
  cemetery: 'hřbitovu',
  pen: 'ohradě',
  idol: 'modle',
  shrine: 'svatyni',
  'road-apples': 'jabloním u cesty',
  'road-trees': 'stromům u cesty',
  road: 'cestě',
  'threshing-floor': 'humnu',
  pier: 'molu',
  bridge: 'mostu',
  church: 'kostelu',
  fortification: 'valu',
};

/** Počasí roku kraje, které se právě ukázalo (disasters.md – Léto, Zima). */
const SUMMER_TEXTS: Record<SummerWeather, string> = {
  good: 'Dobré léto – úroda slibuje.',
  normal: 'Obyčejné léto.',
  dry: 'Suché léto – pole a louky žíznějí.',
  drought: 'Kruté sucho – pole i louky žloutnou.',
  wet: 'Deštivé léto – obilí a seno moknou.',
  wetHarvest: 'Mokré žně – obilí hnije na poli.',
};
const WINTER_TEXTS: Record<WinterWeather, string> = {
  normal: 'Obyčejná zima.',
  blackFrost: 'Holomráz – mráz bez sněhu, ozim vymrzá.',
  long: 'Dlouhá sněžná zima – seno se bude krmit déle.',
};

function weatherText(summer?: SummerWeather, winter?: WinterWeather): string {
  if (winter !== undefined) return WINTER_TEXTS[winter];
  return SUMMER_TEXTS[summer ?? 'normal'];
}

function landTakenText(
  land: 'field' | 'orchard' | 'vineyard',
  areaM2: number,
  gone: boolean,
  by: LandTaker = 'dwelling',
): string {
  const who = LAND_TAKERS[by];
  if (land === 'field') {
    return gone
      ? `Pole ustoupilo ${who} a zaniklo.`
      : `Pole ustoupilo ${who} – zmenšilo se o ${formatInteger(areaM2)} m².`;
  }
  if (land === 'vineyard') {
    return gone
      ? `Vinice ustoupila ${who} a zanikla.`
      : `Vinice ustoupila ${who} – zmenšila se o ${formatInteger(areaM2)} m².`;
  }
  return gone
    ? `Sad ustoupil ${who} a zanikl.`
    : `Sad ustoupil ${who} – zmenšil se o ${formatInteger(areaM2)} m².`;
}

/** Příloh zarostl lesem a vypadl z pole – kronika (fields.md – Zarůstání). */
function forestText(parts: number, gone: boolean): string {
  if (gone) return 'Nepasené pole zarostlo lesem a zaniklo.';
  return parts === 1
    ? 'Nepasený díl pole zarostl lesem – pole se zmenšilo.'
    : `Nepasené pole zarostlo lesem – ubylo ${formatCells(parts)}.`;
}

/** Opuštěné díly pole (fields.md – Opuštěný díl): „Díl pole opuštěn – zaroste.“ */
function abandonedPartsText(parts: number): string {
  if (parts === 1) return 'Díl pole opuštěn – zaroste.';
  return `${plural(parts, 'Opuštěn', 'Opuštěny', 'Opuštěno')} ${formatInteger(parts)} ${plural(parts, 'díl', 'díly', 'dílů')} pole – zarostou.`;
}

/** Opuštěné díly pole vrácené do osevu (fields.md – Opuštěný díl). */
function returnedPartsText(parts: number): string {
  if (parts === 1) return 'Díl pole vrácen do osevu.';
  return `${plural(parts, 'Vrácen', 'Vráceny', 'Vráceno')} ${formatInteger(parts)} ${plural(parts, 'díl', 'díly', 'dílů')} pole do osevu.`;
}

/** Pražský loket (m) – délka zbořeného opevnění v kronice (Martin 14. 11. 2026). */
const PRAGUE_CUBIT_M = 0.5927;

/** Světová strana jako přídavné jméno (2. a 3. pád ženského rodu – „od severní brány“, „k jižní věži“). */
const DIRECTION_ADJECTIVES: Record<Direction8, string> = {
  N: 'severní',
  NE: 'severovýchodní',
  E: 'východní',
  SE: 'jihovýchodní',
  S: 'jižní',
  SW: 'jihozápadní',
  W: 'západní',
  NW: 'severozápadní',
};

/** Brána na konci úseku ve 2. (`od`) nebo 3. pádě (`k`): „severní brány“, „věži“. */
function fortGateText(gate: ChronicleFortGate, dative: boolean): string {
  const noun = gate.tower ? (dative ? 'věži' : 'věže') : dative ? 'bráně' : 'brány';
  return gate.direction === undefined ? noun : `${DIRECTION_ADJECTIVES[gate.direction]} ${noun}`;
}

/**
 * Kudy zbořený úsek vedl: „ od severní brány k věži“, s jedinou branou „ od brány dokola zpět
 * k bráně“ (návrh Clauda); bez bran nic.
 */
function fortPlaceText(
  gates: readonly [ChronicleFortGate, ChronicleFortGate] | undefined,
  around: boolean,
): string {
  if (!gates) return '';
  const [from, to] = gates;
  if (around) return ` od ${fortGateText(from, false)} dokola zpět k ${fortGateText(from, true)}`;
  return ` od ${fortGateText(from, false)} k ${fortGateText(to, true)}`;
}

/**
 * Rozebraný úsek opevnění (demolition.md – Opevnění; Martin 14. 11. 2026: „Vojvoda Lutobor přikázal
 * zbořit 26 loktů opevnění od severní brány k věži.“ – od 12. 12. 2026 „rozebrat“): délka v loktech, místo podle bran
 * na koncích úseku, vojvoda v den rozkazu; srovnaný val „srovnat … valu“, Zapálit „strhnout …“
 * (`how` `destroyed`; bez vojvody „Vesničané strhli / srovnali …“). Bez vojvody „Rozebrali …“, starší zápisy bez údajů jen „Úsek opevnění byl
 * rozebrán.“
 */
function fortDemolishedText(
  event: Extract<ChronicleEvent, { kind: 'fortification-demolished' }>,
): string {
  const level = event.level === true;
  // Zapálit zničí – hradbu strhnou, val srovnají; Rozebrat rozebere (demolition.md – Rozebrat
  // a Zapálit)
  const destroyed = event.how === 'destroyed';
  const [verb, done] = level
    ? ['srovnat', destroyed ? 'Vesničané srovnali' : 'Srovnali']
    : destroyed
      ? ['strhnout', 'Vesničané strhli']
      : ['rozebrat', 'Rozebrali'];
  // rozebraná či prolomená brána (demolition.md – Rozhodnutí)
  if (event.gate === true) {
    return event.lord !== undefined
      ? `Vojvoda ${event.lord} přikázal ${verb} bránu.`
      : `${done} bránu.`;
  }
  if (event.lengthM === undefined) {
    return level ? 'Val úseku opevnění byl srovnán.' : 'Úsek opevnění byl rozebrán.';
  }
  const cubits = Math.max(1, Math.round(event.lengthM / PRAGUE_CUBIT_M));
  const length = `${formatInteger(cubits)} ${plural(cubits, 'loket', 'lokty', 'loktů')} ${level ? 'valu' : 'opevnění'}`;
  const where = fortPlaceText(event.gates, event.around === true);
  if (event.lord !== undefined) return `Vojvoda ${event.lord} přikázal ${verb} ${length}${where}.`;
  return `${done} ${length}${where}.`;
}

/**
 * Místo na konci cesty v 7. pádě (Martin 14. 11. 2026: „mezi dvorcem a kovárnou“) a rod – pro
 * „a další / dalším“, když jsou oba konce stejné – a odkud cesta k sousedovi vede („od kovárny do
 * Lhoty“; Martin 15. 11. 2026: „z rozcestí do Lhoty“). Předpony klíčů tras jako panel cesty
 * (`road-end-view.ts`); neznámé místo null.
 */
const PLACE_INSTRUMENTAL: Record<string, RoadEndForms> = {
  cemetery: { word: 'hřbitovem', from: 'od hřbitova' },
  pen: { word: 'ohradou', feminine: true, from: 'od ohrady' },
  'threshing-floor': { word: 'humnem', from: 'od humna' },
  idol: { word: 'modlou', feminine: true, from: 'od modly' },
  shrine: { word: 'svatyní', feminine: true, from: 'od svatyně' },
  'grain-pit': { word: 'obilnou jámou', feminine: true, from: 'od obilné jámy' },
  field: { word: 'polem', from: 'od pole' },
  orchard: { word: 'sadem', from: 'od sadu' },
  vineyard: { word: 'vinicí', feminine: true, from: 'od vinice' },
  oak: { word: 'posvátným dubem', from: 'od posvátného dubu' },
  grove: { word: 'dubovým hájem', from: 'od dubového háje' },
  ore: { word: 'rudištěm', from: 'od rudiště' },
  clay: { word: 'hliništěm', from: 'od hliniště' },
  kiln: { word: 'milířem', from: 'od milíře' },
  // potok, u řeky `water:river` (Martin 14. 11. 2026: „teče tam přece potok“); starší zápisy
  // nesou jen `water` – potok (každá mapa má potok)
  water: { word: 'potokem', from: 'od potoka' },
  'water:river': { word: 'řekou', feminine: true, from: 'od řeky' },
  wood: { word: 'lesem', from: 'od lesa' },
  pasture: { word: 'pastvou', feminine: true, from: 'od pastvy' },
  meadow: { word: 'loukou', feminine: true, from: 'od louky' },
  // jen významná místa u křižovatky (`ChronicleLandmark` – D66)
  church: { word: 'kostelem', from: 'od kostela' },
  quarry: { word: 'lomem', from: 'od lomu' },
  gate: { word: 'branou', feminine: true, from: 'od brány' },
};
const DWELLING_INSTRUMENTAL: Record<DwellingType, RoadEndForms> = {
  zemnice: { word: 'zemnicí', feminine: true, from: 'od zemnice' },
  polozemnice: { word: 'polozemnicí', feminine: true, from: 'od polozemnice' },
  vypleteny: { word: 'vypleteným domem', from: 'od vypleteného domu' },
  srub: { word: 'srubem', from: 'od srubu' },
  dvorec: { word: 'dvorcem', from: 'od dvorce' },
  'dvorec-srub': { word: 'dvorcem', from: 'od dvorce' },
};
const WORKSHOP_INSTRUMENTAL: Record<Craft, RoadEndForms> = {
  smith: { word: 'kovárnou', feminine: true, from: 'od kovárny' },
  potter: { word: 'hrnčířskou dílnou', feminine: true, from: 'od hrnčířské dílny' },
  carpenter: { word: 'tesařskou dílnou', feminine: true, from: 'od tesařské dílny' },
  burner: { word: 'uhlířovou zemnicí', feminine: true, from: 'od uhlířovy zemnice' },
  panner: { word: 'rýžovníkovou zemnicí', feminine: true, from: 'od rýžovníkovy zemnice' },
  jeweller: { word: 'šperkařskou dílnou', feminine: true, from: 'od šperkařské dílny' },
  minter: { word: 'mincovnou', feminine: true, from: 'od mincovny' },
  bowyer: { word: 'lukařskou dílnou', feminine: true, from: 'od lukařské dílny' },
};

/** Konec cesty: 7. pád a rod („mezi dvorcem a kovárnou“), odkud („od kovárny“, „z rozcestí“). */
interface RoadEndForms {
  word: string;
  feminine?: true;
  from: string;
}

/** Příslovce směru („severně od vsi“). */
const DIRECTION_ADVERBS: Record<Direction8, string> = {
  N: 'severně',
  NE: 'severovýchodně',
  E: 'východně',
  SE: 'jihovýchodně',
  S: 'jižně',
  SW: 'jihozápadně',
  W: 'západně',
  NW: 'severozápadně',
};

/**
 * Kde leží křižovatka (D66; Martin 15. 11. 2026: „Třeba poblíž kterého významného místa se
 * nacházejí?“): „u kovárny“ (2. pád – z `RoadEndForms.from` bez „od“), „pod dvorcem“, „nad
 * potokem“ (7. pád), u kraje mapy „u severního kraje mapy“, bez místa blízko „uprostřed vsi“,
 * „na severní straně vsi“, „severně od vsi“. Neznámé místo null.
 */
export function landmarkPhrase(near: ChronicleLandmark): string | null {
  switch (near.kind) {
    case 'dwelling':
    case 'place': {
      const forms =
        near.kind === 'place'
          ? PLACE_INSTRUMENTAL[near.place]
          : near.craft
            ? WORKSHOP_INSTRUMENTAL[near.craft]
            : DWELLING_INSTRUMENTAL[near.type];
      if (!forms) return null;
      if (near.at === 'below') return `pod ${forms.word}`;
      if (near.at === 'above') return `nad ${forms.word}`;
      return `u ${forms.from.replace(/^od /, '')}`;
    }
    case 'edge':
      return `u ${DIRECTION_ADJECTIVES[near.direction]}ho kraje mapy`;
    case 'village':
      if (near.direction === undefined) return 'uprostřed vsi';
      return near.outside
        ? `${DIRECTION_ADVERBS[near.direction]} od vsi`
        : `na ${DIRECTION_ADJECTIVES[near.direction]} straně vsi`;
  }
}

function roadEndForms(end: ChronicleRoadEnd): RoadEndForms | null {
  switch (end.kind) {
    case 'dwelling':
      return end.craft ? WORKSHOP_INSTRUMENTAL[end.craft] : DWELLING_INSTRUMENTAL[end.type];
    case 'place':
      return PLACE_INSTRUMENTAL[end.place] ?? null;
    case 'junction': {
      // „mezi rozcestím u kovárny a polem“, „z křižovatky pod dvorcem do Lhoty“ (D66)
      const near = end.near ? landmarkPhrase(end.near) : null;
      const where = near === null ? '' : ` ${near}`;
      return end.shape === 'y'
        ? { word: `rozcestím${where}`, from: `z rozcestí${where}` }
        : { word: `křižovatkou${where}`, feminine: true, from: `z křižovatky${where}` };
    }
    case 'edge':
      return {
        word: `${DIRECTION_ADJECTIVES[end.direction]}m krajem mapy`,
        from: `od ${DIRECTION_ADJECTIVES[end.direction]}ho kraje mapy`,
      };
    case 'road':
      return { word: 'jinou cestou', feminine: true, from: 'od jiné cesty' };
  }
}

/**
 * Kudy cesta vede: „mezi dvorcem a kovárnou“, „mezi polem a dalším polem“, kraj mapy jako místo
 * („mezi dvorcem a severním krajem mapy“) – smyšlený soused už není (markets.md – Pravidla 1).
 * Neznámé místo null.
 */
export function roadBetween(ends: readonly [ChronicleRoadEnd, ChronicleRoadEnd]): string | null {
  const a = roadEndForms(ends[0]);
  const b = roadEndForms(ends[1]);
  if (!a || !b) return null;
  const again = a.word === b.word;
  return `mezi ${a.word} a ${again ? `${b.feminine ? 'další' : 'dalším'} ` : ''}${b.word}`;
}

/**
 * Zarostlá cesta (D67; Martin 15. 11. 2026: „Nepoužívaná cesta zarostla. – tohle také neříká nic
 * o tom, která to byla cesta.“): „Nepoužívaná cesta mezi kovárnou a potokem zarostla.“, zarostla-li
 * jen část (`part`) „Část nepoužívané cesty mezi … zarostla.“; starší zápis bez konců postaru.
 */
function roadOvergrownText(event: Extract<ChronicleEvent, { kind: 'road-overgrown' }>): string {
  const between = event.ends ? roadBetween(event.ends) : null;
  if (between === null) return 'Nepoužívaná cesta zarostla.';
  return event.part
    ? `Část nepoužívané cesty ${between} zarostla.`
    : `Nepoužívaná cesta ${between} zarostla.`;
}

/**
 * Vyšlapaná cesta (Martin 14. 11. 2026): „Po 12 letech chůze lidé vyšlapali cestu mezi dvorcem
 * a studnou.“ Pod půl roku chůze bez doby, starší zápisy bez údajů „Lidé vyšlapali pevnou cestu.“
 */
function roadFormedText(event: Extract<ChronicleEvent, { kind: 'road-formed' }>): string {
  const between = event.ends ? roadBetween(event.ends) : null;
  const years = event.years ?? 0;
  if (between === null && years < 1) return 'Lidé vyšlapali pevnou cestu.';
  const head =
    years >= 2
      ? `Po ${formatInteger(years)} letech chůze lidé`
      : years === 1
        ? 'Po roce chůze lidé'
        : 'Lidé';
  return `${head} vyšlapali cestu${between === null ? '' : ` ${between}`}.`;
}

/** Opuštěná stavba spadla (abandonment.md – kronika). */
const STRUCTURE_FELL_TEXTS: Record<AbandonedStructure, string> = {
  idol: 'Modla, ke které léta nikdo nechodil, padla.',
  shrine: 'Opuštěná svatyně se rozpadla – zbyl jen zarůstající příkop.',
  'cemetery-fence': 'Plot hřbitova, kam nikdo nechodí, se rozpadl.',
  pen: 'Opuštěná ohrada se rozpadla.',
  bridge: 'Zchátralý dřevěný most se zřítil.',
};

/** Vesničané opravili stavbu, ke které se zase chodí (abandonment.md – Oprava) – kronika. */
const STRUCTURE_REPAIRED_TEXTS: Record<AbandonedStructure, string> = {
  idol: 'Vesničané modlu znovu usadili a opravili.',
  shrine: 'Vesničané opravili svatyni – v ohništích zase hoří oheň.',
  'cemetery-fence': 'Vesničané opravili plot hřbitova.',
  pen: 'Vesničané opravili ohradu.',
  bridge: 'Vesničané opravili dřevěný most.',
};

/** Domácnosti odešly založit novou ves (migration.md) – kronika. */
function householdsLeftText(households: number, people: number, direction?: Direction8): string {
  const who =
    households === 1
      ? 'Jedna domácnost odešla'
      : households <= 4
        ? `${households} domácnosti odešly`
        : `${households} domácností odešlo`;
  const where = direction ? ` na ${DIRECTION_NAMES[direction].name}` : '';
  return `${who} založit novou ves${where} – ${formatInteger(people)} ${plural(people, 'člověk', 'lidé', 'lidí')}.`;
}

/**
 * Věta kroniky o výpravě (trade.md – Obchod, Výměna lidí): „Nosiči vyrazili … – nesou 100 kg obilí;
 * odchází s nimi 1 rodina.“ Bez zboží jen lidé, bez lidí jen zboží.
 */
function tradeTripText(
  lead: string,
  carry: string,
  goods: TradeGoods,
  withThem: string,
  people: TradePeople | undefined,
): string {
  const who = peopleText(people);
  const hasGoods = Object.values(goods).some((n) => (n ?? 0) > 0);
  if (who === '') return `${lead} – ${carry} ${goodsText(goods)}.`;
  if (!hasGoods) return `${lead} – ${withThem} ${who}.`;
  return `${lead} – ${carry} ${goodsText(goods)}; ${withThem} ${who}.`;
}

/** Je ve zboží aspoň něco? */
function hasAnyGoods(goods: TradeGoods): boolean {
  return Object.values(goods).some((n) => (n ?? 0) > 0);
}

/**
 * Věta kroniky o výpravě na trh, která vyrazila (markets.md – Pravidla 2 a 3): co veze, co shání
 * – prázdná část se vynechá – a kdy bude doma.
 */
function marketDepartedText(event: Extract<ChronicleEvent, { kind: 'market-departed' }>): string {
  // kdo výpravu poslal (plán 3, bod 14): vesničané, správce a kovář bez podrobností; partner za
  // hledajícím bez řádku (řekne to `married-away`) – `shownInChronicle`
  if (event.by === 'villagers') return `Vesničané jeli na trh ${toVillage(event.villageName)}.`;
  if (event.by === 'steward') return `Správce poslal výpravu ${toVillage(event.villageName)}.`;
  if (event.by === 'smith') return `Kovář šel kovat koně ${toVillage(event.villageName)}.`;
  const parts = [
    ...(hasAnyGoods(event.give) ? [`veze ${goodsText(event.give)}`] : []),
    ...(hasAnyGoods(event.wants) ? [`shání ${goodsText(event.wants)}`] : []),
  ];
  const what = parts.length > 0 ? ` – ${parts.join(', ')}` : '';
  return `Výprava vyrazila na trh ${event.villageName === '' ? 'do sousední vsi' : `do vsi ${event.villageName}`}${what}; doma bude ${formatGameDate(dateOfDayIndex(event.returnDay))}.`;
}

/** Zboží bez mincí (mince se v kronice píšou zvlášť – `exchangeParts`) a mince samotné. */
function splitCoins(goods: TradeGoods): { rest: TradeGoods; coins: number } {
  const { coins, ...rest } = goods;
  return { rest, coins: Math.round(coins ?? 0) };
}

/**
 * Části věty o směně: „prodala …“, „koupila …“ a mince zvlášť – „zaplatila 4 mince“ (`sold.coins`),
 * „dostala 16 mincí“ (`bought.coins`; markets.md – Rozhodnutí plánu 4, bod 9). Prázdné části se
 * vynechají.
 */
function exchangeParts(sold: TradeGoods, bought: TradeGoods): string[] {
  const out = splitCoins(sold);
  const inn = splitCoins(bought);
  return [
    ...(hasAnyGoods(out.rest) ? [`prodala ${goodsText(out.rest)}`] : []),
    ...(hasAnyGoods(inn.rest) ? [`koupila ${goodsText(inn.rest)}`] : []),
    ...(out.coins > 0 ? [`zaplatila ${coinsText(out.coins)}`] : []),
    ...(inn.coins > 0 ? [`dostala ${coinsText(inn.coins)}`] : []),
  ];
}

/**
 * Obchod skupiny ve vsi (groups.md – Obchod skupiny ve vsi; plán 2026-12-11-group-trade, Úloha 7):
 * u hostitele co si skupina vyměnila a mince vsi; u domovské vsi rodu (jen mince) platba či výnos.
 */
function groupTradeText(event: Extract<ChronicleEvent, { kind: 'group-trade' }>): string {
  const has = (goods: TradeGoods): boolean => Object.values(goods).some((n) => (n ?? 0) > 0);
  if (!has(event.sold) && !has(event.bought)) {
    return event.coins < 0
      ? `Rod platil za obchod skupiny ${coinsText(-event.coins)}.`
      : `Rod dostal za obchod skupiny ${coinsText(event.coins)}.`;
  }
  const parts = [
    ...(has(event.sold) ? [`prodala ${goodsText(event.sold)}`] : []),
    ...(has(event.bought) ? [`koupila ${goodsText(event.bought)}`] : []),
  ];
  const coins =
    event.coins > 0
      ? `; ves dostala ${coinsText(event.coins)}`
      : event.coins < 0
        ? `; ves zaplatila ${coinsText(-event.coins)}`
        : '';
  return `Skupina obchodovala – ${parts.join(', ')}${coins}.`;
}

/** Věta kroniky o tržním dni vsi; bez mincí „prodala … a koupila …“, s mincemi výčet po čárkách. */
function marketHeldText(event: Extract<ChronicleEvent, { kind: 'market-held' }>): string {
  if ((event.sold.coins ?? 0) <= 0 && (event.bought.coins ?? 0) <= 0) {
    return `Na trhu ves prodala ${goodsText(event.sold)} a koupila ${goodsText(event.bought)}.`;
  }
  const parts = exchangeParts(event.sold, event.bought);
  return `Na trhu ves ${parts.join(', ')}.`;
}

/** Věta o příjezdu cizích kupců – co prodávají a co kupují, jména zboží malými písmeny. */
function merchantsArrivedText(
  event: Extract<ChronicleEvent, { kind: 'merchants-arrived' }>,
): string {
  const sells = goodsNames(event.sells);
  const buys = goodsNames(event.buys);
  const parts = [...(sells ? [`prodávají ${sells}`] : []), ...(buys ? [`kupují ${buys}`] : [])];
  return parts.length > 0
    ? `Přijeli kupci z daleka – ${parts.join(', ')}.`
    : 'Přijeli kupci z daleka.';
}

/**
 * Věta kroniky o výpravě, která se vrátila z trhu (markets.md – Pravidla 3): co prodala a koupila,
 * nic nevyměnila, nebo přivezla vše zpět ze vsi, která už nestojí (Rozhodnutí plánu 2, bod 6).
 * Bez jména vsi (záznam výpravy chyběl) jen „z trhu“.
 */
function marketReturnedText(event: Extract<ChronicleEvent, { kind: 'market-returned' }>): string {
  const exchange = exchangeParts(event.sold, event.bought);
  // otočená na rozkaz (tlačítko Domů – trade.md, Návrat výpravy) – na trh nedošla
  if (event.turned) {
    // kovář a partner na žádost jiné vsi (Martin 7. 12. 2026: „Ano, mají“)
    const to = event.villageName ? ` do vsi ${event.villageName}` : '';
    if (event.by === 'smith') return `Kovář na cestě${to} se na rozkaz vrátil – koně neokoval.`;
    if (event.by === 'kin') return `Výprava na svatbu${to} se na rozkaz vrátila – svatba nebude.`;
    return event.villageName
      ? `Výprava na cestě do vsi ${event.villageName} se na rozkaz vrátila se vším, co nesla.`
      : 'Výprava se na rozkaz vrátila se vším, co nesla.';
  }
  // hostitel měl zavřeno (disasters.md – Mor, Zavřená ves) – výprava se vrátila od brány
  if (event.closed) {
    return event.villageName
      ? `Výprava se vrátila ze vsi ${event.villageName} se vším, co vezla – ves byla zavřená.`
      : 'Výprava se vrátila se vším, co vezla – ves byla zavřená.';
  }
  if (event.returned) {
    // výprava už na trhu obchodovala, než ves zanikla – vezla zpět jen to, co jí zbylo
    if (exchange.length > 0) {
      const from = event.villageName ? ` ze vsi ${event.villageName}` : '';
      return `Výprava se vrátila${from} – ${exchange.join(', ')}; ves už nestojí.`;
    }
    return event.villageName
      ? `Výprava se vrátila ze vsi ${event.villageName} se vším, co vezla – ves už nestojí.`
      : 'Výprava se vrátila se vším, co vezla – ves už nestojí.';
  }
  const from = event.villageName ? `z trhu ve vsi ${event.villageName}` : 'z trhu';
  return exchange.length > 0
    ? `Výprava se vrátila ${from} – ${exchange.join(', ')}.`
    : `Výprava se vrátila ${from} – nic nevyměnila.`;
}

/** Kam lidé odešli na čas (robota, služba…) – za slovesem. */
const AWAY_TEXTS: Record<AwayKind, string> = {
  labor: 'na robotu',
  service: 'do služby',
  campaign: 'na tažení',
  captive: 'do zajetí',
  protection: 'pod ochranu',
  refuge: 'do útočiště',
  messenger: 's poselstvím',
  journey: 'na cestu',
  craft: 'kovat koně do jiné vsi',
  quarantine: 'čekat za ves',
};

/** Odkud se lidé vrátili. */
const AWAY_BACK_TEXTS: Record<AwayKind, string> = {
  labor: 'z roboty',
  service: 'ze služby',
  campaign: 'z tažení',
  captive: 'ze zajetí',
  protection: 'z ochrany',
  refuge: 'z útočiště',
  messenger: 'z cesty s poselstvím',
  journey: 'z cesty',
  craft: 'z kování koní v jiné vsi',
  quarantine: 'z čekání za vsí',
};

/** „1 člověk“, „3 lidé“, „5 lidí“. */
function peopleCountText(people: number): string {
  return `${formatInteger(people)} ${plural(people, 'člověk', 'lidé', 'lidí')}`;
}

/** Co zásilka veze: „150 kg obilí, 3 krávy a 1 rodina“ (vassalage.md – Doprava a cílová ves). */
function shipmentText(goods: ShipmentManifest): string {
  const cattle = goods.cattle.cows + goods.cattle.youngOxen + goods.cattle.trainedOxen;
  const parts = [
    goods.grainKg > 0 ? `${formatInteger(goods.grainKg)} kg obilí` : '',
    goods.hayKg > 0 ? `${formatInteger(goods.hayKg)} kg sena` : '',
    goods.logs > 0
      ? `${formatInteger(goods.logs)} ${plural(goods.logs, 'kláda', 'klády', 'klád')}`
      : '',
    (goods.stoneM3 ?? 0) > 0 ? `${formatInteger(goods.stoneM3 ?? 0)} m³ kamene` : '',
    (goods.wineL ?? 0) > 0 ? `${formatInteger(goods.wineL ?? 0)} l vína` : '',
    (goods.coins ?? 0) > 0
      ? `${formatInteger(goods.coins ?? 0)} ${plural(goods.coins ?? 0, 'mince', 'mince', 'mincí')}`
      : '',
    (goods.goldG ?? 0) > 0 ? `${formatInteger(goods.goldG ?? 0)} g zlata` : '',
    (goods.ironBarsKg ?? 0) > 0 ? `${formatInteger(goods.ironBarsKg ?? 0)} kg hřiven` : '',
    cattle > 0 ? `${formatInteger(cattle)} ks dobytka` : '',
    goods.horses > 0
      ? `${formatInteger(goods.horses)} ${plural(goods.horses, 'kůň', 'koně', 'koní')}`
      : '',
    peopleText(goods.people),
  ].filter((p) => p !== '');
  if (parts.length <= 1) return parts[0] ?? 'nic';
  return `${parts.slice(0, -1).join(', ')} a ${parts[parts.length - 1]}`;
}

/** Věta kroniky o lidech od souseda: „Ze severu přišla rodina – 4 lidé.“ */
/** Obor mistra huti pro zápis kroniky (stone-masonry.md). */
const MASON_CRAFT_TEXT: Record<MasonCraft, string> = {
  builder: 'stavbyvedoucí',
  limeBurner: 'vápeník',
  stonemason: 'kameník',
  mason: 'zedník',
  plasterer: 'štukatér',
};

/** Mince a zlato vráceného kovu – „17 mincí“, „40 g zlata“, obojí „17 mincí a 40 g zlata“; nic = ''. */
function moneyText(
  coins: number | undefined,
  gold: number | undefined,
  grammaticalCase: 'nominative',
): string {
  const parts = [
    ...(coins ? [coinsText(coins, grammaticalCase)] : []),
    ...(gold ? [`${formatGrams(gold)} g zlata`] : []),
  ];
  return parts.length === 0 ? '' : ` a ${parts.join(' a ')}`;
}

function newcomerText(
  direction: Direction8,
  group: NewcomerGroup,
  people: number,
  returned: boolean,
  villageName?: string,
  coins?: number,
  female = false,
  gold?: number,
): string {
  const texts = (female && NEWCOMER_TEXTS[group].female) || NEWCOMER_TEXTS[group];
  // lidé ze skutečného souseda (plán 3, bod 14): „Do vsi přišla rodina z Lhoty.“; s měšcem výpravy
  // zaniklé vsi „… a 17 mincí.“ (preflight plánu 4, M14)
  if (villageName !== undefined) {
    const purse = moneyText(coins, gold, 'nominative');
    return `Do vsi ${returned ? texts.back : texts.chronicle} ${fromVillage(villageName)}${purse}.`;
  }
  const from = DIRECTION_NAMES[direction].from;
  const lead = `${from.charAt(0).toUpperCase()}${from.slice(1)} ${returned ? texts.back : texts.chronicle}`;
  if (group !== 'family') return `${lead}.`;
  return `${lead} – ${formatInteger(people)} ${plural(people, 'člověk', 'lidé', 'lidí')}.`;
}

/** Věta kroniky o svatbě ve vsi (kinship.md – Sňatky): kdo se k komu stěhoval, vdova. */
function marriageText(event: Extract<ChronicleEvent, { kind: 'marriage' }>): string {
  if (event.groomMoved) {
    return event.widow
      ? 'Svatba – k vdově se přiženil muž ze vsi.'
      : 'Svatba – ženich se přiženil k nevěstě.';
  }
  if (event.fromDwellingId === event.toDwellingId) {
    return event.widow ? 'Svatba – vdova se znovu vdala.' : 'Svatba ve vsi.';
  }
  return event.widow
    ? 'Svatba – vdova se přestěhovala k ženichovi.'
    : 'Svatba – nevěsta se přestěhovala k ženichovi.';
}

/**
 * Kdo šel pro kování k vozu (wagons.md – Kování vozů) – „tesař šel se 6 nosiči“, „syn tesaře jel
 * s vozem“ (malým písmenem, jak je ve větě).
 */
export function ironTripWho(son: boolean, porters: number, byCart: boolean): string {
  const who = son ? 'syn tesaře' : 'tesař';
  if (byCart) return `${who} jel s vozem`;
  if (porters <= 0) return `${who} šel`;
  return `${who} šel ${porters === 1 ? 's 1 nosičem' : `se ${porters} nosiči`}`;
}

/**
 * Nájezd věcně (war.md – Co hráč vidí: Kronika): „Nájezd Bořivoje ze vsi Lhota na ves Kněžice bez
 * opovědi: padli 3, raněni 2, odvedeno 5, vzato 400 kg obilí a 6 ovcí.“ Nulové části chybí.
 */
function raidText(event: Extract<ChronicleEvent, { kind: 'raid' }>): string {
  const from = event.from === undefined ? '' : ` ze vsi ${event.from}`;
  const target = event.target === undefined ? '' : ` na ves ${event.target}`;
  const head = `Nájezd ${genitiveOf(event.leader)}${from}${target}${event.declared ? '' : ' bez opovědi'}`;
  const parts: string[] = [];
  const n = (v: number): number => Math.round(v);
  if (n(event.fallen) > 0) {
    parts.push(`${plural(event.fallen, 'padl', 'padli', 'padlo')} ${formatInteger(event.fallen)}`);
  }
  if (n(event.wounded) > 0) {
    parts.push(
      `${plural(event.wounded, 'raněn', 'raněni', 'raněno')} ${formatInteger(event.wounded)}`,
    );
  }
  if (n(event.led) > 0) {
    parts.push(
      `${plural(event.led, 'odveden', 'odvedeni', 'odvedeno')} ${formatInteger(event.led)}`,
    );
  }
  const loot = lootItems(event.loot);
  if (loot.length > 0) parts.push(`vzato ${listText(loot)}`);
  return parts.length === 0 ? `${head}.` : `${head}: ${parts.join(', ')}.`;
}

/** 2. pád mužského jména rodu („vazalem Bořivoje“): jako 4. pád, jen -a → -y. */
function genitiveOf(name: string): string {
  return name.endsWith('a') ? `${name.slice(0, -1)}y` : accusativeOf(name);
}

/** 3. pád mužského jména rodu („válku Ctiborovi“): -a → -ovi, jinak +ovi (Honza → Honzovi). */
function dativeOf(name: string): string {
  return name.endsWith('a') ? `${name.slice(0, -1)}ovi` : `${name}ovi`;
}

/** 7. pád mužského jména rodu („s Bořivojem“): -a → -ou, -ek → -kem, jinak +em; samohláskové beze změny. */
function instrumentalOf(name: string): string {
  if (name.endsWith('a')) return `${name.slice(0, -1)}ou`;
  if (name.endsWith('ek')) return `${name.slice(0, -2)}kem`;
  if (/[eiyouáéíóúůý]$/i.test(name)) return name;
  return `${name}em`;
}

/** „1 muže“, „3 muže“, „5 mužů“ (4. pád). */
function menCount(n: number): string {
  return `${formatInteger(n)} ${n >= 1 && n <= 4 ? 'muže' : 'mužů'}`;
}

/**
 * Odpověď vazala na Svolání (groups.md – 12h, 12l): „Ctibor poslal na svolání 3 muže.“, do roku 1350
 * „2 jezdce s 5 muži“, vede-li je sám „vedl“, za nepřítomného „Správce za Ctibora poslal…“.
 */
function summonsSentText(event: Extract<ChronicleEvent, { kind: 'summons-sent' }>): string {
  const who = event.steward ? `Správce za ${accusativeOf(event.vassal)}` : event.vassal;
  const escort = event.escort ?? 0;
  if (event.men + escort === 0) return `${who} na svolání nikoho neposlal.`;
  const riders = (n: number): string =>
    `${formatInteger(n)} ${n >= 1 && n <= 4 ? 'jezdce' : 'jezdců'}`;
  const sent = !event.riders
    ? menCount(event.men)
    : event.men === 0
      ? menCount(escort)
      : escort === 0
        ? riders(event.men)
        : `${riders(event.men)} s ${formatInteger(escort)} ${escort === 1 ? 'mužem' : 'muži'}`;
  return `${who} ${event.lead && !event.steward ? 'vedl' : 'poslal'} na svolání ${sent}.`;
}

/** Rozsudek pána ve sporu dvou vazalů (vassalage.md – Mír a spory). */
const VERDICT_TEXTS: Record<'compensation' | 'return-people' | 'peace', string> = {
  compensation: 'náhrada zbožím',
  'return-people': 'vrácení lidí',
  peace: 'mír',
};

function judgmentText(event: Extract<ChronicleEvent, { kind: 'judgment' }>): string {
  if (event.verdict === 'dismiss') {
    return `${event.lord} zamítl žalobu ${genitiveOf(event.plaintiff)} na ${accusativeOf(event.defendant)}.`;
  }
  return `${event.lord} rozsoudil spor ${genitiveOf(event.plaintiff)} s ${instrumentalOf(event.defendant)}: ${VERDICT_TEXTS[event.verdict]}.`;
}

/** Výrobky řemeslníků ve 2. pádě za množstvím („120 kg keramiky“ – crafts.md, Nákup u sousedů). */
const PRODUCT_GENITIVES: Record<CraftProduct, string> = {
  toolsKg: 'nástrojů',
  potteryKg: 'keramiky',
  woodToolsKg: 'dřevěného nářadí',
};

/**
 * Množství v kg („394 kg obilí a 12 kg luštěnin“): části, které se zaokrouhlí aspoň na 1 kg (zbytek
 * pod půl kila se nepíše); když žádná, největší jako 1 kg. Bez kladných částí null.
 */
function kgList(parts: readonly { kg: number; genitive: string }[]): string | null {
  const positive = parts.filter((p) => p.kg > 0);
  if (positive.length === 0) return null;
  const shown = positive.filter((p) => Math.round(p.kg) >= 1);
  const items = shown.length > 0 ? shown : [positive.reduce((a, b) => (b.kg > a.kg ? b : a))];
  return listText(items.map((p) => `${formatInteger(Math.max(1, p.kg))} kg ${p.genitive}`));
}

/** První písmeno velké – věta začíná obyvateli vsi („Obyvatelé vsi Nová Ves směnili…“). */
function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Nákup u souseda jako směna (crafts.md – Nákup u sousedů; Martin 14. 11. 2026: „{Vlkovští}
 * směnili {co a kolik} za {co a kolik} s {Lhotskými}.“): „Vlkovští směnili 394 kg obilí za 120 kg
 * keramiky a 40 kg dřevěného nářadí s Lhotskými.“ Bez seedu vsi (jméno souseda neznámé)
 * „s obyvateli sousední vsi“.
 */
function craftsBoughtText(
  event: Extract<ChronicleEvent, { kind: 'crafts-bought' }>,
  villageName: string,
  seed: number | undefined,
): string {
  const pay =
    kgList([
      { kg: event.pay.grainKg ?? 0, genitive: 'obilí' },
      { kg: event.pay.legumesKg ?? 0, genitive: 'luštěnin' },
    ]) ?? 'obilí';
  const goods = kgList(
    CRAFT_PRODUCTS.map((p) => ({ kg: event.get[p] ?? 0, genitive: PRODUCT_GENITIVES[p] })),
  );
  // koupený vůz (crafts.md – Nákup u sousedů, Vozy) – „za dvoukolák a 9 kg nástrojů“
  const cart = event.cart ? CART_NAMES[event.cart].toLowerCase() : null;
  const get = cart && goods ? `${cart} a ${goods}` : (cart ?? goods ?? 'výrobky řemeslníků');
  const partner =
    seed === undefined
      ? 's obyvateli sousední vsi'
      : withVillagersOf(legacyNeighbourName(seed, event.direction));
  return `${capitalized(villagersOf(villageName))} směnili ${pay} za ${get} ${partner}.`;
}

/**
 * Kování koní (horses.md – Kování): vlastní kovář, nebo kovář ze sousední vsi jménem (Martin
 * 14. 11. 2026: „Kovář z Lhoty okul koně.“); zápis bez směru (starší) nebo bez seedu vsi „Kovář
 * z jiné vsi okul koně.“
 */
function horsesShodText(
  event: Extract<ChronicleEvent, { kind: 'horses-shod' }>,
  seed: number | undefined,
): string {
  if (event.own) return 'Kovář okul koně.';
  if (event.villageName !== undefined) return `Kovář ${fromVillage(event.villageName)} okul koně.`;
  if (event.direction === undefined || seed === undefined) return 'Kovář z jiné vsi okul koně.';
  return `Kovář ${fromVillage(legacyNeighbourName(seed, event.direction))} okul koně.`;
}

/**
 * Text události kroniky česky. `seed` – seed vsi pro jména sousedů (`legacyNeighbourName` – kovář
 * a směna se sousedem jménem vsi); bez něj se soused jménem nepíše. `cell` – políčko vsi ve světě
 * (kde bylo přepadení karavany od vsi); bez něj bez místa.
 */
export function chronicleText(
  event: ChronicleEvent,
  villageName: string,
  seed?: number,
  cell?: GridCell | null,
): string {
  switch (event.kind) {
    case 'village-founded':
      return `Osadníci založili ves ${villageName}.`;
    // jméno dítěte (population.md – Jména); starší zápisy a syn vojvody, který čeká na jméno, bez něj
    case 'birth':
      return (
        (event.name === undefined
          ? 'Narodilo se dítě.'
          : `Narodil${event.female ? 'a' : ''} se ${event.name}.`) +
        populationSentence(event.population)
      );
    case 'line-birth':
      return 'Vojvodovi se narodil syn.';
    case 'line-named':
      if (event.house) {
        const afterText = {
          grandfather: ' po dědovi',
          uncle: ' po strýci',
          'great-grandfather': ' po pradědovi',
          kinsman: ' po předkovi',
        };
        return `Syn dostal jméno ${event.name}${event.after ? afterText[event.after] : ''}.`;
      }
      return event.who === 'lord'
        ? `Vojvoda dostal jméno – ${event.name}.`
        : event.who === 'son'
          ? `Syn vojvody dostal jméno – ${event.name}.`
          : `Muž rodu dostal jméno – ${event.name}.`;
    case 'lord':
      return event.name === undefined
        ? 'Ves má nového vojvodu.'
        : `Vojvodou se stal ${event.name}.`;
    case 'lord-sent': {
      // prázdné jméno – cizí správce (mask-village-names.ts)
      const where = event.villageName === '' ? 'do jiné vsi' : `do vsi ${event.villageName}`;
      return event.name === undefined
        ? `Muž rodu odešel vládnout ${where}.`
        : `${event.name} odešel vládnout ${where}.`;
    }
    case 'shipment-sent':
      if (event.purpose === 'domain-food') {
        return `Jídlo pro ves${event.villageName === '' ? '' : ` ${event.villageName}`}: ${shipmentText(event.goods)}.`;
      }
      return `Zásilka vyrazila${event.villageName === '' ? '' : ` do vsi ${event.villageName}`} – ${shipmentText(event.goods)}.`;
    case 'shipment-received':
      if (event.purpose === 'domain-food' && !event.returned) {
        const cattle =
          event.goods.cattle.cows + event.goods.cattle.youngOxen + event.goods.cattle.trainedOxen;
        return `Jídlo${event.villageName === '' ? '' : ` ze vsi ${event.villageName}`}: ${shipmentText(event.goods)}${cattle > 0 ? ', dobytek poražen' : ''}.`;
      }
      // zásilka dávek otočená domů (tlačítko Domů – trade.md, Návrat výpravy)
      if (event.turned) {
        return `Zásilka na cestě${event.villageName === '' ? '' : ` do vsi ${event.villageName}`} se na rozkaz vrátila – ${shipmentText(event.goods)}.`;
      }
      return event.returned
        ? `Zásilka se vrátila${event.villageName === '' ? '' : ` ze vsi ${event.villageName}`} – ${shipmentText(event.goods)}.`
        : `Zásilka ${event.villageName === '' ? '' : `ze vsi ${event.villageName} `}dorazila – ${shipmentText(event.goods)}.`;
    case 'people-away':
      return `${peopleCountText(event.people)} ${plural(event.people, 'odešel', 'odešli', 'odešlo')} ${AWAY_TEXTS[event.away]} ${event.villageName === '' ? 'do sousední vsi' : `do vsi ${event.villageName}`} – doma ${plural(event.people, 'bude', 'budou', 'bude')} nejpozději ${formatGameDate(dateOfDayIndex(event.untilDay))}.`;
    case 'people-back':
      // uprchlíky vrátil správce (war.md – Varování, poslové a útěk do hradiště; návrh Clauda)
      if (event.steward) return 'Správce vrátil lidi domů.';
      if (event.away === 'campaign') {
        return campaignBackText(event.people, event.who, event.deserted === true);
      }
      return `${peopleCountText(event.people)} se ${plural(event.people, 'vrátil', 'vrátili', 'vrátilo')} domů ${AWAY_BACK_TEXTS[event.away]}.`;
    case 'guests-came':
      return `${event.villageName === '' ? 'Ze sousední vsi' : `Ze vsi ${event.villageName}`} ${plural(event.people, 'přišel', 'přišli', 'přišlo')} ${peopleCountText(event.people).toLowerCase()} ${AWAY_TEXTS[event.away]}.`;
    case 'refuge-left':
      return event.villageName === undefined || event.villageName === ''
        ? 'Lidé odešli do hradiště.'
        : `Lidé odešli do hradiště ${event.villageName}.`;
    case 'refuge-hidden':
      return 'Lidé se ukryli v lese.';
    case 'refuge-arrived':
      return event.villageName === ''
        ? 'Lidé došli do hradiště.'
        : `Lidé došli do hradiště ${event.villageName}.`;
    case 'refuge-caught':
      return `Vojsko dostihlo uprchlíky: ${[
        event.killed > 0 ? `padli ${formatInteger(event.killed)}` : '',
        event.led > 0 ? `odvedeno ${formatInteger(event.led)}` : '',
        (event.captured ?? 0) > 0 ? `zajato ${formatInteger(event.captured ?? 0)}` : '',
      ]
        .filter((part) => part !== '')
        .join(', ')}.`;
    case 'messenger-caught':
      if (event.fate === 'killed') {
        return event.name === undefined ? 'Posel padl.' : `Posel ${event.name} padl.`;
      }
      if (event.fate === 'captured') {
        return event.name === undefined
          ? 'Posla zajalo vojsko.'
          : `Posla ${event.name} zajalo vojsko.`;
      }
      return event.name === undefined
        ? 'Posla odvedlo vojsko.'
        : `Posla ${event.name} odvedlo vojsko.`;
    case 'line-arrived':
      return event.name === undefined
        ? 'Z jiné vsi rodu přišel muž s rodinou.'
        : `Z jiné vsi rodu přišel ${event.name} s rodinou.`;
    case 'negotiation':
      switch (event.step) {
        case 'offer':
          return `Návrh dohody – ${event.actor} a ${event.other}.`;
        case 'counter':
          return `Protinávrh dohody – ${event.actor} a ${event.other}.`;
        case 'rejected':
          return `Dohoda odmítnuta – ${event.actor} a ${event.other}.`;
        case 'withdrawn':
          return `Návrh dohody stažen – ${event.actor} a ${event.other}.`;
        case 'expired':
          return `Návrh dohody vypršel bez odpovědi – ${event.actor} a ${event.other}.`;
        case 'terms-accepted':
          return `Nové podmínky dohody přijaty – ${event.actor} a ${event.other}.`;
        case 'aid-gift':
          return `Dar přijat – ${event.actor} a ${event.other}.`;
        case 'aid-loan':
          return `Půjčka sjednána – ${event.actor} a ${event.other}.`;
        case 'trade-accepted':
          return `Obchod sjednán – ${event.actor} a ${event.other}.`;
      }
    case 'war':
      switch (event.step) {
        case 'declared':
          return `${event.actor} opověděl válku ${dativeOf(event.other)}.`;
        case 'ambush':
          return `${event.actor} přepadl ${accusativeOf(event.other)} bez opovědi.`;
        case 'quiet':
          return `Válka s ${instrumentalOf(event.other)} utichla.`;
        case 'peace':
          return `Mír s ${instrumentalOf(event.other)}.`;
      }
    case 'campaign':
      switch (event.step) {
        case 'set-out':
          return `Vojsko ${genitiveOf(event.leader)} vyrazilo.`;
        case 'returned':
          return `Vojsko ${genitiveOf(event.leader)} se vrátilo.`;
        case 'disbanded':
          return `Výprava ${genitiveOf(event.leader)} se rozpadla.`;
      }
    case 'raid':
      return raidText(event);
    case 'christianity-known':
      return 'Rod se dozvěděl o novém Bohu.';
    case 'discovery':
      return `Ves poznala ${DISCOVERY_NAMES[event.discovery]}.`;
    case 'tiding':
      return tidingText(event, cell);
    case 'lord-baptized':
      return `${lordLine(event)} se dal pokřtít.`;
    case 'converted':
      return event.count === 1 ? 'Pokřtil se 1 vesničan.' : `Pokřtilo se ${event.count} vesničanů.`;
    case 'wives-released':
      return `${lordLine(event)} propustil vedlejší manželky (${event.count}).`;
    case 'invite-accepted':
      return 'Pozvaný přijal pozvánku a stal se vazalem rodu.';
    case 'invitee-played':
      return event.name === undefined
        ? 'Pozvaný se rozehrál.'
        : `Pozvaný ${event.name} se rozehrál.`;
    case 'negotiation-accepted':
      return `${event.vassal} se stal vazalem ${genitiveOf(event.lord)}.`;
    case 'vassalage-renounced':
      return `Vazalství mezi ${event.lord} (pán) a ${event.vassal} (vazal) skončilo vypovězením.`;
    case 'breakaway':
      return `Vojvoda ${event.name} se odtrhl a založil vlastní rod.`;
    case 'pledge-broken':
      return `${event.attacker} porušil slib míru vůči rodu ${event.defender}.`;
    case 'levy':
      return levyLine(event);
    case 'disobeyed':
      return `${event.name} neposlechl pána.`;
    case 'tribute-short':
      return `${event.payer} poslal tribut rodu ${event.recipient} neúplný.`;
    case 'passage-announced':
      return `${event.name} ohlásil průchod.`;
    case 'passage-answered':
      return event.trust
        ? `${event.name} vzal ohlášení průchodu na vědomí.`
        : `${event.name} nevěří ohlášení průchodu.`;
    case 'no-show':
      return `${event.name} nepřišel do války.`;
    case 'summons-sent':
      return summonsSentText(event);
    case 'judgment':
      return judgmentText(event);
    case 'pledge-decided':
      if (event.verdict === 'none') {
        return `${event.lord} útok vazalů ${event.attacker} a ${event.defender} nechal být.`;
      }
      return `${event.lord} vypověděl věrnost rodu ${event.verdict === 'attacker' ? event.attacker : event.defender}.`;
    case 'protection':
      return event.step === 'sent'
        ? `${event.lord} poslal ${menCount(event.men ?? 0)} na ochranu.`
        : `${event.lord} odvolal muže z ochrany.`;
    case 'blocked':
      return `${event.blocker} zablokoval ${accusativeOf(event.blocked)}.`;
    case 'senior':
      return event.name === undefined
        ? 'Rod má nového seniora.'
        : `Seniorem rodu je ${event.name}.`;
    // `name` je jméno muže (Martin 15. 11. 2026 k „Další žena – Lutobor.“: „Jako že Lutobor
    // podstoupil tranzici?“) – věta musí říct, že si ženu vzal on
    case 'extra-wife':
      return extraWifeText(event);
    case 'main-wife':
      return mainWifeText(event);
    case 'son-left-manor':
      return event.name === undefined
        ? 'Syn vojvody odešel z dvorce.'
        : `Syn vojvody odešel z dvorce – ${event.name}.`;
    case 'wife-left-manor':
      return 'Vedlejší žena odešla z dvorce.';
    case 'master-left':
      return `Mistr huti (${MASON_CRAFT_TEXT[event.craft]})${event.name === undefined ? '' : ` ${event.name}`} odešel ze vsi${event.people > 1 ? ' i s rodinou' : ''}.`;
    case 'master-promoted':
      return `Nový mistr huti (${MASON_CRAFT_TEXT[event.craft]}): ${event.name ?? 'místní muž'}.`;
    case 'line-ended':
      return event.name === undefined
        ? 'Ve vsi už nežije žádný muž rodu.'
        : `Ve vsi už nežije žádný muž rodu – posledním vojvodou byl ${event.name}.`;
    case 'death':
      return deathLine(event);
    case 'hunt-injury':
      return `${event.name ?? 'Lovec'} byl zraněn na lovu ${PREY_GENITIVE[event.prey]} – 60 dní nepracuje.`;
    case 'village-extinct':
      return `Zemřel poslední obyvatel – ves ${villageName} vymřela.`;
    case 'household-founded':
      return 'V obydlí založila domácnost nová rodina.';
    case 'moved-in':
      return movedInText(event);
    case 'household-merged':
      return 'Zbytek domácnosti se přestěhoval k příbuzným nebo sousedům.';
    case 'marriage':
      return marriageText(event);
    // skutečný soused (plán 3, bod 14): „Nevěsta z Lhoty.“; starší zápisy beze jména vsi beze změny
    case 'bride-from-outside':
      return event.villageName === undefined
        ? 'Muž si přivedl nevěstu ze sousední vsi.'
        : `Nevěsta ${fromVillage(event.villageName)}.`;
    case 'groom-from-outside':
      if (event.villageName !== undefined) return `Ženich ${fromVillage(event.villageName)}.`;
      return event.widow
        ? 'K vdově se přiženil muž ze sousední vsi.'
        : 'K ženě se přiženil muž ze sousední vsi.';
    case 'married-away':
      return `${event.groom ? 'Syn se přiženil' : 'Dcera se vdala'} ${toVillage(event.villageName ?? '')}.`;
    case 'construction-finished':
      return finishedText(event);
    case 'cart-made':
      return `Tesař vyrobil ${CART_NAMES[event.cart].toLowerCase()}.`;
    // rýžovník vyrýžoval náplav (gold.md – Pravidla 1) – bez „0“, poslední náplav vlastní větou
    case 'placer-exhausted':
      return event.left > 0
        ? `Rýžovník vyrýžoval náplav. Zlato zbývá na ${formatInteger(event.left)} ${plural(event.left, 'náplavu', 'náplavech', 'náplavech')}.`
        : 'Rýžovník vyrýžoval poslední náplav.';
    case 'iron-trip':
      return `Ves nemá kováře – ${ironTripWho(event.son, event.porters ?? 0, event.byCart === true)} pro kování k vozu ${event.to === '' ? 'do sousední vsi' : `do vsi ${event.to}`}.`;
    case 'iron-brought':
      return `${event.son ? 'Syn tesaře přinesl' : 'Tesař přinesl'} kování k vozu.`;
    case 'cart-worn-out':
      return `${CART_NAMES[event.cart]} dosloužil – tesař vyrobí nový.`;
    // monoxyly od tesaře (boats.md)
    case 'boat-made':
      return 'Tesař vydlabal monoxyl.';
    case 'boat-worn-out':
      return 'Monoxyl dosloužil – tesař vydlabe nový.';
    case 'rebuild-decided':
      return `Obyvatelé se rozhodli přestavět dožilé obydlí na ${DWELLING_NAMES[event.type].accusative}.`;
    case 'construction-cancelled':
      return cancelledText(event.constructionKind, event.craft, event.penSpecies);
    case 'parts-abandoned':
      return abandonedPartsText(event.parts);
    case 'parts-returned':
      return returnedPartsText(event.parts);
    case 'fortification-demolished':
      return fortDemolishedText(event);
    case 'relocation-started':
      return `Domácnost si začala stavět novou ${DWELLING_NAMES[event.type].accusative} – přestěhuje se.`;
    case 'relocation-cancelled':
      return 'Stěhování domácnosti se zrušilo – zůstává ve starém domě.';
    case 'household-relocated':
      return 'Domácnost se přestěhovala do nového domu – starý zůstal prázdný.';
    case 'households-left':
      return householdsLeftText(event.households, event.people, event.direction);
    case 'son-left-village':
      // lord.md – Dělení vsi, Nová ves: „Bořivoj odešel založit ves Lhota“ (+ směr a počet lidí)
      return `${event.name ?? 'Syn vojvody'} odešel založit ves${event.village === undefined ? '' : ` ${event.village}`}${event.direction ? ` na ${DIRECTION_NAMES[event.direction].name}` : ''} – ${formatInteger(event.people)} ${plural(event.people, 'člověk', 'lidé', 'lidí')}.`;
    case 'son-returned':
      return `${event.name ?? 'Syn vojvody'} se vrátil – na sousedních mapách nebylo místo pro novou ves – ${formatInteger(event.people)} ${plural(event.people, 'člověk', 'lidé', 'lidí')}.`;
    case 'village-abandoned':
      return event.reason === 'line-ended'
        ? `Ves ${villageName} opuštěna – rod vymřel.`
        : `Odešli všichni – ves ${villageName} je opuštěná.`;
    case 'journey-started':
      return `Lidé vyrazili na ${DIRECTION_NAMES[event.direction].name} – na místo nové vsi dorazí ${formatGameDate(dateOfDayIndex(event.arrivalDay))}.`;
    case 'harvest':
      return `${HARVEST_NAMES[event.crop ?? 'any']}: ${formatInteger(event.kg)} kg ${HARVEST_GOODS[event.crop ?? 'any']}.${stockSentence(event.crop === 'legume' ? 'Luštěniny' : 'Obilí', event.stock)}`;
    case 'led-settled':
      return ledSettledText(event);
    case 'linen-short':
      return `Lnu je na oděv málo – vytrhali ${formatInteger(event.kg)} kg z ${formatInteger(event.neededKg)} kg, které lidé potřebují.`;
    case 'apple-harvest':
      return `Sklizeň ovoce: ${formatInteger(event.kg)} kg.${stockSentence('Jablka', event.stock)}`;
    case 'vintage':
      return `Vinobraní: ${formatInteger(event.wineL)} l vína.`;
    case 'garden-harvest':
      // starší zápisy z doby lnu na zahrádkách nesou i len
      return event.flaxKg !== undefined
        ? `Sklizeň zahrádek: ${formatInteger(event.flaxKg)} kg lnu a ${formatInteger(event.legumeKg)} kg luštěnin.`
        : `Sklizeň zahrádek: ${formatInteger(event.legumeKg)} kg luštěnin.${stockSentence('Luštěniny', event.stock)}`;
    case 'slaughter':
      return `Podzimní porážka: ${formatInteger(event.kg)} kg masa.`;
    case 'emergency-slaughter': {
      const animals = formatAnimals(event.animals);
      return `Jídlo do sklizně by nevystačilo – vesničané porazili ${animals !== '' ? animals : 'dobytek'} navíc: ${formatInteger(event.kg)} kg masa.`;
    }
    case 'meat-spoiled':
      return `Zbytek uzeného masa se zkazil: ${formatInteger(event.kg)} kg.`;
    case 'wool-short':
      return `Ovcí je na oděv málo – ${formatInteger(Math.floor(event.sheep))} z ${formatInteger(event.needed)}, lidem chybí vlna.`;
    case 'hay-slaughter': {
      const animals = formatAnimals(event.animals);
      return `Seno do jara nevystačí – vesničané porazili ${animals !== '' ? animals : 'dobytek'}: ${formatInteger(event.kg)} kg masa.`;
    }
    case 'herd-starved':
      return `Přes zimu chybělo seno – uhynulo ${formatInteger(
        Object.values(event.animals).reduce((sum, n) => sum + n, 0),
      )} kusů dobytka.`;
    case 'team-ready':
      // voli po kusech (oxen.md); kronika uložená dřív – spřežení
      if (event.oxen === undefined) return 'Spřežení volů je vycvičené – orá rádlem.';
      return event.oxen === 1
        ? 'Vůl je vycvičený – táhne dvoukolák, s druhým rádlo.'
        : `Voli jsou vycvičení (${event.oxen}) – táhnou rádla a vozy.`;
    case 'team-retired':
      if (event.oxen === undefined) return 'Spřežení dosloužilo – voli zestárli a šli na maso.';
      return event.oxen === 1
        ? 'Vůl dosloužil – zestárl a šel na maso.'
        : `Voli dosloužili (${event.oxen}) – zestárli a šli na maso.`;
    case 'ox-died':
      if (event.oxen === undefined) {
        return event.training
          ? 'Přes zimu chybělo seno – tele ve výcviku uhynulo.'
          : 'Přes zimu chybělo seno – vůl uhynul a spřežení se rozpadlo.';
      }
      if (event.training) {
        return event.oxen === 1
          ? 'Přes zimu chybělo seno – tele ve výcviku uhynulo.'
          : `Přes zimu chybělo seno – uhynula telata ve výcviku (${event.oxen}).`;
      }
      return event.oxen === 1
        ? 'Přes zimu chybělo seno – vůl uhynul.'
        : `Přes zimu chybělo seno – uhynuli voli (${event.oxen}).`;
    case 'horse-starved':
      return event.horses === 1
        ? 'Přes zimu chybělo seno – kůň uhynul.'
        : `Přes zimu chybělo seno – uhynuli koně (${event.horses}).`;
    case 'foal-born':
      return event.foals === 1
        ? 'V ohradě koní se narodilo hříbě.'
        : `V ohradě koní se narodila hříbata (${event.foals}).`;
    case 'horses-arrived':
      return 'Do ohrady koní přivedli hřebce a dvě klisny.';
    case 'horses-shod':
      return horsesShodText(event, seed);
    case 'bear-returned':
      return 'Medvěd se vrátil do lesů.';
    case 'predator-kill': {
      const heads = event.heads;
      if (event.by === 'bear') {
        return heads === 1
          ? 'Medvěd strhl prase v lese.'
          : `Medvěd strhl prasata v lese (${heads}).`;
      }
      const one = { sheep: 'ovci', goat: 'kozu', pig: 'prase', cow: 'krávu' }[event.species];
      const many = { sheep: 'ovce', goat: 'kozy', pig: 'prasata', cow: 'krávy' }[event.species];
      return heads === 1 ? `Vlci strhli ${one}.` : `Vlci strhli ${many} (${heads}).`;
    }
    case 'hunt': {
      const { boar, deer, wolves, bear } = event.kills;
      const catches = [
        boar > 0 ? (boar === 1 ? 'divoké prase' : `divoká prasata (${boar})`) : null,
        deer > 0 ? (deer === 1 ? 'kus jelení zvěře' : `jelení zvěř (${deer})`) : null,
        wolves > 0 ? (wolves === 1 ? 'vlka' : `vlky (${wolves})`) : null,
        bear > 0 ? 'medvěda' : null,
      ].filter((x): x is string => x !== null);
      const who = event.names[0] ?? 'Rod';
      const meat = event.meatKg > 0 ? ` – ${Math.round(event.meatKg)} kg masa do zásoby` : '';
      return `${who} s lovci ulovil ${catches.join(', ')}${meat}.`;
    }
    case 'wildlife-damage':
      return `Zvěř a vrány zničily letos ${event.kg} kg obilí na polích.`;
    case 'horse-trained':
      return 'Kůň je vycvičený pod jezdcem.';
    case 'horse-retired':
      if (event.reason === 'hay') {
        return event.horses === 1
          ? 'Seno do jara nevystačí – kůň šel na maso.'
          : `Seno do jara nevystačí – koně šli na maso (${event.horses}).`;
      }
      if (event.reason === 'age') {
        return event.horses === 1
          ? 'Kůň dosloužil – zestárl a šel na maso.'
          : `Koně dosloužili – zestárli a šli na maso (${event.horses}).`;
      }
      return event.horses === 1
        ? 'Kůň navíc šel na maso.'
        : `Koně navíc šli na maso (${event.horses}).`;
    case 'orchard-gone':
      return 'Starý sad dosloužil a zarostl loukou.';
    case 'orchard-renewal-started':
      return orchardRenewalText(villageName, event.squares);
    case 'land-taken':
      return landTakenText(event.land, event.areaM2, event.gone, event.by);
    case 'hunger-began':
      return 'Ve vsi začal hlad – zásoby nevystačí do sklizně.';
    case 'hunger-ended':
      return 'Hlad skončil.';
    case 'notice-began':
    case 'notice-ended':
      return noticeChronicleText(event.notice, event.kind === 'notice-ended');
    case 'lord-to-field':
      return event.reason === 'sowing'
        ? 'Vojvodova rodina jde na pole – ves nestihne osev.'
        : 'Vojvodova rodina jde na pole – ves šetří jídlem.';
    case 'lord-to-training':
      return 'Vojvodova rodina se vrací k výcviku.';
    case 'part-became-forest':
      return forestText(event.parts ?? 1, event.gone ?? false);
    case 'sacred-spared':
      return event.site === 'oak'
        ? 'Vesničané ušetřili posvátný dub.'
        : 'Vesničané ušetřili dubový háj.';
    case 'sacred-oak-died':
      return 'Posvátný dub stářím uschl – zůstala posvátná souš.';
    case 'sacred-snag-fell':
      return 'Posvátná souš padla.';
    case 'sacred-felled':
      return event.site === 'oak' ? 'Vykáceli posvátný dub.' : 'Vykáceli posvátný háj.';
    case 'cemetery-ploughed':
      return 'Zaorali starý hřbitov.';
    case 'road-formed':
      return roadFormedText(event);
    case 'road-overgrown':
      return roadOvergrownText(event);
    case 'trail-built':
      return `Zemská stezka na ${DIRECTION_NAMES[event.direction].name} je dostavěná.`;
    case 'trade-departed':
      return tradeTripText(
        `Nosiči vyrazili po stezce na ${DIRECTION_NAMES[event.direction].name}`,
        'nesou',
        event.give,
        'odchází s nimi',
        event.people,
      );
    case 'seed-bought': {
      const pay = [
        ...(event.pay.ironBarsKg ? [`${formatInteger(event.pay.ironBarsKg)} kg hřiven`] : []),
        ...(event.pay.cows
          ? [
              `${formatInteger(event.pay.cows)} ${plural(event.pay.cows, 'krávou', 'kravami', 'kravami')}`,
            ]
          : []),
      ].join(' a ');
      const change = event.changeKg
        ? ` Za přeplatek dostali ${formatInteger(event.changeKg)} kg obilí k jídlu.`
        : '';
      return `Vesničané koupili u sousedů ${formatInteger(event.seedKg)} kg obilí na osivo – zaplatili ${pay}.${change}`;
    }
    case 'seed-short':
      // bez důvodu – ves osivo nekupuje (markets.md – Pravidla 1); starší zápisy s důvodem
      return event.reason === 'supply'
        ? `Na setí chybí ${formatInteger(event.shortKg)} kg osiva a sousedé letos víc obilí nemají – díly bez osiva vesničané nezasejí.`
        : event.reason === 'pay'
          ? `Na setí chybí ${formatInteger(event.shortKg)} kg osiva a vesničané nemají čím ho u sousedů zaplatit – díly bez osiva nezasejí.`
          : `Na setí chybí ${formatInteger(event.shortKg)} kg osiva – díly bez osiva vesničané nezasejí.`;
    case 'crafts-bought':
      return craftsBoughtText(event, villageName, seed);
    case 'trade-returned':
      return tradeTripText(
        `Nosiči se vrátili ${DIRECTION_NAMES[event.direction].from}`,
        'přinesli',
        event.get,
        'přišli s nimi',
        event.people,
      );
    case 'market-arrived': {
      // trh ve vsi (markets.md – Pravidla 3); výprava jen na pivo bez zboží, kovář kovat koně
      if (event.smith) return `Na trh přišel kovář ${fromVillage(event.villageName)}.`;
      const from = event.villageName === '' ? 'ze sousední vsi' : `ze vsi ${event.villageName}`;
      return Object.values(event.goods).some((n) => (n ?? 0) > 0)
        ? `Na trh přišla výprava ${from} a přivezla ${goodsText(event.goods)}.`
        : `Na trh přišla výprava ${from}.`;
    }
    case 'merchants-arrived':
      // cizí kupci na stezce (markets.md – Rozhodnutí plánu 4, bod 5)
      return merchantsArrivedText(event);
    case 'toll-paid':
      // mýto dálkové karavany (markets.md – Mýto a cesty karavan) – první v roce
      return `Karavana kupců zaplatila mýto ${coinsText(event.coins)}.`;
    case 'group-trade':
      return groupTradeText(event);
    case 'caravan-turned':
      return `Karavana kupců se otočila a jela jinudy – mýto ${coinsText(event.coins, 'nominative')} jí bylo moc.`;
    case 'market-held':
      return marketHeldText(event);
    case 'market-departed':
      return marketDepartedText(event);
    case 'market-returned':
      return marketReturnedText(event);
    case 'trip-turned': {
      // kovář nebo partner, o kterého ves žádala, se na rozkaz otočil (trade.md – Návrat výpravy)
      const from = event.villageName === '' ? 'ze sousední vsi' : `ze vsi ${event.villageName}`;
      if (event.by === 'smith') return `Kovář ${from} se na cestě vrátil domů – koně neokuje.`;
      return event.groom
        ? `Ženich ${from} se na cestě vrátil domů – svatba nebude.`
        : `Nevěsta ${from} se na cestě vrátila domů – svatba nebude.`;
    }
    case 'order-ready':
      // hotová zakázka u řemeslníka jiné vsi (markets.md – Rozhodnutí plánu 3, bod 6)
      return `Zakázka ${inVillage(event.villageName)} je hotová.`;
    case 'newcomer':
      return newcomerText(
        event.direction,
        event.group,
        event.people,
        event.returned === true,
        event.villageName,
        event.coins,
        event.female === true,
        event.gold,
      );
    case 'stranded-coins':
      // měšec výpravy zaniklé vsi bez lidí (preflight plánu 4, M14)
      if (event.coins <= 0) {
        // jen zlato (plán 6, bod 9) – žádná „0 mincí“
        const gold = formatGrams(event.gold ?? 0);
        return event.villageName === ''
          ? `Ze sousední vsi se vrátilo ${gold} g zlata.`
          : `Ze zaniklé vsi ${event.villageName} se vrátilo ${gold} g zlata.`;
      }
      if (event.gold) {
        const purse = `${coinsText(event.coins, 'nominative')} a ${formatGrams(event.gold)} g zlata`;
        return `Do vsi ${plural(event.coins, 'přišla', 'přišly', 'přišlo')} ${purse} ${fromVillage(event.villageName)}.`;
      }
      return `Do vsi ${plural(event.coins, 'přišla', 'přišly', 'přišlo')} ${coinsText(event.coins, 'nominative')} ${fromVillage(event.villageName)}.`;
    case 'structure-fell':
      return STRUCTURE_FELL_TEXTS[event.structure];
    case 'structure-overgrown':
      return event.structure === 'threshing-floor'
        ? 'Humno, na kterém se dlouho nemlátilo, zarostlo trávou.'
        : 'Opuštěná obilná jáma se zasypala a zarovnala.';
    case 'structure-abandoned':
      return 'Stavba opuštěna.';
    case 'structure-restored':
      return 'Stavba vrácena.';
    case 'structure-repaired':
      return STRUCTURE_REPAIRED_TEXTS[event.structure];
    case 'structure-demolished':
      // Zapálit (demolition.md – Rozebrat a Zapálit): ohrada shořela, ostatní zničené bez materiálu
      if (event.how === 'burned') return 'Vesničané zapálili ohradu.';
      if (event.how === 'destroyed') return STRUCTURE_DESTROYED_TEXTS[event.structure];
      if (event.structure === 'bridge') return 'Most je stržený.';
      return event.logs > 0
        ? `Stavba rozebrána – ${formatInteger(event.logs)} ${plural(event.logs, 'kláda', 'klády', 'klád')} na hromadu.`
        : 'Stavba rozebrána.';
    case 'weather':
      return weatherText(event.summer, event.winter);
    case 'fire': {
      const text = fireText(
        event.burnedDwellingIds.length,
        event.collapsedDwellingIds?.length ?? event.burnedDwellingIds.length,
      );
      // požár založil nepřítel (groups.md – 31–35), nebo vlastní lidé (Zapálit – demolition.md)
      if (event.arson) return `Nepřítel zapálil dům. ${text}`;
      return event.own ? `Vesničané zapálili dům. ${text}` : text;
    }
    // útok na dům – vyplenění (groups.md – řádky 59 a 64)
    case 'house-plundered':
      return 'Nepřítel vyplenil dům.';
    // odvoz a snědení zásob z budovy (plán Dobývání budov)
    case 'building-taken': {
      const from = {
        church: 'kostela',
        manor: 'dvorce',
        workshop: 'dílny',
        dwelling: 'domu',
      }[event.what];
      return event.eaten ? `Nepřítel snědl jídlo z ${from}.` : `Nepřítel odvezl zásoby z ${from}.`;
    }
    // útok na kostel – vyplenění a zapálení střechy (groups.md – řádky 34 a 55–56)
    case 'church-plundered':
      return 'Nepřítel vyplenil kostel.';
    case 'church-burned':
      // Zapálit (demolition.md – Rozebrat a Zapálit) – vlastní lidé, ne nepřítel
      return event.own ? 'Vesničané zapálili kostel.' : 'Nepřítel zapálil kostel.';
    case 'structure-destroyed':
      return structureDestroyedText(event);
    case 'flood':
      return floodText(event);
    case 'bridge-lost':
      return bridgeLostText(event);
    case 'tornado':
      return tornadoText(event);
    case 'hail':
      return hailText(event.partIds.length, event.dwellingIds.length);
    case 'cemetery-full':
      if (event.othersFree) return 'Jeden z hřbitovů se zaplnil – pohřbívá se do dalšího.';
      // staví se jiný hřbitov nebo rozšíření – bude kam pohřbívat
      if (event.othersBuilding) return 'Hřbitov se zaplnil.';
      return 'Hřbitov se zaplnil – mrtvé není kam pohřbívat.';
    // nákazy a sarančata (disasters.md – Co hráč vidí; plán 2026-12-04-plagues.md – bod 16)
    case 'cattle-plague':
      return cattlePlagueText(event.cows, event.oxen);
    case 'plague':
      return plagueText(event.source, event.fromName);
    case 'plague-ended':
      return event.dead > 0
        ? `Mor ve vsi skončil – ${plural(event.dead, 'zemřel', 'zemřeli', 'zemřelo')} ${peopleCountText(event.dead).toLowerCase()}.`
        : 'Mor ve vsi skončil.';
    case 'locusts':
      return locustsText(event.partIds.length > 0, event.meadowShare, event.fruitShare);
    case 'locust-hatch':
      return locustHatchText(event.done, event.loss);
    case 'village-closed':
      return event.by === 'lord' ? 'Vojvoda zavřel ves.' : 'Správce zavřel ves.';
    case 'village-opened':
      return event.by === 'lord' ? 'Vojvoda otevřel ves.' : 'Správce otevřel ves.';
  }
}

/** „Dobytčí mor – uhynulo 24 krav a 6 volů.“ (disasters.md – Co hráč vidí; jen kusy, které uhynuly). */
function cattlePlagueText(cows: number, oxen: number): string {
  const parts = [
    cows > 0 ? `${formatInteger(cows)} ${plural(cows, 'kráva', 'krávy', 'krav')}` : '',
    oxen > 0 ? `${formatInteger(oxen)} ${plural(oxen, 'vůl', 'voli', 'volů')}` : '',
  ].filter((part) => part !== '');
  const dead = cows + oxen;
  return parts.length > 0
    ? `Dobytčí mor – ${plural(dead, 'uhynula', 'uhynuly', 'uhynulo')} ${parts.join(' a ')}.`
    : 'Dobytčí mor.';
}

/** Odkud mor přišel – za větou „Ve vsi vypukl mor“ (jméno vsi nebo trhu, je-li známé). */
function plagueText(source: PlagueSource, fromName: string | undefined): string {
  const from = fromName === undefined || fromName === '' ? null : fromName;
  const origin: Record<PlagueSource, string | null> = {
    caravan: 'přinesli ho kupci s karavanou',
    market:
      from === null
        ? 'přinesla ho výprava z trhu'
        : `přinesla ho výprava z trhu ${inVillage(from)}`,
    smith: from === null ? 'přinesl ho kovář od souseda' : `přinesl ho kovář ${fromVillage(from)}`,
    guests: from === null ? 'přinesli ho hosté' : `přinesli ho hosté ${fromVillage(from)}`,
    army: from === null ? 'přineslo ho vojsko' : `přineslo ho vojsko ${fromVillage(from)}`,
    // s jménem vsi – cizí výjezd s morem stál na mapě vsi (plán nákaz 2026-12-04, Dluhy)
    journey:
      from === null
        ? 'přinesli ho lidé z cesty'
        : `přinesla ho družina vojvody ${fromVillage(from)}`,
    settlers: 'přinesli ho osadníci',
    captives: 'přinesl ho propuštěný zajatec',
    forced: null,
  };
  const how = origin[source];
  return how === null ? 'Ve vsi vypukl mor.' : `Ve vsi vypukl mor – ${how}.`;
}

/** Co sarančata sežrala: nesklizené obilí, trávu luk a otavy, ovoce (disasters.md – Sarančata). */
function locustsText(
  grain: boolean,
  meadowShare: number | undefined,
  fruitShare: number | undefined,
): string {
  const eaten = [
    grain ? 'nesklizené obilí' : '',
    (meadowShare ?? 0) > 0 ? 'trávu na loukách' : '',
    (fruitShare ?? 0) > 0 ? 'ovoce' : '',
  ].filter((part) => part !== '');
  if (eaten.length === 0) return 'Sarančata přeletěla mapu.';
  const last = eaten.pop();
  return `Sarančata sežrala ${eaten.length > 0 ? `${eaten.join(', ')} a ` : ''}${last}.`;
}

/** Líhně sarančat: kolik ves vybila a jaká škoda zbyla (disasters.md – Líhně). */
function locustHatchText(done: number, loss: number): string {
  const killed = Math.round(Math.min(1, done) * 100);
  if (killed >= 100) return 'Ves vybila líhně sarančat.';
  const damage = Math.round(loss * 100);
  const damageText = damage > 0 ? ` – škoda na zeleném obilí a loukách ${damage} %` : '';
  return killed <= 0
    ? `Líhně sarančat nikdo nevybíjel${damageText}.`
    : `Ves vybila ${killed} % líhní sarančat${damageText}.`;
}

/** Názvy posvátných staveb (happiness.md). */
export const SACRED_BUILDING_NAMES: Record<SacredBuildingKind, string> = {
  idol: 'Modla',
  shrine: 'Svatyně',
};

/** Co se opravuje (abandonment.md – Oprava) – popisek stavby. */
const REPAIR_NAMES: Record<AbandonedStructure, string> = {
  idol: 'modla',
  shrine: 'svatyně',
  'cemetery-fence': 'plot hřbitova',
  pen: 'ohrada',
  bridge: 'most',
};

/** Průběh opravy stavby 0–1 (abandonment.md – Oprava); bez opravy null. */
export function repairProgress(
  constructions: readonly ConstructionSummary[],
  structure: AbandonedStructure,
  id: number,
): number | null {
  const c = constructions.find(
    (x) => x.kind === 'repair' && x.repair?.structure === structure && x.repair.id === id,
  );
  return c ? c.progress : null;
}

export function constructionLabel(c: ConstructionSummary): string {
  if (c.kind === 'field') return `Pole ${formatHa(c.areaM2 ?? 0)}`;
  if (c.craft && c.kind === 'dwelling') return CRAFT_NAMES[c.craft];
  if (c.kind === 'idol' || c.kind === 'shrine') return SACRED_BUILDING_NAMES[c.kind];
  if (c.kind === 'cemetery') return `Hřbitov (${formatCells(c.squares ?? 0)})`;
  if (c.kind === 'orchard') return `Sad ${formatHa(c.areaM2 ?? 0)}`;
  if (c.kind === 'pen') return 'Ohrada';
  if (c.kind === 'ard') return 'Rádlo';
  if (c.kind === 'road' && c.wagon) return 'Vozová cesta';
  if (c.kind === 'road') return 'Úprava cesty';
  if (c.kind === 'road-apples') return 'Jabloně u cesty';
  if (c.kind === 'threshing-floor') return 'Humno';
  if (c.kind === 'pier') return 'Molo';
  if (c.kind === 'bridge') return 'Most';
  if (c.kind === 'stone-manor') return 'Přestavba na kamenný dvorec';
  if (c.kind === 'fortification') return 'Opevnění';
  if (c.kind === 'demolition') return 'Bourání';
  if (c.kind === 'repair') return `Oprava – ${REPAIR_NAMES[c.repair?.structure ?? 'idol']}`;
  const type = c.dwellingType ?? 'zemnice';
  if (c.kind === 'rebuild') return `Přestavba na ${DWELLING_NAMES[type].accusative}`;
  return DWELLING_NAMES[type].nominative;
}

/** Kronika sklizní podle plodiny (fields.md – Ozim a jař); bez plodiny ves seje jen jař. */
export const HARVEST_NAMES: Record<Crop | 'any', string> = {
  winter: 'Sklizeň ozimu',
  spring: 'Sklizeň jaře',
  legume: 'Sklizeň luštěnin',
  flax: 'Trhání lnu',
  any: 'Sklizeň',
};

/** Co se sklidilo (2. pád) podle plodiny. */
export const HARVEST_GOODS: Record<Crop | 'any', string> = {
  winter: 'obilí',
  spring: 'obilí',
  legume: 'luštěnin',
  flax: 'lnu',
  any: 'obilí',
};

/**
 * Odvedení z tažení (markets.md – Rozhodnutí plánu 5, bod 1 a 11): otroci a svobodní křesťané ve
 * 4. pádě, obecný mužský rod i u žen; nulová část se vynechá.
 */
function ledSettledText(event: Extract<ChronicleEvent, { kind: 'led-settled' }>): string {
  const parts: string[] = [];
  if (event.slaves > 0) {
    parts.push(
      `${formatInteger(event.slaves)} ${plural(event.slaves, 'otroka', 'otroky', 'otroků')}`,
    );
  }
  if (event.free > 0) {
    parts.push(
      `${formatInteger(event.free)} ${plural(event.free, 'křesťana', 'křesťany', 'křesťanů')}`,
    );
  }
  return `Z tažení přivedli ${parts.join(' a ')}.`;
}

/**
 * Věta kroniky o ročních Odvodech: „Ctibor odvedl pánu Bořivoji 100 z 150 kg obilí.“ Řádek zaplacený
 * napřed mincemi (vassalage.md – Napřed mince): „150 z 150 kg obilí (2 mince a 60 kg obilí)“; řádek
 * mincí ukáže jen mince, které nešly za zboží.
 */
function levyLine(event: Extract<ChronicleEvent, { kind: 'levy' }>): string {
  const forGoods = event.parts.reduce((sum, p) => sum + (p.coins ?? 0), 0);
  const parts = event.parts
    .map((p) => (p.good === 'coins' ? { ...p, sent: p.sent - forGoods } : p))
    .filter((p) => p.agreed > 0 || p.sent > 0 || (p.coins ?? 0) > 0)
    .map((p) => {
      const unit = LEVY_UNITS[p.good] ?? p.good;
      const coins = p.coins ?? 0;
      if (coins <= 0) return `${p.sent} z ${p.agreed} ${unit}`;
      const paid = formatLevyAmount(p.sent + (p.byCoins ?? 0));
      const goods = p.sent > 0 ? ` a ${formatLevyAmount(p.sent)} ${unit}` : '';
      return `${paid} z ${p.agreed} ${unit} (${coins} ${plural(coins, 'mince', 'mince', 'mincí')}${goods})`;
    });
  const what = parts.length === 0 ? 'nic' : parts.join(', ');
  const years = event.years > 1 ? ` (za ${event.years} roky)` : '';
  return `${event.vassal} odvedl pánu ${event.lord}${years}: ${what}.`;
}

/** Množství řádku Odvodů bez šumu plovoucí čárky (obilí po desetinách kg). */
function formatLevyAmount(amount: number): number {
  return Math.round(amount * 10) / 10;
}

/** Zápis „Nepřítel zničil stavbu“ (plán 2026-12-10-wooden-fire – Rozhodnutí plánu 10). */
export function structureDestroyedText(
  event: Extract<ChronicleEvent, { kind: 'structure-destroyed' }>,
): string {
  switch (event.structure) {
    case 'fence':
      return 'Nepřítel prolomil polský plot.';
    case 'palisade':
      return 'Nepřítel prolomil palisádu.';
    case 'walkway':
    case 'crib':
    case 'chamber':
      return 'Nepřítel prolomil hradbu.';
    case 'gate':
      return event.burned ? 'Nepřítel vypálil bránu.' : 'Nepřítel prolomil bránu.';
    case 'pen':
      return 'Nepřítel zapálil ohradu.';
    case 'idol':
      return 'Nepřítel podťal modlu.';
    case 'shrine':
      return 'Nepřítel podťal svatyni.';
  }
}

/** Nastěhování domácnosti (village-conquest.md): v téže vsi, do jiné vsi rodu, z jiné vsi rodu. */
function movedInText(event: Extract<ChronicleEvent, { kind: 'moved-in' }>): string {
  const { name, toVillage, fromVillage } = event;
  // stěhování mezi vsemi i bez jména vsi (`otherVillage`) – ne „do jiného domu“
  const left = toVillage !== undefined || event.otherVillage === 'left';
  const came = fromVillage !== undefined || event.otherVillage === 'came';
  const to = toVillage === undefined ? 'jiné vsi' : `vsi ${toVillage}`;
  const from = fromVillage === undefined ? 'jiné vsi' : `vsi ${fromVillage}`;
  if (name === undefined) {
    if (left) return `Domácnost odešla do ${to}.`;
    if (came) return `Z${fromVillage === undefined ? '' : 'e'} ${from} přišla domácnost.`;
    return 'Domácnost se přestěhovala do jiného domu.';
  }
  // „s rodinou“ jen tehdy, šla-li s ním rodina
  const family = event.people > 1 ? ' s rodinou' : '';
  const f = event.female === true;
  if (left) return `${name} ${f ? 'odešla' : 'odešel'}${family} do ${to}.`;
  const cameVerb = f ? 'přišla' : 'přišel';
  if (came) return `Z${fromVillage === undefined ? '' : 'e'} ${from} ${cameVerb} ${name}${family}.`;
  return `${name} se${family} ${f ? 'přestěhovala' : 'přestěhoval'} do jiného domu.`;
}
