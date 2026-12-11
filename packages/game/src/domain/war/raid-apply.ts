import { createRandom, deriveSeed } from '../landscape/random';
import { bury } from '../village/buildings/cemetery';
import { isDisused } from '../village/buildings/disused';
import { drawGrainPits } from '../village/fields/grain-pits';
import { takeVillageMeatKg } from '../village/core/meat-stocks';
import { currentLord } from '../village/people/dynasty';
import { chroniclePerson, deathWho } from '../village/people/estate';
import { removeDead, removePeople } from '../village/people/kinship';
import { ensureLivestock } from '../village/livestock/livestock';
import { ageGroup, ageYears, isAway } from '../village/people/people';
import { newcomerHome } from '../village/trade/people-trade';
import { isPeopleGood } from '../village/trade/goods';
import { addGood } from '../village/trade/trade';
import { segmentBuilt } from '../village/fortification';
import { setStewardOn } from '../village/steward/steward-state';
import { rehomePeople } from '../village/people/transfer-people';
import { enslaveLed } from '../village/people/slaves';
import {
  armyBringsPlague,
  bringPlagueHome,
  dwellingsOfPeople,
} from '../village/disasters/plague-carriers';
import { catchPlague, plagueHostDwelling } from '../village/disasters/plague';
import { isVillageClosed, quarantineReturn } from '../village/disasters/village-closed';
import type {
  ChronicleEvent,
  ChroniclePerson,
  HerdSpecies,
  Person,
  Prisoner,
  RaidLoot,
  TradeGood,
  Fortification,
  VillageState,
} from '../village/types';
import { hostGuests } from '../vassalage/guests';
import { fleeParty, pitFound } from './flight';
import { loseBow } from '../village/people/archers';
import { personHasBow } from './fight-strength';
import { WAR } from './rules-war';
import type { ShelterReport } from './stance';

// Výsledky nájezdu ve vsi a kořist (war.md – Ztráty, Kořist; fortifications.md – Prolomení; plán
// 2026-11-03 – Úloha 6.10). Tažení spočte po boji, co vzalo (`raidLoot`), a pošle to do schránek
// vsí jako vnější události (rozhodnutí 13): napadená ves dostane `raid-result` (padlí, ranění,
// odvedení, kořist ze zásob) a `fortification-breach`, vsi útočníka `line-man-fell` (padlý muž rodu
// hned) a po návratu `campaign-return` (muži zpět, kořist, odvedení jako noví vesničané). Funkce
// `apply…` mutují stav vsi jako kroky dne. Jen det-math; náhoda ze seedu vsi a člověka.

const SPECIES: readonly HerdSpecies[] = ['sheep', 'goat', 'pig', 'cow'];

/** Výsledek nájezdu pro napadenou ves (tělo schránky `raid-result`). Id lidí patří napadené vsi. */
export interface RaidResult {
  campaignId: string;
  /** Jméno hlavy rodu útočníka, jeho ves a napadená ves (kronika). */
  leader: string;
  from?: string;
  target?: string;
  /** Válka byla opovězena (jinak přepadení – „bez opovědi“). */
  declared: boolean;
  /** Padlí obránci – pohřbí se na hřbitově vsi. */
  fallen: number[];
  /** Ranění obránci – 60 dní nepracují ani necvičí, 1 z 5 do 30 dní zemře. */
  wounded: number[];
  /** Odvedení (vzdaní) – odejdou s vojskem. */
  led: number[];
  /**
   * Zajatí muži rodu a šlechtici (war.md – Vzdaní, zajetí a výkupné): zůstávají ve stavu vsi
   * s `away` druhu `captive` u vsi shromaždiště `captorVillageId`; klíč zajetí je `<tažení>:<osoba>`.
   * Bez `captorVillageId` jsou to zajatci jednotkou výpravy (každý vzdaný – plán
   * 2026-12-08-captives-forest-herds, Úloha 5): zajetí zapíše `captives-taken`, tady jen zůstanou ve
   * vsi a počítají se do kroniky.
   */
  captured?: number[];
  captorVillageId?: string;
  /** Co útočník vzal ze zásob a stád (`raidLoot`). */
  loot: RaidLoot;
  /** Zapečetěné jámy, které útočník našel (`pitFound`) – jejich zrno je v `loot.grainKg`. */
  pitsFound: number[];
  /**
   * Vojsko neslo mor (`CampaignState.plagueUntil` – disasters.md, Mor; plán nákaz – Úloha 11):
   * vyplenená ves se nakazí i zavřená. Chybí = nenese.
   */
  plague?: true;
  /**
   * Toulce přeživších obránců s lukem po boji a sbírání (archery.md – Pravidla 1 a 5; id člověka vsi
   * → šípy; plný toulec zruší `Person.quiver`). Chybí – nebojovalo se, nebo nikdo s lukem.
   */
  quivers?: Record<string, number>;
  /**
   * Šípy a luky z bojiště, které po boji drží obrana (Pravidla 5.4) – do zásoby vsi (`arms`).
   * Chybí – žádné nebo bojiště drží útočník (jeho kořist je `loot.arms` tažení).
   */
  field?: { arrows: number; bows: number };
  /**
   * Padlí obránci, jejichž luk vzal útočník (Pravidla 5.4) – do zásoby vsi nejde (Úloha 7 – luk
   * zemřelého doma jde do zásoby jen mimo ně).
   */
  bowsTaken?: number[];
}

