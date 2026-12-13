// Názvy pro dvorec vojvody, zemské stezky a obchod (docs/design/trade.md) – směry, zboží a jeho
// ikony. Čistý modul, smí i do prohlížeče.
import type {
  CraftRaw,
  Direction8,
  NewcomerGroup,
  TradeGood,
  TradeGoods,
  TradePeople,
} from '@bohemia/game';
import { formatGrams, formatInteger } from './village-format';

/** Směry – zkratka, název, šipka a „odkud“ (sever nahoře, +z). */
export const DIRECTION_NAMES: Record<
  Direction8,
  { short: string; name: string; arrow: string; from: string }
> = {
  N: { short: 'S', name: 'sever', arrow: '↑', from: 'ze severu' },
  NE: { short: 'SV', name: 'severovýchod', arrow: '↗', from: 'ze severovýchodu' },
  E: { short: 'V', name: 'východ', arrow: '→', from: 'z východu' },
  SE: { short: 'JV', name: 'jihovýchod', arrow: '↘', from: 'z jihovýchodu' },
  S: { short: 'J', name: 'jih', arrow: '↓', from: 'z jihu' },
  SW: { short: 'JZ', name: 'jihozápad', arrow: '↙', from: 'z jihozápadu' },
  W: { short: 'Z', name: 'západ', arrow: '←', from: 'ze západu' },
  NW: { short: 'SZ', name: 'severozápad', arrow: '↖', from: 'ze severozápadu' },
};

/**
 * Suroviny dílen, které nejsou zboží trhu (`CraftRaw` – plán Dobývání budov, Úloha 11): název,
 * jednotka a ikona v `public/icons/resources/` (odvoz vybavení budov).
 */
export const RAW_NAMES: Record<keyof CraftRaw, { name: string; unit: TradeUnit; icon: string }> = {
  clayKg: { name: 'Hlína', unit: 'kg', icon: 'clay' },
  oreKg: { name: 'Ruda', unit: 'kg', icon: 'ore' },
  bloomKg: { name: 'Železná lupa', unit: 'kg', icon: 'bloom' },
  arrowheads: { name: 'Hroty', unit: 'ks', icon: 'hrot' },
  timber: { name: 'Klády', unit: 'ks', icon: 'wood' },
};

/** Jednotka zboží v obchodu – kilogramy, kusy, krychlové metry (kámen), nebo litry (víno). */
export type TradeUnit = 'kg' | 'ks' | 'm³' | 'g' | 'l';

/**
 * Zboží – název, jednotka (kg, kusy nebo m³) a ikona v `public/icons/resources/`; 2. pád množného
 * čísla pro věty kroniky („kg obilí“).
 */
export const TRADE_GOOD_NAMES: Record<
  TradeGood,
  { name: string; genitive: string; accusative?: string; unit: TradeUnit; icon: string }
