import { CARAVANS } from '../../village/rules/rules-merchants';
import {
  TRAVEL_MAP_MILLI_DAYS,
  mapEnterBefore,
  mapMilliDaysAt,
  villageCrossingMilliDays,
} from '../travel-tempo';
import type { GridCell } from '../../village/people/world-grid';
import { trailPath } from '../skeleton/trail-stops';
import { caravanGraph, type CaravanEdge, type CaravanGateEdge, type CaravanGraph } from './graph';
import type { CaravanLeg, CaravanPlan, CaravanPoint, CaravanWorldView } from './types';

// Trasa karavany (plán mostů – Rozhodnutí plánu 1, 2, 4, 21; markets.md – Mýto a cesty karavan):
// nejlevnější cesta po spojeních stezek kostry uvnitř hranice k výstupní bráně. Cena = dny ×
// cena dne + mýta, jak je kupci znají. Dijkstra jako `trailDetour` (lineární výběr minima,
// remízy podle klíče uzlu) nad grafem karavan (`caravanGraph`). Čas se sčítá v celých tisícinách
// dne a mýta v celých mincích – cena z nich vyjde stejně v jakémkoli pořadí sčítání.
// Zisk zastávek (markets.md – Zisk karavany; Martin 7. 12. 2026: „karavana by měla počítat svoje
// náklady a zisky“): cesty se porovnávají po odečtení zisku vsí na nich (`caravanPlanNet`); Dijkstra
// záporné hrany neumí, hledání proto odečte zisk úseku nejvýš do jeho ceny (návrh Clauda). Zisk
// každé mapy (vsí na ní) se na cestě počítá nejvýš jednou – vrátí-li se karavana po stejném spojení
// nebo projede mapou podruhé, tam už nakoupila (markets.md – Zisk karavany).

/**
 * Tisíciny dne přejezdu mapy karavanou (markets.md – Dálkové karavany, Tempo výprav; travel.md –
 * Pravidla 1): stezka dlouhá `trailM` metrů tempem výprav po vyšlapané cestě krát poměr času stezky
 * vsi k vyšlapané (`trodden` – 1000 = vyšlapaná, `trailCrossingMilliDays` pěšky) – přejezd mapy
 * pro všechny cesty mezi vsemi (`villageCrossingMilliDays`). Celé tisíciny, nejméně 1.
 */
export function caravanCrossingMilliDays(trailM: number, trodden = 1000): number {
  return villageCrossingMilliDays({ milliDays: trodden, trailM });
}

/**
 * Tisíciny dne přejezdu mapy bez faktů – vyšlapaná stezka typické délky (`TRAVEL_MAP_MILLI_DAYS`;
 * ≈ 5,2 dne). I mapa za hranicí (cesta k sousední bráně).
 */
export const CARAVAN_MAP_MILLI_DAYS = TRAVEL_MAP_MILLI_DAYS;

/**
 * Tisíciny dne, které karavana stojí ve vsi, kde udělá tržní den (markets.md – Dálkové karavany, Den
 * ve vsi; Martin 5. 12. 2026) – další vjezd o tolik později. Trasa je nepočítá (kupci kvůli obchodu
 * jedou, ne aby se zastávkám vyhnuli – návrh Clauda).
 */
export const CARAVAN_STOP_MILLI_DAYS = 1000 * CARAVANS.stopDays;

/** Shoda cen – rozdíl do této hodnoty (mince) je remíza (plán mostů – Pasti). */
export const CARAVAN_COST_EPSILON = 1e-9;

/**
 * Čas a mýto kusu cesty – celá čísla – a zisk zastávek na něm (mince; mapa, kterou cesta už má,
 * znovu nic – `extend`). `off` – sleva hledání: Σ přes úseky zisku úseku nejvýš do ceny úseku
 * (`spanCost`, `extend`), cena hledání `searchOf` tak neklesne pod 0.
 */
interface Cost {
  readonly md: number;
  readonly toll: number;
  readonly gain: number;
  readonly off: number;
}

