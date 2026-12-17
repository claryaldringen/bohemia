import { length2, riversOf, type Landscape, type StreamPoint } from '../../landscape';
import { BOATS } from '../rules/rules-boats';

// Cesta člunu po řece mapy (boats.md – Pravidla, Martin 28. 11. 2026: „Jen řeka kostry“; plán
// Monoxyly a molo, Úloha 2): síť z os řek (`riversOf` – řeky kostry i řeka prémie, ne potok).
// Osa vede od pramene k ústí (hladina po proudu nestoupá), takže směr toku je pořadí bodů osy.
// Přítok a slepé rameno se k řece připojí ústím, rameno kolem ostrova oběma konci – spojka je
// uzel sítě (soutok). Čas jízdy = metry po proudu ÷ `BOATS.downMps` + metry proti proudu
// ÷ `BOATS.upMps`. Jen deterministická matematika (det-math) – trasu člunu kreslí i prohlížeč.

/** Bod osy řeky ve světě scény (m). */
export interface RiverVertex {
  readonly x: number;
  readonly z: number;
  /** Hladina (m nad nejnižším políčkem krajiny). */
  readonly level: number;
  /** Poloviční šířka vody vlevo a vpravo od osy (m); levá strana leží ve směru (−tz, tx). */
  readonly halfLeft: number;
  readonly halfRight: number;
}

/**
 * Spojka dvou řek po proudu: z bodu `fromIndex` řeky `fromRiver` do bodu `toIndex` řeky
 * `toRiver` (přítok do hlavního toku, rameno z hlavního toku a zpět), `lengthM` = mezera mezi
 * koncem osy a osou druhé řeky.
 */
export interface RiverLink {
  readonly fromRiver: number;
  readonly fromIndex: number;
  readonly toRiver: number;
  readonly toIndex: number;
  readonly lengthM: number;
}

/** Hrana sítě do uzlu `node` – kolik metrů po proudu a proti proudu (jedno z nich 0). */
export interface RiverEdge {
  readonly node: number;
  readonly downM: number;
  readonly upM: number;
}

export interface RiverNetwork {
  /** Osy řek v pořadí `riversOf`, body od pramene k ústí, s vloženými body soutoků. */
  readonly axes: readonly (readonly RiverVertex[])[];
  readonly links: readonly RiverLink[];
  /** Číslo uzlu bodu `i` řeky `k` je `offsets[k] + i`. */
  readonly offsets: readonly number[];
  /** Hrany z uzlu – po ose oběma směry a po spojkách. */
  readonly edges: readonly (readonly RiverEdge[])[];
}

/** Místo na ose řeky sítě a jak daleko od něj je dotazovaný bod. */
export interface RiverSpot {
  /** Řeka sítě (index v `axes`). */
  readonly river: number;
  /** Úsek osy mezi body `segment` a `segment + 1`, `t` 0–1 podél něj. */
  readonly segment: number;
  readonly t: number;
  /** Místo na ose (m). */
  readonly x: number;
  readonly z: number;
  /** Vzdálenost dotazovaného bodu od okraje vody (m) – k ose minus poloviční šířka; ve vodě 0. */
  readonly bankM: number;
  /** Místo přistání: okraj vody směrem k dotazovanému bodu (ve vodě dotazovaný bod sám). */
  readonly bankX: number;
  readonly bankZ: number;
}

export interface BoatRoute {
  /** Metry jízdy po proudu a proti proudu. */
  readonly downM: number;
  readonly upM: number;
  /** Trasa: výchozí místo, body os po cestě, cílové místo. */
  readonly spots: readonly RiverSpot[];
}

/** Konec osy na okraji mapy (vtok, výtok – jako `edgeEnds` ve `stream-geometry.ts`). */
function atEdge(p: StreamPoint, size: number): boolean {
  return Math.min(p.x, p.y, size - 1 - p.x, size - 1 - p.y) <= 1;
}

