import { dateOfDayIndex } from '../domain/calendar';
import type { Landscape } from '../domain/landscape';
import { CARAVAN_DAY_KG } from '../domain/landscape/premium/value';
import {
  CARAVANS,
  FLOODED_FORDS,
  MARKET,
  PLAGUE,
  caravanPurse,
  contagionSeed,
  fordsClosedOn,
  isPlagueCaravan,
  type NewVillageEvent,
  type TradeGoods,
  type VillageEventBody,
} from '../domain/village';
import { sameCell, type GridCell } from '../domain/village/people/world-grid';
import { caravanMapPath, patrolPasses, patrolVerdict, tollPlaceOf } from '../domain/war';
import {
  CARAVAN_MAP_MILLI_DAYS,
  CARAVAN_STOP_MILLI_DAYS,
  caravanDepartures,
  entryGateOf,
  caravanFordOpenFrom,
  caravanGraph,
  caravanOutsideMaps,
  caravanOutsideMilliDays,
  caravanTraversedCells,
  cellWeatherSeed,
  decideAtFord,
  decideAtToll,
  insideWorld,
  planCaravanRoute,
  trailFords,
  trailStreamFords,
  type CaravanDeparture,
  type CaravanLeg,
  type CaravanMapFacts,
  type CaravanPlan,
  type CaravanPoint,
  type CaravanWorldView,
  type CellReport,
  type CellSnapshot,
  type Tiding,
  type TidingPlace,
  mapMilliDaysAt,
  villageCrossingMilliDays,
  mergeTidings,
  TIDINGS,
} from '../domain/world';
import {
  caravanAtStop,
  caravanEntryTidings,
  caravanKnownSick,
  caravanSeesPlague,
  withCaravanTidings,
} from './caravan-tidings';
import {
  applyRefugeeHolds,
  avoidKnownRaids,
  raidFact,
  raidTracesOn,
  refugeeArrival,
  refugeeTarget,
  type CaravanRaidTrace,
} from './caravan-raids';
import {
  caravanEaters,
  freeLoadKg,
  handOutCargo,
  settleHanded,
  splitCargo,
  stopShare,
  tollShares,
  wholePurse,
  withPurse,
  caravanStopGain,
} from './caravan-trade';
import type {
  CaravanMapRow,
  CaravanMapVillage,
  CaravanRepository,
  CellLandscapeLookup,
  MerchantCaravan,
} from './caravans';
import type { CaravanHold } from './caravan-presence';
import type { VillageInbox } from './inbox';
import type { PatrolPoint, PatrolRepository } from './patrols';
import type { WorldDirectory } from './world-directory';
import { snapshotsOn, type WorldReportRepository } from './world-reports';

// Krok světa dálkových karavan (markets.md – Mýto a cesty karavan; plán mostů 2026-12-04 –
// Rozhodnutí plánu 1, 4–7, 9–11, 21–23, Úloha 5): odjezdy roku (`caravanDepartures`), pohyb po
// mapách v tisícinách dne tempem výprav a den ve vsi se zastávkou (markets.md – Dálkové karavany,
// Tempo výprav a Den ve vsi; Martin 5. 12. 2026), mýto a zatopené brody na mapě, kam karavana
// vjíždí, a zápisy do schránek vsí na trase. Den po dni a v jednom dni podle času vjezdu (a klíče) – výsledek nezávisí na tom,
// po kolika dnech se krok pustí. Fakta map (vsi, rychlost, mor) a hlídky jsou ty z okamžiku kroku.
// Mýto vybírají hlídky (docs/design/patrols.md – Rozhodnutí plánu 6; plán 2026-12-05-patrols –
// Úloha 4) – registr se čte jednou za krok.
// Mor (plán nákaz 2026-12-04 – Rozhodnutí plánu 3 a 9, Úloha 6): karavana roku vlny ho nese od
// vjezdu, nakazí se ve vsi s morem a kupci si takovou ves pamatují – tržní den v ní nedělají.
// Měšec (plán kupecké ekonomiky 2026-12-06 – Rozhodnutí plánu 4, 5, 7 a 12, Úloha 2b): karavana
// vjede s `caravanPurse()`, každé vsi s tržním dnem dá díl zastávky, mýto platí z měšce a díly
// se jí vracejí vyúčtováním ze souhrnu vsi na začátku kroku (`settleHanded`).

/** Cena dne cesty karavany v mincích (Rozhodnutí plánu 3): jídlo a krmení dne ÷ kurz obilí. */
export const CARAVAN_DAY_COINS = CARAVAN_DAY_KG / MARKET.grainKgPerCoin;

/**
 * První krok světa karavan dopočte tolik dní zpět bez zápisů, mýt a povodní – karavany, které by
 * v tu chvíli byly na cestě (návrh Clauda; svět spuštěný 1. 1. 500 rozjezd nemá – den 0). Tempem
 * výprav trvá nejdelší cesta prázdným světem ≈ 5,3 roku (měření 5. 12. 2026, svět 1: 1 927 dní,
 * medián 1 369) – rozjezd 6 let, ať je svět při prvním kroku plný.
 */
export const CARAVAN_WARMUP_DAYS = 6 * 365;

/** Kolikrát se karavana smí za den otočit – pojistka proti přelévání tam a zpět (návrh Clauda). */
const MAX_TURNS_PER_DAY = 8;

/** Strop paměti brodů přes potok (mapy) – pak se vyprázdní. */
const STREAM_FORD_MEMORY_LIMIT = 50_000;

export interface StepCaravansDeps {
  readonly caravans: CaravanRepository;
  readonly inbox: Pick<VillageInbox, 'post'>;
  readonly worldSeed: number;
  /**
   * Krajina mapy pro brody přes potok (jen mapa na trase v den stojící vody) a pro osu stezky u
   * hlídek (jen mapa s hlídkou, která chce poplatek, když na ni karavana vjíždí).
   */
  readonly cellLandscape: CellLandscapeLookup;
  /** Registr hlídek – body na mapách spojení grafu karavan se čtou jednou za krok. */
  readonly patrols: Pick<PatrolRepository, 'onCells'>;
  /**
   * Paměť brodů přes potok mezi kroky (sídlo `s:<id>`, prázdná mapa `c:x,y`) – worker ji drží,
   * krajina mapy se tak zjišťuje jednou. Chybí – jen na jeden krok.
   */
  readonly streamFords?: Map<string, boolean>;
  /**
   * Vyprávění kupců (world-description.md – Odkud rod o světě ví; plán popisu světa 2026-12-04 –
   * Rozhodnutí plánu 5, Úloha 7): zastávka zapíše rodům vsí zprávy `merchants` o mapách cesty
   * karavany. Bez úložiště zpráv nebo adresáře rodů se nezapíše nic a krok je beze změny.
   */
  readonly worldReports?: Pick<
    WorldReportRepository,
    'merge' | 'settlementsOn' | 'housesOfVillages'
  >;
  readonly worldDirectory?: Pick<WorldDirectory, 'entriesOf'>;
  /**
   * Zdržení karavan boji výprav (přepadení – plán 2026-12-06-groups, Úloha B14;
   * `journeyCaravanHolds`): karavana v běžícím boji v kroku stojí, po boji vjede na další mapy o dobu
   * boje později, přepadená svět opustí. Chybí – žádná.
   */
  readonly holds?: () => Promise<readonly CaravanHold[]>;
}

export interface StepCaravansResult {
  /** Spočtené dny (včetně); nic pozadu null. */
  readonly days: { readonly from: number; readonly to: number } | null;
  /** Karavany, které v kroku vjely do světa. */
  readonly departed: number;
  /** Karavany, které v kroku svět opustily. */
  readonly gone: number;
  /** Karavany na cestě po kroku. */
  readonly active: number;
  /** Zápisy do schránek vsí (i ty, které už ve schránce byly – `ref`). */
  readonly posts: number;
  /** Krajiny map zjišťované kvůli brodu přes potok a ose stezky u hlídek. */
  readonly landscapes: number;
  /** Krok mezitím uložil někdo jiný – nic se neuložilo. */
  readonly raced: boolean;
  /** Zprávy kupců zapsané rodům (po sloučení v kroku – rod a mapa nejvýš jednou). */
  readonly reports: number;
}