const ZERO: Cost = { md: 0, toll: 0, gain: 0, off: 0 };
const add = (p: Cost, q: Cost): Cost => ({
  md: p.md + q.md,
  toll: p.toll + q.toll,
  gain: p.gain + q.gain,
  off: p.off + q.off,
});
const cellKey = (c: GridCell): string => `${c.x},${c.y}`;

/** Mapa se ziskem zastávek – klíč `x,y` a zisk (mince). */
interface GainCell {
  readonly key: string;
  readonly coins: number;
}

/** Kus spojení – cena (zisk každé jeho mapy jednou) a jeho mapy se ziskem v pořadí jízdy. */
interface Span {
  readonly cost: Cost;
  readonly gains: readonly GainCell[];
}

/** Cena cesty a klíče map se ziskem, které už má (zisk každé mapy jen jednou). */
interface Costed {
  readonly cost: Cost;
  readonly seen: readonly string[];
}

/** Rozpracovaná cesta – úseky, jejich cena a mapy se ziskem na nich. */
interface Route extends Costed {
  readonly legs: readonly CaravanLeg[];
}

const EMPTY: Route = { legs: [], cost: ZERO, seen: [] };

/** Výpočet jednoho plánu – pohled, graf, zakázaná mapa a mezipaměť cen map a spojení. */
interface Context {
  readonly view: CaravanWorldView;
  readonly graph: CaravanGraph;
  readonly avoid: string | null;
  readonly cells: Map<string, Cost>;
  readonly spans: Map<string, Span | null>;
}

/** Náklady – dny × cena dne + mýta. */
function valueOf(ctx: Context, cost: Cost): number {
  return (cost.md * ctx.view.dayCoins) / 1000 + cost.toll;
}

/** Cena hledání (Dijkstra) – náklady bez slevy úseků; každý úsek přidá ≥ 0. */
function searchOf(ctx: Context, cost: Cost): number {
  return cost.off > 0 ? valueOf(ctx, cost) - cost.off : valueOf(ctx, cost);
}

/** Čistá cena – náklady bez zisku zastávek (může být záporná); porovnání hotových cest. */
function netOf(ctx: Context, cost: Cost): number {
  return cost.gain > 0 ? valueOf(ctx, cost) - cost.gain : valueOf(ctx, cost);
}

function cellCost(ctx: Context, cell: GridCell): Cost {
  const key = cellKey(cell);
  const cached = ctx.cells.get(key);
  if (cached !== undefined) return cached;
  const cost: Cost = {
    md: ctx.view.facts(cell)?.milliDays ?? CARAVAN_MAP_MILLI_DAYS,
    toll: ctx.view.knownToll(cell),
    gain: Math.max(0, ctx.view.gain?.(cell) ?? 0),
    off: 0,
  };
  ctx.cells.set(key, cost);
  return cost;
}

/** Sleva hledání úseku – zisk `gain` nejvýš do ceny úseku `cost` (dny i mýta). */
function offOf(ctx: Context, cost: Cost, gain: number): number {
  return gain > 0 ? Math.min(gain, valueOf(ctx, cost)) : 0;
}

/**
 * Cena map `path` za `from` až po `to` (včetně) ve směru od `from` k `to`; null = kus vede přes
 * zakázanou mapu. Prázdný kus (`from === to`) nic nestojí. Sleva hledání úseku = zisk jeho map
 * nejvýš do jeho ceny (dny i mýta) – úsek pro Dijkstru nestojí méně než 0 (návrh Clauda: úsek
 * spojení je jednotka volby trasy, zisk vsi tak pokryje i mýto hlídky na sousední mapě spojení).
 * Zisk mapy, kterou cesta před úsekem už má, odečte až `extend`.
 */
