import { milliDayAt, type WorldClock } from '../domain/calendar';
import { sameCell, type GridCell } from '../domain/village/people/world-grid';
import type { TradeGoods } from '../domain/village/types';
import { CARAVAN_MAP_MILLI_DAYS, CARAVAN_STOP_MILLI_DAYS, caravanPlanCells } from '../domain/world';
import type { CaravanPresence, JourneyState } from '../domain/war';
import type { CaravanRepository, MerchantCaravan } from './caravans';
import { caravanPlaceAt, type CaravanPlace } from './caravans-on-cell';
import type { JourneyRepository } from './journeys';
import { upgradeJourney } from '../domain/war';
import { caravanMapMilliDays, caravanMapStops } from './step-caravans';
import { refugeeClock, refugeeKey, refugeePlaceAt, type RefugeePlace } from './caravan-raids';
import { TIDINGS } from '../domain/world';
import { caravanKnownSick } from './caravan-tidings';

// Přepadení karavany kupců (groups.md – bod 24; plán 2026-12-06-groups – Úloha B14): karavana na
// mapě jako cíl Útoku (fakta kroku výpravy `CampaignWorld.caravansOn`, ověření Útoku) a zdržení
// karavany bojem – záznamy `JourneyState.caravanRaids` výprav. Svět karavan (`stepCaravans`) karavanu
// v boji drží, po boji posune o dobu boje a přepadenou smaže; pohled (`caravansOnCell`) ji kreslí
// stát. Zdržení čte z kontrolních bodů výprav (bod může být až `CHECKPOINT_TICKS` starý).

/**
 * Zdržení karavany `key` bojem výpravy (`JourneyCaravanRaid`): od `from` do `to` (herní tisíciny
 * dne; běžící boj – null), `robbed` – kupci boj prohráli (karavana ze světa zmizí). `id` –
 * `<výprava>:<id záznamu>` (svět karavan si pamatuje, která zdržení už započetl).
 */
export interface CaravanHold {
  id: string;
  key: string;
  journeyId: string;
  from: number;
  to: number | null;
  robbed: boolean;
  /** Kolik kupců z vyhraného boje uteklo či je skupina nechala (`JourneyCaravanRaid.fled`). */
  fled?: number;
  /** Mapa boje (`JourneyCaravanRaid.cell`) – stopy přepadení. */
  cell?: GridCell;
  /** Místo boje na mapě v m (`JourneyCaravanRaid.at`); chybí u přepadení z doby před ním. */
  at?: { x: number; z: number };
}

/** Zdržení karavan ze stavu výpravy `s` (záznamy přepadení; skončená výprava je nese dál). */
export function holdsOf(s: JourneyState): CaravanHold[] {
  return (s.caravanRaids ?? []).map((r) => ({
    id: `${s.id}:${r.id}`,
    key: r.key,
    journeyId: s.id,
    from: r.from,
    to: r.battle !== undefined ? null : (r.to ?? r.from),
    robbed: r.robbed === true,
    ...(r.fled !== undefined ? { fled: r.fled } : {}),
    cell: { x: r.cell.x, y: r.cell.y },
    ...(r.at ? { at: { x: r.at.x, z: r.at.z } } : {}),
  }));
}

/** Zdržení karavan z běžících výprav (`active`) – pro krok světa karavan. */
export async function journeyCaravanHolds(
  journeys: Pick<JourneyRepository, 'active' | 'checkpoint'>,
): Promise<CaravanHold[]> {
  const out: CaravanHold[] = [];
  for (const id of await journeys.active()) {
    const point = await journeys.checkpoint(id);
    if (point?.state.caravanRaids) out.push(...holdsOf(point.state));
  }
  return out;
}

/** Zdržení karavan z výprav na mapě `cell` (`onCell`) – pro pohled a fakta kroku výpravy. */
export async function cellCaravanHolds(
  journeys: Pick<JourneyRepository, 'onCell' | 'checkpoint'>,
  cell: GridCell,
): Promise<CaravanHold[]> {
  const out: CaravanHold[] = [];
  for (const id of await journeys.onCell(cell)) {
    const point = await journeys.checkpoint(id);
    if (point?.state.caravanRaids) out.push(...holdsOf(upgradeJourney(point.state)));
  }
  return out;
}

