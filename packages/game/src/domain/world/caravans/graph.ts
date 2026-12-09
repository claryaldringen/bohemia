import type { GridCell } from '../../village/people/world-grid';
import { borderGates, type BorderGate } from '../skeleton/border';
import { SKELETON } from '../skeleton/rules-skeleton';
import { trailPath, type TrailConnection } from '../skeleton/trail-stops';
import { trailEdgeExists } from '../skeleton/trail-mask';
import { trailNode } from '../skeleton/trails';
import { worldMask } from '../skeleton/world-mask';

// Graf karavan (plán mostů – Rozhodnutí plánu 1, 10, 21): uzly stezek kostry uvnitř hranice
// světa, vnitřní spojení mezi nimi a pro každou bránu (`borderGates`) kus jejího spojení od
// přechodu hranice k vnitřnímu uzlu – jen tříděná síť (`trailEdgeExists`; vnitřní spojení, jehož
// ohyb vede horami, se ruší – world-skeleton.md – Hranice po horách, Rozhodnutí plánu 6). Graf
// kostry se jen čte – jednou na seed světa, s mezipamětí.

/** Spojení stezky v grafu karavan. */
export interface CaravanEdge {
  /** Klíč spojení `bx,by,dir` (jako `trailStops`). */
  readonly key: string;
  readonly connection: TrailConnection;
  /** Mapy spojení od uzlu bloku k sousednímu uzlu (`trailPath`). */
  readonly path: readonly GridCell[];
  /** Uzel bloku (`bx,by`) – začátek `path`. */
  readonly a: string;
  /** Sousední uzel na východě či severu – konec `path`. */
  readonly b: string;
}

/** Brána v grafu karavan – kus jejího spojení uvnitř hranice. */
export interface CaravanGateEdge {
  readonly gate: BorderGate;
  readonly edge: CaravanEdge;
  /** Klíč vnitřního uzlu. */
  readonly inner: string;
  /** Index vnitřního uzlu v `edge.path` (0 nebo poslední). */
  readonly innerIndex: number;
  /** Index přechodu hranice (`gate.crossing`) v `edge.path`. */
  readonly crossingIndex: number;
  /** Index první mapy za hranicí – odtud karavana vjíždí (`crossingIndex ± 1`). */
  readonly outsideIndex: number;
}

/** Vnitřní spojení z uzlu – `forward` = od `a` k `b`. */
export interface CaravanLink {
  readonly edge: CaravanEdge;
  readonly forward: boolean;
}

export interface CaravanGraph {
  /** Uzly uvnitř hranice (klíč `bx,by` → políčko uzlu). */
  readonly nodes: ReadonlyMap<string, GridCell>;
  /** Vnitřní spojení z každého uzlu, podle klíče spojení. */
  readonly links: ReadonlyMap<string, readonly CaravanLink[]>;
  /** Spojení grafu (vnitřní i bran) podle klíče. */
  readonly edges: ReadonlyMap<string, CaravanEdge>;
  /** Brány podle indexu `borderGates`. */
  readonly gates: readonly CaravanGateEdge[];
  /** Brána spojení podle klíče spojení. */
  readonly gateByEdge: ReadonlyMap<string, CaravanGateEdge>;
  /**
   * Dvojice bran (vstup, výstup), mezi kterými vede cesta uvnitř hranice, v pořadí podle indexu
   * vstupu a výstupu. Brána, jejíž vnitřní uzel leží v kapse sítě odříznuté od ostatních bran
   * (stezka od hranice vede jen do kapsy), dvojici s nimi nemá.
   */
  readonly gatePairs: readonly (readonly [number, number])[];
}

/** Mezipaměť grafů po seedech světa (graf kostry se nemění). */
const graphCache = new Map<number, CaravanGraph>();
/** Strop mezipaměti (seedy světa) – pak se vyprázdní; server zná jen jeden seed. */
const CACHE_LIMIT = 16;

const nodeKey = (block: GridCell): string => `${block.x},${block.y}`;
const sameCell = (a: GridCell, b: GridCell): boolean => a.x === b.x && a.y === b.y;