function spanCost(ctx: Context, edge: CaravanEdge, from: number, to: number): Span | null {
  const key = `${edge.key}:${from}:${to}`;
  const cached = ctx.spans.get(key);
  if (cached !== undefined) return cached;
  const step = to >= from ? 1 : -1;
  let cost: Cost = ZERO;
  const gains: GainCell[] = [];
  for (let i = from + step; step > 0 ? i <= to : i >= to; i += step) {
    const cell = edge.path[i]!;
    const k = cellKey(cell);
    if ((ctx.avoid !== null && k === ctx.avoid) || ctx.view.avoidCells?.has(k) === true) {
      ctx.spans.set(key, null);
      return null;
    }
    const c = cellCost(ctx, cell);
    if (c.gain > 0 && !gains.some((g) => g.key === k)) {
      gains.push({ key: k, coins: c.gain });
      cost = add(cost, c);
    } else {
      cost = add(cost, { ...c, gain: 0 });
    }
  }
  const span: Span = { cost: { ...cost, off: offOf(ctx, cost, cost.gain) }, gains };
  ctx.spans.set(key, span);
  return span;
}

/**
 * Cesta `from` prodloužená o úsek `span` (markets.md – Zisk karavany): zisk mapy, kterou cesta už
 * má (`seen` – karavana se vrací po stejném spojení nebo jede mapou podruhé), se nepočítá znovu –
 * ani v zisku, ani ve slevě hledání; dny a mýto úseku celé.
 */
function extend(ctx: Context, from: Costed, span: Span): Costed {
  if (span.gains.length === 0) return { cost: add(from.cost, span.cost), seen: from.seen };
  const fresh = span.gains.filter((g) => !from.seen.includes(g.key));
  const seen = [...from.seen, ...fresh.map((g) => g.key)];
  if (fresh.length === span.gains.length) return { cost: add(from.cost, span.cost), seen };
  let gain = 0;
  for (const g of fresh) gain += g.coins;
  const part: Cost = { ...span.cost, gain, off: offOf(ctx, span.cost, gain) };
  return { cost: add(from.cost, part), seen };
}

function trailLeg(edge: CaravanEdge, from: number, to: number): CaravanLeg {
  return { kind: 'trail', block: edge.connection.block, dir: edge.connection.dir, from, to };
}

/**
 * Cesta `route` dál po spojení `edge` od `from` (bez) po `to`, nebo null přes zakázanou mapu;
 * prázdný úsek cestu nezmění.
 */
function along(
  ctx: Context,
  route: Route,
  edge: CaravanEdge,
  from: number,
  to: number,
): Route | null {
  if (from === to) return route;
  const span = spanCost(ctx, edge, from, to);
  if (span === null) return null;
  return { ...extend(ctx, route, span), legs: [...route.legs, trailLeg(edge, from, to)] };
}

/** Mapy za hranicí mezi sousedními branami (`mapsToNext`); jiné brány null. */
function outsideMaps(graph: CaravanGraph, from: number, to: number): number | null {
  const n = graph.gates.length;
  let maps: number | null = null;
  if (to === (from + 1) % n) maps = graph.gates[from]!.gate.mapsToNext;
  if (from === (to + 1) % n) {
    const back = graph.gates[to]!.gate.mapsToNext;
    maps = maps === null ? back : Math.min(maps, back);
  }
  return maps;
}

/** Cesta `route` dál za hranicí od brány `from` k sousední bráně `to`. */
function outside(graph: CaravanGraph, route: Route, from: number, to: number): Route {
  const maps = outsideMaps(graph, from, to)!;
  return {
    legs: [...route.legs, { kind: 'outside', fromGate: from, toGate: to }],
    cost: add(route.cost, { md: maps * CARAVAN_MAP_MILLI_DAYS, toll: 0, gain: 0, off: 0 }),
    seen: route.seen,
  };
}

/** Brána a její sousedé – bez opakování (svět s jednou či dvěma branami). */
function withNeighbours(n: number, gate: number): number[] {
  return [...new Set([gate, (gate + 1) % n, (gate - 1 + n) % n])];
}

/**
 * Smí karavana objet bránu sousední branou za hranicí (Rozhodnutí plánu 21)? Jen když jí na
 * kusu brány uvnitř (od přechodu po vnitřní uzel) něco brání – známé mýto nebo zakázaná mapa.
 * Bez mýta jede karavana branou, kterou si vylosovala, a za hranicí nejede.
 */
