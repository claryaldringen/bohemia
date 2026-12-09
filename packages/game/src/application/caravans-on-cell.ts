import { milliDayAt, realTimeOfMilliDay, type WorldClock } from '../domain/calendar';
import { sameCell, type GridCell } from '../domain/village/people/world-grid';
import type { TradeGoods } from '../domain/village/types';
import {
  CARAVAN_MAP_MILLI_DAYS,
  CARAVAN_STOP_MILLI_DAYS,
  caravanGraph,
  caravanOutsideMaps,
  caravanOutsideMilliDays,
  caravanOutsideStart,
  caravanPlanCells,
  mapEnterBefore,
  mapMilliDaysAt,
  type CaravanPlan,
} from '../domain/world';
import type { CaravanRepository, MerchantCaravan } from './caravans';
import { caravanMapMilliDays, caravanMapStops } from './step-caravans';
import { caravanClock, cellCaravanHolds } from './caravan-presence';
import { caravanKnownSick } from './caravan-tidings';
import type { JourneyRepository } from './journeys';

// Karavany kupců ve scéně vsi (docs/code/scene-village.md – Karavany kupců ve scéně; Martin
// 5. 12. 2026: „Chci, aby se karavany reálně zobrazovaly“): kde jsou karavany světa karavan
// (`stepCaravans`) ve skutečném okamžiku – čistě z uloženého stavu, nic se neukládá. Krok světa
// zpracuje vjezdy celého dne naráz, takže uložená karavana bývá napřed (`milliDay` je až zítra) –
// kde je teď, se dopočte zpět po jejím plánu; zaostává-li krok (worker stál), dopředu bez
// rozhodnutí na mapách.

/** Karavana kupců na mapě – kudy a kdy jede (skutečný čas). */
export interface CaravanOnCell {
  /** Klíč karavany (`caravan:<rok>:<i>`). */
  key: string;
  /** Mapa, ze které přijela – strana vjezdu. */
  prev: GridCell;
  /** Mapa, na kterou jede – strana výjezdu. */
  next: GridCell;
  /** Kdy vjela (vjede) na mapu – ms skutečného času. */
  enterMs: number;
  /** Kdy z mapy vyjede – ms skutečného času. */
  exitMs: number;
  /** Stojí u zatopeného brodu na kraji mapy a vjede až v `enterMs`. */
  waiting: boolean;
  /**
   * Jak dlouho (ms) z doby na mapě stojí ve vsi, kde dělá tržní den (markets.md – Dálkové karavany,
   * Den ve vsi); chybí – projede bez zastávky.
   */
  stayMs?: number;
  /**
   * Kam jede (panel karavany – markets.md, Dálkové karavany – Panel karavany): nejstarší ves
   * nejbližší mapy se zastávkou od této mapy včetně (ve vsi se zastávkou je to ona); chybí – už
   * žádná, jede ven ze světa.
   */
  toVillageId?: string;
  /**
   * Co veze (panel karavany – markets.md, Dálkové karavany – Panel karavany; plán kupecké ekonomiky
   * 2026-12-06, Úloha 3b): náklad v ruce karavany (`MerchantCaravan.cargo`) – co právě drží kupci
   * ve vsích, se vrátí vyúčtováním; měšec ne (panel podle schváleného návrhu – návrh Clauda).
   * Chybí – nic neveze.
   */
  cargo?: TradeGoods;
  /**
   * Stojí v boji – přepadla ji skupina výpravy (plán 2026-12-06-groups – Úloha B14); scéna ji
   * nekreslí, kreslí ji boj. Chybí – jede.
   */
  held?: true;
}

/** Náklad karavany pro panel – jen kladné položky; prázdný – null. */
function cargoOf(c: MerchantCaravan): TradeGoods | null {
  const out: TradeGoods = {};
  for (const [good, amount] of Object.entries(c.cargo ?? {}) as [keyof TradeGoods, number][]) {
    if (amount > 0) out[good] = amount;
  }
  return Object.keys(out).length > 0 ? out : null;
}

