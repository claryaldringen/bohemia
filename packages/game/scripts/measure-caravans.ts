// Mýto dálkových karavan proti hodnotě map (premium-landscapes.md – Kalibrace, Změřeno – mýto
// karavan; plán mostů 2026-12-04 – Úloha 20). Celý svět uvnitř hranice, prázdný (žádná sídla):
//
// 1. Tok – karavany za rok na spojení a na mapu stezky (ves na stezce) proti dřívějším
//    `MERCHANTS.passesPerYear`; podíl map stezky bez karavan.
// 2. Nejvyšší mýto – na branách světa (hraniční průsmyk), brodech řeky na stezce (místo nivy
//    a Skalního meandru – `worldSeatSlot` 'ford') a vzorku ostatních map stezky: každá dvojice bran,
//    jejíž cesta mapou vede, zaplatí nejvýš cenu objížďky (`planCaravanRoute` s `avoid` minus přímá
//    cesta; kupci mýto znají předem). Jedno mýto mapy v celých mincích, které vynese nejvíc za rok
//    (mýto × karavany, které ho zaplatí), v mincích a v kg obilí (× `MARKET.grainKgPerCoin`) proti
//    `mapValue.trade` téže mapy; navíc mýto karavany, která o něm neví a už na mapu vjíždí (cesta
//    zpět je v ceně), a vliv vozové cesty – obě sousední mapy na cestě vozové, nebo celý svět.
// 3. Jídlo na cestu – obilí, které kupci karavany koupí ve vsi na stezce, je-li na trase jediná
//    (`caravanFoodNeedKg` – dny do výstupní brány, nejvýš `CARAVANS.foodDaysMax`).
// 4. Povodně – svět karavan (`stepCaravans`) v paměti den po dni, dva roky po rozjezdu: povodně
//    prázdných map (`cellWeatherSeed`), brody řeky kostry i potoka (krajina `emptyCellTerrain`);
//    čekání u brodu, objížďky a zpoždění karavan proti cestě bez povodní.
//
// Kód hry nemění. Pouštět s `nice -n 19` (stroj sdílí víc procesů):
// nice -n 19 npx tsx packages/game/scripts/measure-caravans.ts [seedy, výchozí 1,2,3,20270101]
//   [--years 2] [--no-floods] [--json soubor]

import { writeFileSync } from 'node:fs';
import { InMemoryCaravans, CaravanInbox } from '../src/application/__tests__/in-memory-caravans';
import { InMemoryPatrols } from '../src/application/__tests__/in-memory-patrols';
import { emptyCellTerrain } from '../src/application/cell-landscape';
import { stepCaravans } from '../src/application/step-caravans';
import { dayIndexOf } from '../src/domain/calendar';
import { CARAVAN_DAY_KG, PREMIUM_VALUE } from '../src/domain/landscape/premium/value';
import { caravanFoodNeedKg } from '../src/domain/village/trade/merchants';
import { CARAVANS, MARKET, MERCHANTS } from '../src/domain/village/rules';
import type { GridCell } from '../src/domain/village/people/world-grid';
import {
  CARAVAN_COST_EPSILON,
  borderGates,
  caravanGraph,
  caravanPlanCells,
  cellCaravanFlow,
  createSkeletonCache,
  insideWorld,
  planCaravanRoute,
  skeletonSlice,
  trailFords,
  worldSeatSlot,
  type CaravanMapFacts,
  type CaravanPlan,
  type CaravanPoint,
  type CaravanWorldView,
} from '../src/domain/world';

// ---------------------------------------------------------------------------------------------
// Parametry
// ---------------------------------------------------------------------------------------------

const argv = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const SEEDS = (argv.find((a) => /^\d[\d,]*$/.test(a)) ?? '1,2,3,20270101').split(',').map(Number);
const YEARS = Number(flag('--years') ?? 2);
const FLOODS = !argv.includes('--no-floods');
const JSON_OUT = flag('--json');

