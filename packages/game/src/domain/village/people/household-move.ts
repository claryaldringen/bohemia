// Nastěhování domácnosti do obydlí v téže vsi (village-conquest.md – Odzbrojit a nastěhovat se).
// Samostatný modul vedle `move-in.ts`: ten zakládá novou domácnost (`household-founded`), tady se
// celá stávající domácnost přesune do jiného domu (`moved-in`).
import { isDisused } from '../buildings/disused';
import { takeVillageMeatKg } from '../core/meat-stocks';
import { tidingsToCarry } from '../core/tidings';
import { reservedSeedKg } from '../fields/seed';
import { sheavesOutlook, takeSheaves } from '../fields/threshing';
import { herdIn } from '../fortification/state/refugees';
import { ensureLivestock } from '../livestock/livestock';
import { horsePens, penHorses } from '../livestock/horses';
import { newcomerHome } from '../trade/people-trade';
import type { TidingFact } from '../../world/tidings';
import type { VillageEventBody } from '../core/inbox';
import type { ChronicleEvent, HerdSpecies, Person, VillageState } from '../types';
import { addLeavingFood } from './appoint-lord';
import { takeHerds, type LeavingFood } from './departure';
import { removePeople } from './kinship';
import { hostDwellingId } from './lodge';
import { personHasBow, personQuiver } from '../../war/fight-strength';
import { occupants } from './people';
import { ARRIVAL_HOME, rehomePeople } from './transfer-people';

/** Domácnost člověka – lidé se stejným `dwellingId` (i on), v pořadí id; člověk není – []. */
export function householdOf(state: Pick<VillageState, 'people'>, personId: number): Person[] {
  const person = state.people.find((p) => p.id === personId);
  if (person === undefined) return [];
  // příchozí bez domu nejsou jedna domácnost – za sebe je jen on
  if (person.dwellingId === ARRIVAL_HOME) return [person];
  return occupants(state as VillageState, person.dwellingId);
}

/** Stojí obydlí `dwellingId` a není opuštěné (`isDisused`)? */
export function dwellingStands(
  state: Pick<VillageState, 'dwellings'>,
  dwellingId: number,
): boolean {
  return state.dwellings.some((d) => d.id === dwellingId && !isDisused(d));
}

/** Luk a šípy odložené člověkem při nastěhování (`arms` vsi) – `bows` je 1, šípy z jeho toulce. */
export interface LaidArms {
  bows: number;
  arrows: number;
}

/**
 * Nastěhovaný odevzdá luk a toulec (village-conquest.md – Odzbrojit; N3: odzbrojený si je nesl
 * u sebe, do zásob vsi přejdou až teď): člověku zmizí `hasBow` i toulec, vrací, co odložil. Bez luku
 * – null.
 */
export function layDownBow(person: Person): LaidArms | null {
  if (!personHasBow(person)) return null;
  const laid = { bows: 1, arrows: personQuiver(person) };
  delete person.hasBow;
  delete person.quiver;
  return laid;
}

/** Přičte odložený luk a šípy do zásob vsi (`arms`). */
function addArms(state: VillageState, laid: LaidArms): void {
  const arms = (state.arms ??= {});
  arms.bows = (arms.bows ?? 0) + laid.bows;
  arms.arrows = (arms.arrows ?? 0) + laid.arrows;
}

/**
 * Nastěhování v téže vsi (mutuje): celá domácnost člověka `personId` do obydlí `dwellingId`, i ti,
 * kdo jsou pryč (id se nemění). Místo ověřila výprava v den vstupu – rodina jde i do plného domu
 * (Martin 13. 12. 2026: „jediný požadavek je, aby v domě bylo místo“ – platí pro nastěhovaného).
 * Obydlí nestojí, člověk není, nebo už v něm bydlí – nic, []. Vrací zápisy kroniky.
 */
export function moveHouseholdInto(
  state: VillageState,
  day: number,
  personId: number,
  dwellingId: number,
): ChronicleEvent[] {
  const mover = state.people.find((p) => p.id === personId);
  if (mover === undefined || mover.dwellingId === dwellingId) return [];
  if (!dwellingStands(state, dwellingId)) return [];
  const household = householdOf(state, personId);
  for (const p of household) p.dwellingId = dwellingId;
  const laid = layDownBow(mover);
  if (laid !== null) addArms(state, laid);
  return [
    {
      day,
      kind: 'moved-in',
      people: household.length,
      ...(mover.name === undefined ? {} : { name: mover.name }),
      ...(mover.name !== undefined && mover.sex === 'female' ? { female: true as const } : {}),
    },
  ];
}