function computeGraph(worldSeed: number): CaravanGraph {
  const gates = borderGates(worldSeed);
  const gateKeys = new Map<string, BorderGate>(
    gates.map((g) => [`${g.connection.block.x},${g.connection.block.y},${g.connection.dir}`, g]),
  );
  const mask = worldMask(worldSeed);
  const nodes = new Map<string, GridCell>();
  const inside = (block: GridCell): boolean => {
    const cell = trailNode(worldSeed, block);
    if (!mask.inside(cell)) return false;
    nodes.set(nodeKey(block), cell);
    return true;
  };
  const edges = new Map<string, CaravanEdge>();
  const links = new Map<string, CaravanLink[]>();
  const gateEdges: CaravanGateEdge[] = [];
  const link = (node: string, entry: CaravanLink): void => {
    const list = links.get(node);
    if (list) list.push(entry);
    else links.set(node, [entry]);
  };
  // bloky, jejichž uzel může ležet uvnitř (obdélník vnitřku masky), a jejich sousedé na západě
  // a jihu (spojení vede z bloku na východ či sever)
  const size = SKELETON.trail.block;
  const { minX, maxX, minY, maxY } = mask.bounds;
  for (let x = Math.floor(minX / size) - 1; x <= Math.floor(maxX / size); x++) {
    for (let y = Math.floor(minY / size) - 1; y <= Math.floor(maxY / size); y++) {
      for (const dir of ['E', 'N'] as const) {
        const block = { x, y };
        if (!trailEdgeExists(worldSeed, block, dir)) continue;
        const next = dir === 'E' ? { x: x + 1, y } : { x, y: y + 1 };
        const aInside = inside(block);
        const bInside = inside(next);
        if (!aInside && !bInside) continue;
        const key = `${x},${y},${dir}`;
        const edge: CaravanEdge = {
          key,
          connection: { block, dir },
          path: trailPath(worldSeed, { block, dir })!,
          a: nodeKey(block),
          b: nodeKey(next),
        };
        edges.set(key, edge);
        if (aInside && bInside) {
          link(edge.a, { edge, forward: true });
          link(edge.b, { edge, forward: false });
          continue;
        }
        const gate = gateKeys.get(key);
        if (gate === undefined) continue;
        const innerIndex = aInside ? 0 : edge.path.length - 1;
        const crossingIndex = edge.path.findIndex((c) => sameCell(c, gate.crossing));
        gateEdges[gate.index] = {
          gate,
          edge,
          inner: aInside ? edge.a : edge.b,
          innerIndex,
          crossingIndex,
          outsideIndex: crossingIndex + (innerIndex === 0 ? 1 : -1),
        };
      }
    }
  }
  for (const list of links.values()) {
    list.sort((p, q) => (p.edge.key < q.edge.key ? -1 : p.edge.key > q.edge.key ? 1 : 0));
  }
  if (gateEdges.length !== gates.length || gateEdges.some((g) => g === undefined)) {
    throw new Error('Brána světa bez spojení v grafu karavan.');
  }
  return {
    nodes,
    links,
    edges,
    gates: gateEdges,
    gateByEdge: new Map(gateEdges.map((g) => [g.edge.key, g])),
    gatePairs: connectedPairs(gateEdges, links),
  };
}

/** Dvojice bran ve stejné souvislé části vnitřní sítě (`CaravanGraph.gatePairs`). */
function connectedPairs(
  gates: readonly CaravanGateEdge[],
  links: ReadonlyMap<string, readonly CaravanLink[]>,
): [number, number][] {
  const part = new Map<string, number>();
  let count = 0;
  const partOf = (start: string): number => {
    const known = part.get(start);
    if (known !== undefined) return known;
    const id = count++;
    const stack = [start];
    part.set(start, id);
    while (stack.length > 0) {
      for (const { edge, forward } of links.get(stack.pop()!) ?? []) {
        const next = forward ? edge.b : edge.a;
        if (part.has(next)) continue;
        part.set(next, id);
        stack.push(next);
      }
    }
    return id;
  };
  const parts = gates.map((g) => partOf(g.inner));
  const pairs: [number, number][] = [];
  for (let i = 0; i < gates.length; i++) {
    for (let j = 0; j < gates.length; j++) {
      if (i !== j && parts[i] === parts[j]) pairs.push([i, j]);
    }
  }
  return pairs;
}

/** Graf karavan seedu světa – s mezipamětí; vrácený objekt je sdílený, neměnit. */
export function caravanGraph(worldSeed: number): CaravanGraph {
  const cached = graphCache.get(worldSeed);
  if (cached !== undefined) return cached;
  const graph = computeGraph(worldSeed);
  if (graphCache.size >= CACHE_LIMIT) graphCache.clear();
  graphCache.set(worldSeed, graph);
  return graph;
}