const cellKey = (c: GridCell): string => `${c.x},${c.y}`;
const edgeKey = (leg: { block: GridCell; dir: 'E' | 'N' }): string =>
  `${leg.block.x},${leg.block.y},${leg.dir}`;

/** Co svět karavan ví o mapě se sídlem. */
interface MapInfo {
  readonly settlementId: string;
  readonly weatherSeed: number | null;
  readonly facts: CaravanMapFacts;
  /** Vsi, kde karavana zastaví – živé se stezkou kostry (`caravanFacts` v souhrnu). */
  readonly stops: readonly string[];
  /** Vsi ze `stops`, v nichž je mor (`plague` v souhrnu). */
  readonly sick: ReadonlySet<string>;
  /** Mapa sídla a jména vsí `stops` – do zprávy o moru, kterou karavana ve vsi uvidí. */
  readonly cell: GridCell;
  readonly names: ReadonlyMap<string, string>;
  /**
   * Zisk zastávky vsí ze `stops` s vyúčtováním (`caravanStopGain` – markets.md – Zisk karavany);
   * ves bez zisku chybí.
   */
  readonly gains: ReadonlyMap<string, number>;
  /**
   * Známé ceny skladného zboží vsí ze `stops` – z posledního vyúčtování s cenami (`knownPrices` –
   * markets.md, Rozhodnutí plánu kupecké ekonomiky, bod 16); ves bez nich chybí.
   */
  readonly prices: ReadonlyMap<string, TradeGoods>;
  /**
   * Zprávy vsí ze `stops` ze souhrnu (`CaravanMapVillage.tidings` – plán zpráv, Úloha 2); ves bez
   * zpráv chybí.
   */
  readonly tidings: ReadonlyMap<string, readonly Tiding[]>;
}

/**
 * Čas přejezdu mapy se sídlem v tisícinách dne (Rozhodnutí plánu 2; markets.md – Dálkové karavany,
 * Tempo výprav): nejrychlejší živá ves se stezkou kostry (`caravanFacts` – přejezd mapy
 * `villageCrossingMilliDays`, týž výpočet pro všechny cesty mezi vsemi); bez ní vyšlapaná stezka
 * typické délky (`CARAVAN_MAP_MILLI_DAYS`).
 */
export function caravanMapMilliDays(row: CaravanMapRow): number {
  const onTrail = row.villages.flatMap((v) =>
    !v.asleep && v.caravanFacts ? [villageCrossingMilliDays(v.caravanFacts)] : [],
  );
  return onTrail.length === 0 ? CARAVAN_MAP_MILLI_DAYS : Math.min(...onTrail);
}

/** Vsi mapy, kde karavana zastaví – živé se stezkou kostry (`caravanFacts` v souhrnu). */
export function caravanMapStops(row: CaravanMapRow): string[] {
  return row.villages.flatMap((v) => (!v.asleep && v.caravanFacts ? [v.id] : []));
}

/** Zisk zastávky živých vsí se stezkou kostry a vyúčtováním (`caravanStopGain`); bez zisku chybí. */
function stopGains(live: readonly CaravanMapVillage[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const v of live) {
    const gain = v.caravanFacts ? caravanStopGain(v.ledger) : 0;
    if (gain > 0) out.set(v.id, gain);
  }
  return out;
}

/**
 * Ceny skladného zboží, které kupci ve vsích viděli (markets.md – Rozhodnutí plánu kupecké ekonomiky,
 * bod 16): u živých vsí se stezkou kostry ceny posledního zápisu vyúčtování, který je má
 * (`CaravanLedgerEntry.prices` – i od jiné karavany; ves je drží `CARAVANS.ledgerDays`).
 */
function knownPrices(live: readonly CaravanMapVillage[]): Map<string, TradeGoods> {
  const out = new Map<string, TradeGoods>();
  for (const v of live) {
    if (!v.caravanFacts || !v.ledger) continue;
    let latest: TradeGoods | null = null;
    let day = -Infinity;
    for (const entry of v.ledger) {
      if (entry.prices && entry.day >= day) [latest, day] = [entry.prices, entry.day];
    }
    if (latest) out.set(v.id, latest);
  }
  return out;
}

/**
 * Fakta map ze sídel: čas přejezdu nejrychlejší živá ves se stezkou (Rozhodnutí plánu 2), most přes
 * brody kterákoli. Mýto vybírají hlídky (`CaravanRun.atToll`), ne sídlo.
 */
function mapInfos(rows: readonly CaravanMapRow[]): Map<string, MapInfo> {
  const out = new Map<string, MapInfo>();
  for (const row of rows) {
    const live = row.villages.filter((v) => !v.asleep);
    const onTrail = live.flatMap((v) =>
      v.caravanFacts ? [{ id: v.id, plague: v.plague === true, ...v.caravanFacts }] : [],
    );
    const milliDays = caravanMapMilliDays(row);
    out.set(cellKey(row.cell), {
      settlementId: row.settlementId,
      weatherSeed: row.weatherSeed,
      facts: {
        milliDays,
        fordBridges: onTrail.some((v) => v.fordBridges),
      },
      stops: caravanMapStops(row),
      sick: new Set(onTrail.filter((v) => v.plague).map((v) => v.id)),
      cell: { x: row.cell.x, y: row.cell.y },
      names: new Map(live.map((v) => [v.id, v.name ?? ''])),
      gains: stopGains(live),
      prices: knownPrices(live),
      tidings: new Map(
        live.flatMap((v) => (v.caravanFacts && v.tidings ? [[v.id, v.tidings] as const] : [])),
      ),
    });
  }
  return out;
}

/** Mapy spojení grafu karavan podle seedu světa (graf je pro seed pevný). */
const roadCellsBySeed = new Map<number, readonly GridCell[]>();

/**
 * Mapy spojení grafu karavan (i kusy bran za hranicí) – jen na nich karavana hlídku potká; registr
 * hlídek se na ně ptá jednou za krok. Jednou na seed.
 */
function caravanRoadCells(worldSeed: number): readonly GridCell[] {
  const known = roadCellsBySeed.get(worldSeed);
  if (known !== undefined) return known;
  const cells = new Map<string, GridCell>();
  for (const edge of caravanGraph(worldSeed).edges.values()) {
    for (const cell of edge.path) cells.set(cellKey(cell), cell);
  }
  const list = [...cells.values()];
  roadCellsBySeed.set(worldSeed, list);
  return list;
}

/**
 * Hlídky podle mapy – jen ty, které karavanu někde zastaví: blokovaný směr s poplatkem (karavana
 * je cizí všem – `patrolVerdict` s null; poplatek 0 pustí). Ostatní kvůli karavanám krajinu
 * nepotřebují.
 */
function tollPatrols(points: readonly PatrolPoint[]): Map<string, PatrolPoint[]> {
  const out = new Map<string, PatrolPoint[]>();
  for (const point of points) {
    const { inward, outward } = point.settings;
    if (!(inward.blocked && inward.feeCoins > 0) && !(outward.blocked && outward.feeCoins > 0)) {
      continue;
    }
    const key = cellKey(point.cell);
    const list = out.get(key);
    if (list === undefined) out.set(key, [point]);
    else list.push(point);
  }
  return out;
}

/** Poplatek jedné hlídky karavaně na mapě. */
interface PatrolFee {
  readonly point: PatrolPoint;
  readonly coins: number;
}

/** První bod úseku – první mapa spojení, nebo brána, od které jede za hranicí. */
function legStart(leg: CaravanLeg): CaravanPoint {
  if (leg.kind === 'outside') return { kind: 'gate', gate: leg.fromGate };
  const forward = leg.to > leg.from;
  return {
    kind: 'trail',
    block: leg.block,
    dir: leg.dir,
    index: leg.from + (forward ? 1 : -1),
    forward,
  };
}

/** Mapy plánu uvnitř hranice v pořadí jízdy a index první mapy každého úseku (za hranicí – další). */
interface PlanCells {
  readonly cells: readonly GridCell[];
  readonly keys: readonly string[];
  readonly legStart: readonly number[];
}

/** Výsledek vjezdu na mapu: jede dál, zůstala (čeká, otočila se), nebo opustila svět. */
type Entry = 'moved' | 'held' | 'gone';

