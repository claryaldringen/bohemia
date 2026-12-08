import { AGE, FOOD_NEED_KG_PER_YEAR, LABOR_PER_DAY } from '../rules';
import type { Guest, Person, PersonAway, VillageState } from '../types';

const DAYS_PER_YEAR = 365.25; // věk se počítá v celých letech po 365,25 dne
const FOOD_DAYS_PER_YEAR = 365; // roční potřeba jídla se dělí 365 dny

/** Věk v celých letech v daný herní den. */
export function ageYears(bornDay: number, day: number): number {
  return Math.floor((day - bornDay) / DAYS_PER_YEAR);
}

/** Věková skupina: dítě 0–13, dospělý 14–44, starší 45+. */
export function ageGroup(person: Person, day: number): 'child' | 'adult' | 'elder' {
  return ageGroupOf(person.bornDay, day);
}

/** Věková skupina podle dne narození (host – `Guest.bornDay`). */
export function ageGroupOf(bornDay: number, day: number): 'child' | 'adult' | 'elder' {
  const age = ageYears(bornDay, day);
  if (age < AGE.adult) return 'child';
  if (age < AGE.elder) return 'adult';
  return 'elder';
}

/**
 * Pracovní síla vsi (pole a stavby) za den (population.md – Práce): dospělý 1; starší 0 – kryjí jen
 * denní minimum své domácnosti (`adultDailyMin` v labor.ts); dítě 0 – výrostci 7–13 let pasou
 * (herding.ts); zraněný na lovu 0; kdo je pryč na čas (`awayFromWork` – robota…), doma nepracuje.
 */
export function laborPerDay(person: Person, day: number): number {
  if (isInjured(person, day) || awayFromWork(person, day)) return 0;
  return ageGroup(person, day) === 'adult' ? LABOR_PER_DAY.adult : 0;
}

/**
 * Chybí člověk dnes v práci vsi? Kdo je pryč na čas (`isAway`) – kromě útočníka lovu výpravy
 * (`away.huntId`; hunting.md – Pravidla 2, Martin 22. 11. 2026: „práce těch lidí se odečte pouze
 * za 1 den“): toho práce vsi počítá jako doma po celý lov a jeden den zaplatí jako honec
 * (`reserveBeaters`). Pryč je dál – scéna, výprava, jídlo a výcvik se řídí `isAway`.
 */
export function awayFromWork(person: Pick<Person, 'away'>, day: number): boolean {
  const away = person.away;
  return isAway(person, day) && !(away?.kind === 'journey' && away.huntId !== undefined);
}

/**
 * Je člověk dnes zraněný na lovu (wildlife.md – Nebezpečí pro lidi), raněný ve válce (war.md
 * – Ztráty), nebo nemocný morem (disasters.md – Mor)? Nepracuje, necvičí, neloví ani nebojuje, ale
 * jí (`foodNeedPerDay`).
 */
export function isInjured(
  person: Pick<Person, 'injuredUntilDay' | 'woundedUntil' | 'plagueUntil'>,
  day: number,
): boolean {
  return (
    (person.injuredUntilDay ?? 0) > day ||
    (person.woundedUntil ?? 0) > day ||
    (person.plagueUntil ?? 0) > day
  );
}

/**
 * Je člověk dnes pryč na čas (plán 2026-11-03 – rozhodnutí 11: robota, služba, tažení, zajetí,
 * ochrana)? Do dne `untilDay` (bez něj, dokud nepřítomnost neukončí jiná mechanika).
 */
export function isAway(person: Pick<Person, 'away'>, day: number): boolean {
  const away = person.away;
  return away !== undefined && (away.untilDay === undefined || day < away.untilDay);
}

/**
 * Je člověk dnes pryč na výpravě (`away: journey` – expeditions.md, Odchod ze vsi)? Z vsi neodejde –
 * události výpravy chodí do jeho vsi, v jiné by záznam nikdo neukončil.
 */
export function onExpedition(person: Pick<Person, 'away'>, day: number): boolean {
  return isJourneyAway(person.away) && isAway(person, day);
}

/**
 * Je nepřítomnost výpravou (`journey`)? I tažení převedené na výpravu se stejným id (`campaign` –
 * `refId` je id výpravy; plán 2026-12-06-groups – Úloha B10, `campaignToJourney`): ves nese u jeho
 * lidí dál `away: campaign`, výprava je řídí jako své.
 */
export function isJourneyAway(away: Pick<PersonAway, 'kind'> | undefined): boolean {
  return away?.kind === 'journey' || away?.kind === 'campaign';
}

/**
 * Je člověk ukrytý v lese na mapě vsi (war.md – Varování, poslové a útěk do hradiště): uprchlík
 * (`away` druhu `refuge`) bez hradiště. Je pryč – nepracuje –, ale jí doma (`refugeFoodDay`).
 */