/** Návrat tažení do vsi útočníka (tělo schránky `campaign-return`). Id lidí patří této vsi. */
export interface CampaignReturn {
  campaignId: string;
  /** Muži, kteří se vrátili (`away` se zruší). */
  back: number[];
  /** Ranění mezi nimi a den, kdy byli raněni (60 dní a los smrti od něj). */
  wounded: { personId: number; day: number }[];
  /** Padlí vesničané (padlý muž rodu přišel hned – `line-man-fell`); zůstali na cizí mapě. */
  fallen: number[];
  /** Kořist do zásob – jen ves shromaždiště. */
  loot?: RaidLoot;
  /** Odvedení lidé (snímek ze stavu napadené vsi) – přijdou jako noví vesničané s novými id. */
  people?: Person[];
  /** Zajatci z nájezdu (war.md – Vzdaní, zajetí a výkupné) – přibudou do `VillageState.prisoners`. */
  prisoners?: Prisoner[];
  /**
   * Vojsko nese mor (plán nákaz – Úloha 11): domácnosti vrácených mužů a odvedených se nakazí
   * (zavřená ves – všichni čekají za vsí). Chybí = nenese.
   */
  plague?: true;
  /**
   * Toulce vrácených mužů s lukem a neplným toulcem (archery.md – Pravidla 6.19; id osoby → šípy);
   * kdo v ní není, má plný. Chybí – všichni plní nebo bez luku.
   */
  quivers?: Record<string, number>;
}

/** Kořist bez ničeho. */
export function noLoot(): RaidLoot {
  return {
    grainKg: 0,
    legumesKg: 0,
    meatKg: 0,
    cheeseKg: 0,
    livestock: { sheep: 0, goat: 0, pig: 0, cow: 0 },
  };
}

/**
 * Součty kořisti: jídlo (kg; víno z vypleněných domů l = kg) a dobytek (kusy) –
 * `CampaignLoot.foodKg`, `herd`.
 */
export function lootTotals(loot: RaidLoot): { foodKg: number; herd: number } {
  let herd = 0;
  for (const sp of SPECIES) herd += loot.livestock[sp];
  const foodKg = loot.grainKg + loot.legumesKg + loot.meatKg + loot.cheeseKg + (loot.wineL ?? 0);
  return { foodKg, herd };
}

/**
 * Součet dvou kořistí po druzích (kořist z dostižené skupiny uprchlíků a z nájezdu – Úloha 8 plánu
 * 2026-11-09).
 */
export function sumLoot(a: RaidLoot, b: RaidLoot): RaidLoot {
  const out = noLoot();
  out.grainKg = a.grainKg + b.grainKg;
  out.legumesKg = a.legumesKg + b.legumesKg;
  out.meatKg = a.meatKg + b.meatKg;
  out.cheeseKg = a.cheeseKg + b.cheeseKg;
  // víno jen, když v některé je (kořist bez vína zůstane bez něj)
  const wineL = (a.wineL ?? 0) + (b.wineL ?? 0);
  if (wineL > 0) out.wineL = wineL;
  // vosk z kostela jen, když v některé je
  const waxKg = (a.waxKg ?? 0) + (b.waxKg ?? 0);
  if (waxKg > 0) out.waxKg = waxKg;
  for (const sp of SPECIES) out.livestock[sp] = a.livestock[sp] + b.livestock[sp];
  return out;
}

// --- Kořist (tažení) --------------------------------------------------------------------------

export interface RaidLootInput {
  /** Stav napadené vsi v den nájezdu. */
  village: VillageState;
  day: number;
  /** Kdo a co ze vsi odešlo před bojem (`planDefense`); chybí – nikdo. */
  shelter: ShelterReport | undefined;
  /** Útočiště dobyté – jeho obránci padli, utekli nebo se vzdali. */
  refugeTaken: boolean;
  /** Kolik útočníci unesou (kg) – `lootCapacity`. */
  capacityKg: number;
  /** Seed tažení a herní dny ve vsi – nalezené jámy (`pitFound`). */
  seed: number;
  daysInVillage: number;
  /**
   * Jídlo jen z domů (nájezd výpravy z Útoku na dům – plán 2026-12-09-house-plunder, Úloha 4): ze
   * zásob vsi jen zrno nalezených zapečetěných jam (do nosnosti – Otázka 1 plánu), luštěniny, maso
   * a sýr ne; dobytek jako dřív. Chybí – jídlo ze zásob vsi.
   */
  housesOnly?: true;
}

/**
 * Nosnost kořisti (war.md – Kořist, Pohyb): 25 kg na muže na nohou spolu s vlastními zásobami
 * (`supplies` – co zbývá z jídla tažení). Raněný nenese (návrh Clauda).
 */
export function lootCapacity(fit: number, suppliesKg: number): number {
  return Math.max(0, fit * WAR.carryKg.man - Math.max(0, suppliesKg));
}