function vertexOf(l: Landscape, p: StreamPoint): RiverVertex {
  const half = (l.size * l.cellSizeM) / 2;
  return {
    x: -half + (p.x + 0.5) * l.cellSizeM,
    z: -half + (p.y + 0.5) * l.cellSizeM,
    level: p.level,
    halfLeft: p.halfWidthLeft * l.cellSizeM,
    halfRight: p.halfWidthRight * l.cellSizeM,
  };
}

function lerpVertex(a: RiverVertex, b: RiverVertex, t: number): RiverVertex {
  return {
    x: a.x + (b.x - a.x) * t,
    z: a.z + (b.z - a.z) * t,
    level: a.level + (b.level - a.level) * t,
    halfLeft: a.halfLeft + (b.halfLeft - a.halfLeft) * t,
    halfRight: a.halfRight + (b.halfRight - a.halfRight) * t,
  };
}

/** Kolmý průmět bodu na úsek osy. */
interface Projection {
  readonly t: number;
  readonly x: number;
  readonly z: number;
  readonly distance: number;
  /** Leží bod vlevo od osy (ve směru (−tz, tx))? */
  readonly left: boolean;
}

function project(a: RiverVertex, b: RiverVertex, x: number, z: number): Projection {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len2 = dx * dx + dz * dz;
  const raw = len2 > 0 ? ((x - a.x) * dx + (z - a.z) * dz) / len2 : 0;
  const t = Math.min(1, Math.max(0, raw));
  const px = t === 1 ? b.x : a.x + dx * t;
  const pz = t === 1 ? b.z : a.z + dz * t;
  return {
    t,
    x: px,
    z: pz,
    distance: length2(x - px, z - pz),
    left: dx * (z - pz) - dz * (x - px) > 0,
  };
}

/** Spojka konce osy řeky `river` (bod `index`) s nejbližším místem jiné řeky. */
interface Join {
  readonly river: number;
  readonly index: number;
  /** Teče konec do druhé řeky (ústí), nebo z ní (začátek ramene kolem ostrova)? */
  readonly into: boolean;
  readonly target: number;
  readonly segment: number;
  readonly t: number;
  readonly gapM: number;
}

/**
 * Nejbližší místo jiné řeky než `river` k bodu `p`, jen když p leží ve vodě té řeky nebo do
 * políčka od jejího okraje (konec přítoku a ramene leží na ose hlavního toku); jinak null.
 */
function joinOf(
  axes: readonly (readonly RiverVertex[])[],
  river: number,
  index: number,
  into: boolean,
  cellSizeM: number,
): Join | null {
  const p = axes[river]![index]!;
  let best: Join | null = null;
  axes.forEach((axis, k) => {
    if (k === river) return;
    for (let i = 0; i + 1 < axis.length; i++) {
      const a = axis[i]!;
      const b = axis[i + 1]!;
      const hit = project(a, b, p.x, p.z);
      const halfA = Math.max(a.halfLeft, a.halfRight);
      const halfB = Math.max(b.halfLeft, b.halfRight);
      if (hit.distance > halfA + (halfB - halfA) * hit.t + cellSizeM) continue;
      if (best === null || hit.distance < best.gapM) {
        best = { river, index, into, target: k, segment: i, t: hit.t, gapM: hit.distance };
      }
    }
  });
  return best;
}

/**
 * Spojky řek mapy: ústí každé řeky, které není na okraji mapy (přítok, slepé rameno), a začátek
 * ramene kolem ostrova. Horní konec slepého ramene je ucpaný a pramen uvnitř mapy nikam nevede.
 */
function joinsOf(l: Landscape, courses: readonly (readonly StreamPoint[])[]): Join[] {
  const axes = courses.map((course) => course.map((p) => vertexOf(l, p)));
  const joins: Join[] = [];
  courses.forEach((course, k) => {
    if (course.length < 2) return;
    const last = course.length - 1;
    if (!atEdge(course[last]!, l.size)) {
      const join = joinOf(axes, k, last, true, l.cellSizeM);
      if (join) joins.push(join);
    }
    const island = l.riverArms?.some((a) => a.river === k && a.kind === 'island') ?? false;
    if (island && !atEdge(course[0]!, l.size)) {
      const join = joinOf(axes, k, 0, false, l.cellSizeM);
      if (join) joins.push(join);
    }
  });
  return joins;
}