export function hidesInForest(person: Pick<Person, 'away'>): boolean {
  return person.away?.kind === 'refuge' && person.away.hostVillageId === undefined;
}

/**
 * Potřeba jídla na den v kg podle věkové skupiny; kdo je pryč na čas, jí jinde (0) – kromě
 * uprchlíků ukrytých v lese (`hidesInForest`), mužů na výjezdu (lord-control.md – Výjezd neveze
 * zásoby), kováře u koní jiné vsi (`craft` – jako nosiči výpravy na trh, návrh Clauda; markets.md –
 * Rozhodnutí plánu 3, bod 9), lidí za zavřenou vsí (`quarantine` – plán nákaz 2026-12-04,
 * Rozhodnutí plánu 11) a lidí na robotě, ve službě a na ochraně ve dnech cesty (`onTheRoad`), ti
 * jedí ze zásob vsi. Člověk výpravy, který si vzal jídlo na cestu (`away.fed` – groups.md, body
 * 21–23), jí na cestě – doma 0.
 */
export function foodNeedPerDay(person: Person, day: number): number {
  const away = person.away;
  const kind = away?.kind;
  if (
    isAway(person, day) &&
    !hidesInForest(person) &&
    !onTheRoad(person, day) &&
    (kind !== 'journey' || away?.fed === true) &&
    kind !== 'craft' &&
    kind !== 'quarantine'
  ) {
    return 0;
  }
  return FOOD_NEED_KG_PER_YEAR[ageGroup(person, day)] / FOOD_DAYS_PER_YEAR;
}

/**
 * Potřeba jídla na den v kg podle dne narození (věková skupina); bez dne narození dospělý – host
 * (`guestFoodNeed`) a člověk výpravy na cestě (`JourneyMember.bornDay`; groups.md – body 21–23).
 */
export function foodNeedOf(bornDay: number | undefined, day: number): number {
  const group = bornDay === undefined ? 'adult' : ageGroupOf(bornDay, day);
  return FOOD_NEED_KG_PER_YEAR[group] / FOOD_DAYS_PER_YEAR;
}

/**
 * Je člověk pryč na robotě, ve službě nebo na ochraně dnes na cestě – před příchodem k hostiteli
 * (`away.atHostFrom`) nebo po odchodu od něj (`away.atHostUntil`)? Jídlo na cestu nese z domova
 * (plán 2026-12-05-travel-tempo – Otázka 3; Martin 6. 12. 2026: „Ano“). Nepřítomnost bez
 * `atHostFrom` (uložená dřív) cestu nerozlišuje – jako dřív.
 */
function onTheRoad(person: Pick<Person, 'away'>, day: number): boolean {
  const away = person.away;
  if (away?.atHostFrom === undefined) return false;
  return day < away.atHostFrom || (away.atHostUntil !== undefined && day >= away.atHostUntil);
}

/** Potřeba jídla hosta na den v kg (jí ze zásob hostitele): podle věku, bez `bornDay` dospělý. */
export function guestFoodNeed(guest: Pick<Guest, 'bornDay'>, day: number): number {
  return foodNeedOf(guest.bornDay, day);
}

/**
 * Potřeba jídla hostů na den v kg – dospělí jako dospělí vsi (jedí ze zásob hostitele); host se
 * dnem narození (uprchlík – `Guest.bornDay`) podle věku. Hosté bez něj se počítají jako dřív
 * (počet × dospělý), ať výsledek zůstane bit po bitu.
 */
export function guestFoodNeedPerDay(state: Pick<VillageState, 'guests'>, day: number): number {
  let adults = 0;
  let aged = 0;
  for (const g of state.guests ?? []) {
    if (g.untilDay <= day) continue;
    if (g.bornDay === undefined) adults++;
    else aged += guestFoodNeed(g, day);
  }
  return (adults * FOOD_NEED_KG_PER_YEAR.adult) / FOOD_DAYS_PER_YEAR + aged;
}

/**
 * Práce hostů na den (čd) – dospělý 1 (`LABOR_PER_DAY.adult`); host se dnem narození jen jako
 * dospělý 14–44 let (dítě a starší uprchlík ne – jako `laborPerDay`). Zajatec jednotky výpravy
 * v domě (`Prisoner.journeyId`) ve scéně na práci nechodí, ale jeho výkon se připočte k výkonu vsi
 * (groups.md, řádek 42 – Martin 8. 12. 2026); starší zajatci z tažení dožijí po staru a nepracují
 * (groups.md – Zajetí, les a dobytek – rozhodnutí plánu 11).
 */