/** Co se ves od kupců dozvěděla – mapa `x,y` → mapa a den poslední zastávky, která o ní vyprávěla. */
type Tales = Map<string, { readonly cell: GridCell; day: number }>;

/** Jeden krok – karavany v paměti, zápisy a změny mýt. */
class CaravanRun {
  readonly active = new Map<string, MerchantCaravan>();
  readonly goneKeys: string[] = [];
  /** Karavany v běžícím boji výpravy – krok je nepohne (Úloha B14). */
  frozen: ReadonlySet<string> = new Set();
  readonly posts: NewVillageEvent[] = [];
  readonly changedTolls = new Map<string, number>();
  /** Změny paměti moru – ves → den, kdy ho karavana poznala; null zapomenout. */
  /** Vyprávění kupců po vsích (jen s úložištěm zpráv) – ves → co slyšela. */
  readonly tales = new Map<string, Tales>();
  /** Stopy přepadení podle klíče karavany (news.md – Přepadení karavany; plán zpráv – Úloha 4). */
  readonly traces = new Map<string, CaravanRaidTrace>();
  /** Klíče nových a změněných stop – uloží se. */
  readonly changedTraces = new Set<string>();
  /** Uprchlíci v běžícím boji – v kroku nedojdou (klíč karavany). */
  frozenRefugees: ReadonlySet<string> = new Set();
  departed = 0;
  landscapes = 0;
  private readonly live: CaravanWorldView;
  private readonly bare: CaravanWorldView;
  private readonly years = new Map<number, readonly CaravanDeparture[]>();
  private readonly turns = new Map<string, number>();
  /** Krajiny map s hlídkou zjištěné v kroku (osa stezky – `caravanMapPath`). */
  private readonly patrolLandscapes = new Map<string, Landscape | null>();
  /** Seed nákaz světa (`contagionSeed`) – vlna moru a nakažené karavany. */
  private readonly contagion: number;
  /** Mapy plánů karavan v kroku (`planCellsOf`). */
  private readonly planCells = new WeakMap<CaravanPlan, PlanCells>();
  /** Zastávky od mapy plánu po výstup (`stopsAfter`) a vsi s morem známé karavaně, ze kterých jsou. */
  private readonly planStops = new WeakMap<
    CaravanPlan,
    { readonly sick: ReadonlySet<string>; readonly from: readonly number[] }
  >();

  constructor(
    private readonly deps: StepCaravansDeps,
    caravans: readonly MerchantCaravan[],
    private readonly tolls: Map<string, number>,
    private readonly maps: ReadonlyMap<string, MapInfo>,
    /** Hlídky s poplatkem podle mapy (`tollPatrols`). */
    private readonly patrols: ReadonlyMap<string, readonly PatrolPoint[]>,
    private readonly streamFords: Map<string, boolean>,
    private readonly tell: boolean,
  ) {
    for (const c of caravans) this.active.set(c.key, c);
    const worldSeed = deps.worldSeed;
    this.contagion = contagionSeed(worldSeed);
    this.live = {
      worldSeed,
      dayCoins: CARAVAN_DAY_COINS,
      facts: (cell) => maps.get(cellKey(cell))?.facts ?? null,
      knownToll: (cell) => tolls.get(cellKey(cell)) ?? 0,
      // karavana z ciziny o moru ve světě neví (news.md – Mor, bod 4)
      gain: (cell) => this.gainOn(cell, null, NO_SICK),
    };
    this.bare = { worldSeed, dayCoins: CARAVAN_DAY_COINS, facts: () => null, knownToll: () => 0 };
  }

  /** Den `day`: odjezdy, pak vjezdy na mapy v pořadí času a klíče. `quiet` – rozjezd bez zápisů. */
  async day(day: number, quiet: boolean): Promise<void> {
    this.turns.clear();
    if (!quiet) this.refugeesArrive(day);
    const departures = this.departuresOn(day);
    const settled = departures.length > 0 ? this.settledGates() : new Set<number>();
    for (const d of departures) this.depart(entryGateOf(this.deps.worldSeed, d, settled), quiet);
    const end = (day + 1) * 1000;
    for (;;) {
      let next: MerchantCaravan | null = null;
      for (const c of this.active.values()) {
        if (c.milliDay >= end || this.frozen.has(c.key)) continue;
        if (
          next === null ||
          c.milliDay < next.milliDay ||
          (c.milliDay === next.milliDay && c.key < next.key)
        ) {
          next = c;
        }
      }
      if (next === null) return;
      if ((await this.enter(next, quiet)) === 'gone') {
        this.active.delete(next.key);
        this.goneKeys.push(next.key);
      }
    }
  }

  /** Brány, na jejichž mapě stojí sídlo (vjezd jen jimi – `entryGateOf`). */
  private settledGates(): Set<number> {
    const out = new Set<number>();
    caravanGraph(this.deps.worldSeed).gates.forEach((g, i) => {
      if (this.maps.has(cellKey(g.gate.cell))) out.add(i);
    });
    return out;
  }

  private departuresOn(day: number): CaravanDeparture[] {
    const year = dateOfDayIndex(day).year;
    let list = this.years.get(year);
    if (list === undefined) {
      list = caravanDepartures(this.deps.worldSeed, year);
      this.years.set(year, list);
    }
    return list.filter((d) => d.day === day);
  }

  /**
   * Karavana vjede do světa – plán od brány podle toho, co kupci vědí (Rozhodnutí plánu 4). V roce
   * vlny moru nese nakažená karavana (`isPlagueCaravan`) mor `PLAGUE.carryDays` dní od vjezdu (plán
   * nákaz – Rozhodnutí plánu 3).
   */
  private depart(d: CaravanDeparture, quiet: boolean): void {
    if (this.active.has(d.key)) return;
    const plan = planCaravanRoute(
      quiet ? this.bare : this.live,
      { kind: 'gate', gate: d.fromGate },
      d.toGate,
    );
    if (plan === null) return;
    const caravan: MerchantCaravan = {
      key: d.key,
      fromGate: d.fromGate,
      toGate: d.toGate,
      plan,
      leg: 0,
      at: { kind: 'gate', gate: d.fromGate },
      milliDay: d.day * 1000,
      purse: caravanPurse(),
      cargo: {},
      tidings: caravanEntryTidings(this.deps.worldSeed, d.day),
    };
    if (isPlagueCaravan(this.contagion, d.key, dateOfDayIndex(d.day).year)) {
      caravan.plagueUntil = d.day + PLAGUE.carryDays;
    }
    if (!this.startLeg(caravan)) return;
    this.active.set(d.key, caravan);
    this.departed++;
  }

  /** Bod na začátku úseku `leg`; nezbývá-li žádná mapa uvnitř, karavana svět opustila (false). */
  private startLeg(c: MerchantCaravan): boolean {
    const legs = c.plan.legs;
    if (!legs.slice(c.leg).some((l) => l.kind === 'trail')) return false;
    c.at = legStart(legs[c.leg]!);
    return true;
  }

  private pathOf(leg: { block: GridCell; dir: 'E' | 'N' }): readonly GridCell[] {
    const edge = caravanGraph(this.deps.worldSeed).edges.get(edgeKey(leg));
    if (edge === undefined) throw new Error(`Spojení ${edgeKey(leg)} není v grafu karavan.`);
    return edge.path;
  }

  /** Cesta za hranicí od `startMilli` – v zimě sněhem (`caravanOutsideMilliDays`). */
  private outsideMilliDays(
    leg: Extract<CaravanLeg, { kind: 'outside' }>,
    startMilli: number,
  ): number {
    const maps = caravanOutsideMaps(this.deps.worldSeed, leg.fromGate, leg.toGate) ?? 0;
    return caravanOutsideMilliDays(maps, startMilli);
  }

  private milliDaysOf(cell: GridCell, quiet: boolean): number {
    return quiet
      ? CARAVAN_MAP_MILLI_DAYS
      : (this.maps.get(cellKey(cell))?.facts.milliDays ?? CARAVAN_MAP_MILLI_DAYS);
  }

