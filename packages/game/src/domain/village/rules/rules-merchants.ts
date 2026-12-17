// Cizí kupci na dálkových stezkách – průjezdy, zboží, seznam a pobyt (část rozdělených pravidel,
// rozcestník je rules.ts).

import { CARTS } from './rules-crafts';
import { HORSES } from './rules-livestock';
import { TRADE } from './rules-trade';

/**
 * markets.md – Rozhodnutí plánu 4, bod 5 (čísla návrh Clauda; na doporučení Clauda, že karavana jede
 * po stezce několikrát do roka a v každé vsi u stezky se zastaví na den, kde je víc obchodníků déle,
 * Martin 22. 11. 2026: „Ano. Postupně to povede ke vzniku trhových vsí a měst na kupeckých stezkách“).
 * - Měšec kupce je bez dna (Martin 27. 11. 2026: „Kupcům neomezuj měšec.“ – markets.md, Měšec kupců
 *   bez dna, body 1 a 2): kupec mince nedrží a za průjezd koupí ze seznamu, co je na trhu – za drahé
 *   zboží méně (bod 6, Martin 27. 11. 2026: „Tam musí přece fungovat zákon nabídky a poptávky“): nejvýš
 *   seznam × výchozí cena ÷ cena trhu bez koupeného (`merchantDemand`), zlato celý seznam. Klát dá
 *   ročně ≈ 6 kg medu a 0,4 kg vosku (`HIVES`), kožešin je v malé vsi ≈ 20 ročně.
 * - Seznam je trochu větší než přebytek jedné vsi, kupci ho tedy zdražují; při výchozích cenách mají
 *   med, vosk a kožešiny hodnotu 20 mincí (med ≈ 6,7, vosk 8, kožešiny ≈ 5,3) – právě cenu meče.
 * - Otroci (markets.md – Rozhodnutí plánu 5, bod 7; návrh Clauda): 10 za průjezd po 4 mincích –
 *   kupec je zaplatí mincemi, nebo je vezme zápočtem za zbroj.
 * - Zlato (gold.md – Pravidla 2 a 5; Rozhodnutí plánu 6, bod 8 – návrh Clauda; rešerše
 *   2026-11-26-gold.md – herní číslo, pramen není): 1 000 g za průjezd; na seznamu první jako
 *   v Martinově výčtu (22. 11. 2026: „Cizí kupci nakupují zlato, šperky …, med, vosk, kožešiny
 *   a otroky“). Mince stojí vždy 2,4 g zlata (`GOLD.coinGrams`, po celých mincích) a zlato není
 *   v zápočtu, ceně dne ani v hladině – trh bez zlata
 *   je jako po plánu 5.
 */
