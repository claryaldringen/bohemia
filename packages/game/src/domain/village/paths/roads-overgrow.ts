// Zánik kusů cest: zarostlé kusy (stav na nule) a kus pod hotovou stavbou (paths.md – Zarůstání,
// Stavba přes cestu). Stav kusů a jeho sčítání: `road-condition.ts`.

import { ROADS, ROAD_TREES } from '../rules';
import {
  type ChronicleEvent,
  type ChronicleRoadEnd,
  type Construction,
  type Road,
  type RoadPoint,
  type Trail,
  type VillageRoads,
  type VillageState,
} from '../types';
import { capUnderBuilding, conditionOf, fixedRoadIds, roadPieces } from './road-condition';
import {
  MIN_ROAD_M,
  axisDistance,
  axisSlice,
  groundPart,
  lengthsAlong,
  resample,
  toSegment,
} from './roads-geometry';

/** Úsek osy a co s ním: žije, je opuštěný (pod stavbou), nebo zmizel. */
interface Segment {
  a: number;
  b: number;
  kind: 'alive' | 'abandoned' | 'gone';
}

/** Sousední úseky téhož druhu se spojí. */
function mergeSegments(segments: readonly Segment[]): Segment[] {
  const out: Segment[] = [];
  for (const s of segments) {
    const last = out[out.length - 1];
    if (last && last.kind === s.kind) last.b = s.b;
    else out.push({ ...s });
  }
  return out;
}

/**
 * Rozřízne úsek na `segments` (celá osa, mutuje): živé a opuštěné zbytky zůstanou úseky (první
 * živý se starým id a dnem vzniku, další s novým id), zmizelé kusy pryč. Místa na stromy a jabloně
 * jdou k nejbližšímu živému zbytku (místa zmizelého a opuštěného kusu pryč – stromy na nich stojí
 * dál), stav kusů a mokřina s brody po kusech. Konce živého zbytku u řezu jsou volné (`openEnds`,
 * `VillageRoads.cutEnds`). Klíč stavby u začátku osy (`to`) a stopa stavby (`siteId`) přejdou na
 * živý zbytek se začátkem osy, stavba u konce osy (`from`) na živý zbytek s koncem (building-paths.md
 * – Pravidlo 3); zbytek odříznutý od stavby je nemá. Vrátí id zmizelých kusů (nová id – pro kroniku).
 */
function reshapeRoad(
  roads: VillageRoads,
  road: Road,
  segments: readonly Segment[],
  /** Konce cesty pro opuštěné kusy (`Road.formerEnds`); jinak je zdědí po úseku. */
  formerEnds = road.formerEnds,
): number[] {
  const length = segments[segments.length - 1]!.b;
  const gone: number[] = [];
  const kept: Segment[] = [];
  for (const s of segments) {
    if (s.kind === 'gone') gone.push(roads.nextId++);
    else kept.push(s);
  }
  // první živý zbytek si nechá id cesty, jinak (jen opuštěné) první zbytek
  const heir = kept.findIndex((s) => s.kind === 'alive');
  const made: Road[] = kept.map((s, k) => {
    const points = axisSlice(road.points, s.a, s.b);
    const openEnds: [boolean, boolean] = [
      s.a > 0 ? true : (road.openEnds?.[0] ?? false),
      s.b < length ? true : (road.openEnds?.[1] ?? false),
    ];
    // vchod stavby leží u začátku osy, sousední stavba první cesty vsi u konce (`Road.from`)
    const head = s.kind === 'alive' && s.a === 0;
    const tail = s.kind === 'alive' && s.b === length;
    return {
      id: k === (heir >= 0 ? heir : 0) ? road.id : roads.nextId++,
      points,
      bornDay: road.bornDay,
      grade: road.grade,
      traffic: [...road.traffic],
      spots: [],
      ...(road.ground ? { ground: groundPart(road.ground, s.a, s.b) } : {}),
      openEnds,
      ...(s.kind === 'abandoned' ? { abandoned: true as const } : {}),
      ...(s.kind === 'abandoned' && formerEnds ? { formerEnds } : {}),
      ...(road.cart ? { cart: true as const } : {}),
      ...(road.unbridged ? { unbridged: true as const } : {}),
      ...(road.swath ? { swath: true as const } : {}),
      ...(road.cartTraffic ? { cartTraffic: [...road.cartTraffic] } : {}),
      ...(head && road.siteId !== undefined ? { siteId: road.siteId } : {}),
      ...(head && road.to !== undefined ? { to: road.to } : {}),
      ...(tail && road.from !== undefined ? { from: road.from } : {}),
    };
  });
  const living = made.filter((r) => !r.abandoned);
  const axes = new Map(living.map((r) => [r, axisDistance([r.points])]));
  const nearest = (x: number, z: number, within: number, among: readonly Road[]): Road | null => {
    let best: Road | null = null;
    let bestD = within;
    for (const r of among) {
      const d = (axes.get(r) ?? axisDistance([r.points]))(x, z);
      if (d <= bestD) {
        best = r;
        bestD = d;
      }
    }
    return best;
  };
  for (const spot of road.spots) {
    nearest(spot.x, spot.z, ROAD_TREES.offsetM.to + 1, living)?.spots.push(spot);
  }
  for (const piece of road.condition ?? []) {
    const owner = nearest(piece.x, piece.z, ROADS.pieceM / 2, made);
    if (owner) (owner.condition ??= []).push(piece);
  }
  for (const apple of roads.apples ?? []) {
    if (apple.roadId !== road.id) continue;
    const owner = nearest(apple.x, apple.z, Infinity, living);
    if (owner) apple.roadId = owner.id;
  }
  // konce živých zbytků u řezu
  const cuts = kept.flatMap((s, k) =>
    s.kind === 'alive'
      ? [
          ...(s.a > 0 ? [{ ...made[k]!.points[0]! }] : []),
          ...(s.b < length ? [{ ...made[k]!.points[made[k]!.points.length - 1]! }] : []),
        ]
      : [],
  );
  if (cuts.length > 0) roads.cutEnds = [...(roads.cutEnds ?? []), ...cuts];
  roads.roads.splice(roads.roads.indexOf(road), 1, ...made);
  return gone;
}