/** Cena dne cesty v mincích – jako svět karavan (`CARAVAN_DAY_COINS`). */
const DAY_COINS = CARAVAN_DAY_KG / MARKET.grainKgPerCoin;
/** Tisíciny dne přejezdu mapy s vozovou cestou (trade/trail-crossing – vozy 591). */
const WAGON_MILLI_DAYS = 591;
/** Každá kolikátá mapa stezky (mimo bránu a brod) jde do vzorku ostatních map. */
const TRAIL_SAMPLE_EVERY = 6;
/** Mapy bez jakékoli cesty (ani zpět k jiné bráně – nemá nastat) – objížďka 200 dní. */
const NO_DETOUR_DAYS = 200;

const cellKey = (c: GridCell): string => `${c.x},${c.y}`;

// ---------------------------------------------------------------------------------------------
// Statistika
// ---------------------------------------------------------------------------------------------

function quantile(values: readonly number[], p: number): number {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))]!;
}

function mean(values: readonly number[]): number {
  return values.length === 0 ? NaN : values.reduce((s, v) => s + v, 0) / values.length;
}

function fmt(n: number, digits = 0): string {
  if (!Number.isFinite(n)) return n > 0 ? '∞' : '–';
  return n.toLocaleString('cs-CZ', {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  });
}

/** Medián (p10–p90) jako text. */
function spread(values: readonly number[], digits = 0): string {
  if (values.length === 0) return '–';
  return `${fmt(quantile(values, 0.5), digits)} (${fmt(quantile(values, 0.1), digits)}–${fmt(quantile(values, 0.9), digits)})`;
}

// ---------------------------------------------------------------------------------------------
// Pohled karavan na prázdný svět
// ---------------------------------------------------------------------------------------------

const WAGON_FACTS: CaravanMapFacts = {
  milliDays: WAGON_MILLI_DAYS,
  fordBridges: false,
};

function viewOf(
  worldSeed: number,
  facts: (c: GridCell) => CaravanMapFacts | null = () => null,
): CaravanWorldView {
  return { worldSeed, dayCoins: DAY_COINS, facts, knownToll: () => 0 };
}

const gatePoint = (gate: number): CaravanPoint => ({ kind: 'gate', gate });

/** Bod, kde cesta `plan` vjíždí na mapu `cell` (jen úsek spojení), nebo null. */
/**
 * Bez objížďky k cílové bráně (Martin 5. 12. 2026: „Ano, ať se otočí a vyjede jinou branou“):
 * karavana zaplatí nejvýš cenu cesty zpět z mapy k jiné bráně (`decideAtToll`); bez cesty Infinity.
 */
function turnAwayCoins(
  worldSeed: number,
  view: CaravanWorldView,
  point: CaravanPoint | null,
  toGate: number,
  cell: GridCell,
): number {
  if (point === null) return Infinity;
  let best = Infinity;
  for (let gate = 0; gate < caravanGraph(worldSeed).gates.length; gate++) {
    if (gate === toGate) continue;
    const plan = planCaravanRoute(view, point, gate, { cell, turnBack: true });
    if (plan !== null) best = Math.min(best, plan.cost);
  }
  return best;
}

