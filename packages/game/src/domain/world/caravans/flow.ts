import type { GridCell } from '../../village/people/world-grid';
import { CARAVANS } from '../../village/rules/rules-merchants';
import { TRAIL_DETOUR_NONE } from '../skeleton/trail-detour';
import { trailStops } from '../skeleton/trail-stops';
import { insideWorld } from '../skeleton/world-mask';
import { caravanGraph, type CaravanGraph } from './graph';

// Tok karavan (plán mostů – Rozhodnutí plánu 22; markets.md – Mýto a cesty karavan, Dálkové
// karavany): kolik karavan za rok čekáme na mapě stezky uvnitř hranice a kolik mincí by jim mapa
// mohla vzít mýtem – součet jejich objížděk v mapách (karavana zaplatí nejvýš cenu objížďky).
// Bez mýt, povodní a vozových cest – den na mapu. Každá dvojice bran, mezi kterými vede cesta
// uvnitř (`CaravanGraph.gatePairs` – tak losuje `caravanDepartures`), stejně často: očekávání, ne
// los konkrétního roku. Cesta dvojice je táž jako `planCaravanRoute` bez faktů (stejné remízy),
// objížďka mapy je cena nejlepší cesty dvojice, která mapu objede (jako `avoid` trasy), minus cena
// přímé; kus bez objížďky – cena cesty zpět k jiné bráně (`decideAtToll`; Martin 5. 12. 2026: „Ano,
// ať se otočí a vyjede jinou branou“). Čistá funkce seedu světa – jednou na seed, s mezipamětí.

/** Tok karavan na mapě (`caravanFlow`). */
export interface CaravanFlowAt {
  /** Očekávaný počet karavan za rok. */
  readonly caravansPerYear: number;
  /**
   * Σ objížděk těch karavan za rok v mapách – kolik dní cesty by dohromady dala za mýto (cena
   * jiné cesty dvojice bran minus cena přímé, nejméně 0; bez jiné cesty k její bráně cesta zpět
   * k jiné bráně – od první mapy kusu, mapa dál v kusu `cellCaravanFlow`).
   */
  readonly detourMaps: number;
}

/** Kus sítě na cestě dvojice bran a jeho objížďka (`caravanPairFlows`). */
export interface CaravanFlowStop {
  /** Klíč kusu – spojení `bx,by,dir` (u brány kus od přechodu k vnitřnímu uzlu), nebo uzel `bx,by`. */
  readonly key: string;
  /**
   * Objížďka kusu pro tuto dvojici v mapách (bez jiné cesty cesta zpět k jiné bráně od první mapy
   * kusu na cestě – `turnAway`).
   */
  readonly detourMaps: number;
}

/** Cesta dvojice bran bez mýt a povodní (`caravanPairFlows`). */
export interface CaravanPairFlow {
  readonly fromGate: number;
  readonly toGate: number;
  /** Mapy cesty od přechodu hranice vstupní brány po přechod výstupní (= dny). */
  readonly maps: number;
  /**
   * Kusy sítě v pořadí jízdy: brána, vnitřní uzel, střídavě spojení a uzel …, vnitřní uzel
   * výstupní brány, výstupní brána.
   */
  readonly stops: readonly CaravanFlowStop[];
}

/** Kus sítě, který mýto mapy zavře: vnitřní spojení, uzel, nebo kus spojení brány bez uzlu. */
type Unit =
  | { readonly kind: 'edge'; readonly edge: number }
  | { readonly kind: 'node'; readonly node: number }
  | { readonly kind: 'gate'; readonly gate: number };

interface Arc {
  readonly edge: number;
  readonly to: number;
  /** Mapy spojení za uzlem (bez něj) až po sousední uzel. */
  readonly len: number;
}

/** Síť grafu karavan s uzly očíslovanými podle klíče (pořadí čísel = pořadí remíz trasy). */
interface Net {
  readonly graph: CaravanGraph;
  readonly nodeKeys: readonly string[];
  readonly edgeKeys: readonly string[];
  /** Spojení z uzlu v pořadí `graph.links` (podle klíče spojení – jako trasa). */
  readonly adj: readonly (readonly Arc[])[];
  /** Vnitřní uzel brány. */
  readonly gateInner: readonly number[];
  /** Mapy kusu brány dovnitř – od přechodu po vnitřní uzel včetně (`span` trasy). */
  readonly entryMaps: readonly number[];
  /** Mapy kusu brány ven – za vnitřním uzlem po přechod. */
  readonly exitMaps: readonly number[];
}