/**
 * Čas karavany `c` v herním čase `t` po zdrženích `holds` (jen její, ještě nezapočtená krokem světa –
 * `MerchantCaravan.holds`): běžící boj čas zastaví v `from`, skončený nezapočtený ho vrátí o délku
 * boje. Přepadená karavana – null (zmizela).
 */
export function caravanClock(
  c: Pick<MerchantCaravan, 'key' | 'holds'>,
  holds: readonly CaravanHold[],
  t: number,
): number | null {
  const done = new Set(c.holds ?? []);
  let clock = t;
  for (const h of holds) {
    if (h.key !== c.key || done.has(h.id) || t < h.from) continue;
    if (h.robbed && h.to !== null) return null;
    clock -= Math.min(t, h.to ?? t) - h.from;
  }
  return clock;
}

/** Podíl osy mapy, kde karavana v čase `t` je – den ve vsi stojí v půli osy (jako scéna bez dvorce). */
export function caravanAlong(place: CaravanPlace, t: number): number {
  if (t < place.enter) return 0;
  const span = Math.max(1, place.exit - place.enter - place.stay);
  let elapsed = t - place.enter;
  if (place.stay > 0) {
    const arrive = span / 2;
    if (elapsed >= arrive && elapsed < arrive + place.stay) return 0.5;
    if (elapsed >= arrive + place.stay) elapsed -= place.stay;
  }
  return Math.min(1, Math.max(0, elapsed / span));
}

export interface CaravanPresenceDeps {
  /** `raids` – uprchlí kupci (news.md – Přepadení karavany, bod 1); chybí – žádní. */
  caravans: Pick<CaravanRepository, 'active' | 'maps'> & Partial<Pick<CaravanRepository, 'raids'>>;
  worldSeed: number;
  world: WorldClock;
  journeys: Pick<JourneyRepository, 'onCell' | 'checkpoint'>;
}

/**
 * Karavany kupců na mapě `cell` ve skutečném okamžiku `nowMs` (fakta kroku výpravy a ověření Útoku):
 * poloha na ose (`along`), náklad v ruce, mince v ruce (nejméně 0) a zda ji drží běžící boj jiné
 * výpravy než `exceptJourneyId` (`held`). Přepadená karavana chybí. Za karavanami uprchlí kupci
 * na mapě (`refugeePresencesOn` – jeden kupec, nic neveze).
 */
export async function caravanPresencesOn(
  deps: CaravanPresenceDeps,
  cell: GridCell,
  nowMs: number,
  exceptJourneyId: string,
): Promise<CaravanPresence[]> {
  if (nowMs < deps.world.startMs || nowMs >= deps.world.endMs) return [];
  const refugees = await refugeePresencesOn(deps, cell, nowMs, exceptJourneyId);
  const near = (await deps.caravans.active()).filter((c) =>
    caravanPlanCells(deps.worldSeed, c.plan).some((p) => sameCell(p, cell)),
  );
  if (near.length === 0) return refugees;
  const [rows, holds] = await Promise.all([
    deps.caravans.maps(),
    cellCaravanHolds(deps.journeys, cell),
  ]);
  const key = (c: GridCell): string => `${c.x},${c.y}`;
  const speeds = new Map(rows.map((r) => [key(r.cell), caravanMapMilliDays(r)]));
  const stops = new Map(rows.map((r) => [key(r.cell), caravanMapStops(r)]));
  const milliDays = (c: GridCell): number => speeds.get(key(c)) ?? CARAVAN_MAP_MILLI_DAYS;
  const t = milliDayAt(nowMs, deps.world);
  const out: CaravanPresence[] = [];
  for (const c of near) {
    const tc = caravanClock(c, holds, t);
    if (tc === null) continue;
    // den ve vsi jako krok – mapa se zastávkou, o jejímž moru karavana neví (každá jen sama)
    const sick = caravanKnownSick(c);
    const stay = (m: GridCell): number =>
      (stops.get(key(m)) ?? []).some((v) => !sick.has(v)) ? CARAVAN_STOP_MILLI_DAYS : 0;
    const place = caravanPlaceAt(c, tc, deps.worldSeed, milliDays, stay);
    if (place === null || !sameCell(place.cell, cell)) continue;
    const held = holds.some(
      (h) => h.key === c.key && h.to === null && h.journeyId !== exceptJourneyId,
    );
    out.push({
      key: c.key,
      cell: { ...cell },
      prev: { ...place.prev },
      next: { ...place.next },
      along: caravanAlong(place, tc),
      cargo: cargoOf(c),
      coins: Math.max(0, c.purse ?? 0),
      held,
    });
  }
  return [...out, ...refugees];
}