export interface CaravansOnCellDeps {
  /** `raids` – uprchlí kupci (`travellersOnCell`); chybí – žádní. */
  caravans: Pick<CaravanRepository, 'active' | 'maps'> & Partial<Pick<CaravanRepository, 'raids'>>;
  worldSeed: number;
  /** Hodiny světa (jako worker) – ne posun času hráče. */
  world: WorldClock;
  /**
   * Výpravy na mapě – zdržení karavan bojem (`cellCaravanHolds`, Úloha B14): v boji karavana stojí,
   * přepadená chybí. Bez nich jede podle plánu.
   */
  journeys?: Pick<JourneyRepository, 'onCell' | 'checkpoint'>;
}

/** Kus plánu: mapa spojení (s předchozí a další mapou), nebo cesta za hranicí (`cell` null). */
interface Stop {
  readonly leg: number;
  /** Index mapy na spojení; za hranicí −1. */
  readonly index: number;
  readonly cell: GridCell | null;
  readonly prev: GridCell | null;
  readonly next: GridCell | null;
  /** Tisíciny dne přejezdu mapy bez sněhu (za hranicí 0). */
  readonly crossing: number;
  /** Mapy cesty za hranicí (`caravanOutsideMaps`; na mapě 0). */
  readonly outsideMaps: number;
  /** Tisíciny dne ve vsi se zastávkou (0 – projede). */
  readonly stay: number;
}

/**
 * Tisíciny dne kusu vstoupeného v `enter` – den ve vsi a přejezd, v zimě sněhem (jako krok karavan:
 * sníh podle vjezdu na mapu – travel.md, Pravidla 1, sníh).
 */
function durFrom(stop: Stop, enter: number): number {
  return stop.cell === null
    ? caravanOutsideMilliDays(stop.outsideMaps, enter)
    : stop.stay + mapMilliDaysAt(stop.crossing, enter);
}

/** Vjezd na kus, z něhož karavana vyjede v `exit` – opak `durFrom` (`mapEnterBefore`). */
function enterBefore(stop: Stop, exit: number): number {
  return stop.cell === null
    ? caravanOutsideStart(stop.outsideMaps, exit)
    : mapEnterBefore(stop.crossing, exit - stop.stay);
}

const cellKey = (c: GridCell): string => `${c.x},${c.y}`;

/** Mapa za `cell` ve směru od `from` (rovně dál) – když spojení dál nevede. */
function beyond(cell: GridCell, from: GridCell): GridCell {
  return { x: 2 * cell.x - from.x, y: 2 * cell.y - from.y };
}

/** Plán jako řada kusů v pořadí jízdy; čas přejezdu map podle `milliDays`, den ve vsi `stay`. */
function stopsOf(
  worldSeed: number,
  plan: CaravanPlan,
  milliDays: (cell: GridCell) => number,
  stay: (cell: GridCell) => number,
): Stop[] {
  const graph = caravanGraph(worldSeed);
  const pathOf = (leg: { block: GridCell; dir: 'E' | 'N' }): readonly GridCell[] =>
    graph.edges.get(`${leg.block.x},${leg.block.y},${leg.dir}`)?.path ?? [];
  const stops: Stop[] = [];
  plan.legs.forEach((leg, i) => {
    if (leg.kind === 'outside') {
      const maps = caravanOutsideMaps(worldSeed, leg.fromGate, leg.toGate) ?? 0;
      stops.push({
        leg: i,
        index: -1,
        cell: null,
        prev: null,
        next: null,
        crossing: 0,
        outsideMaps: maps,
        stay: 0,
      });
      return;
    }
    const path = pathOf(leg);
    const step = leg.to >= leg.from ? 1 : -1;
    const following = plan.legs[i + 1];
    const nextLeg = following?.kind === 'trail' ? pathOf(following) : null;
    for (let j = leg.from + step; step > 0 ? j <= leg.to : j >= leg.to; j += step) {
      const cell = path[j];
      if (cell === undefined) continue;
      let next = path[j + step] ?? null;
      // na uzlu jede karavana dál jiným spojením
      if (j === leg.to && nextLeg !== null && following?.kind === 'trail') {
        const fStep = following.to >= following.from ? 1 : -1;
        next = nextLeg[following.from + fStep] ?? next;
      }
      const days = stay(cell);
      stops.push({
        leg: i,
        index: j,
        cell,
        prev: path[j - step] ?? null,
        next,
        crossing: milliDays(cell),
        outsideMaps: 0,
        stay: days,
      });
    }
  });
  return stops;
}