/** Strom nejkratších cest z uzlu – vzdálenost v mapách, předchozí uzel a spojení k němu. */
interface Tree {
  readonly dist: Float64Array;
  readonly via: Int32Array;
  readonly arc: Int32Array;
}

/**
 * Kotva otočení bez objížďky na kusu: otočená karavana jede zpět k mapě `index` spojení kusu – mapa
 * kusu s indexem k má cestu zpět o |k − index| − `first` map delší než první mapa kusu.
 */
interface Anchor {
  readonly index: number;
  readonly first: number;
}

/** Mapa kusu sítě – klíč kusu a index mapy ve spojení (uzel −1). */
interface UnitCell {
  readonly unit: string;
  readonly index: number;
}

interface Computed {
  readonly flow: ReadonlyMap<string, CaravanFlowAt>;
  readonly pairs: readonly CaravanPairFlow[];
  /** Kus sítě mapy podle klíče `x,y` – mapy uvnitř, kudy karavana jezdí. */
  readonly cells: ReadonlyMap<string, UnitCell>;
  /** Kotvy otočení bez objížďky po kusech – kotva a kolik dvojic bran se k ní otočí. */
  readonly anchors: ReadonlyMap<string, readonly (Anchor & { readonly count: number })[]>;
  /** Počet dvojic bran – váha dvojice je `CARAVANS.perYear` ÷ `pairs`. */
  readonly pairCount: number;
}

/** Mezipaměť po seedech světa (graf kostry se nemění). */
const cache = new Map<number, Computed>();
/** Strop mezipaměti (seedy světa) – pak se vyprázdní; server zná jen jeden seed. */
const CACHE_LIMIT = 16;

const ZERO_FLOW: CaravanFlowAt = Object.freeze({ caravansPerYear: 0, detourMaps: 0 });
const cellKey = (c: GridCell): string => `${c.x},${c.y}`;

function netOf(graph: CaravanGraph): Net {
  const nodeKeys = [...graph.nodes.keys()].sort();
  const nodeIndex = new Map(nodeKeys.map((k, i) => [k, i]));
  const edgeKeys: string[] = [];
  const edgeIndex = new Map<string, number>();
  const adj = nodeKeys.map((key): Arc[] =>
    (graph.links.get(key) ?? []).map(({ edge, forward }) => {
      let index = edgeIndex.get(edge.key);
      if (index === undefined) {
        index = edgeKeys.length;
        edgeKeys.push(edge.key);
        edgeIndex.set(edge.key, index);
      }
      return {
        edge: index,
        to: nodeIndex.get(forward ? edge.b : edge.a)!,
        len: edge.path.length - 1,
      };
    }),
  );
  return {
    graph,
    nodeKeys,
    edgeKeys,
    adj,
    gateInner: graph.gates.map((g) => nodeIndex.get(g.inner)!),
    entryMaps: graph.gates.map((g) => Math.abs(g.innerIndex - g.crossingIndex) + 1),
    exitMaps: graph.gates.map((g) => Math.abs(g.innerIndex - g.crossingIndex)),
  };
}

/**
 * Dijkstra z uzlu `source` bez spojení či uzlu `block` – výběr a remízy jako `planCaravanRoute`
 * (nejmenší vzdálenost, při shodě menší klíč uzlu; přepis jen o víc).
 */
function shortest(net: Net, source: number, block: Unit | null): Tree {
  const n = net.nodeKeys.length;
  const dist = new Float64Array(n).fill(Infinity);
  const via = new Int32Array(n).fill(-1);
  const arc = new Int32Array(n).fill(-1);
  const done = new Uint8Array(n);
  const blockedEdge = block?.kind === 'edge' ? block.edge : -1;
  const blockedNode = block?.kind === 'node' ? block.node : -1;
  if (source === blockedNode) return { dist, via, arc };
  dist[source] = 0;
  for (;;) {
    let u = -1;
    for (let v = 0; v < n; v++) {
      if (done[v] === 0 && dist[v]! < Infinity && (u < 0 || dist[v]! < dist[u]!)) u = v;
    }
    if (u < 0) return { dist, via, arc };
    done[u] = 1;
    for (const { edge, to, len } of net.adj[u]!) {
      if (done[to] === 1 || edge === blockedEdge || to === blockedNode) continue;
      const d = dist[u]! + len;
      if (d < dist[to]!) {
        dist[to] = d;
        via[to] = u;
        arc[to] = edge;
      }
    }
  }
}