/**
 * Převod `point-roads` (oprava 8. 12. 2026, návrh Clauda): úseky s méně než dvěma body nejsou cesty
 * – nemají délku, sčet stavu cest (`settleRoadCondition`), zarůstání (`cutDeadRoads`) i držení
 * (`heldRoadIds`) je přeskakují, takže by ve stavu zůstaly navždy (starší vsi – Soutok 199,
 * Cestice 200 – pozůstatek dřívější úpravy sítě). Zmizí; ostatní cesty a `nextId` beze změny.
 * Idempotentní – ves bez nich vrací týž objekt.
 */
export function withoutPointRoads(state: VillageState): VillageState {
  const roads = state.roads;
  if (!roads?.roads.some((r) => r.points.length < 2)) return state;
  return {
    ...state,
    roads: { ...roads, roads: roads.roads.filter((r) => r.points.length >= 2) },
  };
}

/** Nejdál od cesty, kam se přepojí jabloň po zániku její cesty (m); dál jabloň zanikne. */
const APPLE_RELINK_M = 30;

/**
 * Jabloně, jejichž úsek zanikl (`goneId` už v síti není): přepojí se na nejbližší zbývající úsek
 * do `APPLE_RELINK_M` (živý má přednost před opuštěným), jinak zanikají – nevisí na smazané cestě
 * (olemování a hlášení práce jsou podle `roadId`; roads.md – zarůstání, jabloně).
 */
export function relinkApples(roads: VillageRoads, goneId: number): void {
  const apples = roads.apples;
  if (!apples?.some((a) => a.roadId === goneId)) return;
  roads.apples = apples.filter((apple) => {
    if (apple.roadId !== goneId) return true;
    let best: Road | null = null;
    let bestD = APPLE_RELINK_M;
    for (const r of roads.roads) {
      let dist = Infinity;
      for (let k = 1; k < r.points.length; k++) {
        dist = Math.min(dist, toSegment(apple.x, apple.z, r.points[k - 1]!, r.points[k]!).distance);
      }
      if (r.abandoned) dist += 0.01;
      if (dist < bestD) {
        best = r;
        bestD = dist;
      }
    }
    if (best) apple.roadId = best.id;
    return best !== null;
  });
}

/**
 * Zarůstající úsek pro kroniku: konce cesty hráče před zánikem a id úseků té cesty; `part` – úsek
 * je jen kusem cesty (opuštěný kus pod stavbou s `Road.formerEnds`).
 */
export interface OvergrownNote {
  ends?: [ChronicleRoadEnd, ChronicleRoadEnd];
  chain: readonly number[];
  part?: true;
}