  /** Karavana vjíždí na `at` (mapu, nebo cestu za hranicí). */
  private async enter(c: MerchantCaravan, quiet: boolean): Promise<Entry> {
    const leg = c.plan.legs[c.leg]!;
    delete c.waitUntil;
    if (leg.kind === 'outside' || c.at.kind !== 'trail') {
      if (leg.kind === 'outside') c.milliDay += this.outsideMilliDays(leg, c.milliDay);
      c.leg++;
      return this.startLeg(c) ? 'moved' : 'gone';
    }
    const at = c.at;
    const cell = this.pathOf(at)[at.index]!;
    const day = Math.floor(c.milliDay / 1000);
    // vstup na mapu – v zimě ji karavana projede sněhem (travel.md – Pravidla 1, sníh)
    const entered = c.milliDay;
    const reentry = c.reentry === true;
    delete c.reentry;
    if (!quiet && !reentry) {
      const ford = await this.atFord(c, at, cell, day);
      if (ford !== 'moved') return ford;
      const toll = await this.atToll(c, at, cell, day);
      if (toll !== 'moved') return toll;
      // stopy přepadení na mapě – kupci je spatří, projedou-li kolem (news.md – Přepadení
      // karavany, bod 2)
      await this.seeTraces(c, at, cell, day);
      // den ve vsi (Martin 5. 12. 2026) – jen kde karavana udělala tržní den
      if (this.stop(c, cell, day)) c.milliDay += CARAVAN_STOP_MILLI_DAYS;
      // zná přepadení na zbytku cesty – vyhne se mu (news.md – Přepadení karavany, bod 4)
      const detour = this.mayTurn(c)
        ? avoidKnownRaids(this.viewOf(c), c, day, this.aheadOf(c), cell)
        : null;
      if (detour?.turned) {
        c.toGate = detour.toGate;
        return this.replan(c, detour.plan);
      }
      if (detour) {
        this.turns.set(c.key, (this.turns.get(c.key) ?? 0) + 1);
        c.plan = detour.plan;
        c.leg = 0;
        c.milliDay += mapMilliDaysAt(this.milliDaysOf(cell, quiet), entered);
        return this.startLeg(c) ? 'moved' : 'gone';
      }
    }
    c.milliDay += mapMilliDaysAt(this.milliDaysOf(cell, quiet), entered);
    if (at.index !== leg.to) {
      c.at = { ...at, index: at.index + (leg.to > leg.from ? 1 : -1) };
      return 'moved';
    }
    c.leg++;
    return this.startLeg(c) ? 'moved' : 'gone';
  }

  /**
   * Zatopený brod (Rozhodnutí plánu 6, 9; Martin 22.): brod řeky kostry na spojení (`trailFords`)
   * nebo stezky přes potok (`trailStreamFords`) v den stojící vody bez mostu – počká do opadnutí,
   * nebo objede, co je levnější. `moved` – projede.
   */
  private async atFord(
    c: MerchantCaravan,
    at: Extract<CaravanPoint, { kind: 'trail' }>,
    cell: GridCell,
    day: number,
  ): Promise<Entry> {
    const info = this.maps.get(cellKey(cell));
    const weatherSeed = info ? info.weatherSeed : cellWeatherSeed(this.deps.worldSeed, cell);
    if (!fordsClosedOn(weatherSeed, day) || info?.facts.fordBridges === true) return 'moved';
    const river = trailFords(this.deps.worldSeed, at).includes(at.index);
    const hasFord =
      river || (FLOODED_FORDS.caravanStreams && (await this.streamFord(cell, info ?? null)));
    const openFrom = caravanFordOpenFrom(this.live, cell, hasFord, weatherSeed, day);
    if (openFrom <= day) return 'moved';
    if (this.mayTurn(c)) {
      const choice = decideAtFord(this.viewOf(c), at, c.toGate, openFrom, day);
      if (!choice.wait) return this.replan(c, choice.plan);
    }
    c.waitUntil = openFrom;
    c.milliDay = openFrom * 1000;
    return 'held';
  }

  /** Brod přes potok na stezce mapy – z krajiny mapy, jednou na sídlo či políčko. */
  private async streamFord(cell: GridCell, info: MapInfo | null): Promise<boolean> {
    const key = info ? `s:${info.settlementId}` : `c:${cellKey(cell)}`;
    const known = this.streamFords.get(key);
    if (known !== undefined) return known;
    const landscape = await this.deps.cellLandscape(cell, info?.settlementId ?? null);
    this.landscapes++;
    const has = landscape !== null && trailStreamFords(landscape).length > 0;
    if (this.streamFords.size >= STREAM_FORD_MEMORY_LIMIT) this.streamFords.clear();
    this.streamFords.set(key, has);
    return has;
  }

  /**
   * Mýto (plán mostů – Rozhodnutí plánu 5; Martin 23. a 24.; patrols.md – Rozhodnutí plánu 6):
   * vybírají ho hlídky, které karavanu na její cestě po mapě zastaví (`patrolFees`) – mýto mapy je
   * součet jejich poplatků. Zaplatí, když je cesta dál levnější než otočit se a objet, jinak se
   * otočí – zaplacený poplatek (`toll-paid`) i otočení (`caravan-turned`) dostane ves každé z nich
   * a mýto si zapamatují všichni kupci. Bez objížďky k cílové bráně se za mýto dražší než cesta
   * zpět k jiné bráně otočí a vyjede tou branou (`decideAtToll`; Martin 5. 12. 2026). Mapa zdarma
   * paměť smaže. Mýto platí z celého měšce (plán kupecké ekonomiky – Rozhodnutí plánu 7; oprava
   * 7. 12. 2026 – `wholePurse`, i z mincí dílů u kupců ve vsích, které ještě nevyúčtovaly): nemá-li
   * na ně ani z celého měšce, otočí se, jako by bylo dražší než objížďka (`decideAtToll` s mýtem
   * `Infinity`); nemůže-li se otočit, zaplatí, co má – hlídkám v pořadí cesty (`tollShares`), hlídka
   * bez mince zápis nedostane (návrh Clauda). Mýto ubere z ruky; sáhne-li na zavázané mince, zůstane
   * v ruce dluh (záporné `purse`) – další díly budou 0, dokud ho vyúčtování nesplatí.
   */
  private async atToll(
    c: MerchantCaravan,
    at: Extract<CaravanPoint, { kind: 'trail' }>,
    cell: GridCell,
    day: number,
  ): Promise<Entry> {
    const key = cellKey(cell);
    const fees = await this.patrolFees(c, at, cell);
    const toll = fees.reduce((sum, fee) => sum + fee.coins, 0);
    if (toll <= 0) {
      this.remember(key, 0);
      return 'moved';
    }
    const purse = wholePurse(c);
    const choice = this.mayTurn(c)
      ? decideAtToll(this.viewOf(c), at, c.toGate, purse < toll ? Infinity : toll)
      : null;
    this.remember(key, toll);
    const turned = choice !== null && !choice.pay;
    const kind = turned ? 'caravan-turned' : 'toll-paid';
    const paid = turned
      ? fees.map((fee) => fee.coins)
      : tollShares(
          purse,
          fees.map((f) => f.coins),
        );
    fees.forEach((fee, i) => {
      const coins = paid[i]!;
      if (!turned && coins <= 0) return;
      this.post(
        fee.point.homeVillageId,
        day,
        cell,
        { kind, key: c.key, coins, at: tollPlaceOf(fee.point) },
        fee.point.key,
      );
    });
    if (!turned) {
      c.purse = (c.purse ?? 0) - paid.reduce((sum, coins) => sum + coins, 0);
      return 'moved';
    }
    // bez objížďky k cílové bráně vyjede jinou branou (Martin 5. 12. 2026) – nový cíl
    c.toGate = choice.toGate;
    return this.replan(c, choice.plan);
  }

  /**
   * Poplatky hlídek mapy, které karavanu zastaví, v pořadí cesty (patrols.md – Rozhodnutí plánu 6):
   * cesta po mapě je osa stezky od strany předchozí mapy ke straně další (`caravanMapPath`; krajina
   * jen pro mapu s hlídkou), karavana je cizí všem (`patrolVerdict` s null).
   */
  private async patrolFees(
    c: MerchantCaravan,
    at: Extract<CaravanPoint, { kind: 'trail' }>,
    cell: GridCell,
  ): Promise<PatrolFee[]> {
    const points = this.patrols.get(cellKey(cell));
    if (points === undefined) return [];
    const { prev, next } = this.neighbours(c, at);
    const path = caravanMapPath(await this.patrolLandscape(cell), cell, prev, next);
    const fees: PatrolFee[] = [];
    for (const pass of patrolPasses(points, cell, path)) {
      const verdict = patrolVerdict(pass, null);
      if (verdict.kind === 'fee') fees.push({ point: pass.point, coins: verdict.coins });
    }
    return fees;
  }