function entryPoint(worldSeed: number, plan: CaravanPlan, cell: GridCell): CaravanPoint | null {
  for (const leg of plan.legs) {
    if (leg.kind !== 'trail') continue;
    const path = caravanGraph(worldSeed).edges.get(
      `${leg.block.x},${leg.block.y},${leg.dir}`,
    )?.path;
    if (!path) continue;
    const step = leg.to >= leg.from ? 1 : -1;
    for (let i = leg.from + step; step > 0 ? i <= leg.to : i >= leg.to; i += step) {
      const c = path[i]!;
      if (c.x === cell.x && c.y === cell.y) {
        return { kind: 'trail', block: leg.block, dir: leg.dir, index: i, forward: step > 0 };
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// 1–3: tok, nejvyšší mýto, jídlo na cestu
// ---------------------------------------------------------------------------------------------

type SiteKind = 'gate' | 'ford' | 'trail';

interface PairRoute {
  readonly from: number;
  readonly to: number;
  readonly plan: CaravanPlan;
  /** Mapy cesty uvnitř v pořadí jízdy. */
  readonly cells: readonly GridCell[];
  /** Pořadí mapy na cestě (klíč `x,y` → index v `cells`). */
  readonly at: ReadonlyMap<string, number>;
}

interface TollResult {
  /** Mýto, které vynese nejvíc (celé mince); 0 = žádné. */
  readonly bestToll: number;
  /** Karavany za rok, které ho zaplatí. */
  readonly payers: number;
  /** Výnos za rok v mincích. */
  readonly coins: number;
  /** Výnos, kdyby každá karavana zaplatila právě svou objížďku (= horní mez, mince). */
  readonly ceilingCoins: number;
  /** Karavany bez jakékoli cesty – ani zpět k jiné bráně (od 5. 12. 2026 nemá nastat) – za rok. */
  readonly captive: number;
}

interface SiteRow {
  readonly seed: number;
  readonly kind: SiteKind;
  readonly cell: GridCell;
  readonly caravansPerYear: number;
  readonly detourMaps: number;
  /** `mapValue.trade` mapy (kg obilí za rok – brod s podílem zavřených dní). */
  readonly tradeKg: number;
  readonly toll: TollResult;
  /** Mýto karavany, která o něm neví a vjíždí na mapu (otočení i s cestou zpět). */
  readonly tollOnSite: TollResult | null;
  /** Obě sousední mapy na cestách přes místo vozové. */
  readonly tollWagonNeighbours: TollResult | null;
  /** Celý svět uvnitř vozový. */
  readonly tollWagonWorld: TollResult | null;
  /** Obilí, které karavany koupí ve vsi na mapě za rok, je-li na trase jediná (kg). */
  readonly foodKgPerYear: number;
  /** Medián dní do výstupní brány (jídlo jedné karavany). */
  readonly foodDaysMedian: number;
}

/** Nejvýnosnější mýto z cen objížďky dvojic (`limits` v mincích, váha = karavany za rok). */
function bestToll(limits: readonly { coins: number; weight: number }[]): TollResult {
  const captive = limits.filter((l) => !Number.isFinite(l.coins)).reduce((s, l) => s + l.weight, 0);
  const finite = limits
    .map((l) => ({
      coins: Number.isFinite(l.coins) ? l.coins : NO_DETOUR_DAYS * DAY_COINS,
      weight: l.weight,
    }))
    .filter((l) => l.coins > CARAVAN_COST_EPSILON);
  const ceilingCoins = finite.reduce((s, l) => s + l.coins * l.weight, 0);
  let best: TollResult = { bestToll: 0, payers: 0, coins: 0, ceilingCoins, captive };
  const top = Math.floor(Math.max(0, ...finite.map((l) => l.coins)) + CARAVAN_COST_EPSILON);
  for (let toll = 1; toll <= top; toll++) {
    const payers = finite
      .filter((l) => l.coins + CARAVAN_COST_EPSILON >= toll)
      .reduce((s, l) => s + l.weight, 0);
    if (toll * payers > best.coins + 1e-9) {
      best = { bestToll: toll, payers, coins: toll * payers, ceilingCoins, captive };
    }
  }
  return best;
}

function measureSeed(worldSeed: number): { sites: SiteRow[]; summary: Record<string, unknown> } {
  const t0 = performance.now();
  const graph = caravanGraph(worldSeed);
  const pairs = graph.gatePairs;
  const weight = CARAVANS.perYear / pairs.length;
  const bare = viewOf(worldSeed);

  // cesty dvojic bez mýt a povodní
  const routes: PairRoute[] = [];
  for (const [from, to] of pairs) {
    const plan = planCaravanRoute(bare, gatePoint(from), to);
    if (plan === null) continue;
    const cells = caravanPlanCells(worldSeed, plan);
    routes.push({ from, to, plan, cells, at: new Map(cells.map((c, i) => [cellKey(c), i])) });
  }
  const tRoutes = performance.now() - t0;

  // 1. mapy stezky uvnitř a spojení
  const trailCells = new Map<string, GridCell>();
  for (const edge of graph.edges.values()) {
    for (const c of edge.path) if (insideWorld(worldSeed, c)) trailCells.set(cellKey(c), c);
  }
  const perMap = [...trailCells.values()].map(
    (c) => cellCaravanFlow(worldSeed, c)?.caravansPerYear ?? 0,
  );
  const perEdge: number[] = [];
  for (const edge of graph.edges.values()) {
    const inner = edge.path.find(
      (c, i) => i > 0 && i < edge.path.length - 1 && insideWorld(worldSeed, c),
    );
    if (inner) perEdge.push(cellCaravanFlow(worldSeed, inner)?.caravansPerYear ?? 0);
  }

  // místa: brány, brody řeky (niva, meandr), vzorek ostatních map stezky s tokem
  const cache = createSkeletonCache(worldSeed);
  const sites: { kind: SiteKind; cell: GridCell }[] = [];
  const gateCells = new Set<string>();
  for (const gate of borderGates(worldSeed)) {
    const slice = skeletonSlice(worldSeed, gate.cell, cache);
    if (slice && worldSeatSlot(worldSeed, gate.cell, slice) === 'trail') {
      sites.push({ kind: 'gate', cell: gate.cell });
      gateCells.add(cellKey(gate.cell));
    }
  }
  let i = 0;
  for (const c of [...trailCells.values()].sort((a, b) => a.y - b.y || a.x - b.x)) {
    if (gateCells.has(cellKey(c))) continue;
    const slot = worldSeatSlot(worldSeed, c, skeletonSlice(worldSeed, c, cache));
    if (slot === 'ford') sites.push({ kind: 'ford', cell: c });
    else if (
      (cellCaravanFlow(worldSeed, c)?.caravansPerYear ?? 0) > 0 &&
      i++ % TRAIL_SAMPLE_EVERY === 0
    ) {
      sites.push({ kind: 'trail', cell: c });
    }
  }

  const wagonWorld = viewOf(worldSeed, (c) => (insideWorld(worldSeed, c) ? WAGON_FACTS : null));
  const rows: SiteRow[] = [];
  for (const site of sites) {
    const key = cellKey(site.cell);
    const through = routes.filter((r) => r.at.has(key));
    const flow = cellCaravanFlow(worldSeed, site.cell);
    const detourMaps = flow?.detourMaps ?? 0;
    const fordShare = site.kind === 'ford' ? PREMIUM_VALUE.fordClosedShare : 0;
    const tradeKg = detourMaps * MERCHANTS.daysPerCell * CARAVAN_DAY_KG * (1 - fordShare);
    const limitsIn = (
      view: CaravanWorldView,
      onSite: boolean,
    ): { coins: number; weight: number }[] =>
      through.map((r) => {
        if (onSite) {
          const point = entryPoint(worldSeed, r.plan, site.cell);
          if (point === null) return { coins: Infinity, weight };
          const pay = planCaravanRoute(view, point, r.to);
          const turn = planCaravanRoute(view, point, r.to, { cell: site.cell, turnBack: true });
          if (pay === null) return { coins: Infinity, weight };
          if (turn === null) {
            return { coins: turnAwayCoins(worldSeed, view, point, r.to, site.cell), weight };
          }
          return { coins: turn.cost - pay.cost, weight };
        }
        const base = view === bare ? r.plan : planCaravanRoute(view, gatePoint(r.from), r.to);
        const detour = planCaravanRoute(view, gatePoint(r.from), r.to, {
          cell: site.cell,
          turnBack: false,
        });
        if (base === null) return { coins: Infinity, weight };
        if (detour === null) {
          // mýto znají předem, ale otočí se až na mapě – cesta zpět odtud k jiné bráně
          const point = entryPoint(worldSeed, base, site.cell);
          return { coins: turnAwayCoins(worldSeed, view, point, r.to, site.cell), weight };
        }
        return { coins: detour.cost - base.cost, weight };
      });
    const toll = bestToll(limitsIn(bare, false));
    const deep = site.kind !== 'trail';
    let tollOnSite: TollResult | null = null;
    let tollWagonNeighbours: TollResult | null = null;
    let tollWagonWorld: TollResult | null = null;
    if (deep && through.length > 0) {
      tollOnSite = bestToll(limitsIn(bare, true));
      const neighbours = new Set<string>();
      for (const r of through) {
        const k = r.at.get(key)!;
        if (k > 0) neighbours.add(cellKey(r.cells[k - 1]!));
        if (k + 1 < r.cells.length) neighbours.add(cellKey(r.cells[k + 1]!));
      }
      const wagonNear = viewOf(worldSeed, (c) => (neighbours.has(cellKey(c)) ? WAGON_FACTS : null));
      tollWagonNeighbours = bestToll(limitsIn(wagonNear, false));
      tollWagonWorld = bestToll(limitsIn(wagonWorld, false));
    }
    const foodDays = through.map((r) => r.cells.length - 1 - r.at.get(key)!);
    rows.push({
      seed: worldSeed,
      kind: site.kind,
      cell: site.cell,
      caravansPerYear: flow?.caravansPerYear ?? 0,
      detourMaps,
      tradeKg,
      toll,
      tollOnSite,
      tollWagonNeighbours,
      tollWagonWorld,
      foodKgPerYear: foodDays.reduce((s, d) => s + caravanFoodNeedKg(Math.max(1, d)) * weight, 0),
      foodDaysMedian: quantile(foodDays, 0.5),
    });
  }
  const summary = {
    seed: worldSeed,
    gates: graph.gates.length,
    pairs: pairs.length,
    routeDays: spread(routes.map((r) => r.plan.milliDays / 1000)),
    trailMaps: trailCells.size,
    perMap: {
      mean: mean(perMap),
      p10: quantile(perMap, 0.1),
      p50: quantile(perMap, 0.5),
      p90: quantile(perMap, 0.9),
      max: Math.max(...perMap),
    },
    zeroMapShare: perMap.filter((v) => v === 0).length / perMap.length,
    perEdge: {
      mean: mean(perEdge),
      p10: quantile(perEdge, 0.1),
      p50: quantile(perEdge, 0.5),
      p90: quantile(perEdge, 0.9),
    },
    zeroEdgeShare: perEdge.filter((v) => v === 0).length / perEdge.length,
    ms: { routes: Math.round(tRoutes), total: Math.round(performance.now() - t0) },
  };
  return { sites: rows, summary };
}

// ---------------------------------------------------------------------------------------------
// 4: povodně – svět karavan den po dni
// ---------------------------------------------------------------------------------------------

interface FloodSummary {
  readonly seed: number;
  readonly caravans: number;
  readonly waited: number;
  readonly waitedRiver: number;
  readonly waitedStream: number;
  readonly waitDays: readonly number[];
  readonly detoured: number;
  readonly delays: readonly number[];
  readonly landscapes: number;
  readonly ms: number;
}

async function measureFloods(worldSeed: number): Promise<FloodSummary> {
  const t0 = performance.now();
  const caravans = new InMemoryCaravans();
  let landscapes = 0;
  const deps = {
    caravans,
    inbox: new CaravanInbox(),
    patrols: new InMemoryPatrols(),
    worldSeed,
    streamFords: new Map<string, boolean>(),
    cellLandscape: (cell: GridCell): Promise<ReturnType<typeof emptyCellTerrain>['landscape']> => {
      landscapes++;
      return Promise.resolve(emptyCellTerrain(worldSeed, cell).landscape);
    },
  };
  const firstYear = 501;
  const start = dayIndexOf({ year: firstYear, month: 1, day: 1 });
  const end = dayIndexOf({ year: firstYear + YEARS, month: 1, day: 1 }) - 1;
  await stepCaravans(deps, start);
  const bare = viewOf(worldSeed);
  interface Track {
    from: number;
    to: number;
    departDay: number;
    baseDays: number;
    legs: string;
    waits: number;
    waitRiver: boolean;
    waitStream: boolean;
    lastWait: number;
    detours: number;
    exitDay: number | null;
  }
  const tracks = new Map<string, Track>();
  for (let day = start + 1; day <= end; day++) {
    await stepCaravans(deps, day);
    const alive = new Set<string>();
    for (const c of caravans.caravans.values()) {
      alive.add(c.key);
      const year = Number(c.key.split(':')[1]);
      if (year < firstYear) continue;
      let t = tracks.get(c.key);
      if (!t) {
        const base = planCaravanRoute(bare, gatePoint(c.fromGate), c.toGate);
        t = {
          from: c.fromGate,
          to: c.toGate,
          departDay: day,
          baseDays: (base?.milliDays ?? 0) / 1000,
          legs: JSON.stringify(c.plan.legs),
          waits: 0,
          waitRiver: false,
          waitStream: false,
          lastWait: -1,
          detours: 0,
          exitDay: null,
        };
        tracks.set(c.key, t);
      }
      const legs = JSON.stringify(c.plan.legs);
      if (legs !== t.legs) {
        // prázdný svět nemá mýta – nový plán je objížďka zatopeného brodu
        t.detours++;
        t.legs = legs;
      }
      if (c.waitUntil !== undefined && c.waitUntil > day) {
        t.waits++;
        if (t.lastWait !== c.waitUntil) {
          t.lastWait = c.waitUntil;
          const at = c.at;
          const river =
            at.kind === 'trail' &&
            trailFords(worldSeed, { block: at.block, dir: at.dir }).includes(at.index);
          if (river) t.waitRiver = true;
          else t.waitStream = true;
        }
      }
    }
    for (const [key, t] of tracks) if (t.exitDay === null && !alive.has(key)) t.exitDay = day;
  }
  const done = [...tracks.values()].filter((t) => t.exitDay !== null);
  return {
    seed: worldSeed,
    caravans: done.length,
    waited: done.filter((t) => t.waits > 0).length,
    waitedRiver: done.filter((t) => t.waitRiver).length,
    waitedStream: done.filter((t) => t.waitStream).length,
    waitDays: done.filter((t) => t.waits > 0).map((t) => t.waits),
    detoured: done.filter((t) => t.detours > 0).length,
    delays: done.map((t) => t.exitDay! - t.departDay - t.baseDays),
    landscapes,
    ms: Math.round(performance.now() - t0),
  };
}

// ---------------------------------------------------------------------------------------------
// Výpis
// ---------------------------------------------------------------------------------------------

const KIND_NAME: Record<SiteKind, string> = {
  gate: 'brána (průsmyk)',
  ford: 'brod řeky (niva, meandr)',
  trail: 'ostatní mapa stezky',
};

function siteTable(rows: readonly SiteRow[]): void {
  console.log(
    '| místo | map | karavan/rok | mýto (mince) | platí karavan | výnos mince/rok | výnos kg/rok | mapValue.trade kg | výnos ÷ trade | strop ÷ trade | bez jiné cesty (karavan/rok) |',
  );
  console.log('|---|---|---|---|---|---|---|---|---|---|---|');
  for (const kind of ['gate', 'ford', 'trail'] as const) {
    const list = rows.filter((r) => r.kind === kind && r.caravansPerYear > 0);
    if (list.length === 0) continue;
    const kg = list.map((r) => r.toll.coins * MARKET.grainKgPerCoin);
    const ratio = list
      .filter((r) => r.tradeKg > 0)
      .map((r) => (r.toll.coins * MARKET.grainKgPerCoin) / r.tradeKg);
    const ceiling = list
      .filter((r) => r.tradeKg > 0)
      .map((r) => (r.toll.ceilingCoins * MARKET.grainKgPerCoin) / r.tradeKg);
    const captive = list.filter((r) => r.toll.captive > 0);
    console.log(
      `| ${KIND_NAME[kind]} | ${list.length} (${rows.filter((r) => r.kind === kind).length - list.length} bez karavan) | ${spread(
        list.map((r) => r.caravansPerYear),
        1,
      )} | ${spread(list.map((r) => r.toll.bestToll))} | ${spread(
        list.map((r) => r.toll.payers),
        1,
      )} | ${spread(list.map((r) => r.toll.coins))} | ${spread(kg)} | ${spread(list.map((r) => r.tradeKg))} | ${spread(ratio, 2)} | ${spread(ceiling, 2)} | ${fmt((100 * captive.length) / list.length)} % (${spread(
        captive.map((r) => r.toll.captive),
        1,
      )}) |`,
    );
  }
}

function variantTable(rows: readonly SiteRow[]): void {
  console.log(
    '| místo | výnos mince/rok | o mýtu neví (vjíždí) | sousední mapy vozové | celý svět vozový |',
  );
  console.log('|---|---|---|---|---|');
  for (const kind of ['gate', 'ford'] as const) {
    const list = rows.filter((r) => r.kind === kind && r.caravansPerYear > 0 && r.tollOnSite);
    if (list.length === 0) continue;
    const rel = (pick: (r: SiteRow) => TollResult | null): string =>
      spread(
        list.filter((r) => r.toll.coins > 0).map((r) => (pick(r)?.coins ?? 0) / r.toll.coins),
        2,
      );
    console.log(
      `| ${KIND_NAME[kind]} | ${spread(list.map((r) => r.toll.coins))} | × ${rel((r) => r.tollOnSite)} (mýto ${spread(list.map((r) => r.tollOnSite?.bestToll ?? 0))}) | × ${rel((r) => r.tollWagonNeighbours)} | × ${rel((r) => r.tollWagonWorld)} |`,
    );
  }
}

async function main(): Promise<void> {
  console.log(
    `Den karavany ${fmt(CARAVAN_DAY_KG, 1)} kg obilí = ${fmt(DAY_COINS, 3)} mince (kurz ${MARKET.grainKgPerCoin} kg), jídlo lidí ${fmt(caravanFoodNeedKg(1), 2)} kg/den; karavan za rok ${CARAVANS.perYear}, dřív ${MERCHANTS.passesPerYear} průjezdy na ves.`,
  );
  const allSites: SiteRow[] = [];
  const summaries: Record<string, unknown>[] = [];
  const floods: FloodSummary[] = [];
  for (const seed of SEEDS) {
    const { sites, summary } = measureSeed(seed);
    allSites.push(...sites);
    summaries.push(summary);
    console.log(`\n## Seed ${seed}`);
    console.log(JSON.stringify(summary));
    siteTable(sites);
    variantTable(sites);
    const food = (kind: SiteKind): string => {
      const list = sites.filter((r) => r.kind === kind && r.caravansPerYear > 0);
      return `${spread(list.map((r) => r.foodKgPerYear))} kg/rok, dní na cestu ${spread(list.map((r) => r.foodDaysMedian))}, max ${fmt(Math.max(0, ...list.map((r) => r.foodKgPerYear)))} kg`;
    };
    console.log(
      `Jídlo na cestu (ves sama na trase): brána ${food('gate')}; brod ${food('ford')}; stezka ${food('trail')}`,
    );
    if (FLOODS) {
      const f = await measureFloods(seed);
      floods.push(f);
      console.log(
        `Povodně ${YEARS} roky: karavan ${f.caravans}, čekalo ${f.waited} (${fmt((100 * f.waited) / Math.max(1, f.caravans), 1)} %; řeka ${f.waitedRiver}, potok ${f.waitedStream}), dní čekání ${spread(f.waitDays)}, objížďka ${f.detoured}, zpoždění dní ${spread(f.delays, 1)} (p99 ${fmt(quantile(f.delays, 0.99), 1)}, max ${fmt(Math.max(...f.delays), 1)}), krajin ${f.landscapes}, ${fmt(f.ms / 1000, 1)} s`,
      );
    }
  }
  console.log('\n## Všechny seedy');
  siteTable(allSites);
  variantTable(allSites);
  if (JSON_OUT) {
    writeFileSync(JSON_OUT, JSON.stringify({ summaries, sites: allSites, floods }, null, 1));
  }
}

await main();