/** Mapy za hranicí mezi bránou `from` a `to` (sousední – `mapsToNext`, jako trasa); jinak null. */
function outsideMaps(graph: CaravanGraph, from: number, to: number): number | null {
  if (from === to) return 0;
  const n = graph.gates.length;
  let maps: number | null = null;
  if (to === (from + 1) % n) maps = graph.gates[from]!.gate.mapsToNext;
  if (from === (to + 1) % n) {
    const back = graph.gates[to]!.gate.mapsToNext;
    maps = maps === null ? back : Math.min(maps, back);
  }
  return maps;
}

/** Brána a její sousedé bez opakování (jako trasa). */
function withNeighbours(n: number, gate: number): number[] {
  return [...new Set([gate, (gate + 1) % n, (gate - 1 + n) % n])];
}

/**
 * Zavře `unit` kus brány `gate` (od přechodu po vnitřní uzel)? Pak smí karavana vjet či vyjet
 * sousední branou (Rozhodnutí plánu 21 – jako `gateDetourAllowed` trasy se zakázanou mapou).
 */
function closesGate(net: Net, unit: Unit, gate: number): boolean {
  return (
    (unit.kind === 'gate' && unit.gate === gate) ||
    (unit.kind === 'node' && unit.node === net.gateInner[gate])
  );
}

/** Výpočet jedné vstupní brány – stromy podle (uzel, zavřený kus), základní stromy sdílené. */
interface Trees {
  readonly net: Net;
  readonly base: (Tree | undefined)[];
  readonly local: Map<string, Tree>;
}

function treeOf(trees: Trees, source: number, unit: Unit | null): Tree {
  const block = unit?.kind === 'gate' ? null : unit;
  if (block === null) {
    const known = trees.base[source];
    if (known !== undefined) return known;
    const tree = shortest(trees.net, source, null);
    trees.base[source] = tree;
    return tree;
  }
  const key = `${source}:${block.kind === 'edge' ? 'e' + block.edge : 'n' + block.node}`;
  const known = trees.local.get(key);
  if (known !== undefined) return known;
  const tree = shortest(trees.net, source, block);
  trees.local.set(key, tree);
  return tree;
}

/**
 * Nejlevnější cesta dvojice `from` → `to`, která kus `unit` objede (mapy; bez cesty Infinity):
 * jako `planCaravanRoute` s `avoid` – je-li zavřený kus brány, vjede či vyjede sousední branou
 * a za hranicí jede `mapsToNext` map; napříč světem jen uvnitř.
 */
function altMaps(trees: Trees, from: number, to: number, unit: Unit): number {
  const { net } = trees;
  const n = net.graph.gates.length;
  const entries = closesGate(net, unit, from) ? withNeighbours(n, from) : [from];
  const exits = closesGate(net, unit, to) ? withNeighbours(n, to) : [to];
  let best = Infinity;
  for (const entry of entries) {
    if (closesGate(net, unit, entry)) continue;
    const tree = treeOf(trees, net.gateInner[entry]!, unit);
    const start = outsideMaps(net.graph, from, entry)! + net.entryMaps[entry]!;
    for (const exit of exits) {
      if (exit === entry || closesGate(net, unit, exit)) continue;
      const inside = tree.dist[net.gateInner[exit]!]!;
      if (inside === Infinity) continue;
      const maps = start + inside + net.exitMaps[exit]! + outsideMaps(net.graph, exit, to)!;
      if (maps < best) best = maps;
    }
  }
  return best;
}

/**
 * Kus bez objížďky (markets.md – Mýto a cesty karavan; Martin 5. 12. 2026: „Ano, ať se otočí
 * a vyjede jinou branou“): karavana, která na první mapu kusu `units[i]` vjíždí, se otočí a jede
 * nejkratší cestou bez kusu k jiné bráně než `to` – i té, kterou vjela – jako `decideAtToll`. Mapy
 * té cesty (i zpět k předchozímu uzlu) a kotva pro mapy dál v kusu (`Anchor`); bez cesty
 * `TRAIL_DETOUR_NONE` (nemá nastat – zpět ke vstupní bráně jde vždy).
 */