function gateDetourAllowed(ctx: Context, gate: CaravanGateEdge): boolean {
  const span = spanCost(ctx, gate.edge, gate.outsideIndex, gate.innerIndex);
  return span === null || span.cost.toll > 0;
}

interface Reached extends Costed {
  readonly prev: string | null;
  readonly via: { readonly edge: CaravanEdge; readonly forward: boolean } | null;
}

/**
 * Dijkstra po vnitřních spojeních z uzlu `source` s počáteční cenou `start` (i mapy se ziskem cesty
 * k němu) – podle ceny hledání (`searchOf` – úsek se slevou za zisk map, které cesta ještě nemá,
 * nejvýš do jeho ceny).
 */
function dijkstra(ctx: Context, source: string, start: Costed): Map<string, Reached> {
  const reached = new Map<string, Reached>([
    [source, { cost: start.cost, seen: start.seen, prev: null, via: null }],
  ]);
  const done = new Set<string>();
  for (;;) {
    let u: string | null = null;
    let best = Infinity;
    for (const [node, r] of reached) {
      if (done.has(node)) continue;
      const v = searchOf(ctx, r.cost);
      if (
        u === null ||
        v < best - CARAVAN_COST_EPSILON ||
        (v <= best + CARAVAN_COST_EPSILON && node < u)
      ) {
        u = node;
        best = v;
      }
    }
    if (u === null) return reached;
    done.add(u);
    const from = reached.get(u)!;
    for (const { edge, forward } of ctx.graph.links.get(u) ?? []) {
      const to = forward ? edge.b : edge.a;
      if (done.has(to)) continue;
      const last = edge.path.length - 1;
      const span = spanCost(ctx, edge, forward ? 0 : last, forward ? last : 0);
      if (span === null) continue;
      const next = extend(ctx, from, span);
      const old = reached.get(to);
      if (
        old !== undefined &&
        searchOf(ctx, next.cost) >= searchOf(ctx, old.cost) - CARAVAN_COST_EPSILON
      ) {
        continue;
      }
      reached.set(to, { ...next, prev: u, via: { edge, forward } });
    }
  }
}

/** Úseky z Dijkstry od zdroje k uzlu `node`. */
function legsTo(reached: Map<string, Reached>, node: string): CaravanLeg[] {
  const legs: CaravanLeg[] = [];
  let at: string | null = node;
  while (at !== null) {
    const r: Reached = reached.get(at)!;
    if (r.via !== null) {
      const last = r.via.edge.path.length - 1;
      legs.push(trailLeg(r.via.edge, r.via.forward ? 0 : last, r.via.forward ? last : 0));
    }
    at = r.prev;
  }
  return legs.reverse();
}

/** Je `a` levnější než `b` (o víc než remízu) – čistou cenou, po odečtení zisku zastávek? */
function cheaper(ctx: Context, a: Route, b: Route | null): boolean {
  return b === null || netOf(ctx, a.cost) < netOf(ctx, b.cost) - CARAVAN_COST_EPSILON;
}

/**
 * Z uzlu `node` (cesta k němu `prefix`) k výstupní bráně: výstup branou `toGate`, nebo sousední
 * branou a za hranicí k ní, když je kus `toGate` drahý (Rozhodnutí plánu 21). Brána, kterou
 * karavana vjela (`entry`), výstupem být nesmí.
 */
function fromNode(
  ctx: Context,
  node: string,
  prefix: Route,
  toGate: number,
  entry: number | null,
): Route | null {
  const reached = dijkstra(ctx, node, prefix);
  const n = ctx.graph.gates.length;
  const exits = gateDetourAllowed(ctx, ctx.graph.gates[toGate]!)
    ? withNeighbours(n, toGate)
    : [toGate];
  let best: Route | null = null;
  for (const exit of exits) {
    if (exit === entry) continue;
    const gate = ctx.graph.gates[exit]!;
    const at = reached.get(gate.inner);
    if (at === undefined) continue;
    const legs = [...prefix.legs, ...legsTo(reached, gate.inner)];
    const out = along(
      ctx,
      { legs, cost: at.cost, seen: at.seen },
      gate.edge,
      gate.innerIndex,
      gate.crossingIndex,
    );
    if (out === null) continue;
    const route = exit !== toGate ? outside(ctx.graph, out, exit, toGate) : out;
    if (cheaper(ctx, route, best)) best = route;
  }
  return best;
}