function buildNetwork(l: Landscape): RiverNetwork | null {
  // slepé rameno bez spojení s řekou (`cutoff`) plavební cestou není
  const cutoff = (k: number): boolean =>
    l.riverArms?.some((a) => a.river === k && a.kind === 'cutoff') ?? false;
  const courses = riversOf(l).map((course, k) => (course.length >= 2 && !cutoff(k) ? course : []));
  if (courses.every((course) => course.length === 0)) return null;
  const joins = joinsOf(l, courses);
  // Body soutoků vložené do os řek, do kterých se ústí; index bodu po vložení.
  const remap: number[][] = [];
  const joinIndex: number[] = joins.map(() => -1);
  const axes = courses.map((course, k) => {
    const base = course.map((p) => vertexOf(l, p));
    const inserts = joins
      .map((join, j) => ({ join, j }))
      .filter(({ join }) => join.target === k)
      .sort((p, q) => p.join.segment - q.join.segment || p.join.t - q.join.t || p.j - q.j);
    const axis: RiverVertex[] = [];
    const indexOf: number[] = [];
    const late: { j: number; old: number }[] = [];
    let next = 0;
    base.forEach((v, i) => {
      indexOf[i] = axis.length;
      axis.push(v);
      let previous: { segment: number; t: number } | null = null;
      while (next < inserts.length && inserts[next]!.join.segment === i) {
        const { join, j } = inserts[next++]!;
        if (join.t === 0) joinIndex[j] = indexOf[i]!;
        else if (join.t === 1) late.push({ j, old: i + 1 });
        else {
          if (previous === null || previous.t !== join.t) {
            axis.push(lerpVertex(v, base[i + 1]!, join.t));
          }
          joinIndex[j] = axis.length - 1;
        }
        previous = join;
      }
    });
    for (const { j, old } of late) joinIndex[j] = indexOf[old]!;
    remap[k] = indexOf;
    return axis;
  });
  const links: RiverLink[] = joins.map((join, j) => {
    const own = { river: join.river, index: remap[join.river]![join.index]! };
    const other = { river: join.target, index: joinIndex[j]! };
    const [from, to] = join.into ? [own, other] : [other, own];
    return {
      fromRiver: from.river,
      fromIndex: from.index,
      toRiver: to.river,
      toIndex: to.index,
      lengthM: join.gapM,
    };
  });
  const offsets: number[] = [];
  let total = 0;
  for (const axis of axes) {
    offsets.push(total);
    total += axis.length;
  }
  const edges: RiverEdge[][] = Array.from({ length: total }, () => []);
  const connect = (from: number, to: number, lengthM: number): void => {
    edges[from]!.push({ node: to, downM: lengthM, upM: 0 });
    edges[to]!.push({ node: from, downM: 0, upM: lengthM });
  };
  axes.forEach((axis, k) => {
    for (let i = 0; i + 1 < axis.length; i++) {
      const a = axis[i]!;
      const b = axis[i + 1]!;
      connect(offsets[k]! + i, offsets[k]! + i + 1, length2(b.x - a.x, b.z - a.z));
    }
  });
  for (const link of links) {
    connect(
      offsets[link.fromRiver]! + link.fromIndex,
      offsets[link.toRiver]! + link.toIndex,
      link.lengthM,
    );
  }
  return { axes, links, offsets, edges };
}

const networkCache = new WeakMap<Landscape, RiverNetwork | null>();

/** Síť řek mapy (řeky kostry i řeka prémie, ne potok); krajina bez řeky null. Mezipaměť WeakMap. */
export function riverNetwork(l: Landscape): RiverNetwork | null {
  const cached = networkCache.get(l);
  if (cached !== undefined) return cached;
  const net = buildNetwork(l);
  networkCache.set(l, net);
  return net;
}