/**
 * Co útočník vezme z dobyté vsi (war.md – Kořist): jídlo ze zásob (obilí, luštěniny, maso, sýr)
 * kolik unese – po druzích ve stejném poměru (návrh Clauda) – a nehlídaný dobytek celý. Útočník
 * drží bojiště, takže všechny skupiny domů jsou dobyté, vzdané nebo opuštěné (podíl lidí 1).
 * Zůstane: co lidé odnesli do lesa, a do útočiště, které útočník nedobyl (i dobytek v něm), osivo
 * (`reservedSeedKg`) a zapečetěné jámy, které útočník nenajde (30 % za jámu po 1 dni ve vsi).
 */
export function raidLoot(input: RaidLootInput): { loot: RaidLoot; pitsFound: number[] } {
  const { village: v, shelter } = input;
  const stores = Math.max(0, v.storesKg);
  const keptKg = keptGrainKg(input);
  // zapečetěné jámy – skryté, dokud je útočník nenajde
  const pitsFound: number[] = [];
  let hiddenKg = 0;
  let foundKg = 0;
  for (const pit of v.grainPits ?? []) {
    if (pit.state !== 'sealed' || pit.grainKg <= 0) continue;
    if (pitFound(input.seed, pit.id, input.daysInVillage)) {
      pitsFound.push(pit.id);
      foundKg += pit.grainKg;
    } else hiddenKg += pit.grainKg;
  }
  const free = Math.max(0, stores - Math.max(0, v.reservedSeedKg ?? 0) - hiddenKg - keptKg);
  // jen domy: ze zásob vsi jen zrno nalezených jam (ostatní jídlo je v domech – plenění)
  const houses = input.housesOnly === true;
  const food = {
    grainKg: houses ? Math.min(foundKg, free) : free,
    legumesKg: houses ? 0 : Math.max(0, v.legumesKg ?? 0),
    meatKg: houses ? 0 : Math.max(0, v.meatKg ?? 0),
    cheeseKg: houses ? 0 : Math.max(0, v.cheeseKg ?? 0),
  };
  const total = food.grainKg + food.legumesKg + food.meatKg + food.cheeseKg;
  const share = total > input.capacityKg ? input.capacityKg / total : 1;
  const loot = noLoot();
  loot.grainKg = food.grainKg * share;
  loot.legumesKg = food.legumesKg * share;
  loot.meatKg = food.meatKg * share;
  loot.cheeseKg = food.cheeseKg * share;
  for (const sp of SPECIES) {
    const heads = Math.floor((v.livestock?.herds[sp] ?? 0) + (v.livestock?.young[sp] ?? 0) + 1e-9);
    const kept =
      (shelter?.livestockForest[sp] ?? 0) +
      (input.refugeTaken ? 0 : (shelter?.livestockRefuge[sp] ?? 0));
    loot.livestock[sp] = Math.max(0, heads - kept);
  }
  return { loot, pitsFound };
}

/**
 * Zrno, které lidé vsi odnesli při útěku a útočník ho nevzal (kg; war.md – Kořist): co nesli do lesa
 * (`fleeParty` lesních) a do útočiště, které útočník nedobyl (`refugeTaken` false), nejvýš zásoby
 * vsi. Kořist nájezdu ho nebere (`raidLoot`) a plenění domů ho v domech nehledá (plán
 * 2026-12-09-house-plunder – Rozhodnutí plánu 4).
 */
export function keptGrainKg(
  input: Pick<RaidLootInput, 'village' | 'day' | 'shelter' | 'refugeTaken'>,
): number {
  const { village: v, day, shelter } = input;
  // odneseno do lesa a do útočiště (`carriedKg` je obojí dohromady, les spočteme znovu)
  const forest = new Set(shelter?.forest ?? []);
  const forestKg = forest.size > 0 ? fleeParty(v, day, forest).carriedKg : 0;
  const refugeKg = Math.max(0, (shelter?.carriedKg ?? 0) - forestKg);
  return Math.min(Math.max(0, v.storesKg), forestKg + (input.refugeTaken ? 0 : refugeKg));
}

// --- Rány a smrt -------------------------------------------------------------------------------

/**
 * Den smrti na rány, nebo null (war.md – Ztráty: 1 z 5 do 30 dní od zranění) – los ze seedu vsi
 * a člověka a dne zranění, takže nezávisí na pořadí ani kouscích dopočtu.
 */
export function woundDeathDayOf(seed: number, personId: number, woundedDay: number): number | null {
  const rng = createRandom(deriveSeed(seed, `wound:${personId}:${woundedDay}`));
  if (rng.next() >= WAR.wounded.deathShare) return null;
  return woundedDay + Math.floor(rng.next() * WAR.wounded.deathWithinDays);
}

/** Raní člověka v den `woundedDay` (zapsáno dne `today`): 60 dní bez práce, los smrti. */
function wound(p: Person, seed: number, woundedDay: number, today: number): void {
  const until = woundedDay + WAR.wounded.days;
  if (until > today) p.woundedUntil = Math.max(p.woundedUntil ?? 0, until);
  const death = woundDeathDayOf(seed, p.id, woundedDay);
  if (death !== null && p.woundDeathDay === undefined) p.woundDeathDay = Math.max(today, death);
}

