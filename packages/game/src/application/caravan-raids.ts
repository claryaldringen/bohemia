import { deriveSeed } from '../domain/landscape/random';
import { sameCell, type GridCell } from '../domain/village/people/world-grid';
import {
  cellDistance,
  planCaravanRoute,
  TIDINGS,
  TRAVEL_MAP_MILLI_DAYS,
  turnAway,
  type CaravanPlan,
  type CaravanWorldView,
  type TidingFact,
} from '../domain/world';
import { cellsToward } from '../domain/world/description/report';
import { tidingKey } from '../domain/world/tidings';
import type { CaravanHold } from './caravan-presence';
import type { CaravanMapRow, MerchantCaravan } from './caravans';

// Přepadení karavany (news.md – Přepadení karavany; plán zpráv 2026-12-08 – Úloha 4; Martin
// 8. 12. 2026): na mapě přepadení zůstanou stopy (`caravan_raid`), kupec, který z boje utekl nebo ho
// skupina nechala, jde po mapách do nejbližší vsi a řekne to tam (Martin 8. 12. 2026: „Ano. Karavana
// je normální skupina lidí a vozů“ – je vidět a útočníci ho mohou dohonit a chytit), a karavana,
// která zprávu zná, si naplánuje cestu mimo mapu přepadení. Čistá pravidla – krok světa karavan
// (`stepCaravans`) je volá, úložiště je v `CaravanRepository`.

/** Klíč uprchlého kupce ve světě karavan – cíl Útoku a zdržení bojem jako u karavany. */
export const refugeeKey = (caravanKey: string): string => `refugee:${caravanKey}`;

/** Je klíč uprchlého kupce? (Jinak karavana.) */
export const isRefugeeKey = (key: string): boolean => key.startsWith('refugee:');

/**
 * Uprchlý kupec (news.md – Přepadení karavany, bod 1): jde pěšky tempem cest mezi vsemi
 * (`TRAVEL_MAP_MILLI_DAYS` na mapu) po mapách `cells` od mapy přepadení po mapu cílové vsi – na mapě
 * přepadení od místa boje (střed mapy) k jejímu okraji, mapami mezi celými, na mapě vsi k vsi
 * (střed mapy). Vyrazí v `start` (konec boje, herní tisíciny dne).
 */
export interface CaravanRefugee {
  villageId: string;
  cells: GridCell[];
  start: number;
  /** Kolik kupců jde (`JourneyCaravanRaid.fled`) – jdou spolu a brání se spolu. Chybí – 1. */
  people?: number;
  /** Zdržení boji s útočníky, která krok světa už započetl (tisíciny dne). Chybí – 0. */
  delay?: number;
  /** Započtená zdržení (`CaravanHold.id`). Chybí – žádná. */
  holds?: string[];
  /** Útočníci ho dohonili a chytili – zprávu nedonese. */
  caught?: true;
  /** Došel do vsi a zprávu řekl. */
  delivered?: true;
}

/** Bod na mapě (m, osy mapy – střed mapy `{ x: 0, z: 0 }`, sever = +z). */
export interface MapSpot {
  x: number;
  z: number;
}

/** Stopy přepadení karavany `key` na mapě `cell` ze dne `day` (`caravan_raid`). */
export interface CaravanRaidTrace {
  key: string;
  cell: GridCell;
  day: number;
  /**
   * Místo boje na mapě (m, celé metry – `JourneyCaravanRaid.at`): stopy uvidí jen ten, kdo projde
   * do `TIDINGS.traceReachM` (news.md – Přepadení karavany, bod 2). Chybí u stop z doby před
   * 8. 12. 2026 – ty vidí každý, kdo mapou projde (do roka zmizí).
   */
  at?: MapSpot;
  /** Uprchlý kupec; chybí – nikdo neutekl (jen stopy). */
  refugee?: CaravanRefugee;
}

/** Zpráva o přepadení – jen místo a den (Martin 8. 12. 2026: „Ano, jen místo a den“). */
export function raidFact(
  trace: Pick<CaravanRaidTrace, 'cell' | 'day'>,
): Extract<TidingFact, { kind: 'raid' }> {
  return { kind: 'raid', cell: { x: trace.cell.x, y: trace.cell.y }, day: trace.day };
}