/**
 * Nejbližší místo na ose řeky do `maxM` od bodu (vzdálenost ke břehu = k ose − poloviční šířka
 * na straně bodu); při shodě blíž k ose, pak dřívější řeka a úsek. `landing` smí místo přistání
 * (`bankX`, `bankZ`) odmítnout – např. neprůchodný svah, kam se nedojde; pak vyhraje další
 * nejbližší místo. Nic do `maxM` → null.
 */
export function riverSpotNear(
  net: RiverNetwork,
  x: number,
  z: number,
  maxM: number,
  landing?: (x: number, z: number) => boolean,
): RiverSpot | null {
  const found: RiverSpot[] = [];
  const distances: number[] = [];
  let best = -1;
  net.axes.forEach((axis, k) => {
    for (let i = 0; i + 1 < axis.length; i++) {
      const a = axis[i]!;
      const b = axis[i + 1]!;
      const hit = project(a, b, x, z);
      const half = hit.left
        ? a.halfLeft + (b.halfLeft - a.halfLeft) * hit.t
        : a.halfRight + (b.halfRight - a.halfRight) * hit.t;
      const bankM = Math.max(0, hit.distance - half);
      if (bankM > maxM) continue;
      if (!landing && best >= 0) {
        const top = found[best]!;
        if (bankM > top.bankM || (bankM === top.bankM && hit.distance >= distances[best]!))
          continue;
      }
      const toBank = hit.distance > half ? half / hit.distance : 1;
      best = found.length;
      distances.push(hit.distance);
      found.push({
        river: k,
        segment: i,
        t: hit.t,
        x: hit.x,
        z: hit.z,
        bankM,
        bankX: toBank === 1 ? x : hit.x + (x - hit.x) * toBank,
        bankZ: toBank === 1 ? z : hit.z + (z - hit.z) * toBank,
      });
    }
  });
  if (!landing) return best >= 0 ? found[best]! : null;
  // stabilní řazení – při shodě zůstane pořadí řek a úseků
  const order = found.map((_, j) => j);
  order.sort((p, q) => found[p]!.bankM - found[q]!.bankM || distances[p]! - distances[q]!);
  for (const j of order) {
    const spot = found[j]!;
    if (landing(spot.bankX, spot.bankZ)) return spot;
  }
  return null;
}

/** Čas jízdy v s: downM ÷ BOATS.downMps + upM ÷ BOATS.upMps. */
export function boatRouteS(route: Pick<BoatRoute, 'downM' | 'upM'>): number {
  return route.downM / BOATS.downMps + route.upM / BOATS.upMps;
}

function segmentLength(net: RiverNetwork, river: number, segment: number): number {
  const a = net.axes[river]![segment]!;
  const b = net.axes[river]![segment + 1]!;
  return length2(b.x - a.x, b.z - a.z);
}

/** Bod osy jako místo trasy (na konci osy t = 1 posledního úseku). */
function vertexSpot(net: RiverNetwork, node: number): RiverSpot {
  let river = 0;
  while (river + 1 < net.offsets.length && net.offsets[river + 1]! <= node) river++;
  const axis = net.axes[river]!;
  const index = node - net.offsets[river]!;
  const v = axis[index]!;
  const end = index === axis.length - 1;
  return {
    river,
    segment: end ? index - 1 : index,
    t: end ? 1 : 0,
    x: v.x,
    z: v.z,
    bankM: 0,
    bankX: v.x,
    bankZ: v.z,
  };
}

/** Halda uzlů podle času, při shodě nižší číslo uzlu – výsledek nezávisí na pořadí vkládání. */
class NodeHeap {
  private readonly items: { time: number; node: number }[] = [];

  get size(): number {
    return this.items.length;
  }

  private less(i: number, j: number): boolean {
    const a = this.items[i]!;
    const b = this.items[j]!;
    return a.time < b.time || (a.time === b.time && a.node < b.node);
  }