/**
 * Smrt ve válce (padl v boji, zemřel na rány) – zápis do kroniky jako každá smrt; muž rodu se
 * jménem a id (nástupnictví – `dynastyDay` a nástupnictví hráče). `buried` – pohřeb na hřbitově
 * vsi (padlí útočníci zůstanou na cizí mapě). Člověka neodebírá – to dělá volající.
 */
function warDeath(
  state: VillageState,
  day: number,
  p: Person,
  cause: 'war' | 'wounds',
  buried: boolean,
  fallen: ReadonlySet<number> = new Set(),
): ChronicleEvent[] {
  const events: ChronicleEvent[] = [
    {
      day,
      kind: 'death',
      group: ageGroup(p, day),
      age: ageYears(p.bornDay, day),
      cause,
      ...deathWho(state, p, day),
      // počet obyvatel po úmrtí (kronika – Martin 17. 11. 2026); padlí se odeberou až po cyklu
      population: state.people.length - fallen.size - 1,
    },
  ];
  if (buried) {
    const full = bury(state, day, p);
    if (full) events.push(full);
  }
  return events;
}

/**
 * Úmrtí na rány dne (krok dne – před simulací dne, po schránce): kdo má `woundDeathDay` nejvýš
 * dnes, zemře a pohřbí se (kdo je pryč, ne). Muž rodu – nástupnictví ještě týž den (`dynastyDay`).
 */
export function woundDeathsDay(state: VillageState, day: number): ChronicleEvent[] {
  if (!state.people.some((p) => p.woundDeathDay !== undefined && p.woundDeathDay <= day)) return [];
  const events: ChronicleEvent[] = [];
  const dead = new Set<number>();
  for (const p of state.people) {
    if (p.woundDeathDay === undefined || p.woundDeathDay > day) continue;
    events.push(...warDeath(state, day, p, 'wounds', !isAway(p, day), dead));
    dead.add(p.id);
  }
  removeDead(state, day, dead);
  return events;
}

// --- Napadená ves ------------------------------------------------------------------------------

/**
 * Výsledek nájezdu v napadené vsi (mutuje stav): padlí zemřou a pohřbí se, ranění 60 dní
 * nepracují ani necvičí (1 z 5 do 30 dní zemře), odvedení odejdou, kořist ubude ze zásob a stád
 * (nejvýš co ves má) a nalezené jámy se vyprázdní. Kronika: věcný zápis nájezdu s tím, co se
 * opravdu stalo, a smrti padlých. Kdo už ve vsi není, se přeskočí. Nakažené vojsko (`plague`)
 * přinese mor i do zavřené vsi (`armyBringsPlague`).
 */
export function applyRaidResult(
  state: VillageState,
  day: number,
  body: RaidResult,
): ChronicleEvent[] {
  const byId = new Map(state.people.map((p) => [p.id, p]));
  const deaths: ChronicleEvent[] = [];
  const dead = new Set<number>();
  for (const id of body.fallen) {
    const p = byId.get(id);
    if (!p || dead.has(id)) continue;
    deaths.push(...warDeath(state, day, p, 'war', true, dead));
    dead.add(id);
  }
  let wounded = 0;
  for (const id of new Set(body.wounded)) {
    const p = byId.get(id);
    if (!p || dead.has(id)) continue;
    wound(p, state.seed, day, day);
    wounded++;
  }
  const led = new Set(body.led.filter((id) => byId.has(id) && !dead.has(id)));
  // toulce přeživších obránců po boji a bojiště, které drží obrana (archery.md – Pravidla 5)
  for (const p of state.people) {
    const q = body.quivers?.[String(p.id)];
    if (q === undefined || dead.has(p.id) || !personHasBow(p)) continue;
    if (q >= WAR.archery.quiver) delete p.quiver;
    else p.quiver = Math.max(0, q);
  }
  if (body.field) addArms(state, body.field);
  removePeople(state, new Set([...dead, ...led]));
  const captured = captureMen(state, day, body);
  const loot = takeLoot(state, body.loot, body.pitsFound);
  const counts = { fallen: dead.size, wounded, led: led.size + captured, loot };
  return [
    raidChronicle(day, body, counts),
    ...deaths,
    ...(body.plague ? armyBringsPlague(state, day, body.from) : []),
  ];
}

/** Klíč zajetí osoby `personId` z tažení `campaignId`. */
export function prisonerKey(campaignId: string, personId: number): string {
  return `${campaignId}:${personId}`;
}

/**
 * Klíč zajetí hosta z ochrany (`<tažení>:<ves>:<osoba>`) – osoba je z jiné vsi než napadená, číslo
 * by se mohlo potkat s jejími lidmi.
 */
export function guardPrisonerKey(
  campaignId: string,
  ref: { villageId: string; personId: number },
): string {
  return `${campaignId}:${ref.villageId}:${ref.personId}`;
}

/** Zajme osobu (mutuje): `away` zajetí u věznitele; zajatý vojvoda – ves řídí správce. */
export function markCaptive(
  state: VillageState,
  day: number,
  p: Person,
  captorVillageId: string,
  refId: string,
): boolean {
  if (p.away?.kind === 'captive') return false;
  // zajatec luk ani toulec nenese – vezme mu je ten, kdo ho zajal (archery.md – Pravidla 5.4; Martin
  // 10. 12. 2026: „Ano“); vítěz je dostal z bojiště (`sweepField`), ves o ně přišla
  loseBow(p);
  p.away = { kind: 'captive', hostVillageId: captorVillageId, refId };
  if (p.id === currentLord(state)?.id && state.steward?.on !== true) {
    setStewardOn(state, day, true);
    state.steward!.byCaptivity = true;
  }
  return true;
}