> = {
  grain: { name: 'Obilí', genitive: 'obilí', unit: 'kg', icon: 'food' },
  meat: { name: 'Maso', genitive: 'masa', unit: 'kg', icon: 'meat' },
  cheese: { name: 'Sýr', genitive: 'sýra', unit: 'kg', icon: 'cheese' },
  legumes: { name: 'Luštěniny', genitive: 'luštěnin', unit: 'kg', icon: 'legumes' },
  // seno v kg (markets.md – Rozhodnutí plánu mostů, bod 6, Seno je zboží trhu)
  hay: { name: 'Seno', genitive: 'sena', unit: 'kg', icon: 'hay' },
  // dobytek ve třech druzích (trade.md – Dobytek ve třech druzích)
  cows: { name: 'Krávy', genitive: 'krav', unit: 'ks', icon: 'cow' },
  youngOxen: {
    name: 'Mladí voli – do výcviku (2 roky)',
    genitive: 'mladých volů',
    unit: 'ks',
    icon: 'young-ox',
  },
  trainedOxen: {
    name: 'Vycvičení voli – táhnou hned',
    genitive: 'vycvičených volů',
    unit: 'ks',
    icon: 'ox',
  },
  // koně ve třech druzích (horses.md – Nákup a prodej); řádky v panelu a ikony přidá úloha 13
  foals: { name: 'Hříbata', genitive: 'hříbat', unit: 'ks', icon: 'foal' },
  mares: { name: 'Klisny', genitive: 'klisen', unit: 'ks', icon: 'mare' },
  ridingHorses: {
    name: 'Jezdečtí koně',
    genitive: 'jezdeckých koní',
    unit: 'ks',
    icon: 'horse',
  },
  logs: { name: 'Klády', genitive: 'klád', unit: 'ks', icon: 'wood' },
  pottery: { name: 'Keramika', genitive: 'keramiky', unit: 'kg', icon: 'pottery' },
  // výrobky dílen na trhu (markets.md – Rozhodnutí plánu 3, bod 4) – ikony jako v panelu dílny
  tools: { name: 'Nástroje', genitive: 'nástrojů', unit: 'kg', icon: 'tools' },
  woodTools: {
    name: 'Dřevěné nářadí',
    genitive: 'dřevěného nářadí',
    unit: 'kg',
    icon: 'wood-tools',
  },
  // vozy na trhu po kusech (markets.md – Rozhodnutí plánu 3, bod 4) – ikona vozu jako ve dvorci
  twoWheelCarts: { name: 'Dvoukoláky', genitive: 'dvoukoláků', unit: 'ks', icon: 'cart' },
  fourWheelCarts: { name: 'Čtyřkoláky', genitive: 'čtyřkoláků', unit: 'ks', icon: 'cart' },
  ironBars: { name: 'Hřivny', genitive: 'hřiven', unit: 'kg', icon: 'iron-bars' },
  charcoal: { name: 'Uhlí', genitive: 'uhlí', unit: 'kg', icon: 'charcoal' },
  // kámen v celých m³ (trade.md – Kámen)
  stone: { name: 'Kámen', genitive: 'kamene', unit: 'm³', icon: 'stone' },
  // kůže skotu a kožešiny v kusech, med a vosk v kg (hides-honey.md – Obchod)
  honey: { name: 'Med', genitive: 'medu', unit: 'kg', icon: 'honey' },
  // víno v litrech (litr = kg – wine.md – Obchod)
  wine: { name: 'Víno', genitive: 'vína', unit: 'l', icon: 'wine' },
  hides: { name: 'Kůže', genitive: 'kůží', unit: 'ks', icon: 'hide' },
  furs: { name: 'Kožešiny', genitive: 'kožešin', unit: 'ks', icon: 'fur' },
  wax: { name: 'Vosk', genitive: 'vosku', unit: 'kg', icon: 'wax' },
  swords: { name: 'Meče', genitive: 'mečů', unit: 'ks', icon: 'sword' },
  mailShirts: {
    name: 'Kroužkové košile',
    genitive: 'kroužkových košil',
    unit: 'ks',
    icon: 'mail-shirt',
  },
  helmets: { name: 'Helmy', genitive: 'helem', unit: 'ks', icon: 'helmet' },
  // luky a svazky 24 šípů (archery.md – Pravidla 6.23)
  bows: { name: 'Luky', genitive: 'luků', unit: 'ks', icon: 'luk-vec' },
  arrowBundles: { name: 'Svazky šípů', genitive: 'svazků šípů', unit: 'ks', icon: 'sipy' },
  coins: { name: 'Mince', genitive: 'mincí', unit: 'ks', icon: 'coin' },
  gold: { name: 'Zlato', genitive: 'zlata', unit: 'g', icon: 'gold' },
  // otroci po jednom (markets.md – Rozhodnutí plánu 5, bod 6)
  slaves: { name: 'Otroci', genitive: 'otroků', accusative: 'otroky', unit: 'ks', icon: 'slave' },
  // lidé na trhu po skupinách (markets.md – Rozhodnutí plánu 3, bod 10) – ikony jako výměna lidí
  families: {
    name: 'Rodiny – muž, žena a jejich děti',
    genitive: 'rodin',
    unit: 'ks',
    icon: 'family',
  },
  men: { name: 'Svobodní muži 16–44 let', genitive: 'svobodných mužů', unit: 'ks', icon: 'man' },
  women: { name: 'Svobodné ženy 16–44 let', genitive: 'svobodných žen', unit: 'ks', icon: 'woman' },
};

/**
 * Lidé ve výměně se sousedem (trade.md – Výměna lidí): rodina, svobodný muž a svobodná žena –
 * muži a ženy zvlášť (Martin 19. 10. 2026).
 */
export type PeopleKind = 'family' | 'man' | 'woman';