/**
 * Rodina, která odešla do jiné vsi rodu (`move-out` → `household-arrives`; JSON putuje poštou):
 * nastěhovaný, jeho domácnost doma a jejich díl zásob a zvířat.
 */
export interface MovingHousehold {
  /** Číslo nastěhovaného ve vsi, odkud odešel (v `people`). */
  moverId: number;
  people: Person[];
  food: LeavingFood;
  /** Kusy dobytka (dospělí i letošní mláďata dohromady); chybí = žádné. */
  herds?: Partial<Record<HerdSpecies, number>>;
  /** Letošní mláďata stád (zůstanou mláďaty); chybí = žádná. */
  young?: Partial<Record<HerdSpecies, number>>;
  /** Luk a šípy nastěhovaného (`layDownBow`) – nová ves je přidá do zásob; chybí = žádné. */
  arms?: LaidArms;
}

/**
 * Díl zásob a zvířat, který patří lidem `leavers` (mutuje stav; Martin 25. 11. 2026: „Pokud se
 * lidé někam stěhují, berou si úplně vše“ – jako dnes při stěhování, migration.md, ale bez stropu
 * 25 kg na člověka: nejde o cestu s nůší, ves je blízko): poměrný díl podle počtu lidí ze všech
 * zásob (obilí bez rezervy osiva vsi, maso, sýr, luštěniny, ovoce, snopy) a stád.
 */
function takeHouseholdShare(
  state: VillageState,
  leavers: readonly Person[],
  day: number,
): Pick<MovingHousehold, 'food' | 'herds' | 'young'> {
  const fraction = state.people.length > 0 ? leavers.length / state.people.length : 0;
  const sheaves = sheavesOutlook(state, day);
  const ownStoresKg = Math.max(0, Math.max(0, state.storesKg) - reservedSeedKg(state));
  const food: LeavingFood = {
    grainKg: (ownStoresKg + sheaves.grainKg) * fraction,
    meatKg: Math.max(0, state.meatKg ?? 0) * fraction,
    cheeseKg: Math.max(0, state.cheeseKg ?? 0) * fraction,
    legumesKg: (Math.max(0, state.legumesKg ?? 0) + sheaves.legumesKg) * fraction,
    applesKg: Math.max(0, state.applesKg ?? 0) * fraction,
  };
  state.storesKg -= ownStoresKg * fraction;
  takeVillageMeatKg(state, food.meatKg);
  if (state.cheeseKg !== undefined) state.cheeseKg -= food.cheeseKg;
  if (state.legumesKg !== undefined) state.legumesKg -= Math.max(0, state.legumesKg) * fraction;
  if (state.applesKg !== undefined) state.applesKg -= food.applesKg;
  takeSheaves(state, sheaves.grainKg > 0 ? fraction : 0, sheaves.legumesKg > 0 ? fraction : 0);
  const taken = takeHerds(state, fraction);
  const herds: Partial<Record<HerdSpecies, number>> = {};
  const young: Partial<Record<HerdSpecies, number>> = {};
  for (const [species, adults] of Object.entries(taken.herds) as [HerdSpecies, number][]) {
    if (adults > 0) herds[species] = adults;
    if (taken.young[species] > 0) young[species] = taken.young[species];
  }
  return {
    food,
    ...(Object.keys(herds).length > 0 ? { herds } : {}),
    ...(Object.keys(young).length > 0 ? { young } : {}),
  };
}

/**
 * Rodina nastěhovaného odejde do jiné vsi rodu (mutuje; village-conquest.md – Odzbrojit
 * a nastěhovat se, Rozhodnutí plánu 4–6): nastěhovaný a jeho domácnost, kdo je doma (kdo je pryč
 * s jinou výpravou, zůstane – jeho `away` by v nové vsi nikdo neukončil), poměrný díl zásob
 * a zvířat (`takeHouseholdShare`) a zprávy vsi; kůň nastěhovaného zůstane v ohradě bez jezdce.
 * Do `outbox` pošta `household-arrives` (`key` a `ref` `move:<journeyId>:<personId>`, den
 * `arrivesDay`). Člověk není – nic, []. Vrací zápis kroniky.
 */