/**
 * Zajatí muži rodu zůstanou ve stavu vsi jako pryč (`captive`, bez data návratu – končí propuštěním
 * nebo smrtí). Zajme-li útočník hráčova vojvodu, ves dál řídí formální správce (steward.md –
 * Správce je šlechtic): přepínač se zapne a po návratu vojvody vypne. Vrací počet zajatých.
 */
function captureMen(state: VillageState, day: number, body: RaidResult): number {
  if (!body.captured) return 0;
  if (!body.captorVillageId) {
    // zajatci jednotkou výpravy – v zajetí je zapíše `captives-taken`
    const present = new Set(state.people.map((p) => p.id));
    return [...new Set(body.captured)].filter((id) => present.has(id)).length;
  }
  let n = 0;
  for (const id of new Set(body.captured)) {
    const p = state.people.find((x) => x.id === id);
    if (!p) continue;
    if (markCaptive(state, day, p, body.captorVillageId, prisonerKey(body.campaignId, id))) n++;
  }
  return n;
}

/** Ztráty mužů domovské vsi, kteří bránili jinou ves jako hosté z ochrany pánem. */
export interface GuardLosses {
  campaignId: string;
  /** Domovská ves (do klíče zajetí). */
  villageId: string;
  fallen: number[];
  wounded: number[];
  captured: number[];
  captorVillageId: string;
  /**
   * Toulce přeživších hostů s lukem po boji (id osoby domovské vsi → šípy; plný toulec zruší
   * `Person.quiver`) – hosté se vracejí domů s tím, co jim zbylo, jako výprava (plán luku – Úloha 7).
   * Chybí – nikdo s lukem nebojoval.
   */
  quivers?: Record<string, number>;
}

/**
 * Ztráty hostů z ochrany v domovské vsi (mutuje stav; vassalage.md – Ochrana vojskem): padlí
 * zemřou (bez pohřbu – padli v cizí vsi; muž rodu = nástupnictví jako u `line-man-fell`), ranění
 * 60 dní nepracují (los smrti), zajatí jsou pryč u věznitele (klíč `guardPrisonerKey`). Kdo už ve
 * vsi není, se přeskočí.
 */
export function applyGuardLosses(
  state: VillageState,
  day: number,
  body: GuardLosses,
): ChronicleEvent[] {
  const byId = new Map(state.people.map((p) => [p.id, p]));
  const events: ChronicleEvent[] = [];
  const dead = new Set<number>();
  for (const id of body.fallen) {
    const p = byId.get(id);
    if (!p || dead.has(id)) continue;
    events.push(...warDeath(state, day, p, 'war', false, dead));
    dead.add(id);
  }
  for (const id of new Set(body.wounded)) {
    const p = byId.get(id);
    if (p && !dead.has(id)) wound(p, state.seed, day, day);
  }
  for (const p of state.people) {
    const q = body.quivers?.[String(p.id)];
    if (q === undefined || dead.has(p.id) || !personHasBow(p)) continue;
    if (q >= WAR.archery.quiver) delete p.quiver;
    else p.quiver = Math.max(0, q);
  }
  removePeople(state, dead);
  for (const personId of new Set(body.captured)) {
    const p = byId.get(personId);
    if (!p || dead.has(personId)) continue;
    const key = guardPrisonerKey(body.campaignId, { villageId: body.villageId, personId });
    markCaptive(state, day, p, body.captorVillageId, key);
  }
  return events;
}

/** Zápis nájezdu do kroniky (obě strany – útočník ho dostane ze stejného výsledku). */
export function raidChronicle(
  day: number,
  body: Pick<RaidResult, 'leader' | 'from' | 'target' | 'declared'>,
  counts: { fallen: number; wounded: number; led: number; loot: RaidLoot },
): ChronicleEvent {
  return {
    day,
    kind: 'raid',
    leader: body.leader,
    ...(body.from === undefined ? {} : { from: body.from }),
    ...(body.target === undefined ? {} : { target: body.target }),
    declared: body.declared,
    fallen: counts.fallen,
    wounded: counts.wounded,
    led: counts.led,
    loot: structuredClone(counts.loot),
  };
}