  /**
   * Předchozí a další mapa karavany, která vjíždí na mapu `at`: sousední mapy spojení podle směru
   * jízdy, na konci úseku první mapa dalšího úseku plánu. Kde spojení končí, pokračuje přímo dál.
   */
  private neighbours(
    c: MerchantCaravan,
    at: Extract<CaravanPoint, { kind: 'trail' }>,
  ): { prev: GridCell; next: GridCell } {
    const path = this.pathOf(at);
    const step = at.forward ? 1 : -1;
    const cell = path[at.index]!;
    const leg = c.plan.legs[c.leg];
    let next: GridCell | undefined;
    const following = c.plan.legs[c.leg + 1];
    if (leg?.kind === 'trail' && at.index === leg.to && following?.kind === 'trail') {
      const start = legStart(following);
      if (start.kind === 'trail') next = this.pathOf(start)[start.index];
    }
    next ??= path[at.index + step];
    const prev = path[at.index - step];
    const beyond = (from: GridCell | undefined): GridCell =>
      from ? { x: 2 * cell.x - from.x, y: 2 * cell.y - from.y } : cell;
    return { prev: prev ?? beyond(next), next: next ?? beyond(prev) };
  }

  /** Krajina mapy s hlídkou nebo se stopami přepadení – jednou za krok na mapu. */
  private async patrolLandscape(cell: GridCell): Promise<Landscape | null> {
    const key = cellKey(cell);
    const known = this.patrolLandscapes.get(key);
    if (known !== undefined) return known;
    const landscape = await this.deps.cellLandscape(cell, this.maps.get(key)?.settlementId ?? null);
    this.landscapes++;
    this.patrolLandscapes.set(key, landscape);
    return landscape;
  }

  /**
   * Zastávka (Martin 15.): tržní den ve všech vsích mapy se stezkou kostry. Mor (plán nákaz –
   * Rozhodnutí plánu 9; news.md – Mor, bod 4): karavana vidí, ve které vsi mapy mor je
   * (`caravanSeesPlague` – každá karavana jen sama); ves, o jejímž moru věděla a mor v ní trvá, tržní
   * den nemá, ves, kde mor přešel, zase ano. Nese-li karavana mor, zápis má `plague` (nakazí ves);
   * ve vsi s morem se karavana nakazí (`PLAGUE.carryDays` dní od dneška). Zprávu o moru pak řekne
   * v dalších vsích s tržním dnem (`caravanAtStop`).
   * Každá ves s tržním dnem dostane díl měšce (`trade` – plán kupecké ekonomiky, Rozhodnutí plánu 5)
   * jako mez útraty kupců – mince zůstávají v měšci zavázané (oprava 7. 12. 2026): `stopShare`
   * z mincí v ruce (měšec bez zavázaných dílů) na zastávky před karavanou včetně této (vsi mapy
   * s tržním dnem a `stopsAfter`), díl nosnosti – volná nosnost (`freeLoadKg`) ÷ tytéž zastávky –
   * a náklad k prodeji rozdělený mezi vsi mapy (`splitCargo`) s nákupními cenami (Úloha 3b,
   * Rozhodnutí plánu 9 a 10); díl si karavana zapíše do `handed`, dokud ho ves nevyúčtuje (díl
   * nosnosti zůstává zabraný stejně – `freeLoadKg`). Má-li karavana otroky,
   * zápis nese jedlíky (`trade.eaters` – lidé karavany a otroci, `caravanEaters`; Úloha 4,
   * Rozhodnutí plánu 11): kupci shánějí jídlo na cestu i pro otroky; bez otroků chybí. Zná-li
   * karavana ceny skladného zboží ve vsích dál na trase (`resaleAhead` – markets.md, Rozhodnutí plánu
   * kupecké ekonomiky, bod 16), zápis je nese (`trade.resalePrices`) – kupci podle nich kupují na
   * přeprodej; bez nich chybí.
   * true – udělala tržní den aspoň v jedné vsi (zdrží se den – `CARAVAN_STOP_MILLI_DAYS`).
   */
  private stop(c: MerchantCaravan, cell: GridCell, day: number): boolean {
    const info = this.maps.get(cellKey(cell));
    if (info === undefined || info.stops.length === 0) return false;
    const carries = c.plagueUntil !== undefined && day < c.plagueUntil;
    const traded: string[] = [];
    let caught = false;
    for (const villageId of info.stops) {
      const sick = info.sick.has(villageId);
      const knew = caravanKnownSick(c).has(villageId);
      c.tidings = caravanSeesPlague(c, this.placeOf(info, villageId), sick, day).tidings;
      if (knew && sick) continue;
      if (sick) caught = true;
      traded.push(villageId);
    }
    // jídlo na cestu po tom, co karavana na mapě viděla (ves s morem se dál nepočítá)
    const foodDays = this.foodDays(c);
    let ahead = traded.length + this.stopsAfter(c);
    const parts = splitCargo(c.cargo ?? {}, traded.length);
    // otroci zůstávají karavaně (`splitCargo`) – jedlíci jsou pro všechny vsi mapy stejní
    const eaters = caravanEaters(c);
    const resale = traded.length > 0 ? this.resaleAhead(c) : null;
    traded.forEach((villageId, i) => {
      // zprávy (plán zpráv – Úloha 2): dá, co zná, a vezme zprávy vsi do dne zastávky
      const known = info.tidings.get(villageId);
      const place = this.placeOf(info, villageId);
      const met = caravanAtStop(c, known ? { tidings: known } : {}, day, place);
      c.tidings = met.caravan.tidings ?? [];
      const capacityKg = freeLoadKg(c) / Math.max(1, ahead);
      const coins = stopShare(c.purse ?? 0, ahead--);
      c.purse = (c.purse ?? 0) - coins;
      const load = handOutCargo(c, parts[i] ?? {});
      (c.handed ??= []).push({
        villageId,
        day,
        coins,
        ...(load ? { cargo: load.cargo } : {}),
        capacityKg,
      });
      this.post(villageId, day, cell, {
        kind: 'merchants-arrive',
        key: c.key,
        foodDays,
        ...(carries ? { plague: true as const } : {}),
        ...(met.give.length > 0 ? { tidings: met.give } : {}),
        trade: {
          coins,
          ...(load ? { cargo: load.cargo } : {}),
          ...(load && Object.keys(load.costs).length > 0 ? { costs: load.costs } : {}),
          capacityKg,
          ...(eaters > CARAVANS.people ? { eaters } : {}),
          ...(resale ? { resalePrices: resale } : {}),
        },
      });
    });
    if (caught) c.plagueUntil = Math.max(c.plagueUntil ?? 0, day + PLAGUE.carryDays);
    if (this.tell && traded.length > 0) this.narrate(c, traded, day);
    return traded.length > 0;
  }

  /**
   * Nejvyšší známá cena skladného zboží ve vsích dál na trase (markets.md – Rozhodnutí plánu kupecké
   * ekonomiky, bod 16; návrh Clauda): vsi `stops` na mapách plánu za mapou karavany po výstupní bránu
   * bez vsí, o jejichž moru kupci vědí – ceny z jejich posledního vyúčtování (`MapInfo.prices`). Nic
   * neznámo – null.
   */
  private resaleAhead(c: MerchantCaravan): TradeGoods | null {
    const { keys } = this.planCellsOf(c.plan);
    const sick = caravanKnownSick(c);
    let out: TradeGoods | null = null;
    for (let i = this.planPosition(c) + 1; i < keys.length; i++) {
      const info = this.maps.get(keys[i]!);
      if (info === undefined || info.prices.size === 0) continue;
      for (const id of info.stops) {
        const known = info.prices.get(id);
        if (known === undefined || sick.has(id)) continue;
        for (const good of CARAVANS.resaleGoods) {
          const price = known[good] ?? 0;
          if (price > (out?.[good] ?? 0)) (out ??= {})[good] = price;
        }
      }
    }
    return out;
  }