export const MERCHANTS = {
  /** Průjezdů spojení stezky za rok – jednou za roční období. */
  passesPerYear: 4,
  /** Odstup oken průjezdů ve dnech (4 × 91 = 364 – vejdou se do roku). */
  passSpacingDays: 91,
  /** Průjezd začíná v losovaný den z tolika prvních dnů svého okna. */
  passWindowDays: 60,
  /**
   * Dní cesty na políčko spojení – plán zastávek vsi (`merchantVisits`) a hodnota map generátoru
   * krajiny (`landscape/premium/value.ts` – objížďka karavan). Dálková karavana jede od 5. 12. 2026
   * tempem výprav (`TRAVEL`, travel.md – Pravidla 1); hodnota map zůstává na dni na mapu, aby se
   * krajina nezměnila (travel.md – Otevřené).
   */
  daysPerCell: 1,
  /**
   * Co kupec prodává: zbroj, luky a svazky šípů (kusy; archery.md – Pravidla 6.23, Martin 10. 12. 2026:
   * „je jedno jestli je přivezou z ciziny nebo nakoupí u někoho, kdo lukaře má“) a víno (wine.md – Obchod; Rozhodnutí plánu vína, bod 8; Martin
   * 3. 12. 2026: „Obojí“ – kupci víno vezou i shánějí). Víno 180 l – celá mince při výchozí ceně
   * (90 kg obilí ÷ 0,5 kg za litr): ves ho na přijímání kupuje aspoň za celou minci (Martin
   * 4. 12. 2026: „První. Ale zároveň cena musí být daná tržně“ – `communionPurchaseL`), s menším
   * nákladem by od kupce nekoupila nic (návrh Clauda).
   */
  goods: { swords: 2, mailShirts: 1, helmets: 2, bows: 4, arrowBundles: 8, wine: 180 },
  /**
   * Co kupec za průjezd shání (zlato g, med, víno (300 l) a vosk kg, kožešiny a otroci kusy) za výchozí ceny – za
   * dražší méně (`merchantDemand`; markets.md – Měšec kupců bez dna, body 2 a 6); otroci markets.md –
   * Rozhodnutí plánu 5, bod 7, zlato gold.md – Rozhodnutí plánu 6, bod 8; kožešin 300
   * (Martin 17. 12. 2026; markets.md – Ves neprodá pod cenou práce, bod 6).
   */
  wants: { gold: 1_000, honey: 100, wine: 300, wax: 24, furs: 300, slaves: 10 },
  /** Od kolika výprav na trhu kupci zůstanou další den. */
  busyVisitors: 3,
  /** Nejvýš dní na jednom trhu – pravidlo hry (návrh Clauda – Oznámit, bod 5), ne technická mez. */
  maxStayDays: 3,
} as const;

/** Lidé karavany (návrh Clauda, nejisté – dřív `PREMIUM_VALUE.caravan`). */
const CARAVAN_PEOPLE = 8;
/**
 * Vozy karavany – čtyřkoláky (plán kupecké ekonomiky 2026-12-06 – Rozhodnutí plánu 4, návrh
 * Clauda): 8 tažných zvířat jsou 4 spřežení.
 */
const CARAVAN_CARTS = 4;

/**
 * Dálkové karavany kupců (markets.md – Mýto a cesty karavan, Dálkové karavany; Martin 4. 12. 2026
 * na „≈ 100 karavan ročně vjede náhodným průsmykem a vyjede jiným“: „Ano“) – kolik karavan ročně
 * vjede do světa hraniční branou (`caravanDepartures`).
 */