/**
 * Kusy na nule (`condition`) zmizí (mutuje; paths.md – Zarůstání): celá cesta pryč, nebo se
 * zbytky rozříznou (`reshapeRoad`). Cesta ve vylepšení se nemění. Vrátí události kroniky
 * (`road-overgrown` jen pro zaniklé kusy) – s konci cesty hráče (`noteOf`, D67) zjištěnými napřed,
 * dokud síť stojí; `part`, když zarostla jen část cesty (úsek se rozřízl, nebo cesta má další
 * úsek, který nezanikl celý).
 */
export function cutDeadRoads(
  roads: VillageRoads,
  constructions: readonly Construction[],
  trails: readonly Trail[] | undefined,
  day: number,
  noteOf?: (roadId: number) => OvergrownNote,
): ChronicleEvent[] {
  const events: ChronicleEvent[] = [];
  const frozen = fixedRoadIds(constructions, trails);
  const dying: { road: Road; pieces: ReturnType<typeof roadPieces>; dead: boolean[] }[] = [];
  for (const road of roads.roads) {
    if (!road.condition?.some((q) => q.c <= 0) || frozen.has(road.id) || road.points.length < 2) {
      continue;
    }
    const pieces = roadPieces(road.points);
    const dead = pieces.map((piece) => conditionOf(road.condition!, piece, 1) <= 0);
    dying.push({ road, pieces, dead });
  }
  // konce cest napřed – zánik dalších úseků by je změnil
  const whole = new Set(dying.filter((d) => d.dead.every(Boolean)).map((d) => d.road.id));
  const notes = new Map(dying.map((d) => [d.road.id, noteOf?.(d.road.id)]));
  const noteFor = (road: Road, cut: boolean): Pick<OvergrownNote, 'ends'> & { part?: true } => {
    const note = notes.get(road.id);
    if (!note?.ends) return {};
    const part = cut || note.part === true || note.chain.some((id) => !whole.has(id));
    return { ends: note.ends, ...(part ? { part: true as const } : {}) };
  };
  for (const { road, pieces, dead } of dying) {
    if (dead.every(Boolean)) {
      roads.roads.splice(roads.roads.indexOf(road), 1);
      relinkApples(roads, road.id);
      events.push({ day, kind: 'road-overgrown', roadId: road.id, ...noteFor(road, false) });
      continue;
    }
    const segments = mergeSegments(
      pieces.map((p, k): Segment => ({ a: p.from, b: p.to, kind: dead[k] ? 'gone' : 'alive' })),
    );
    // zbytek živé cesty kratší než MIN_ROAD_M by jen překážel – zmizí s ostatními
    for (const s of segments) {
      if (s.kind === 'alive' && s.b - s.a < MIN_ROAD_M) s.kind = 'gone';
    }
    // opuštěný úsek zůstane opuštěný i po rozříznutí – živé zbytky neoživnou
    if (road.abandoned) {
      for (const s of segments) if (s.kind === 'alive') s.kind = 'abandoned';
    }
    const note = noteFor(road, true);
    for (const roadId of reshapeRoad(roads, road, mergeSegments(segments))) {
      events.push({ day, kind: 'road-overgrown', roadId, ...note });
    }
  }
  return events;
}

/** Krok vzorkování osy při hledání kusu pod stavbou (m). */
const BLOCK_STEP_M = 1;
/**
 * Nejkratší souvislý kus osy v neprůchodné ploše, který je „pod stavbou“ (m): cesta, která jen
 * zaklesne do rohu okraje plochy (vyhlazená objížďka), pod stavbou není.
 */
export const BLOCK_MIN_RUN_M = 5;

/**
 * Nejdelší souvislý běh vzorků osy (po BLOCK_STEP_M) v neprůchodné ploše – 0 = osa jí nevede. Běh
 * aspoň BLOCK_MIN_RUN_M je kus pod stavbou (`abandonBlockedStretches`). Nic nemění.
 */
export function blockedRun(
  points: readonly RoadPoint[],
  blocked: (x: number, z: number) => boolean,
): number {
  if (points.length < 2) return 0;
  let run = 0;
  let best = 0;
  for (const p of resample(points, null, BLOCK_STEP_M).points) {
    run = blocked(p.x, p.z) ? run + 1 : 0;
    if (run > best) best = run;
  }
  return best;
}