/** Kus, na kterém karavana stojí (`at`); null – bod v plánu není. */
function currentStop(c: MerchantCaravan, stops: readonly Stop[]): number {
  return stops.findIndex((s) =>
    c.at.kind === 'gate'
      ? s.leg === c.leg && s.cell === null
      : s.leg === c.leg && s.index === c.at.index,
  );
}

/** Kde karavana je – mapa, sousedé, vjezd a výjezd v tisícinách dne. */
export interface CaravanPlace {
  readonly cell: GridCell;
  readonly prev: GridCell;
  readonly next: GridCell;
  readonly enter: number;
  readonly exit: number;
  readonly waiting: boolean;
  /** Tisíciny dne ve vsi se zastávkou (v `enter` … `exit`; 0 – projede). */
  readonly stay: number;
  /** Nejbližší mapa se zastávkou od této mapy včetně (panel karavany); chybí – už žádná. */
  readonly ahead?: GridCell;
}

/**
 * Mapa kusu s doplněnými sousedy (kraj spojení – rovně dál) a nejbližší mapou se zastávkou od něj
 * (`rest` – kusy plánu od tohoto včetně).
 */
function placed(
  stop: Stop,
  enter: number,
  exit: number,
  waiting: boolean,
  rest: readonly Stop[],
): CaravanPlace | null {
  const cell = stop.cell;
  if (cell === null) return null;
  const prev = stop.prev ?? (stop.next ? beyond(cell, stop.next) : null);
  const next = stop.next ?? (stop.prev ? beyond(cell, stop.prev) : null);
  if (prev === null || next === null) return null;
  const ahead = [stop, ...rest.slice(1)].find((s) => s.stay > 0 && s.cell !== null)?.cell;
  return {
    cell,
    prev,
    next,
    enter,
    exit,
    waiting,
    stay: stop.stay,
    ...(ahead ? { ahead } : {}),
  };
}

/**
 * Kde je karavana v herním čase `t` (tisíciny dne): mapa, odkud a kam jede, vjezd a výjezd; za
 * hranicí, mimo známý plán nebo už pryč null. Čeká-li u brodu (`waitUntil`), stojí na kraji mapy
 * brodu až do opadnutí vody (dřívější příjezd stav nenese – návrh Clauda). Těsně po otočení
 * (`reentry`) jela před vjezdem zpět po téže mapě opačně a na ni vjede bez zastávky (jako krok).
 * `stay` – tisíciny dne ve vsi mapy (den ve vsi se zastávkou; bez něj 0).
 */
export function caravanPlaceAt(
  c: MerchantCaravan,
  t: number,
  worldSeed: number,
  milliDays: (cell: GridCell) => number,
  stay: (cell: GridCell) => number = () => 0,
): CaravanPlace | null {
  const stops = stopsOf(worldSeed, c.plan, milliDays, stay);
  let p = currentStop(c, stops);
  if (p < 0) return null;
  if (c.reentry === true && t >= c.milliDay) {
    const s = stops[p]!;
    stops[p] = { ...s, stay: 0 };
  }
  let enter = c.milliDay;
  const at = (q: number, from: number, waiting: boolean): CaravanPlace | null =>
    placed(stops[q]!, from, from + durFrom(stops[q]!, from), waiting, stops.slice(q));
  if (c.waitUntil !== undefined && t < enter) return at(p, enter, true);
  if (t >= enter) {
    while (t >= enter + durFrom(stops[p]!, enter)) {
      enter += durFrom(stops[p]!, enter);
      p++;
      if (p >= stops.length) return null;
    }
    return at(p, enter, false);
  }
  while (t < enter) {
    if (p === 0) {
      const first = stops[0]!;
      if (c.reentry !== true || first.cell === null) return null;
      // před otočením jela po téže mapě k mapě, kde se otočila (`prev` nového plánu)
      const from = enterBefore(first, enter);
      if (t < from) return null;
      // na mapě před otočením se nestojí – ves se zastávkou až po vjezdu zpět
      const turned = { ...first, prev: first.next, next: first.prev, stay: 0 };
      return placed(turned, from, enter, false, stops);
    }
    p--;
    enter = enterBefore(stops[p]!, enter);
  }
  return at(p, enter, false);
}