  /** Ves mapy `info` jako místo zprávy o moru – id, jméno a mapa sídla. */
  private placeOf(info: MapInfo, villageId: string): TidingPlace {
    return { villageId, name: info.names.get(villageId) ?? '', cell: info.cell };
  }

  /**
   * Udělá karavana na mapě tržní den? Ano, je-li tu ves se stezkou kostry, o jejímž moru kupci
   * karavany `sick` nevědí (návrh Clauda – jídlo na cestu shánějí jen do vsi, kde zastaví).
   */
  private tradesAt(key: string, sick: ReadonlySet<string>): boolean {
    return this.stopsOn(key, sick) > 0;
  }

  /**
   * Zisk mapy (markets.md – Zisk karavany; Martin 7. 12. 2026): Σ zisk zastávky vsí mapy, kde
   * karavana udělá tržní den (`stopsOn` – bez vsí `sick`, o jejichž moru kupci vědí), kromě vsí
   * `visited`, kde už na této cestě nakoupila (návrh Clauda – otočení zpět přes ni ten zisk nemá).
   */
  private gainOn(
    cell: GridCell,
    visited: ReadonlySet<string> | null,
    sick: ReadonlySet<string>,
  ): number {
    const info = this.maps.get(cellKey(cell));
    if (info === undefined || info.gains.size === 0) return 0;
    let coins = 0;
    for (const id of info.stops) {
      if (sick.has(id) || visited?.has(id)) continue;
      coins += info.gains.get(id) ?? 0;
    }
    return coins;
  }

  /**
   * Pohled karavany `c` na rozhodnutí na cestě – jako `live`, zisk bez vsí, kde už nakoupila (díly
   * `handed` i vyúčtované `settled`), a bez vsí, o jejichž moru ví (`caravanKnownSick`).
   */
  private viewOf(c: MerchantCaravan): CaravanWorldView {
    const visited = new Set<string>(Object.keys(c.settled ?? {}));
    for (const h of c.handed ?? []) visited.add(h.villageId);
    const sick = caravanKnownSick(c);
    if (visited.size === 0 && sick.size === 0) return this.live;
    return { ...this.live, gain: (cell) => this.gainOn(cell, visited, sick) };
  }

  /**
   * Vsi mapy `key`, kde karavana udělá tržní den – se stezkou kostry, o jejichž moru kupci (`sick`)
   * nevědí.
   */
  private stopsOn(key: string, sick: ReadonlySet<string>): number {
    const stops = this.maps.get(key)?.stops;
    if (stops === undefined || stops.length === 0) return 0;
    let n = 0;
    for (const id of stops) if (!sick.has(id)) n++;
    return n;
  }

  /**
   * Zastávky na zbytku plánu za mapou `at` (plán kupecké ekonomiky – Rozhodnutí plánu 5): vsi
   * `stopsOn` na mapách plánu po výstupní bránu – jako `foodDays`, cesta za hranicí se nepočítá.
   */
  private stopsAfter(c: MerchantCaravan): number {
    const sick = caravanKnownSick(c);
    let known = this.planStops.get(c.plan);
    if (known === undefined || !sameSet(known.sick, sick)) {
      // zastávky od každé mapy plánu po výstup – jednou na plán a vsi s morem známé karavaně
      const { keys } = this.planCellsOf(c.plan);
      const from = new Array<number>(keys.length + 1).fill(0);
      for (let i = keys.length - 1; i >= 0; i--) {
        from[i] = from[i + 1]! + this.stopsOn(keys[i]!, sick);
      }
      known = { sick, from };
      this.planStops.set(c.plan, known);
    }
    return known.from[this.planPosition(c) + 1] ?? 0;
  }

  /** Mapy plánu uvnitř hranice v pořadí jízdy – jednou na plán (plán se mění jen otočením). */
  private planCellsOf(plan: CaravanPlan): PlanCells {
    const known = this.planCells.get(plan);
    if (known !== undefined) return known;
    const cells: GridCell[] = [];
    const legStart: number[] = [];
    for (const leg of plan.legs) {
      legStart.push(cells.length);
      if (leg.kind === 'outside') continue;
      const path = this.pathOf(leg);
      const step = leg.to > leg.from ? 1 : -1;
      for (let j = leg.from + step; step > 0 ? j <= leg.to : j >= leg.to; j += step) {
        cells.push(path[j]!);
      }
    }
    const out: PlanCells = { cells, keys: cells.map(cellKey), legStart };
    this.planCells.set(plan, out);
    return out;
  }

  /** Index mapy `at` v `planCellsOf` – mimo mapu spojení první mapa úseku `leg`. */
  private planPosition(c: MerchantCaravan): number {
    const { cells, legStart } = this.planCellsOf(c.plan);
    const start = legStart[c.leg] ?? cells.length;
    const leg = c.plan.legs[c.leg];
    if (leg?.kind !== 'trail' || c.at.kind !== 'trail') return start;
    const step = leg.to > leg.from ? 1 : -1;
    return start + (c.at.index - (leg.from + step)) * step;
  }

  /**
   * Kupci vyprávějí o své cestě (Rozhodnutí plánu 5; Martin 5. 12. 2026: „Ať vypráví o všem, čím
   * prošli“): o mapách plánu uvnitř hranice, kterými od posledního rozhodnutí projeli – od vstupní
   * brány (otočená karavana od otočení) po mapu zastávky včetně; kam teprve jedou, nevyprávějí.
   * Mapa slyšená víckrát si pamatuje poslední den.
   */
  private narrate(c: MerchantCaravan, villageIds: readonly string[], day: number): void {
    const at = c.at;
    if (at.kind !== 'trail') return;
    const seed = this.deps.worldSeed;
    const cells = caravanTraversedCells(seed, c.plan, c.leg, at.index).filter((x) =>
      insideWorld(seed, x),
    );
    for (const villageId of villageIds) {
      let tales = this.tales.get(villageId);
      if (tales === undefined) {
        tales = new Map();
        this.tales.set(villageId, tales);
      }
      for (const cell of cells) {
        const key = cellKey(cell);
        const known = tales.get(key);
        if (known === undefined) tales.set(key, { cell, day });
        else if (known.day < day) known.day = day;
      }
    }
  }

  /**
   * Dny cesty od vjezdu na mapu `at` do vjezdu na `CARAVANS.foodStops`. další mapu se zastávkou na
   * plánu (markets.md – Karavana jí, Jídlo na cestu: do druhé další vsi – v první kupci zastavit
   * nemusí, mapu projedou bez dne ve vsi; ves s morem, o kterém kupci vědí, se nepočítá –
   * `tradesAt`), bez ní do výstupní brány (cesta za hranicí se nepočítá) – s dnem ve vsi
   * (`CARAVAN_STOP_MILLI_DAYS` – i ten den kupci jedí), celé dny nahoru, nejméně 1 a nejvýš
   * `CARAVANS.foodDaysMax` (Martin 6. 12. 2026: „Dejme strop.“) – na tolik kupci chtějí jídlo.
   */
  private foodDays(c: MerchantCaravan): number {
    const days = (milli: number): number =>
      Math.min(CARAVANS.foodDaysMax, Math.max(1, Math.ceil(milli / 1000)));
    let milliDays = CARAVAN_STOP_MILLI_DAYS;
    let stops = 0;
    const sick = caravanKnownSick(c);
    const { cells, keys } = this.planCellsOf(c.plan);
    const from = this.planPosition(c);
    for (let i = from; i < cells.length; i++) {
      if (i > from && this.tradesAt(keys[i]!, sick) && ++stops >= CARAVANS.foodStops) {
        return days(milliDays);
      }
      // v zimě sněhem podle vjezdu na mapu (travel.md – Pravidla 1, sníh): na dnešní mapu vjela
      // v `c.milliDay`, na další po dni ve vsi a přejezdech před ní
      const entered = c.milliDay + (i === from ? 0 : milliDays);
      milliDays += mapMilliDaysAt(this.milliDaysOf(cells[i]!, false), entered);
      // nad strop už další mapy jídlo nezmění
      if (milliDays >= CARAVANS.foodDaysMax * 1000) return CARAVANS.foodDaysMax;
    }
    return days(milliDays);
  }