/**
 * Vzorky osy po BLOCK_STEP_M a které z nich leží pod stavbou – v neprůchodné ploše `blocked`
 * souvislým během aspoň BLOCK_MIN_RUN_M (kratší běh – roh okraje plochy – se nepočítá). Jeden
 * výpočet pro pravidlo (`abandonBlockedStretches`) i náhled umisťování (`stretchesUnderBuilding`).
 */
function underBuilding(
  points: readonly RoadPoint[],
  blocked: (x: number, z: number) => boolean,
): { samples: RoadPoint[]; under: boolean[] } {
  const samples = resample(points, null, BLOCK_STEP_M).points;
  const under = samples.map((p) => blocked(p.x, p.z));
  for (let k = 0; k < under.length;) {
    if (!under[k]) {
      k++;
      continue;
    }
    let end = k;
    while (end + 1 < under.length && under[end + 1]) end++;
    if (end - k + 1 < BLOCK_MIN_RUN_M / BLOCK_STEP_M) under.fill(false, k, end + 1);
    k = end + 1;
  }
  return { samples, under };
}

/** Kus osy živé cesty, který by stavba opustila (`stretchesUnderBuilding`). */
export interface RoadStretch {
  roadId: number;
  points: RoadPoint[];
}

/**
 * Kusy os živých cest, které pravidlo kusu pod stavbou (`abandonBlockedStretches`) v ploše
 * `blocked` opustí – náhled zásahu stavby do sítě cest (paths.md – Stavba přes cestu, Náhled
 * u kurzoru – Martin 18. 11. 2026). Opuštěná cesta a cesta ve vylepšení (`frozen` – jako
 * `Construction.roadIds` v pravidle) se nehodnotí; kus jsou souvislé vzorky pod stavbou (bez metru
 * řezu navíc). Kratší zásah než BLOCK_MIN_RUN_M síť nezmění – žádný kus. Nic nemění.
 */
export function stretchesUnderBuilding(
  roads: readonly Pick<Road, 'id' | 'points' | 'abandoned'>[],
  blocked: (x: number, z: number) => boolean,
  frozen: ReadonlySet<number> = new Set(),
): RoadStretch[] {
  const out: RoadStretch[] = [];
  for (const road of roads) {
    if (road.abandoned || frozen.has(road.id) || road.points.length < 2) continue;
    const { samples, under } = underBuilding(road.points, blocked);
    for (let k = 0; k < under.length;) {
      if (!under[k]) {
        k++;
        continue;
      }
      let end = k;
      while (end + 1 < under.length && under[end + 1]) end++;
      out.push({ roadId: road.id, points: samples.slice(k, end + 1) });
      k = end + 1;
    }
  }
  return out;
}

/**
 * Kus pod hotovou stavbou je opuštěný (mutuje; paths.md – Stavba přes cestu, návrh Clauda – Vlkov
 * 23. 10. 2026): kus osy, který leží v neprůchodné ploše (`blocked`), se vyřízne jako opuštěný
 * úsek (`Road.abandoned`) – vypadne ze sítě a zaroste; zbytky po stranách žijí dál se starým id
 * (první) a novými. Zbytek kratší než MIN_ROAD_M se přidá k opuštěnému. Cesta ve vylepšení (i
 * stezka ve stavbě) se nemění, opuštěná se nehodnotí znovu. Úsek hotové zemské stezky ano (Vlkov
 * 24. 10. 2026 – upravená cesta 4 vedla přes dvorec a polozemnici postavené po ní): stezka pak vede
 * po živých zbytcích (`retrailPieces`). Vrátí, jestli se něco změnilo.
 */