function turnAway(
  trees: Trees,
  from: number,
  to: number,
  units: readonly Unit[],
  i: number,
): { readonly maps: number; readonly anchor: Anchor | null } {
  const { net } = trees;
  const unit = units[i]!;
  // kus vstupní brány – na přechodu je ještě za hranicí, zpět nic nestojí
  if (i === 0)
    return { maps: 0, anchor: { index: net.graph.gates[from]!.crossingIndex, first: 0 } };
  // vnitřní uzel vstupní brány – zpět po kusu brány ven
  if (i === 1) return { maps: net.exitMaps[from]!, anchor: null };
  const prev = units[i - 1]!;
  let node: number;
  let back: number;
  let anchor: Anchor | null = null;
  if (unit.kind === 'edge' && prev.kind === 'node') {
    const edge = net.graph.edges.get(net.edgeKeys[unit.edge]!)!;
    node = prev.node;
    back = 1;
    anchor = { index: net.nodeKeys[node] === edge.a ? 0 : edge.path.length - 1, first: 1 };
  } else if (unit.kind === 'node' && prev.kind === 'edge' && units[i - 2]?.kind === 'node') {
    node = (units[i - 2] as Extract<Unit, { kind: 'node' }>).node;
    back = net.graph.edges.get(net.edgeKeys[prev.edge]!)!.path.length - 1;
  } else if (unit.kind === 'gate' && prev.kind === 'node') {
    node = prev.node;
    back = 1;
    anchor = { index: net.graph.gates[to]!.innerIndex, first: 1 };
  } else {
    return { maps: TRAIL_DETOUR_NONE, anchor: null };
  }
  const tree = treeOf(trees, node, unit);
  let best = Infinity;
  for (let gate = 0; gate < net.gateInner.length; gate++) {
    if (gate === to) continue;
    const inside = tree.dist[net.gateInner[gate]!]!;
    if (inside < Infinity) best = Math.min(best, inside + net.exitMaps[gate]!);
  }
  return best === Infinity
    ? { maps: TRAIL_DETOUR_NONE, anchor: null }
    : { maps: back + best, anchor };
}

function compute(worldSeed: number): Computed {
  const graph = caravanGraph(worldSeed);
  const net = netOf(graph);
  const gateKey = (gate: number): string => graph.gates[gate]!.edge.key;
  const keyOf = (unit: Unit): string =>
    unit.kind === 'edge'
      ? net.edgeKeys[unit.edge]!
      : unit.kind === 'node'
        ? net.nodeKeys[unit.node]!
        : gateKey(unit.gate);
  const counts = new Map<string, number>();
  const detours = new Map<string, number>();
  const anchorCounts = new Map<string, Map<string, Anchor & { count: number }>>();
  // všechny kusy sítě – i ty, kudy žádná karavana nejede (tok 0)
  for (const key of [...net.nodeKeys, ...net.edgeKeys, ...graph.gates.map((_, g) => gateKey(g))]) {
    counts.set(key, 0);
    detours.set(key, 0);
  }
  const trees: Trees = { net, base: [], local: new Map() };
  const pairs: CaravanPairFlow[] = [];
  let lastFrom = -1;
  for (const [from, to] of graph.gatePairs) {
    // stromy se zavřeným kusem patří vstupní bráně – po ní se zahodí (základní zůstanou)
    if (from !== lastFrom) trees.local.clear();
    lastFrom = from;
    const source = net.gateInner[from]!;
    const tree = treeOf(trees, source, null);
    const target = net.gateInner[to]!;
    const direct = net.entryMaps[from]! + tree.dist[target]! + net.exitMaps[to]!;
    // kusy cesty od výstupu zpět ke vstupu
    const back: Unit[] = [
      { kind: 'gate', gate: to },
      { kind: 'node', node: target },
    ];
    for (let at = target; at !== source; at = tree.via[at]!) {
      back.push({ kind: 'edge', edge: tree.arc[at]! }, { kind: 'node', node: tree.via[at]! });
    }
    back.push({ kind: 'gate', gate: from });
    const units = back.reverse();
    const stops = units.map((unit, i): CaravanFlowStop => {
      const key = keyOf(unit);
      const alt = altMaps(trees, from, to, unit);
      let detourMaps: number;
      if (alt < Infinity) {
        // nejméně 0 – sousední brána bývá levnější (měření Úlohy 2)
        detourMaps = Math.max(0, alt - direct);
      } else {
        const away = turnAway(trees, from, to, units, i);
        detourMaps = away.maps;
        if (away.anchor !== null) addAnchor(anchorCounts, key, away.anchor);
      }
      counts.set(key, counts.get(key)! + 1);
      detours.set(key, detours.get(key)! + detourMaps);
      return { key, detourMaps };
    });
    pairs.push({ fromGate: from, toGate: to, maps: direct, stops });
  }
  // váha dvojice: CARAVANS.perYear ÷ počet dvojic – sčítá se v celých číslech, dělí jednou
  const total = graph.gatePairs.length;
  const flow = new Map<string, CaravanFlowAt>();
  for (const [key, count] of counts) {
    flow.set(
      key,
      total === 0
        ? ZERO_FLOW
        : Object.freeze({
            caravansPerYear: (count * CARAVANS.perYear) / total,
            detourMaps: (detours.get(key)! * CARAVANS.perYear) / total,
          }),
    );
  }
  const anchors = new Map<string, (Anchor & { count: number })[]>();
  for (const [key, list] of anchorCounts) anchors.set(key, [...list.values()]);
  return { flow, pairs, cells: unitCells(net), anchors, pairCount: total };
}