/** Odebere kořist ze zásob a stád (nejvýš co ves má); vrací, co opravdu ubylo. */
function takeLoot(state: VillageState, want: RaidLoot, pitsFound: readonly number[]): RaidLoot {
  const taken = noLoot();
  // nalezené jámy útočník vybral – co neunesl, zůstane jako zrno mimo jámy
  const found = new Set(pitsFound);
  for (const pit of state.grainPits ?? []) {
    if (!found.has(pit.id) || pit.state !== 'sealed') continue;
    pit.grainKg = 0;
    pit.state = 'empty';
    delete pit.filledDay;
  }
  const grainFree = Math.max(0, state.storesKg - Math.max(0, state.reservedSeedKg ?? 0));
  taken.grainKg = Math.min(Math.max(0, want.grainKg), grainFree);
  state.storesKg -= taken.grainKg;
  // co ubylo víc než zrna mimo jámy, bylo v otevřené jámě
  drawGrainPits(state);
  taken.legumesKg = Math.min(Math.max(0, want.legumesKg), state.legumesKg ?? 0);
  if (taken.legumesKg > 0) state.legumesKg = (state.legumesKg ?? 0) - taken.legumesKg;
  taken.meatKg = Math.min(Math.max(0, want.meatKg), state.meatKg ?? 0);
  // i zásobě z porážky 1. 11. poměrně (součet uzeného zůstává přesný)
  if (taken.meatKg > 0) takeVillageMeatKg(state, taken.meatKg);
  taken.cheeseKg = Math.min(Math.max(0, want.cheeseKg), state.cheeseKg ?? 0);
  if (taken.cheeseKg > 0) state.cheeseKg = (state.cheeseKg ?? 0) - taken.cheeseKg;
  const herds = state.livestock;
  if (herds) {
    for (const sp of SPECIES) {
      // napřed dospělé kusy, pak mláďata
      let left = Math.max(0, Math.floor(want.livestock[sp] + 1e-9));
      const adults = Math.min(left, Math.floor(herds.herds[sp] + 1e-9));
      herds.herds[sp] -= adults;
      left -= adults;
      const young = Math.min(left, Math.floor(herds.young[sp] + 1e-9));
      herds.young[sp] -= young;
      taken.livestock[sp] = adults + young;
    }
  }
  return taken;
}

/**
 * Průlom opevnění (fortifications.md – Prolomení, Životnost a oprava): prolomené úseky zůstanou
 * se stavem 0, než je obyvatelé přestaví – přednostně před ostatními stavbami
 * (`decideFortRebuilds`). Díl prolomený ohněm (`burned`) nese `burnedDay` (scéna – ohořelý
 * průlom); vypálená brána (`gatesBurned`) zapálí i věž nad ní – věž je pryč (Přechod hradby –
 * Oheň; postaví se znovu jako nová). Mutuje stav; neznámé opevnění nebo úsek se přeskočí.
 */
export function applyFortificationBreach(
  state: VillageState,
  day: number,
  body: {
    fortificationId: number;
    segments: readonly number[];
    burned?: readonly number[];
    gatesBurned?: readonly number[];
  },
): void {
  const fort = state.fortifications?.find((f) => f.id === body.fortificationId);
  if (fort) breachFortification(fort, day, body);
}

/**
 * Průlom na jednom opevnění `fort` (jádro `applyFortificationBreach`; pohled výpravy ho používá na
 * kopii opevnění ze znalosti mapy – `seenWithWrecks`). Vrátí, zda se něco změnilo (díl, který už
 * prolomený je, ne). Mutuje `fort`.
 */
export function breachFortification(
  fort: Pick<Fortification, 'segments' | 'gates'>,
  day: number,
  body: {
    segments: readonly number[];
    burned?: readonly number[];
    gatesBurned?: readonly number[];
  },
): boolean {
  let changed = false;
  const segments = new Set(body.segments);
  const burned = new Set(body.burned ?? []);
  for (const s of fort.segments) {
    // zbořený díl je už mezera – není co prolomit
    if (!segments.has(s.index) || !segmentBuilt(s) || s.demolishedDay !== undefined) continue;
    if (s.breachedDay === undefined) changed = true;
    s.breachedDay ??= day;
    s.state = 0;
    if (burned.has(s.index)) s.burnedDay ??= day;
  }
  for (const index of body.gatesBurned ?? []) {
    const gate = fort.gates.find((g) => g.segment === index);
    if (gate?.towerDay !== undefined) {
      delete gate.towerDay;
      changed = true;
    }
  }
  return changed;
}

// --- Ves útočníka -----------------------------------------------------------------------------

/**
 * Padlý muž rodu (war.md – Ztráty): smrt jako každá jiná – zápis do kroniky se jménem a id,
 * nástupnictví ještě týž den (`dynastyDay`; padne-li hráčův muž, nástupnictví hráče). Nepohřbí
 * se – zůstal na cizí mapě. Mutuje stav.
 */
export function applyLineManFell(
  state: VillageState,
  day: number,
  body: { personId: number },
): ChronicleEvent[] {
  const p = state.people.find((x) => x.id === body.personId);
  if (!p) return [];
  const events = warDeath(state, day, p, 'war', false);
  removePeople(state, new Set([p.id]));
  return events;
}

/**
 * Člověk hlídky padl nebo byl raněn v boji s vojskem (patrols.md – Vojsko proti hlídce, bod 4;
 * `journey-casualty` s `by: 'army'`): padlý zemře jako padlý muž rodu (`applyLineManFell` – bez
 * pohřbu, nástupnictví týž den), raněný 60 dní nepracuje s losem smrti jako po nájezdu. Kdo ve vsi
 * není, se přeskočí – idempotentní. Mutuje stav.
 */
export function applyArmyCasualty(
  state: VillageState,
  day: number,
  body: { personId: number; outcome: 'wounded' | 'dead' },
): ChronicleEvent[] {
  if (body.outcome === 'dead') return applyLineManFell(state, day, body);
  const p = state.people.find((x) => x.id === body.personId);
  if (p) wound(p, state.seed, day, day);
  return [];
}