  private swap(i: number, j: number): void {
    const t = this.items[i]!;
    this.items[i] = this.items[j]!;
    this.items[j] = t;
  }

  push(time: number, node: number): void {
    this.items.push({ time, node });
    let i = this.items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!this.less(i, parent)) break;
      this.swap(i, parent);
      i = parent;
    }
  }

  pop(): { time: number; node: number } {
    const top = this.items[0]!;
    const last = this.items.pop()!;
    if (this.items.length > 0) {
      this.items[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < this.items.length && this.less(l, m)) m = l;
        if (r < this.items.length && this.less(r, m)) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
    return top;
  }
}

/**
 * Nejrychlejší cesta po síti z `from` do `to` (Dijkstra, cena = čas `boatRouteS`); null =
 * nespojeno. Při shodě času vyhraje jízda po jednom úseku, pak cesta přes horní bod úseku cíle.
 */
export function boatRoute(net: RiverNetwork, from: RiverSpot, to: RiverSpot): BoatRoute | null {
  const total = net.edges.length;
  const downs = new Float64Array(total).fill(Infinity);
  const ups = new Float64Array(total).fill(Infinity);
  const times = new Float64Array(total).fill(Infinity);
  const prev = new Int32Array(total).fill(-1);
  const done = new Uint8Array(total);
  const heap = new NodeHeap();
  const relax = (node: number, downM: number, upM: number, via: number): void => {
    const time = boatRouteS({ downM, upM });
    if (!(time < times[node]!)) return;
    downs[node] = downM;
    ups[node] = upM;
    times[node] = time;
    prev[node] = via;
    heap.push(time, node);
  };
  const fromBase = net.offsets[from.river]! + from.segment;
  const fromLength = segmentLength(net, from.river, from.segment);
  relax(fromBase, 0, from.t * fromLength, -1);
  relax(fromBase + 1, (1 - from.t) * fromLength, 0, -1);
  const toUpper = net.offsets[to.river]! + to.segment;
  const toLower = toUpper + 1;
  while (heap.size > 0 && !(done[toUpper] && done[toLower])) {
    const { time, node } = heap.pop();
    if (done[node] || time > times[node]!) continue;
    done[node] = 1;
    for (const edge of net.edges[node]!) {
      if (done[edge.node]) continue;
      relax(edge.node, downs[node]! + edge.downM, ups[node]! + edge.upM, node);
    }
  }
  const toLength = segmentLength(net, to.river, to.segment);
  const candidates: { downM: number; upM: number; last: number }[] = [];
  if (from.river === to.river && from.segment === to.segment) {
    const along = (to.t - from.t) * toLength;
    candidates.push(
      along >= 0 ? { downM: along, upM: 0, last: -1 } : { downM: 0, upM: -along, last: -1 },
    );
  }
  if (times[toUpper]! < Infinity) {
    candidates.push({
      downM: downs[toUpper]! + to.t * toLength,
      upM: ups[toUpper]!,
      last: toUpper,
    });
  }
  if (times[toLower]! < Infinity) {
    candidates.push({
      downM: downs[toLower]!,
      upM: ups[toLower]! + (1 - to.t) * toLength,
      last: toLower,
    });
  }
  let best: (typeof candidates)[number] | null = null;
  for (const c of candidates) if (best === null || boatRouteS(c) < boatRouteS(best)) best = c;
  if (best === null) return null;
  const nodes: number[] = [];
  for (let node = best.last; node !== -1; node = prev[node]!) nodes.push(node);
  nodes.reverse();
  const spots: RiverSpot[] = [from];
  for (const node of nodes) {
    const spot = vertexSpot(net, node);
    const lastSpot = spots.at(-1)!;
    if (spot.x !== lastSpot.x || spot.z !== lastSpot.z) spots.push(spot);
  }
  const lastSpot = spots.at(-1)!;
  if (spots.length > 1 && lastSpot.x === to.x && lastSpot.z === to.z) spots[spots.length - 1] = to;
  else spots.push(to);
  return { downM: best.downM, upM: best.upM, spots };
}