export const CARAVANS = {
  people: CARAVAN_PEOPLE,
  /** Tažná zvířata vozů (Martin 4. 12. 2026: „Vozy“; markets.md – Karavana jí). */
  animals: 8,
  carts: CARAVAN_CARTS,
  /**
   * Síla kupce či honáka v boji, když skupinu karavanu přepadne (groups.md – bod 24, Rozhodnutí
   * plánu – Doplnění při Úloze B14; návrh Clauda): vesničan se zbraní – `WAR.strength.villager`
   * 0,4 × plná výzbroj `WAR.strength.smithMax` 1,5. Všech `people` se brání v šiku u karavany.
   */
  guardStrength: 0.6,
  /**
   * Nosnost karavany v kg (markets.md – Kupecká karavana, bod 2; plán kupecké ekonomiky 2026-12-06 –
   * Rozhodnutí plánu 4): vozy (`CARTS.loadKg` čtyřkoláku 800 kg) a lidé po `TRADE.porterKg` 25 kg
   * = 3 400 kg. Z ní měšec karavany (`caravanPurse` – cena plného nákladu zbožím seznamu; Martin
   * 6. 12. 2026: „Ano takhle to zní dobře“).
   */
  loadKg: CARAVAN_CARTS * CARTS.loadKg['four-wheel'] + CARAVAN_PEOPLE * TRADE.porterKg,
  /**
   * Kolik kg přidá nosnosti každý otrok karavany (markets.md – Kupecká karavana, bod 2; Martin
   * 6. 12. 2026: „Pokud má karavana otroky, unese víc věcí - 25 kg na každého otroka. Jenže také
   * každého otroka musí živit“): jako nosič (`TRADE.porterKg`). Otroci karavany i jedí – jedlíci jsou
   * lidé karavany a otroci (`caravanEaters`, `caravanFoodNeedKg`; plán kupecké ekonomiky 2026-12-06 –
   * Rozhodnutí plánu 11).
   */
  slaveCarryKg: TRADE.porterKg,
  /**
   * Seno zvířete karavany na den, kdy karavana ve vsi stojí (markets.md – Rozhodnutí plánu mostů,
   * bod 6, Seno je zboží trhu – Martin 5. 12. 2026; dávka návrh Clauda): jako kůň doma
   * (`HORSES.hayKg.horse` – horses.md, Krmení, 6 kg); na cestě se zvířata pasou.
   */
  hayKgPerAnimalDay: HORSES.hayKg.horse,
  /**
   * Jídlo na cestu (markets.md – Karavana jí, Jídlo na cestu): kupci ho shánějí na cestu do
   * `foodStops`. další vsi na trase, kde mohou zastavit (Martin 6. 12. 2026: „O něco více - další
   * ves nemusí mít obilá nazbyt a kupci tam tak nezastaví a budou pokračovat dál“ – druhá další ves
   * návrh Clauda), nejvýš na `foodDaysMax` dní (Martin 6. 12. 2026: „Ok. Dejme strop.“ – 30 dní).
   */
  foodStops: 2,
  foodDaysMax: 30,
  /**
   * Jídlo vsi, které ves prodá kupcům karavany navíc k nabídce trhu, když vyžije i z obilí (Martin
   * 7. 12. 2026 – Otázka 1 plánu kupecké ekonomiky 2026-12-06: „To si musí vyhodnotit vesnice - vyžije
   * i z obilí a kupci mohou za maso nabídnout zajímavou cenu“): v tomto pořadí, nejvýš tolik, kolik
   * energie nahradí obilí nad pojistkou (`hostTripFoodOffer` – návrh Clauda), za cenu dne – vlastní
   * potřebou zůstává celá zásoba (`hostPriceTotals`), takže s prodejem zdražuje.
   */
  hostTripFoods: ['meat', 'cheese', 'legumes'] as readonly ('meat' | 'cheese' | 'legumes')[],
  perYear: 100,
  /**
   * Dní, které karavana stojí ve vsi, kde udělá tržní den (markets.md – Dálkové karavany, Den ve vsi;
   * travel.md – Pravidla 3; Martin 5. 12. 2026: „ve vsi se den zdržet“).
   */
  stopDays: 1,
  /**
   * Dní, po které ves drží vyúčtování kupce karavany (`VillageState.caravanLedger` – plán kupecké
   * ekonomiky 2026-12-06, Rozhodnutí plánu 12): karavana si ho přečte ze souhrnu vsi. Technická mez
   * paměti vsi, ne pravidlo hry – karavana je ve světě kratší dobu.
   */
  ledgerDays: 365,
  /**
   * Skladné zboží, které kupec karavany kupuje i na přeprodej ve světě (markets.md – Rozhodnutí plánu
   * kupecké ekonomiky, bod 16; Martin 7. 12. 2026 k otázce 3: „Ať ho klidně nakoupí. Zrovna železo je
   * skaldné“): zboží mimo `MERCHANTS.wants`, které se nekazí, nejí, nežije a na trhu bývá na kg dražší než obilí
   * (návrh Clauda) – keramika, nástroje, dřevěné nářadí,
   * hřivny a kůže. Jídlo a seno ne (kazí se, kupec je kupuje jen na cestu), klády, uhlí a kámen ne (na
   * kg levnější než obilí), dobytek, koně, vozy a lidé ne (kupec je ve vsi nenabízí), zbroj ne (dovoz).
   */
  resaleGoods: ['pottery', 'tools', 'woodTools', 'ironBars', 'hides'] as readonly (
    'pottery' | 'tools' | 'woodTools' | 'ironBars' | 'hides'
  )[],
} as const;