  /** Mapy plánu za mapou, na které karavana je (`planPosition`). */
  private aheadOf(c: MerchantCaravan): GridCell[] {
    return this.planCellsOf(c.plan).cells.slice(this.planPosition(c) + 1);
  }

  /**
   * Karavana vjíždí na mapu se stopami přepadení, které ještě jsou (`raidTracesOn` – rok od
   * přepadení): kupci zprávu znají od dne vjezdu, vede-li jejich cesta po mapě (osa stezky
   * `caravanMapPath` – jako scéna a mýto) do `TIDINGS.traceReachM` od místa boje (news.md –
   * Přepadení karavany, bod 2; Martin 8. 12. 2026). Krajina mapy jen pro stopy s místem.
   */
  private async seeTraces(
    c: MerchantCaravan,
    at: Extract<CaravanPoint, { kind: 'trail' }>,
    cell: GridCell,
    day: number,
  ): Promise<void> {
    if (this.traces.size === 0) return;
    const here = raidTracesOn([...this.traces.values()], cell, day);
    if (here.length === 0) return;
    let seen = here;
    if (here.some((t) => t.at !== undefined)) {
      const { prev, next } = this.neighbours(c, at);
      const path = caravanMapPath(await this.patrolLandscape(cell), cell, prev, next);
      seen = raidTracesOn(here, cell, day, path);
    }
    if (seen.length > 0) c.tidings = mergeTidings(c.tidings, seen.map(raidFact), day).next;
  }

  /**
   * Přepadená karavana (zdržení `hold` s `robbed`): stopy na mapě boje ze dne konce boje. Vsi na té
   * mapě (news.md – Přepadení karavany, bod 2; Martin 8. 12. 2026): stopa s místem boje (`at`) –
   * zápis `raid-traces` na den přepadení (ves se to dozví, až kolem místa projde někdo z jejích
   * lidí – `raidTracesDay`); starší stopa bez místa – `tidings` druhý den jako dřív; ref obou
   * `raid:<klíč>:<ves>`. Kupec, který utekl nebo ho skupina nechala (`fled`), jde do nejbližší vsi
   * (`refugeeTarget`). Stopa, která už je, nic nezmění. Den zápisu nejdřív `from` (první den kroku).
   */
  recordRaid(
    c: MerchantCaravan,
    hold: CaravanHold,
    rows: readonly CaravanMapRow[],
    from: number,
  ): void {
    const cell = hold.cell;
    if (cell === undefined || hold.to === null || this.traces.has(c.key)) return;
    const day = Math.floor(hold.to / 1000);
    const trace: CaravanRaidTrace = {
      key: c.key,
      cell: { x: cell.x, y: cell.y },
      day,
      ...(hold.at ? { at: { x: Math.round(hold.at.x), z: Math.round(hold.at.z) } } : {}),
    };
    const target =
      (hold.fled ?? 0) > 0 ? refugeeTarget(rows, cell, this.deps.worldSeed, c.key) : null;
    if (target) {
      trace.refugee = {
        villageId: target.villageId,
        cells: target.cells,
        start: hold.to,
        people: hold.fled!,
      };
    }
    this.traces.set(c.key, trace);
    this.changedTraces.add(c.key);
    const fact = raidFact(trace);
    for (const row of rows) {
      if (!sameCell(row.cell, cell)) continue;
      for (const v of row.villages) {
        if (v.asleep) continue;
        this.posts.push(
          trace.at
            ? {
                villageId: v.id,
                day: Math.max(day, from),
                body: { kind: 'raid-traces', fact, at: { ...trace.at } },
                ref: `raid:${c.key}:${v.id}`,
              }
            : {
                villageId: v.id,
                day: Math.max(day + 1, from),
                body: { kind: 'tidings', tidings: [fact], source: 'traces' },
                ref: `raid:${c.key}:${v.id}`,
              },
        );
      }
    }
  }

  /**
   * Uprchlí kupci, kteří ve dni `day` došli do vsi (`refugeeArrival`), to tam řeknou (`tidings` se
   * zdrojem `refugee`, ref `raid:<klíč>:refugee`); chycený ani stojící v boji ne.
   */
  private refugeesArrive(day: number): void {
    for (const trace of this.traces.values()) {
      const r = trace.refugee;
      if (r === undefined || r.caught || r.delivered || this.frozenRefugees.has(trace.key))
        continue;
      if (Math.floor(refugeeArrival(r) / 1000) > day) continue;
      this.posts.push({
        villageId: r.villageId,
        day,
        body: { kind: 'tidings', tidings: [raidFact(trace)], source: 'refugee' },
        ref: `raid:${trace.key}:refugee`,
      });
      r.delivered = true;
      this.changedTraces.add(trace.key);
    }
  }

  private mayTurn(c: MerchantCaravan): boolean {
    return (this.turns.get(c.key) ?? 0) < MAX_TURNS_PER_DAY;
  }

  /**
   * Otočení: nový plán od mapy, ze které karavana přijela (vjede na ni zpět bez kontrol), nebo
   * cestou za hranicí k sousední bráně.
   */
  private replan(c: MerchantCaravan, plan: CaravanPlan): Entry {
    this.turns.set(c.key, (this.turns.get(c.key) ?? 0) + 1);
    c.plan = plan;
    c.leg = 0;
    if (!this.startLeg(c)) return 'gone';
    if (c.at.kind === 'trail') c.reentry = true;
    return 'held';
  }

  /** Mýto, jak ho kupci znají (Martin 23.) – změna se uloží. */
  private remember(key: string, coins: number): void {
    if ((this.tolls.get(key) ?? 0) === coins) return;
    if (coins === 0) this.tolls.delete(key);
    else this.tolls.set(key, coins);
    this.changedTolls.set(key, coins);
  }

  /**
   * Zápis do schránky vsi `villageId`; `ref` – `caravanPostRef` (klíč karavany, mapa, `by`, druh
   * a den).
   */
  private post(
    villageId: string,
    day: number,
    cell: GridCell,
    body: Extract<VillageEventBody, { kind: 'merchants-arrive' | 'toll-paid' | 'caravan-turned' }>,
    by: string = villageId,
  ): void {
    this.posts.push({ villageId, day, body, ref: caravanPostRef(body, cell, by, day) });
  }
}

/**
 * `ref` zápisu karavany do schránky vsi: klíč karavany, mapa, `by` (klíč hlídky – mýto a otočení;
 * jinak id vsi), druh a den `day` – otočená karavana projede mapu cestou tam i zpět, zastaví ve vsi
 * podruhé a hlídce na ní platí znovu (stejný `ref` by druhý zápis zahodil a mince z měšce by
 * zmizely – CR 16. 12. 2026). Týž den a místo dá týž `ref` (opakovaný krok nic nezdvojí).
 */
export function caravanPostRef(
  body: Extract<VillageEventBody, { kind: 'merchants-arrive' | 'toll-paid' | 'caravan-turned' }>,
  cell: GridCell,
  by: string,
  day: number,
): string {
  return `${body.key}:${cellKey(cell)}:${by}:${body.kind}:${day}`;
}

/**
 * Krok světa karavan do dneška (včetně): odjezdy z `caravanDepartures`, pohyb po dnech, mýto
 * a brody, zápisy do schránek vsí na mapách, kam karavana vjede – `merchants-arrive` (všem vsím mapy
 * se stezkou kostry kromě vsí, o jejichž moru kupci vědí; s `plague`, nese-li karavana mor),
 * vsi každé hlídky, která karavanu zastavila, `toll-paid` / `caravan-turned`. `ref` zápisu = klíč
 * karavany, mapa, ves (u mýta klíč hlídky), druh a den – opakovaný krok nic nezdvojí. Hlídky z registru
 * jednou za krok (`onCells` map grafu karavan). Zápisy jdou do schránek před uložením světa
 * (pád mezi nimi zopakuje den s týmiž `ref`); souběžný krok uloží jen jeden (`saveDay`). První krok
 * pamatuje svůj den (`startedDay` – Rozhodnutí plánu 11) a dopočte rozjezd bez zápisů. Po uložení
 * světa zapíše rodům vsí se zastávkou vyprávění kupců (`recordMerchantTales`) – zápisy do schránek
 * ani stav karavan na tom nezávisí.
 */