/**
 * Před branou `gate` za hranicí (cesta sem `prefix`): vjede jí, nebo – je-li kus brány drahý –
 * sousední branou po cestě za hranicí (Rozhodnutí plánu 21).
 */
function fromOutside(ctx: Context, gate: number, toGate: number, prefix: Route): Route | null {
  const n = ctx.graph.gates.length;
  const entries = gateDetourAllowed(ctx, ctx.graph.gates[gate]!) ? withNeighbours(n, gate) : [gate];
  let best: Route | null = null;
  for (const entry of entries) {
    const g = ctx.graph.gates[entry]!;
    const via = entry !== gate ? outside(ctx.graph, prefix, gate, entry) : prefix;
    const into = along(ctx, via, g.edge, g.outsideIndex, g.innerIndex);
    if (into === null) continue;
    const route = fromNode(ctx, g.inner, into, toGate, entry);
    if (route !== null && cheaper(ctx, route, best)) best = route;
  }
  return best;
}

/** Z bodu na spojení (`point` – vjíždí na mapu `index`), bez otočení. */
function fromTrail(
  ctx: Context,
  edge: CaravanEdge,
  index: number,
  forward: boolean,
  toGate: number,
  prefix: Route,
  entering: boolean,
): Route | null {
  const step = forward ? 1 : -1;
  const gate = ctx.graph.gateByEdge.get(edge.key);
  if (gate === undefined) {
    const end = forward ? edge.path.length - 1 : 0;
    const leg = along(ctx, prefix, edge, index - step, end);
    if (leg === null) return null;
    return fromNode(ctx, forward ? edge.b : edge.a, leg, toGate, null);
  }
  const inward = (gate.innerIndex - gate.outsideIndex) * step > 0;
  if (inward) {
    const leg = along(ctx, prefix, edge, index - step, gate.innerIndex);
    if (leg === null) return null;
    return fromNode(ctx, gate.inner, leg, toGate, gate.gate.index);
  }
  // ven branou: mapy až po přechod (za ním už žádné)
  const beyond = (index - gate.crossingIndex) * step > 0;
  const out = beyond ? prefix : along(ctx, prefix, edge, index - step, gate.crossingIndex);
  if (out === null) return null;
  // ven výstupní branou – i brána, kterou vjela, když je cílem otočené karavany (markets.md –
  // Mýto a cesty karavan, Martin 5. 12. 2026: „Ano, ať se otočí a vyjede jinou branou“)
  if (gate.gate.index === toGate) return out;
  // otočila se na kusu brány, kterou vjela – ještě je na začátku cesty, smí jinou branou
  if (entering) return fromOutside(ctx, gate.gate.index, toGate, out);
  if (outsideMaps(ctx.graph, gate.gate.index, toGate) === null) return null;
  return outside(ctx.graph, out, gate.gate.index, toGate);
}

function finish(ctx: Context, route: Route | null): CaravanPlan | null {
  if (route === null) return null;
  return {
    legs: route.legs,
    milliDays: route.cost.md,
    tollCoins: route.cost.toll,
    cost: valueOf(ctx, route.cost),
    ...(route.cost.gain > 0 ? { gainCoins: route.cost.gain } : {}),
  };
}

/**
 * Čistá cena plánu – náklady (dny × cena dne + mýta) bez zisku zastávek na něm (markets.md – Zisk
 * karavany; Martin 7. 12. 2026): karavana pojede tou, kde jí po odečtení nákladů zůstane nejvíc.
 */
export function caravanPlanNet(plan: CaravanPlan): number {
  return plan.cost - (plan.gainCoins ?? 0);
}