export function abandonBlockedStretches(
  roads: VillageRoads,
  constructions: readonly Construction[],
  trails: readonly Trail[] | undefined,
  blocked: (x: number, z: number) => boolean,
  /** Konce cesty hráče před řezem – opuštěné kusy si je nesou (`Road.formerEnds`, D67). */
  noteOf?: (roadId: number) => OvergrownNote,
): boolean {
  // jen práce na cestě ji drží (`Construction.roadIds` – vylepšení, stezka ve stavbě); hotová
  // stezka nezarůstá (`fixedRoadIds`), ale dům na ní ji přeruší jako každou jinou cestu
  const frozen = new Set(constructions.flatMap((c) => c.roadIds ?? []));
  let changed = false;
  for (const road of [...roads.roads]) {
    if (road.abandoned || frozen.has(road.id) || road.points.length < 2) continue;
    // krátké běhy v ploše (roh okraje) se nepočítají
    const { samples, under } = underBuilding(road.points, blocked);
    const at = lengthsAlong(samples);
    if (!under.some(Boolean)) continue;
    const length = at[at.length - 1]!;
    // řez leží o jeden vzorek (BLOCK_STEP_M) od stavby – opuštěný kus je o metr delší a živý zbytek
    // nekončí ve stavbě, takže se stavba v dalším měsíci znovu neřeže
    const cutBetween = (k: number): number =>
      under[k]! ? at[Math.max(0, k - 2)]! : at[Math.min(samples.length - 1, k + 1)]!;
    const segments: Segment[] = [];
    let start = 0;
    for (let k = 1; k <= samples.length; k++) {
      if (k < samples.length && under[k] === under[start]) continue;
      segments.push({
        a: start === 0 ? 0 : cutBetween(start),
        b: k === samples.length ? length : cutBetween(k),
        kind: under[start] ? 'abandoned' : 'alive',
      });
      start = k;
    }
    for (const s of segments) {
      if (s.kind === 'alive' && s.b - s.a < MIN_ROAD_M) s.kind = 'abandoned';
    }
    const merged = mergeSegments(segments);
    const axis = road.points;
    const formerEnds = noteOf?.(road.id).ends;
    if (merged.every((s) => s.kind === 'abandoned')) {
      road.abandoned = true;
      if (formerEnds) road.formerEnds = formerEnds;
      retrailPieces(trails, roads, road.id, axis, [road]);
    } else {
      // zbytky leží na místě úseku v pořadí osy (`reshapeRoad`; nic nezmizí – jen žije a opuštěný)
      const at = roads.roads.indexOf(road);
      reshapeRoad(roads, road, merged, formerEnds);
      retrailPieces(trails, roads, road.id, axis, roads.roads.slice(at, at + merged.length));
    }
    changed = true;
  }
  // opuštěný kus pod stavbou zmizí do roka (paths.md – Stavba přes cestu, návrh Clauda 25. 10. 2026)
  for (const road of roads.roads) {
    if (!road.abandoned || frozen.has(road.id)) continue;
    capUnderBuilding(road, (axis) => blockedRun(axis, blocked) >= BLOCK_MIN_RUN_M);
  }
  return changed;
}

/**
 * Úsek `id` zemské stezky se rozřízl na zbytky `made` (v pořadí osy `axis`; mutuje stezky): stezka
 * vede po živých zbytcích ve svém pořadí od vsi ven, opuštěné z ní vypadnou (zarostou jako každá
 * opuštěná cesta). Stupeň zůstane, práce u prvního kusu (jako `splitTrailPieces`).
 */
export function retrailPieces(
  trails: readonly Trail[] | undefined,
  roads: VillageRoads,
  id: number,
  axis: readonly RoadPoint[],
  made: readonly Road[],
): void {
  for (const trail of trails ?? []) {
    const at = trail.pieces.findIndex((p) => p.roadId === id);
    if (at < 0) continue;
    const piece = trail.pieces[at]!;
    const living = made.filter((r) => !r.abandoned);
    if (againstAxis(roads, trail.pieces, at, axis)) living.reverse();
    trail.pieces.splice(
      at,
      1,
      ...living.map((r, k) => ({
        roadId: r.id,
        grade: piece.grade,
        manDays: k === 0 ? piece.manDays : 0,
      })),
    );
  }
}

/**
 * Vede stezka úsekem `pieces[at]` proti směru jeho osy? Začátek osy leží u předchozího úseku
 * stezky (nebo konec u následujícího); bez sousedů ve směru osy.
 */
function againstAxis(
  roads: VillageRoads,
  pieces: readonly { roadId: number }[],
  at: number,
  axis: readonly RoadPoint[],
): boolean {
  const ends = (k: number): RoadPoint[] => {
    const pts = roads.roads.find((r) => r.id === pieces[k]?.roadId)?.points ?? [];
    return pts.length > 0 ? [pts[0]!, pts[pts.length - 1]!] : [];
  };
  const near = (p: RoadPoint, to: readonly RoadPoint[]): number =>
    Math.min(...to.map((q) => (q.x - p.x) * (q.x - p.x) + (q.z - p.z) * (q.z - p.z)));
  const first = axis[0]!;
  const last = axis[axis.length - 1]!;
  const before = ends(at - 1);
  if (before.length > 0) return near(last, before) < near(first, before);
  const after = ends(at + 1);
  return after.length > 0 && near(first, after) < near(last, after);
}