/** Platí zpráva o přepadení ze dne `raidDay` ve dni `day`? (Rok – Martin 8. 12. 2026.) */
export function raidValid(raidDay: number, day: number): boolean {
  return raidDay <= day && day <= raidDay + TIDINGS.raidDays;
}

/** Vzdálenost bodu `p` od lomené čáry `path` (m); prázdná čára – nekonečno, jeden bod – k němu. */
export function distanceToPath(path: readonly MapSpot[], p: MapSpot): number {
  let best = Infinity;
  for (let i = 0; i < path.length; i++) {
    const a = path[i]!;
    const b = path[i + 1] ?? a;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len2 = dx * dx + dz * dz;
    const f = len2 > 0 ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / len2)) : 0;
    const ex = a.x + dx * f - p.x;
    const ez = a.z + dz * f - p.z;
    best = Math.min(best, Math.sqrt(ex * ex + ez * ez));
  }
  return best;
}

/**
 * Stopy na mapě `cell`, které ve dni `day` ještě jsou (od dne přepadení `TIDINGS.raidDays` dní)
 * a které vidí ten, kdo jde mapou po `path` (news.md – Přepadení karavany, bod 2; Martin 8. 12.
 * 2026): místo boje do `TIDINGS.traceReachM` od cesty. Stopa bez místa (starší) i nositel bez
 * cesty po mapě (`path` null) – celá mapa.
 */
export function raidTracesOn(
  traces: readonly CaravanRaidTrace[],
  cell: GridCell,
  day: number,
  path: readonly MapSpot[] | null = null,
): CaravanRaidTrace[] {
  return traces.filter(
    (t) =>
      sameCell(t.cell, cell) &&
      raidValid(t.day, day) &&
      (t.at === undefined || path === null || distanceToPath(path, t.at) <= TIDINGS.traceReachM),
  );
}

/**
 * Zprávy nositele `known` a přepadení ze stop na mapách cesty z `from` do `to` (`cellsToward` – bez
 * výchozí mapy, s cílovou), které ve dni odchodu `day` platí (news.md – Přepadení karavany, bod 2;
 * plán zpráv – Úloha 5): výprava na trh, posel i zásilka jdou mezi vsemi bez cesty po mapě –
 * `raidTracesOn` s `path` null (celá mapa, Úloha 4). Přepadení, které nositel už zná, se nepřidá.
 */
export function withRouteRaids(
  known: readonly TidingFact[],
  traces: readonly CaravanRaidTrace[],
  from: GridCell,
  to: GridCell,
  day: number,
): TidingFact[] {
  const facts = new Map(known.map((f) => [tidingKey(f), f] as const));
  for (const cell of cellsToward(from, to)) {
    for (const trace of raidTracesOn(traces, cell, day)) {
      const fact = raidFact(trace);
      if (!facts.has(tidingKey(fact))) facts.set(tidingKey(fact), fact);
    }
  }
  return [...facts.values()];
}

/** Mapy cesty od `from` do `to` po krocích mřížkou v 8 směrech (napřed šikmo) – obě včetně. */
function walkCells(from: GridCell, to: GridCell): GridCell[] {
  const out: GridCell[] = [{ x: from.x, y: from.y }];
  let { x, y } = from;
  while (x !== to.x || y !== to.y) {
    x += Math.sign(to.x - x);
    y += Math.sign(to.y - y);
    out.push({ x, y });
  }
  return out;
}

/**
 * Kam uprchlý kupec jde (news.md – Přepadení karavany, bod 1): nejbližší živá ves – nejméně map
 * Čebyševovy vzdálenosti od mapy přepadení, při shodě los ze seedu světa a klíče karavany (návrh
 * Clauda); cesta po mapách k ní (`cells`, včetně obou konců). Žádná živá ves – null.
 */