export async function stepCaravans(
  deps: StepCaravansDeps,
  today: number,
): Promise<StepCaravansResult> {
  const world = await deps.caravans.world();
  if (world !== null && world.day >= today) {
    return {
      days: null,
      departed: 0,
      gone: 0,
      active: 0,
      posts: 0,
      landscapes: 0,
      raced: false,
      reports: 0,
    };
  }
  const startedDay = world?.startedDay ?? today;
  const from = world === null ? Math.max(0, today - CARAVAN_WARMUP_DAYS) : world.day + 1;
  const [stored, tolls, rows, patrols, traces] = await Promise.all([
    world === null ? Promise.resolve([]) : deps.caravans.active(),
    deps.caravans.knownTolls(),
    deps.caravans.maps(),
    deps.patrols.onCells(caravanRoadCells(deps.worldSeed)),
    world === null ? Promise.resolve([]) : deps.caravans.raids(from - TIDINGS.raidDays),
  ]);
  // zprávy karavan z doby před nimi (plán zpráv – Úloha 2), měšec karavan z doby před ním
  // a vyúčtování dílů ze souhrnů vsí – fakta z okamžiku kroku
  const caravans = stored.map((c) => withCaravanTidings(c, deps.worldSeed));
  const ledgers = villageLedgers(rows);
  for (const c of caravans) {
    withPurse(c);
    settleHanded(c, (villageId) => ledgers.get(villageId));
  }
  // zdržení boji výprav (Úloha B14): přepadená karavana odjede ze světa, v boji stojí, po boji
  // pojede o dobu boje později
  const holds = deps.holds ? await deps.holds() : [];
  const held = applyHolds(caravans, holds);
  const robbed = caravans.filter((c) => held.robbed.has(c.key));
  // uprchlí kupci (news.md – Přepadení karavany, bod 1): boj je zdrží, chycený zprávu nedonese
  const refugees = applyRefugeeHolds(traces, holds);
  const run = new CaravanRun(
    deps,
    caravans,
    tolls,
    mapInfos(rows),
    tollPatrols(patrols),
    deps.streamFords ?? new Map<string, boolean>(),
    deps.worldReports !== undefined && deps.worldDirectory !== undefined,
  );
  for (const t of traces) run.traces.set(t.key, t);
  for (const t of refugees.changed) run.changedTraces.add(t.key);
  run.frozenRefugees = refugees.frozen;
  for (const c of robbed) {
    run.active.delete(c.key);
    run.goneKeys.push(c.key);
    const hold = holds.find((h) => h.key === c.key && h.robbed && h.to !== null);
    if (hold) run.recordRaid(c, hold, rows, from);
  }
  run.frozen = held.frozen;
  for (let day = from; day <= today; day++) await run.day(day, day < startedDay);
  for (const event of run.posts) await deps.inbox.post(event);
  const saved = await deps.caravans.saveDay({
    fromDay: world?.day ?? null,
    day: today,
    startedDay,
    caravans: [...run.active.values()],
    gone: run.goneKeys,
    tolls: run.changedTolls,
    raids: [...run.changedTraces].sort().map((k) => run.traces.get(k)!),
  });
  const reports = saved ? await recordMerchantTales(deps, run.tales, rows, today) : 0;
  return {
    days: { from, to: today },
    departed: run.departed,
    gone: run.goneKeys.length,
    active: run.active.size,
    posts: run.posts.length,
    landscapes: run.landscapes,
    raced: !saved,
    reports,
  };
}

/**
 * Zdržení karavan boji výprav (plán 2026-12-06-groups – Úloha B14; mutuje karavany): skončené
 * nezapočtené zdržení posune další vjezd o dobu boje (`to − from`) a zapíše se do `holds`
 * (idempotentně); přepadená karavana (`robbed`) a karavana v běžícím boji (`frozen` – krok ji
 * nepohne) se vrátí zvlášť.
 */
export function applyHolds(
  caravans: readonly MerchantCaravan[],
  holds: readonly CaravanHold[],
): { robbed: Set<string>; frozen: Set<string> } {
  const robbed = new Set<string>();
  const frozen = new Set<string>();
  if (holds.length === 0) return { robbed, frozen };
  const byKey = new Map(caravans.map((c) => [c.key, c]));
  for (const h of holds) {
    const c = byKey.get(h.key);
    if (c === undefined || (c.holds ?? []).includes(h.id)) continue;
    if (h.to === null) {
      frozen.add(c.key);
      continue;
    }
    if (h.robbed) {
      robbed.add(c.key);
      continue;
    }
    c.milliDay += Math.max(0, h.to - h.from);
    (c.holds ??= []).push(h.id);
  }
  return { robbed, frozen };
}

/** Vyúčtování kupců karavan podle vsi ze souhrnů (`CaravanMapVillage.ledger`) – jen vsi, které ho mají. */
function villageLedgers(rows: readonly CaravanMapRow[]): Map<string, CaravanMapVillage['ledger']> {
  const out = new Map<string, CaravanMapVillage['ledger']>();
  for (const row of rows) {
    for (const v of row.villages) if (v.ledger !== undefined) out.set(v.id, v.ledger);
  }
  return out;
}

/**
 * Zapíše rodům vsí, kde karavany v kroku zastavily, zprávy `merchants` (Rozhodnutí plánu 5) – až po
 * uložení světa karavan (krok, který prohrál souběh, nezapíše nic). Ves bez živého rodu nic. Rod
 * a mapa jednou za krok s posledním dnem; snímky sídel jednou za krok (`snapshotsOn`) jen map se
 * sídlem podle faktů kroku (`maps()`), ostatní „nikdo tu nebydlí“. Po rodu jedna dávka `merge` –
 * opakování nic nezmění; chyba jednoho rodu nezastaví ostatní a vyhodí se na konci.
 */
async function recordMerchantTales(
  deps: StepCaravansDeps,
  tales: ReadonlyMap<string, Tales>,
  rows: readonly CaravanMapRow[],
  today: number,
): Promise<number> {
  const { worldReports, worldDirectory } = deps;
  if (!worldReports || !worldDirectory || tales.size === 0) return 0;
  const houses = await worldReports.housesOfVillages([...tales.keys()].sort());
  const byHouse = new Map<string, Tales>();
  for (const [villageId, heard] of tales) {
    const houseId = houses.get(villageId);
    if (houseId === undefined) continue;
    let known = byHouse.get(houseId);
    if (known === undefined) {
      known = new Map();
      byHouse.set(houseId, known);
    }
    for (const [key, tale] of heard) {
      const had = known.get(key);
      if (had === undefined || had.day < tale.day) {
        known.set(key, { cell: tale.cell, day: tale.day });
      }
    }
  }
  if (byHouse.size === 0) return 0;
  const settled = new Set(rows.filter((r) => r.villages.length > 0).map((r) => cellKey(r.cell)));
  const cells = new Map<string, GridCell>();
  for (const known of byHouse.values()) {
    for (const [key, tale] of known) if (settled.has(key)) cells.set(key, tale.cell);
  }
  const snapshots =
    cells.size === 0
      ? new Map<string, CellSnapshot | null>()
      : await snapshotsOn({ reports: worldReports, worldDirectory }, [...cells.values()], today);
  let written = 0;
  let failure: unknown = null;
  for (const houseId of [...byHouse.keys()].sort()) {
    const reports: CellReport[] = [...byHouse.get(houseId)!.values()].map((tale) => ({
      cell: tale.cell,
      day: tale.day,
      source: 'merchants',
      settlement: snapshots.get(cellKey(tale.cell)) ?? null,
    }));
    try {
      await worldReports.merge(houseId, reports);
      written += reports.length;
    } catch (error) {
      failure ??= error;
    }
  }
  if (failure !== null) throw failure;
  return written;
}

/** Vsi s morem, které karavana zná, v dřívější a teď – stejné? */
function sameSet(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a === b) return true;
  if (a.size !== b.size) return false;
  for (const id of a) if (!b.has(id)) return false;
  return true;
}

/** Karavana, která o moru nic neví. */
const NO_SICK: ReadonlySet<string> = new Set();