/**
 * Návrat tažení do vsi útočníka (mutuje stav): muži jsou zase doma (`away` tažení se zruší, kronika
 * „Z tažení se vrátil…“ – `people-back` s lidmi),
 * ranění 60 dní od zranění nepracují (los smrti jako u obránců), padlí vesničané zemřou (bez
 * pohřbu), kořist přibude do zásob a stád a odvedení přijdou jako noví vesničané s novými id.
 * Zavřená ves: vrácení muži i odvedení čekají za vsí do otevření (`quarantineReturn`);
 * jinak vojsko s morem (`plague`) nakazí jejich domácnosti (`plagueWithArmy`).
 */
export function applyCampaignReturn(
  state: VillageState,
  day: number,
  body: CampaignReturn,
): ChronicleEvent[] {
  const byId = new Map(state.people.map((p) => [p.id, p]));
  const events: ChronicleEvent[] = [];
  const dead = new Set<number>();
  for (const id of body.fallen) {
    const p = byId.get(id);
    if (!p || dead.has(id)) continue;
    events.push(...warDeath(state, day, p, 'war', false, dead));
    dead.add(id);
  }
  // kdo se vrátil – do kroniky jménem a postavením (Martin 15. 11. 2026: „Z tažení se vrátil
  // sedlák Bořivoj.“), v pořadí návratu; k zavřené vsi čekají za vsí – do kroniky až po karanténě
  // (`quarantineReturn`, plán nákaz – Rozhodnutí plánu 11)
  const closed = isVillageClosed(state);
  const who: ChroniclePerson[] = [];
  const arrived: number[] = [];
  for (const id of body.back) {
    const p = byId.get(id);
    if (!p || dead.has(id)) continue;
    if (p.away?.kind === 'campaign' && p.away.refId === body.campaignId) {
      if (!closed) who.push(chroniclePerson(state, p, day));
      arrived.push(p.id);
      delete p.away;
      // toulec, se kterým se muž vrátil (archery.md – Pravidla 6.19); chybí – plný
      if (personHasBow(p)) {
        const q = body.quivers?.[String(p.id)];
        if (q === undefined || q >= WAR.archery.quiver) delete p.quiver;
        else p.quiver = Math.max(0, q);
      }
    }
  }
  if (who.length > 0) {
    events.push({ day, kind: 'people-back', away: 'campaign', people: who.length, who });
  }
  for (const w of body.wounded) {
    const p = byId.get(w.personId);
    if (p && !dead.has(p.id)) wound(p, state.seed, w.day, day);
  }
  removePeople(state, dead);
  if (body.loot) addLoot(state, body.loot, day);
  if (body.people && body.people.length > 0) {
    // odvedení pohané jsou otroci (markets.md – Rozhodnutí plánu 5, bod 1)
    const before = new Set(state.people.map((p) => p.id));
    const { slaves, free } = settleLed(state, body.people);
    if (slaves + free > 0) events.push({ day, kind: 'led-settled', slaves, free });
    for (const p of state.people) if (!before.has(p.id)) arrived.push(p.id);
  }
  for (const pr of body.prisoners ?? []) holdPrisoner(state, day, pr);
  if (closed) quarantineReturn(state, day, arrived);
  else if (body.plague) events.push(...plagueWithArmy(state, day, arrived, body));
  return events;
}

/**
 * Vojsko s morem doma (plán nákaz – Úloha 11): domácnosti vrácených mužů a usazených odvedených;
 * nevrátil-li se do vsi nikdo, ale přišli zajatci, domácnost ze seedu (jako hostitel trhu).
 */
function plagueWithArmy(
  state: VillageState,
  day: number,
  arrived: readonly number[],
  body: CampaignReturn,
): ChronicleEvent[] {
  if (dwellingsOfPeople(state, arrived).length > 0) {
    return bringPlagueHome(state, day, arrived, 'army');
  }
  if (!body.prisoners?.length) return [];
  const host = plagueHostDwelling(state, day);
  return host === null ? [] : catchPlague(state, day, [host], 'captives');
}

/** Zajatec dorazil do vsi věznitele: zapíše se a jí z jeho zásob (host druhu `captive`). */
function holdPrisoner(state: VillageState, day: number, prisoner: Prisoner): void {
  const list = (state.prisoners ??= []);
  if (list.some((x) => x.id === prisoner.id)) return;
  list.push(structuredClone(prisoner));
  hostGuests(state, day, [
    { ref: { ...prisoner.ref }, kind: 'captive', untilDay: CAPTIVITY_OPEN_END, adult: true },
  ]);
}

/** Zajetí nemá datum konce – host druhu `captive` neodchází, dokud ho nepropustí rozhodnutí. */
export const CAPTIVITY_OPEN_END = 1_000_000_000;

/** Šípy a luky (kusy) do zásoby vsi `arms`. */
function addArms(state: VillageState, add: { arrows?: number; bows?: number }): void {
  for (const kind of ['arrows', 'bows'] as const) {
    const n = Math.floor(add[kind] ?? 0);
    if (n > 0) (state.arms ??= {})[kind] = (state.arms?.[kind] ?? 0) + n;
  }
}