export function refugeeTarget(
  maps: readonly CaravanMapRow[],
  cell: GridCell,
  worldSeed: number,
  key: string,
): { villageId: string; cells: GridCell[] } | null {
  let best = Infinity;
  let near: { villageId: string; cell: GridCell }[] = [];
  for (const row of maps) {
    const d = cellDistance(row.cell, cell);
    if (d > best) continue;
    const live = row.villages.filter((v) => !v.asleep);
    if (live.length === 0) continue;
    if (d < best) {
      best = d;
      near = [];
    }
    for (const v of live) near.push({ villageId: v.id, cell: row.cell });
  }
  if (near.length === 0) return null;
  near.sort((a, b) => (a.villageId < b.villageId ? -1 : a.villageId > b.villageId ? 1 : 0));
  const pick = near[deriveSeed(worldSeed, `refugee:${key}`) % near.length]!;
  return { villageId: pick.villageId, cells: walkCells(cell, pick.cell) };
}

/** Tisíciny dne cesty uprchlíka po `maps` mapách (půl mapy přepadení + mapy mezi + půl mapy vsi). */
function walkMilli(maps: number): number {
  return Math.max(0, maps - 1) * TRAVEL_MAP_MILLI_DAYS;
}

/** Kdy uprchlík dojde do vsi (tisíciny dne) – po započtených zdrženích. */
export function refugeeArrival(r: CaravanRefugee): number {
  return r.start + (r.delay ?? 0) + walkMilli(r.cells.length);
}

/**
 * Kde uprchlík na své cestě je: mapa `cell` (index `index` v `cells`), odkud na ni přišel (`prev`;
 * mapa přepadení – null, vychází od místa boje) a kam jde (`next`; mapa vsi – null, jde do vsi),
 * okno mapy `enter`–`exit` (tisíciny dne; půlmapy půl okna) a podíl osy od strany `prev` ke straně
 * `next` (`along` – na mapě přepadení od půlky, na mapě vsi do půlky).
 */
export interface RefugeePlace {
  cell: GridCell;
  index: number;
  prev: GridCell | null;
  next: GridCell | null;
  enter: number;
  exit: number;
  along: number;
}

/**
 * Místo uprchlíka v jeho čase `t` (herní tisíciny dne po zdrženích – `refugeeClock`): před
 * vyrazením, po příchodu do vsi, chycený, nebo bez cesty (přepadení na mapě vsi – doběhne hned) null.
 */
export function refugeePlaceAt(r: CaravanRefugee, t: number): RefugeePlace | null {
  const n = r.cells.length - 1;
  const base = r.start + (r.delay ?? 0);
  if (r.caught || n < 1 || t < base || t >= refugeeArrival(r)) return null;
  const half = TRAVEL_MAP_MILLI_DAYS / 2;
  const walked = t - base;
  const index =
    walked < half ? 0 : Math.min(n, 1 + Math.floor((walked - half) / TRAVEL_MAP_MILLI_DAYS));
  const enter = index === 0 ? base : base + half + (index - 1) * TRAVEL_MAP_MILLI_DAYS;
  const exit = index === 0 || index === n ? enter + half : enter + TRAVEL_MAP_MILLI_DAYS;
  const f = Math.min(1, Math.max(0, (t - enter) / (exit - enter)));
  const along = index === 0 ? 0.5 + f / 2 : index === n ? f / 2 : f;
  const cell = r.cells[index]!;
  return {
    cell: { x: cell.x, y: cell.y },
    index,
    prev: index === 0 ? null : { ...r.cells[index - 1]! },
    next: index === n ? null : { ...r.cells[index + 1]! },
    enter,
    exit,
    along,
  };
}

/**
 * Čas uprchlíka karavany `trace` v herním čase `t` po zdrženích `holds` (jen jeho, ještě
 * nezapočtených – `CaravanRefugee.holds`): běžící boj čas zastaví v `from`, skončený nezapočtený ho
 * vrátí o délku boje. Chycený – null (jako přepadená karavana – `caravanClock`).
 */