/** Klíč počtu v `TradePeople` k druhu lidí. */
export const PEOPLE_KEYS: Record<PeopleKind, keyof TradePeople> = {
  family: 'families',
  man: 'men',
  woman: 'women',
};

/** Lidé – název a ikona v `public/icons/resources/`. */
export const PEOPLE_NAMES: Record<PeopleKind, { name: string; icon: string }> = {
  family: { name: 'Rodina – muž, žena a jejich děti', icon: 'family' },
  man: { name: 'Svobodný muž 16–44 let', icon: 'man' },
  woman: { name: 'Svobodná žena 16–44 let', icon: 'woman' },
};

/** Česky skloňované počty – 1, 2–4, 5 a víc. */
function plural(n: number, one: string, few: string, many: string): string {
  return n === 1 ? one : n >= 2 && n <= 4 ? few : many;
}

/**
 * Kolik soused ještě vezme nebo má, ve 4. pádě s jednotkou (popisek řádku obchodu): „1 500 kg“,
 * „4 kusy“, „3 m³“, „1 rodinu“, „2 muže“, „1 ženu“.
 */
export function tradeAmountText(n: number, unit: TradeUnit | PeopleKind): string {
  const count = formatInteger(n);
  switch (unit) {
    case 'kg':
    case 'm³':
    case 'l':
      return `${count} ${unit}`;
    case 'g':
      return `${formatGrams(n)} g`;
    case 'ks':
      return `${count} ${plural(n, 'kus', 'kusy', 'kusů')}`;
    case 'family':
      return `${count} ${plural(n, 'rodinu', 'rodiny', 'rodin')}`;
    case 'man':
      return `${count} ${plural(n, 'muže', 'muže', 'mužů')}`;
    case 'woman':
      return `${count} ${plural(n, 'ženu', 'ženy', 'žen')}`;
  }
}

/**
 * Lidé ve výměně („1 rodina, 2 muži a 1 žena“); nikdo – prázdný text. Kronika uložená před muži
 * a ženami zvlášť má `adults` („2 dospělí“).
 */
export function peopleText(
  people: (Partial<TradePeople> & { adults?: number }) | undefined,
): string {
  if (!people) return '';
  const part = (n: number | undefined, one: string, few: string, many: string): string =>
    n !== undefined && n > 0 ? `${formatInteger(n)} ${plural(n, one, few, many)}` : '';
  const parts = [
    part(people.families, 'rodina', 'rodiny', 'rodin'),
    part(people.men, 'muž', 'muži', 'mužů'),
    part(people.women, 'žena', 'ženy', 'žen'),
    part(people.adults, 'dospělý', 'dospělí', 'dospělých'),
  ].filter((p) => p !== '');
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} a ${parts[parts.length - 1]}`;
}

/**
 * Krátký řádek a věta kroniky, kdo přišel od souseda (trade.md – Výměna lidí); `back` – vrátili se
 * lidé, které ves prodala, protože ves kupce zanikla (markets.md – Rozhodnutí plánu 3, bod 13).
 */
export const NEWCOMER_TEXTS: Record<
  NewcomerGroup,
  {
    notice: string;
    chronicle: string;
    back: string;
    backNotice: string;
    /** Ženské znění (jen otrokyně) – kronika i upozornění ho berou u `female`. */
    female?: { notice: string; chronicle: string; back: string; backNotice: string };
  }
> = {
  family: {
    notice: 'Přišla rodina',
    chronicle: 'přišla rodina',
    back: 'se vrátila prodaná rodina',
    backNotice: 'Vrátila se prodaná rodina',
  },
  man: {
    notice: 'Přišel muž',
    chronicle: 'přišel svobodný muž',
    back: 'se vrátil prodaný muž',
    backNotice: 'Vrátil se prodaný muž',
  },
  woman: {
    notice: 'Přišla žena',
    chronicle: 'přišla svobodná žena',
    back: 'se vrátila prodaná žena',
    backNotice: 'Vrátila se prodaná žena',
  },
  // otrok z trhu (markets.md – Rozhodnutí plánu 5, bod 6)
  slave: {
    notice: 'Přišel otrok',
    chronicle: 'přišel otrok',
    back: 'se vrátil prodaný otrok',
    backNotice: 'Vrátil se prodaný otrok',
    female: {
      notice: 'Přišla otrokyně',
      chronicle: 'přišla otrokyně',
      back: 'se vrátila prodaná otrokyně',
      backNotice: 'Vrátila se prodaná otrokyně',
    },
  },
};

/**
 * Mince s počtem („1 mince“, „4 mince“, „20 mincí“; 4. pád „1 minci“, „4 mince“, „16 mincí“) –
 * mince nejsou „ks mincí“ (markets.md – Rozhodnutí plánu 4, bod 9). `accusative` je výchozí
 * (po slovesech „zaplatila“, „dostala“, „veze“).
 */
export function coinsText(
  n: number,
  grammaticalCase: 'nominative' | 'accusative' = 'accusative',
): string {
  const count = formatInteger(n);
  return grammaticalCase === 'accusative'
    ? `${count} ${plural(n, 'minci', 'mince', 'mincí')}`
    : `${count} ${plural(n, 'mince', 'mince', 'mincí')}`;
}

/**
 * Jména zboží s kladným množstvím ve výčtu malými písmeny, bez počtů („med, vosk a kožešiny“) – co
 * cizí kupci kupují a prodávají (markets.md – Rozhodnutí plánu 4, bod 5); u zboží bez `accusative` je 1. a 4. pád
 * stejný (otroci jsou „otroky“).
 */
export function goodsNames(goods: TradeGoods): string {
  const names = (Object.entries(goods) as [TradeGood, number][])
    .filter(([, amount]) => amount > 0)
    .map(([good]) => {
      const names = TRADE_GOOD_NAMES[good];
      return names.accusative ?? names.name.toLowerCase();
    });
  return names.length <= 1
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} a ${names[names.length - 1]}`;
}