/**
 * Karavany kupců na mapě `cell` ve skutečném okamžiku `nowMs` (hodiny světa): odkud a kam jedou,
 * kdy vjely a vyjedou (ms) a zda stojí u brodu. Fakta map (`maps()`) se čtou, jen když přes mapu
 * vede plán některé karavany.
 */
export async function caravansOnCell(
  deps: CaravansOnCellDeps,
  cell: GridCell,
  nowMs: number,
): Promise<CaravanOnCell[]> {
  if (nowMs < deps.world.startMs || nowMs >= deps.world.endMs) return [];
  const all = await deps.caravans.active();
  const near = all.filter((c) =>
    caravanPlanCells(deps.worldSeed, c.plan).some((p) => sameCell(p, cell)),
  );
  if (near.length === 0) return [];
  const [rows, holds] = await Promise.all([
    deps.caravans.maps(),
    deps.journeys ? cellCaravanHolds(deps.journeys, cell) : Promise.resolve([]),
  ]);
  const speeds = new Map(rows.map((r) => [cellKey(r.cell), caravanMapMilliDays(r)]));
  const milliDays = (c: GridCell): number => speeds.get(cellKey(c)) ?? CARAVAN_MAP_MILLI_DAYS;
  const stops = new Map(rows.map((r) => [cellKey(r.cell), caravanMapStops(r)]));
  const t = milliDayAt(nowMs, deps.world);
  const out: CaravanOnCell[] = [];
  for (const c of near) {
    // zdržení bojem (Úloha B14): čas karavany stojí v boji, přepadená zmizela
    const tc = caravanClock(c, holds, t);
    if (tc === null) continue;
    // den ve vsi – mapa, kde je ves se zastávkou, o jejímž moru karavana neví (jako krok –
    // `tradesAt`; každá karavana jen sama – news.md – Mor, bod 4); nejstarší taková ves mapy je cíl
    // v panelu karavany
    const sick = caravanKnownSick(c);
    const stopVillage = (m: GridCell): string | undefined =>
      (stops.get(cellKey(m)) ?? []).find((v) => !sick.has(v));
    const stay = (m: GridCell): number =>
      stopVillage(m) !== undefined ? CARAVAN_STOP_MILLI_DAYS : 0;
    const place = caravanPlaceAt(c, tc, deps.worldSeed, milliDays, stay);
    const shift = t - tc;
    const held = holds.some((h) => h.key === c.key && h.to === null && t >= h.from);
    if (place === null || !sameCell(place.cell, cell)) continue;
    const exitMs = realTimeOfMilliDay(place.exit + shift, deps.world);
    const cargo = cargoOf(c);
    out.push({
      key: c.key,
      prev: place.prev,
      next: place.next,
      enterMs: realTimeOfMilliDay(place.enter + shift, deps.world),
      exitMs,
      waiting: place.waiting,
      ...(place.stay > 0
        ? { stayMs: exitMs - realTimeOfMilliDay(place.exit + shift - place.stay, deps.world) }
        : {}),
      ...(place.ahead && stopVillage(place.ahead) !== undefined
        ? { toVillageId: stopVillage(place.ahead)! }
        : {}),
      ...(cargo ? { cargo } : {}),
      ...(held ? { held: true as const } : {}),
    });
  }
  return out;
}