export function refugeeClock(
  trace: CaravanRaidTrace,
  holds: readonly CaravanHold[],
  t: number,
): number | null {
  const r = trace.refugee;
  if (r === undefined || r.caught) return null;
  const key = refugeeKey(trace.key);
  const done = new Set(r.holds ?? []);
  let clock = t;
  for (const h of holds) {
    if (h.key !== key || done.has(h.id) || t < h.from) continue;
    if (caughtBy(h)) return null;
    clock -= Math.min(t, h.to ?? t) - h.from;
  }
  return clock;
}

/** Chytilo uprchlíka zdržení `h`? Útočníci boj vyhráli a nikdo z boje neutekl. */
export function caughtBy(h: CaravanHold): boolean {
  return h.robbed && h.to !== null && (h.fled ?? 0) === 0;
}

/**
 * Zdržení uprchlíků boji výprav (mutuje stopy): běžící boj – uprchlík stojí (`frozen` – zprávu
 * v kroku nedonese); skončený nezapočtený – chycený (`caughtBy`), jinak dojde o dobu boje později
 * (`delay`, idempotentně přes `holds`). Vrátí změněné stopy a klíče stojících.
 */
export function applyRefugeeHolds(
  traces: readonly CaravanRaidTrace[],
  holds: readonly CaravanHold[],
): { changed: CaravanRaidTrace[]; frozen: Set<string> } {
  const changed: CaravanRaidTrace[] = [];
  const frozen = new Set<string>();
  const byKey = new Map(traces.map((t) => [refugeeKey(t.key), t]));
  for (const h of holds) {
    const trace = byKey.get(h.key);
    const r = trace?.refugee;
    if (trace === undefined || r === undefined || r.caught || r.delivered) continue;
    if ((r.holds ?? []).includes(h.id)) continue;
    if (h.to === null) {
      frozen.add(trace.key);
      continue;
    }
    if (caughtBy(h)) r.caught = true;
    else r.delay = (r.delay ?? 0) + Math.max(0, h.to - h.from);
    (r.holds ??= []).push(h.id);
    if (!changed.includes(trace)) changed.push(trace);
  }
  return { changed, frozen };
}

/** Mapy přepadení, které karavana `c` ve dni `day` zná a které ještě platí – klíče `x,y`. */
function knownRaidCells(c: Pick<MerchantCaravan, 'tidings'>, day: number): Set<string> {
  const out = new Set<string>();
  for (const t of c.tidings ?? []) {
    if (t.fact.kind === 'raid' && t.since <= day && raidValid(t.fact.day, day)) {
      out.add(`${t.fact.cell.x},${t.fact.cell.y}`);
    }
  }
  return out;
}

/**
 * Karavana se mapě přepadení vyhne (news.md – Přepadení karavany, bod 4; Martin 8. 12. 2026): zná-li
 * `c` platné přepadení na mapách `ahead` (zbytek plánu za mapou, na které stojí – `here`), nový plán
 * z bodu `c.at` k cílové bráně mimo mapy přepadení (`avoidCells`, mapa `here` ne); bez takové cesty se
 * otočí a vyjede jinou branou (`turnAway` – jako před mýtem dražším než cesta zpět; návrh Clauda,
 * `turned`). Nic na zbytku cesty, nebo ani otočit se nejde – null (jede dál).
 */
export function avoidKnownRaids(
  view: CaravanWorldView,
  c: Pick<MerchantCaravan, 'tidings' | 'at' | 'toGate'>,
  day: number,
  ahead: readonly GridCell[],
  here: GridCell | null = null,
): { plan: CaravanPlan; toGate: number; turned: boolean } | null {
  const known = knownRaidCells(c, day);
  if (here) known.delete(`${here.x},${here.y}`);
  if (known.size === 0 || !ahead.some((cell) => known.has(`${cell.x},${cell.y}`))) return null;
  const avoiding: CaravanWorldView = { ...view, avoidCells: known };
  const plan = planCaravanRoute(avoiding, c.at, c.toGate);
  if (plan !== null) return { plan, toGate: c.toGate, turned: false };
  if (here === null) return null;
  const away = turnAway(avoiding, c.at, c.toGate, here);
  return away ? { ...away, turned: true } : null;
}