/**
 * Zboží po kusech ve 4. pádě podle počtu (1 / 2–4 / 5 a víc): „1 dvoukolák“, „2 dvoukoláky“,
 * „5 dvoukoláků“ – bez „ks“ (Martin 11. 12. 2026). Mince a zboží mimo seznam mají dál „ks“.
 */
const COUNTED_FORMS: Partial<Record<TradeGood, readonly [string, string, string]>> = {
  cows: ['krávu', 'krávy', 'krav'],
  youngOxen: ['mladého vola', 'mladé voly', 'mladých volů'],
  trainedOxen: ['vycvičeného vola', 'vycvičené voly', 'vycvičených volů'],
  foals: ['hříbě', 'hříbata', 'hříbat'],
  mares: ['klisnu', 'klisny', 'klisen'],
  ridingHorses: ['jezdeckého koně', 'jezdecké koně', 'jezdeckých koní'],
  logs: ['kládu', 'klády', 'klád'],
  twoWheelCarts: ['dvoukolák', 'dvoukoláky', 'dvoukoláků'],
  fourWheelCarts: ['čtyřkolák', 'čtyřkoláky', 'čtyřkoláků'],
  hides: ['kůži', 'kůže', 'kůží'],
  furs: ['kožešinu', 'kožešiny', 'kožešin'],
  swords: ['meč', 'meče', 'mečů'],
  mailShirts: ['kroužkovou košili', 'kroužkové košile', 'kroužkových košil'],
  helmets: ['helmu', 'helmy', 'helem'],
  bows: ['luk', 'luky', 'luků'],
  arrowBundles: ['svazek šípů', 'svazky šípů', 'svazků šípů'],
  slaves: ['otroka', 'otroky', 'otroků'],
  families: ['rodinu', 'rodiny', 'rodin'],
  men: ['svobodného muže', 'svobodné muže', 'svobodných mužů'],
  women: ['svobodnou ženu', 'svobodné ženy', 'svobodných žen'],
};

/**
 * Množství zboží s jednotkou v celých číslech („120 kg obilí“, „2 ks krav“) – pro kroniku; co se
 * zaokrouhlí na nulu (zbytek gramů), se nepíše.
 */
export function goodsText(goods: TradeGoods): string {
  const items = (Object.entries(goods) as [TradeGood, number][])
    .filter(([, amount]) => Math.round(amount) > 0)
    .map(([good, amount]) => {
      if (good === 'coins') return coinsText(Math.round(amount));
      const counted = COUNTED_FORMS[good];
      if (counted) {
        const n = Math.round(amount);
        return `${formatInteger(n)} ${plural(n, counted[0], counted[1], counted[2])}`;
      }
      const { unit, genitive } = TRADE_GOOD_NAMES[good];
      return `${formatInteger(amount)} ${unit} ${genitive}`;
    });
  return items.length > 0 ? items.join(', ') : 'nic';
}