/**
 * Nejlevnější cesta karavany z bodu `at` (před branou, nebo vjezd na mapu spojení – i ta mapa je
 * v ceně) k výstupní bráně `toGate` (Rozhodnutí plánu 4): po spojeních uvnitř hranice, cena =
 * Σ dny map (`facts.milliDays`, prázdná mapa den) × `dayCoins` + Σ známá mýta − Σ zisk zastávek
 * (`view.gain`, každá mapa nejvýš jednou; hledání se slevou úseku nejvýš do jeho ceny, výstup
 * a vjezd branou čistou cenou – markets.md – Zisk karavany). Za hranicí jen ke
 * sousední bráně a jen na začátku a na konci cesty, když je kus vlastní brány drahý (Rozhodnutí
 * plánu 21). `avoid` – mapu karavana objede; s `turnBack` se otočí (na mapu `at` nevjede a jede
 * zpět – i cesta zpět je v ceně). Na spojení karavana sama nezatáčí zpět. null = cesta není.
 * Deterministické – remízy podle klíče uzlu.
 */
export function planCaravanRoute(
  view: CaravanWorldView,
  at: CaravanPoint,
  toGate: number,
  avoid?: { readonly cell: GridCell; readonly turnBack: boolean },
): CaravanPlan | null {
  const graph = caravanGraph(view.worldSeed);
  const n = graph.gates.length;
  if (!Number.isInteger(toGate) || toGate < 0 || toGate >= n) return null;
  const ctx: Context = {
    view,
    graph,
    avoid: avoid ? cellKey(avoid.cell) : null,
    cells: new Map(),
    spans: new Map(),
  };
  const point = at.kind === 'gate' ? gateEntryPoint(graph, at.gate) : at;
  if (point === null) return null;
  const edge = graph.edges.get(`${point.block.x},${point.block.y},${point.dir}`);
  if (edge === undefined || point.index < 0 || point.index >= edge.path.length) return null;
  if (at.kind === 'gate' && !avoid?.turnBack)
    return finish(ctx, fromOutside(ctx, at.gate, toGate, EMPTY));
  if (!avoid?.turnBack)
    return finish(ctx, fromTrail(ctx, edge, point.index, point.forward, toGate, EMPTY, false));
  // otočení: vjede zpět na mapu, ze které přijela, a jede opačně
  const gate = graph.gateByEdge.get(edge.key);
  const step = point.forward ? 1 : -1;
  const inward = gate !== undefined && (gate.innerIndex - gate.outsideIndex) * step > 0;
  const back = point.index - step;
  if (back < 0 || back >= edge.path.length) return null;
  return finish(ctx, fromTrail(ctx, edge, back, !point.forward, toGate, EMPTY, inward));
}

/** Bod vjezdu branou – přechod hranice na spojení brány, směr dovnitř. */
function gateEntryPoint(
  graph: CaravanGraph,
  gate: number,
): Extract<CaravanPoint, { kind: 'trail' }> | null {
  const g = graph.gates[gate];
  if (g === undefined) return null;
  return {
    kind: 'trail',
    block: g.edge.connection.block,
    dir: g.edge.connection.dir,
    index: g.crossingIndex,
    forward: g.innerIndex > g.outsideIndex,
  };
}

/** Mapa bodu – přechod hranice brány, nebo mapa spojení; null = bod není v grafu. */
export function caravanPointCell(worldSeed: number, at: CaravanPoint): GridCell | null {
  const graph = caravanGraph(worldSeed);
  const point = at.kind === 'gate' ? gateEntryPoint(graph, at.gate) : at;
  if (point === null) return null;
  const path = graph.edges.get(`${point.block.x},${point.block.y},${point.dir}`)?.path;
  return path?.[point.index] ?? null;
}

/**
 * Mapa, ze které karavana vjíždí na `at` (`index − 1` při jízdě dopředu, jinak `index + 1`); null –
 * brána (právě vjíždí) nebo bod mimo cestu.
 */