function addAnchor(
  anchors: Map<string, Map<string, Anchor & { count: number }>>,
  key: string,
  anchor: Anchor,
): void {
  let list = anchors.get(key);
  if (list === undefined) {
    list = new Map();
    anchors.set(key, list);
  }
  const id = `${anchor.index}:${anchor.first}`;
  const known = list.get(id);
  if (known === undefined) list.set(id, { ...anchor, count: 1 });
  else known.count++;
}

/** Mapy kusů sítě: uzly, vnitřek vnitřních spojení a kus brány od přechodu bez vnitřního uzlu. */
function unitCells(net: Net): Map<string, UnitCell> {
  const cells = new Map<string, UnitCell>();
  for (const key of net.nodeKeys) {
    cells.set(cellKey(net.graph.nodes.get(key)!), { unit: key, index: -1 });
  }
  for (const key of net.edgeKeys) {
    const path = net.graph.edges.get(key)!.path;
    for (let i = 1; i < path.length - 1; i++) cells.set(cellKey(path[i]!), { unit: key, index: i });
  }
  for (const gate of net.graph.gates) {
    const step = gate.innerIndex > gate.crossingIndex ? 1 : -1;
    for (let i = gate.crossingIndex; i !== gate.innerIndex; i += step) {
      cells.set(cellKey(gate.edge.path[i]!), { unit: gate.edge.key, index: i });
    }
  }
  return cells;
}

function computedOf(worldSeed: number): Computed {
  const cached = cache.get(worldSeed);
  if (cached !== undefined) return cached;
  const computed = compute(worldSeed);
  if (cache.size >= CACHE_LIMIT) cache.clear();
  cache.set(worldSeed, computed);
  return computed;
}

/**
 * Tok karavan bez mýt, povodní a vozových cest (Rozhodnutí plánu 22) – jednou na seed světa.
 * Klíč: vnitřní spojení `bx,by,dir`, spojení brány `bx,by,dir` (kus od přechodu hranice
 * k vnitřnímu uzlu) a uzel `bx,by`; každý kus grafu karavan, i bez karavan (tok 0). Součet karavan
 * přes brány je 2 × `CARAVANS.perYear` (každá vjede a vyjede). Sdílené, neměnit.
 */
export function caravanFlow(worldSeed: number): ReadonlyMap<string, CaravanFlowAt> {
  return computedOf(worldSeed).flow;
}

/**
 * Cesty všech dvojic bran (`CaravanGraph.gatePairs`, v jejich pořadí) bez mýt a povodní – tytéž
 * jako `planCaravanRoute` bez faktů – s objížďkou každého kusu. Sdílené, neměnit.
 */
export function caravanPairFlows(worldSeed: number): readonly CaravanPairFlow[] {
  return computedOf(worldSeed).pairs;
}

/**
 * Tok mapy (Rozhodnutí plánu 22): mapa na spojení, na kusu brány nebo uzel – tok toho kusu
 * (karavany, které kus neobjedou, platí nejvýš cestu zpět k jiné bráně právě z této mapy –
 * `Anchor`); mapa stezky uvnitř, kudy karavany nejezdí (spojení venku, kus brány za přechodem),
 * tok 0; mapa mimo stezku nebo za hranicí null.
 */
export function cellCaravanFlow(worldSeed: number, cell: GridCell): CaravanFlowAt | null {
  if (!insideWorld(worldSeed, cell)) return null;
  const computed = computedOf(worldSeed);
  const at = computed.cells.get(cellKey(cell));
  if (at === undefined) return trailStops(worldSeed, cell).length > 0 ? ZERO_FLOW : null;
  const flow = computed.flow.get(at.unit) ?? ZERO_FLOW;
  // bez objížďky: mapa dál v kusu má cestu zpět k jiné bráně delší než první mapa kusu
  // mapy navíc sčítá v celých číslech, dělí jednou (jako tok)
  let extra = 0;
  for (const a of computed.anchors.get(at.unit) ?? []) {
    extra += a.count * (Math.abs(at.index - a.index) - a.first);
  }
  return extra === 0
    ? flow
    : {
        caravansPerYear: flow.caravansPerYear,
        detourMaps: flow.detourMaps + (extra * CARAVANS.perYear) / computed.pairCount,
      };
}