/** Sousední mapa za `cell` na opačné straně než `from`. */
const beyond = (cell: GridCell, from: GridCell): GridCell => ({
  x: 2 * cell.x - from.x,
  y: 2 * cell.y - from.y,
});

/**
 * Uprchlí kupci, kteří jdou mapou `cell` (`refugeeOnCell`): bod osy mapy jako u karavany (mapa
 * přepadení od půlky osy ke straně další mapy, mapa vsi od strany předchozí do půlky), jeden kupec
 * se zbraní (`people` – kolik jich uteklo), nic neveze; v běžícím boji jiné výpravy `held`.
 */
async function refugeePresencesOn(
  deps: CaravanPresenceDeps,
  cell: GridCell,
  nowMs: number,
  exceptJourneyId: string,
): Promise<CaravanPresence[]> {
  const t = milliDayAt(nowMs, deps.world);
  const found = await refugeesOnCell(deps, cell, t);
  return found.map(({ key, place, held, people }) => ({
    key,
    cell: { ...cell },
    prev: place.prev ?? beyond(cell, place.next!),
    next: place.next ?? beyond(cell, place.prev!),
    along: place.along,
    cargo: {},
    coins: 0,
    held: held.some((h) => h.journeyId !== exceptJourneyId),
    people,
  }));
}

/** Uprchlí kupci na mapě (`refugeesOnCell`) – klíč, místo, boje, které je drží, a kolik jich jde. */
export interface RefugeeOnCell {
  key: string;
  place: RefugeePlace;
  held: CaravanHold[];
  people: number;
}

/**
 * Uprchlí kupci na mapě `cell` v herním čase `t` (tisíciny dne): klíč (`refugeeKey`), místo na cestě
 * v jeho čase (`refugeeClock` – boj ho zdrží, chycený chybí) a běžící boje, které ho drží.
 */
export async function refugeesOnCell(
  deps: Pick<CaravanPresenceDeps, 'caravans'> & Partial<Pick<CaravanPresenceDeps, 'journeys'>>,
  cell: GridCell,
  t: number,
): Promise<RefugeeOnCell[]> {
  if (deps.caravans.raids === undefined) return [];
  const day = Math.floor(t / 1000);
  const walking = (await deps.caravans.raids(day - TIDINGS.raidDays)).filter(
    (r) => r.refugee !== undefined && !r.refugee.caught && !r.refugee.delivered,
  );
  if (walking.length === 0) return [];
  const holds = deps.journeys ? await cellCaravanHolds(deps.journeys, cell) : [];
  const out: RefugeeOnCell[] = [];
  for (const trace of walking) {
    const tc = refugeeClock(trace, holds, t);
    const place = tc === null ? null : refugeePlaceAt(trace.refugee!, tc);
    if (place === null || !sameCell(place.cell, cell)) continue;
    const key = refugeeKey(trace.key);
    out.push({
      key,
      place,
      held: holds.filter((h) => h.key === key && h.to === null),
      people: Math.max(1, trace.refugee!.people ?? 1),
    });
  }
  return out;
}

/** Náklad v ruce karavany – jen kladné položky. */
function cargoOf(c: MerchantCaravan): TradeGoods {
  const out: TradeGoods = {};
  for (const [good, amount] of Object.entries(c.cargo ?? {}) as [keyof TradeGoods, number][]) {
    if (amount > 0) out[good] = amount;
  }
  return out;
}