/** Kořist do zásob a stád (dobytek jako dospělé kusy). */
function addLoot(state: VillageState, loot: RaidLoot, day: number): void {
  state.storesKg += Math.max(0, loot.grainKg);
  if (loot.legumesKg > 0) state.legumesKg = (state.legumesKg ?? 0) + loot.legumesKg;
  if (loot.meatKg > 0) state.meatKg = (state.meatKg ?? 0) + loot.meatKg;
  if (loot.cheeseKg > 0) state.cheeseKg = (state.cheeseKg ?? 0) + loot.cheeseKg;
  if ((loot.wineL ?? 0) > 0) state.wineL = (state.wineL ?? 0) + loot.wineL!;
  // svíčky z vypleněného kostela do zásoby vosku (plán 2026-12-10-church-attack – Rozhodnutí 10)
  if ((loot.waxKg ?? 0) > 0) addGood(state, 'wax', loot.waxKg!, day);
  // šípy a luky z bojiště do zásoby vsi (archery.md – Pravidla 5.4 a 6.17)
  addArms(state, loot);
  // zboží karavany kupců (Úloha B14) jako koupené – vozy nové, voli do ohrad, mince do měšce vsi
  for (const [good, amount] of Object.entries(loot.goods ?? {}) as [TradeGood, number][]) {
    if (amount > 0 && !isPeopleGood(good)) addGood(state, good, amount, day);
  }
  if (!SPECIES.some((sp) => loot.livestock[sp] > 0)) return;
  const herds = ensureLivestock(state).herds;
  for (const sp of SPECIES) herds[sp] += Math.max(0, loot.livestock[sp]);
}

/** Odvedený či smířený jako vesničan – kopie bez příznaků rodu a nepřítomnosti z původní vsi. */
function ledCopy(p: Person): Person {
  const copy = structuredClone(p);
  // luk a šípy vzal vítěz jako kořist (archery.md – Pravidla 5.4)
  delete copy.hasBow;
  delete copy.quiver;
  delete copy.away;
  delete copy.line;
  delete copy.noble;
  delete copy.mainWifeSon;
  return copy;
}

/**
 * Smířený zajatec se usadí ve vsi věznitele (groups.md, řádek 41; plán 2026-12-08-captives-forest-herds
 * – Úloha 8; mutuje stav): jako odvedený (`ledCopy`, nové místní id – `rehomePeople`, bez vazeb na
 * lidi své vsi) v domě `dwellingId`, kde jako zajatec bydlel; dům už nestojí – jako příchozí
 * (`newcomerHome`), bez obydlí nepřijde. Pohan je otrok, křesťan svobodný (`enslaveLed`). Vrátí
 * usazeného, nebo null.
 */
export function settleCaptive(
  state: VillageState,
  person: Person,
  dwellingId: number,
): Person | null {
  const [p] = rehomePeople(state, [ledCopy(person)]).arrivals;
  const stands = state.dwellings.some((d) => d.id === dwellingId && !isDisused(d));
  const home = stands ? dwellingId : newcomerHome(state, false);
  if (p === undefined || home === undefined) return null;
  p.dwellingId = home;
  enslaveLed(p);
  state.people.push(p);
  return p;
}

/**
 * Odvedení se usadí (war.md – Ztráty: „usadí se do volných míst, nebo založí domácnost, až bude
 * dům“): nová místní id (`rehomePeople`), vazby uvnitř skupiny zůstanou. Kdo nemá rodiče mezi
 * odvedenými, jde do domu jako příchozí od souseda (`newcomerHome` – s manželem nebo dětmi jako
 * rodina), manžel a děti za ním. Bez obydlí ve vsi nepřijdou.
 */
function settleLed(
  state: VillageState,
  people: readonly Person[],
): { slaves: number; free: number } {
  const { arrivals } = rehomePeople(state, people.map(ledCopy));
  const ids = new Set(arrivals.map((p) => p.id));
  const homeOf = new Map<number, number>();
  const counts = { slaves: 0, free: 0 };
  const inBatch = (id: number | undefined): id is number => id !== undefined && ids.has(id);
  const heads = arrivals.filter((p) => !inBatch(p.motherId) && !inBatch(p.fatherId));
  const rest = arrivals.filter((p) => inBatch(p.motherId) || inBatch(p.fatherId));
  const place = (p: Person, home: number | undefined): void => {
    if (home === undefined) return;
    p.dwellingId = home;
    homeOf.set(p.id, home);
    enslaveLed(p);
    if (p.slave) counts.slaves++;
    else counts.free++;
    state.people.push(p);
  };
  for (const p of heads) {
    const spouseHome = p.spouseId === undefined ? undefined : homeOf.get(p.spouseId);
    const family =
      inBatch(p.spouseId) || arrivals.some((c) => c.motherId === p.id || c.fatherId === p.id);
    place(p, spouseHome ?? newcomerHome(state, family));
  }
  // děti v pořadí id (starší sourozenci dřív) – k rodiči, jinak samy jako příchozí
  for (const p of rest.sort((a, b) => a.id - b.id)) {
    const parent =
      (p.motherId === undefined ? undefined : homeOf.get(p.motherId)) ??
      (p.fatherId === undefined ? undefined : homeOf.get(p.fatherId));
    place(p, parent ?? newcomerHome(state, false));
  }
  return counts;
}