export function applyMoveOut(
  state: VillageState,
  day: number,
  body: Extract<VillageEventBody, { kind: 'move-out' }>,
): ChronicleEvent[] {
  const mover = state.people.find((p) => p.id === body.personId);
  if (mover === undefined) return [];
  const leavers = householdOf(state, body.personId).filter(
    (p) => p.id === body.personId || p.away === undefined,
  );
  const share = takeHouseholdShare(state, leavers, day);
  const ids = new Set(leavers.map((p) => p.id));
  for (const horse of horsePens(state).flatMap((pen) => [...penHorses(pen)])) {
    if (horse.riderId !== undefined && ids.has(horse.riderId)) delete horse.riderId;
  }
  const people = leavers.map((p) => {
    const copy = structuredClone(p);
    // nastěhovaný dorazil, domácí jdou s ním; manžel, který zůstal, se ovdoví (nová id v cíli)
    delete copy.away;
    if (copy.spouseId !== undefined && !ids.has(copy.spouseId)) delete copy.spouseId;
    return copy;
  });
  removePeople(state, ids);
  const tidings = tidingsOf(state, day);
  const laid = layDownBow(people.find((p) => p.id === mover.id) ?? mover);
  const household: MovingHousehold = {
    moverId: mover.id,
    people,
    ...share,
    ...(laid === null ? {} : { arms: laid }),
  };
  const ref = `move:${body.journeyId}:${body.personId}`;
  state.outbox = [
    ...(state.outbox ?? []),
    {
      villageId: body.toVillageId,
      day: body.arrivesDay,
      ref,
      body: {
        kind: 'household-arrives',
        key: ref,
        household,
        dwellingId: body.dwellingId,
        // odesílatele doplní pošta (`deliverVillageMail`) – doména id vlastní vsi nezná
        fromVillageId: '',
        ...(tidings === undefined ? {} : { tidings }),
      },
    },
  ];
  return [movedEvent(day, mover, people.length, { toVillage: body.toName })];
}

/** Zprávy vsi, které rodina nese (jako osadníci – bez moru vsi o sobě samé); chybí – ves mimo zprávy. */
function tidingsOf(state: VillageState, day: number): TidingFact[] | undefined {
  if (state.tidings === undefined) return undefined;
  return tidingsToCarry(state, day).filter((f) => f.kind !== 'plague' || f.villageId !== '');
}

/** Zápis kroniky `moved-in` s jménem nastěhovaného. */
function movedEvent(
  day: number,
  mover: Partial<Pick<Person, 'name' | 'sex'>>,
  people: number,
  village: { toVillage?: string | undefined; fromVillage?: string | undefined },
): ChronicleEvent {
  return {
    day,
    kind: 'moved-in',
    people,
    ...(mover.name === undefined ? {} : { name: mover.name }),
    ...(mover.name !== undefined && mover.sex === 'female' ? { female: true as const } : {}),
    ...(village.toVillage === undefined ? {} : { toVillage: village.toVillage }),
    ...(village.fromVillage === undefined ? {} : { fromVillage: village.fromVillage }),
  };
}

/**
 * Rodina přišla (mutuje; `household-arrives`): lidé dostanou nová id (`rehomePeople`), bydlí
 * v obydlí `dwellingId`, stojí-li (`dwellingStands`), jinak v `newcomerHome`, jinak v hostitelském
 * (`hostDwellingId`); vrácená rodina (`back` – cíl zanikl) jde rovnou do `newcomerHome`. Nejsou
 * už muži rodu ani šlechtici (jako cizinci – `settleStrangers`). Zásoby jdou do zásob vsi, zvířata
 * do stád (dospělí `herdIn`, mláďata do `livestock.young`). Vrací zápis kroniky.
 */
export function settleHousehold(
  state: VillageState,
  day: number,
  body: Extract<VillageEventBody, { kind: 'household-arrives' }>,
): ChronicleEvent[] {
  const { household } = body;
  const people = structuredClone(household.people);
  for (const p of people) {
    delete p.line;
    delete p.noble;
  }
  const { arrivals } = rehomePeople(state, people);
  state.people.push(...arrivals);
  const home =
    body.back !== true && dwellingStands(state, body.dwellingId)
      ? body.dwellingId
      : (newcomerHome(state, true) ?? hostDwellingId(state));
  if (home !== undefined) {
    for (const p of arrivals) if (p.dwellingId === ARRIVAL_HOME) p.dwellingId = home;
  }
  addLeavingFood(state, household.food);
  if (household.arms !== undefined) addArms(state, household.arms);
  if (household.herds !== undefined) herdIn(state, household.herds);
  if (household.young !== undefined) {
    const young = ensureLivestock(state).young;
    for (const [species, n] of Object.entries(household.young) as [HerdSpecies, number][]) {
      young[species] += Math.max(0, n);
    }
  }
  const mover = people.find((p) => p.id === household.moverId);
  return [movedEvent(day, mover ?? {}, arrivals.length, { fromVillage: body.fromName })];
}