export function guestLaborToday(
  state: Pick<VillageState, 'guests' | 'prisoners'>,
  day: number,
): number {
  const working = new Set(
    (state.prisoners ?? [])
      .filter((p) => p.journeyId !== undefined)
      .map((p) => `${p.ref.villageId}:${p.ref.personId}`),
  );
  let n = 0;
  for (const g of state.guests ?? []) {
    if (g.untilDay <= day) continue;
    if (g.kind === 'captive' && !working.has(`${g.ref.villageId}:${g.ref.personId}`)) continue;
    if (g.bornDay === undefined || ageGroupOf(g.bornDay, day) === 'adult') n++;
  }
  return n * LABOR_PER_DAY.adult;
}

/**
 * Dospělý 14–44 let – pracuje plně, počítá se do čtyř dospělých pro nové obydlí a drží
 * domácnost pohromadě (population.md).
 */
export function isAdult(person: Person, day: number): boolean {
  return ageGroup(person, day) === 'adult';
}

/** Může mít děti: 16–44 let (population.md – Růst populace; porody od 16, ne od dospělosti). */
export function isFertile(person: Person, day: number): boolean {
  const age = ageYears(person.bornDay, day);
  return age >= AGE.fertile && age < AGE.elder;
}

/** Žena, která může rodit: 16–44 let (kinship.md – Pohlaví). */
export function canBear(person: Person, day: number): boolean {
  return person.sex === 'female' && isFertile(person, day);
}

/** Muž, který může zplodit dítě: od 16 let bez horní meze (kinship.md – Pohlaví). */
export function canFather(person: Person, day: number): boolean {
  return person.sex === 'male' && ageYears(person.bornDay, day) >= AGE.fertile;
}

/**
 * Drží člověk domácnost pohromadě? Muž nebo žena 16–44 let (kinship.md – Domácnosti: dům bez
 * dospělého muže i ženy od 16 let – jen děti, nebo jen starší – se rozpadne).
 */
export function holdsHousehold(person: Person, day: number): boolean {
  return isFertile(person, day);
}

/**
 * Dojde k rozpadu domácnosti? Nikdo 16–44 let – jen děti, nebo jen starší (kinship.md –
 * Domácnosti; population.md – Rozpad domácnosti). Jediný člověk 16–44 se nerozpadá – je svobodný
 * a vezme se (Martin, 18. 10. 2026 – nejstarší dítě smí odejít samo).
 */
export function householdBreaksUp(members: readonly Person[], day: number): boolean {
  return members.length > 0 && !members.some((p) => holdsHousehold(p, day));
}

/**
 * Řemeslník dílny (kinship.md – Řemeslník zůstává v dílně; Martin 27. 11. 2026: „ano“): muž, jak
 * ho bere řemeslo (`craftHands` – kdo není žena), který už není dítě – řemeslo dělá od AGE.adult
 * (`laborPerDay`). Stáří ho z dílny nevyžene: starší je řemeslníkem dál, i když už nepracuje.
 */
export function isCraftsman(person: Person, day: number): boolean {
  return person.sex !== 'female' && ageGroup(person, day) !== 'child';
}

/**
 * Řemeslník dílny `dwellingId` – nejstarší z jejích mužů (`isCraftsman`), při shodě data narození
 * nižší id; jeho synové řemeslníky nejsou. Po jeho smrti je řemeslníkem nejstarší muž, který
 * v dílně zbyl. Obydlí bez dílny nebo dílna bez muže – nikdo (kinship.md – Řemeslník zůstává
 * v dílně).
 */
export function craftsmanOf(
  state: Pick<VillageState, 'dwellings' | 'people'>,
  dwellingId: number,
  day: number,
): Person | undefined {
  if (!state.dwellings.some((d) => d.id === dwellingId && d.workshop)) return undefined;
  let head: Person | undefined;
  for (const p of state.people) {
    if (p.dwellingId !== dwellingId || !isCraftsman(p, day)) continue;
    if (!head || p.bornDay < head.bornDay || (p.bornDay === head.bornDay && p.id < head.id)) {
      head = p;
    }
  }
  return head;
}

/** Obyvatelé obydlí seřazení podle id. */
export function occupants(state: VillageState, dwellingId: number): Person[] {
  return state.people.filter((p) => p.dwellingId === dwellingId).sort((a, b) => a.id - b.id);
}

/**
 * Kolik lidí v obydlí bydlí – obyvatelé a zajatci, kteří v něm bydlí (`Prisoner.dwellingId`;
 * zajatec zabírá místo jako obyvatel – groups.md, řádek 42). Plnost domu (`isFull`) a prázdné
 * obydlí k osídlení počítají s nimi.
 */
export function dwellingResidents(
  state: Pick<VillageState, 'people' | 'prisoners'>,
  dwellingId: number,
): number {
  let n = 0;
  for (const p of state.people) if (p.dwellingId === dwellingId) n++;
  for (const p of state.prisoners ?? []) if (p.dwellingId === dwellingId) n++;
  return n;
}