export function caravanPreviousCell(worldSeed: number, at: CaravanPoint): GridCell | null {
  if (at.kind === 'gate') return null;
  const path = caravanGraph(worldSeed).edges.get(`${at.block.x},${at.block.y},${at.dir}`)?.path;
  return path?.[at.index + (at.forward ? -1 : 1)] ?? null;
}

/** Bod vjezdu na mapu branou (pro rozhodnutí na přechodu hranice) – `gate` jako bod spojení. */
export function caravanGatePoint(worldSeed: number, gate: number): CaravanPoint | null {
  return gateEntryPoint(caravanGraph(worldSeed), gate);
}

/**
 * Tisíciny dne cesty karavany za hranicí přes `maps` map (`caravanOutsideMaps`) od absolutní tisíciny
 * `startMilli`: každá celá mapa vstoupená v zimě sněhem (`mapMilliDaysAt`; travel.md – Pravidla 1,
 * sníh), zbytek mapy podle vstupu na něj.
 */
export function caravanOutsideMilliDays(maps: number, startMilli: number): number {
  let t = startMilli;
  for (let i = 0; i < Math.floor(maps); i++) t += mapMilliDaysAt(CARAVAN_MAP_MILLI_DAYS, t);
  const rest = maps - Math.floor(maps);
  if (rest > 0) t += mapMilliDaysAt(rest * CARAVAN_MAP_MILLI_DAYS, t);
  return t - startMilli;
}

/** Začátek cesty za hranicí přes `maps` map, která skončí v `endMilli` – opak `caravanOutsideMilliDays`. */
export function caravanOutsideStart(maps: number, endMilli: number): number {
  let t = endMilli;
  const rest = maps - Math.floor(maps);
  if (rest > 0) t = mapEnterBefore(rest * CARAVAN_MAP_MILLI_DAYS, t);
  for (let i = 0; i < Math.floor(maps); i++) t = mapEnterBefore(CARAVAN_MAP_MILLI_DAYS, t);
  return t;
}

/**
 * Mapy cesty za hranicí mezi sousedními branami `from` a `to` (`mapsToNext`, Rozhodnutí plánu 21 –
 * den na mapu); brány, které sousední nejsou, null.
 */
export function caravanOutsideMaps(worldSeed: number, from: number, to: number): number | null {
  return outsideMaps(caravanGraph(worldSeed), from, to);
}

/** Mapy úseku spojení v pořadí jízdy (bez `from`, s `to`); úsek za hranicí []. */
export function caravanLegCells(worldSeed: number, leg: CaravanLeg): GridCell[] {
  if (leg.kind === 'outside') return [];
  const path = trailPath(worldSeed, { block: leg.block, dir: leg.dir }) ?? [];
  const step = leg.to >= leg.from ? 1 : -1;
  const cells: GridCell[] = [];
  for (let i = leg.from + step; step > 0 ? i <= leg.to : i >= leg.to; i += step) {
    cells.push(path[i]!);
  }
  return cells;
}

/**
 * Mapy plánu, kterými karavana už projela, v pořadí jízdy (popis světa – kupci vyprávějí o všem,
 * čím prošli; Martin 5. 12. 2026): úseky před `leg` celé a z úseku `leg` mapy po bod `index` cesty
 * včetně. Úsek za hranicí nic nepřidá.
 */
export function caravanTraversedCells(
  worldSeed: number,
  plan: CaravanPlan,
  leg: number,
  index: number,
): GridCell[] {
  const cells: GridCell[] = [];
  for (let i = 0; i < leg && i < plan.legs.length; i++) {
    cells.push(...caravanLegCells(worldSeed, plan.legs[i]!));
  }
  const current = plan.legs[leg];
  if (current === undefined || current.kind === 'outside') return cells;
  const done = Math.abs(index - current.from);
  cells.push(...caravanLegCells(worldSeed, current).slice(0, done));
  return cells;
}

/** Mapy celé cesty uvnitř v pořadí jízdy (úseky za hranicí nic nepřidají). */
export function caravanPlanCells(worldSeed: number, plan: CaravanPlan): GridCell[] {
  return plan.legs.flatMap((leg) => caravanLegCells(worldSeed, leg));
}
