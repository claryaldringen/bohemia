import {
  cutsWall,
  decodeLegField,
  LEG_UNREACHABLE,
  legCells,
  nearestRoadAttach,
  networkRoute,
  PATH_WALK,
  walkGraph,
  walkingRoute,
  type NetworkRoad,
  type RoadAttach,
  type WalkGraph,
  type WalkGround,
  type WalkingRoute,
  type WalkNetField,
  wallDetour,
} from '@bohemia/game';
import type { VillagerPaths } from './villager-plan-types';

// Chůze postav po síti cest a posledním kusem (building-paths.md – pravidla 6 a 7; paths.md –
// Jedno rozhodnutí: kudy lidé chodí, určuje simulace): server pošle se změnou otisku směry
// posledních kusů po buňkách okna mřížky chodců (`SceneVillage.walkNet` – táž mapa jako vzdálenosti
// práce), prohlížeč z nich jen skládá trasu – od `a` posledním kusem po směrech k síti, po grafu
// os živých cest (`networkRoute` z jádra) k napojení `b` a posledním kusem obráceně k `b`. Cíl
// v poli, sadu či vinici jde i přes vstupní buňku celku a dál přes celek rovně – kratší z obou
// (jako vzdálenost dílu v simulaci). Bod, odkud mřížka chodců k síti nedojde (mimo okno, kus
// delší než `SCENE_LEG_MAX_M`): po síti k bodu cesty nejbližšímu bodu a rovně (building-paths.md –
// Díl za okrajem okna). Oba body mimo mapu, část sítě, kam se po cestách nedojde, nebo bez sítě
// chůze: po pevných cestách a rovně (`walkingRoute` – odhad chůze jako před chůzí po síti).
// Stěnou opevnění jen branou (`gates`). Jen vzhled.

/** Kolik hotových dotazů si zapamatuje (pak začne znovu). */
const MEMO_SIZE = 4000;
/** Do kolika buněk od bodu se hledá buňka, odkud se k síti dojde (dveře u stěny domu). */
const NEAR_CELLS = 2;

type Point = { x: number; z: number };

/** Kus mimo síť od bodu k napojení: body od bodu k napojení, délka (m) a napojení. */
interface LegEnd {
  points: Point[];
  lengthM: number;
  attach: RoadAttach;
}

/**
 * Postavy po síti cest a posledním kusem: `route(a, b)` – trasa (body a tempo úseků), nebo null,
 * když se jde rovně (krátký pohyb – rovně nejvýš tak daleko jako oba poslední kusy, návrh Clauda);
 * `walkLength(a, b)` délka chůze po téže trase pro rozvrh (tempem nejvýš WALK_PACE_MAX); `errand`
 * místo pro vodu a lesní místo. `net` – síť chůze z pohledu (null – jen po cestách a rovně),
 * `roads` – pevné cesty vsi (za povodně se zavřenými brody), `ground` – půda chůze rovně (až při
 * prvním dotazu), `unitAt` – celek (pole, sad, vinice – klíč jako `WalkNetField.entries`), ve
 * kterém bod leží.
 */
export function legWalker(
  net: WalkNetField | null,
  roads: readonly NetworkRoad[],
  ground: (() => WalkGround | null) | null = null,
  unitAt: ((p: Point) => string | null) | null = null,
): VillagerPaths {
  const live = roads.filter((r) => !r.abandoned && r.points.length >= 2);
  const win = net?.window ?? null;
  // směry posledních kusů se dekódují až při prvním dotazu
  let toward: Int8Array | null | undefined;
  const towardOf = (): Int8Array | null =>
    (toward ??=
      net && win && live.length > 0 ? decodeLegField(net.field, win.width * win.height) : null);
  const entries = new Map(net?.entries ?? []);
  let soil: WalkGround | null | undefined;
  const groundOf = (): WalkGround | null => (soil ??= ground?.() ?? null);
  let graph: WalkGraph | null = null;
  const graphOf = (): WalkGraph => (graph ??= walkGraph([], { roads: live, ground: groundOf() }));
  const center = (c: number): Point => ({
    x: win!.originX + (c % win!.width) * win!.cellM,
    z: win!.originZ + Math.floor(c / win!.width) * win!.cellM,
  });
  /** Buňka okna bodu, odkud se k síti dojde (nejbližší do NEAR_CELLS), nebo −1. */
  const cellAt = (dirs: Int8Array, p: Point): number => {
    const w = win!;
    const ci = Math.round((p.x - w.originX) / w.cellM);
    const cj = Math.round((p.z - w.originZ) / w.cellM);
    let best = -1;
    let bestD = Infinity;
    for (let r = 0; r <= NEAR_CELLS && best < 0; r++) {
      for (let j = cj - r; j <= cj + r; j++) {
        for (let i = ci - r; i <= ci + r; i++) {
          if (i < 0 || j < 0 || i >= w.width || j >= w.height) continue;
          const c = j * w.width + i;
          if (dirs[c]! === LEG_UNREACHABLE) continue;
          const q = center(c);
          const d = Math.hypot(q.x - p.x, q.z - p.z);
          if (d < bestD) {
            best = c;
            bestD = d;
          }
        }
      }
    }
    return best;
  };
  /** Kus od bodu `p` přes buňky `cells` (po směrech k síti) k napojení; jen body zlomu. */
  const legEnd = (p: Point, cells: readonly number[], lead: Point[] = []): LegEnd | null => {
    const last = center(cells[cells.length - 1]!);
    const attach = nearestRoadAttach(live, last.x, last.z);
    if (!attach) return null;
    const points: Point[] = [p, ...lead];
    for (let k = 1; k < cells.length - 1; k++) {
      // body jen tam, kde se mění směr kroku
      if (cells[k]! - cells[k - 1]! !== cells[k + 1]! - cells[k]!) points.push(center(cells[k]!));
    }
    points.push({ x: attach.x, z: attach.z });
    let lengthM = 0;
    for (let k = 1; k < points.length; k++) {
      lengthM += Math.hypot(points[k]!.x - points[k - 1]!.x, points[k]!.z - points[k - 1]!.z);
    }
    return { points, lengthM, attach };
  };
  /**
   * Konce trasy u bodu: vlastní poslední kus a v celku i kus od vstupní buňky celku. Bod, odkud
   * mřížka chodců k síti nedojde (mimo okno, kus delší než mez mapy pro scénu), rovně k bodu každé
   * cesty nejbližšímu bodu (`beyond` – building-paths.md, Díl za okrajem okna: po síti k místu
   * cesty nejbližšímu dílu a rovně, jako `beyondWalk` simulace).
   */
  const endsAt = (dirs: Int8Array, p: Point): { ends: LegEnd[]; beyond: boolean } => {
    const out: LegEnd[] = [];
    const own = cellAt(dirs, p);
    const cells = own >= 0 ? legCells(dirs, win!.width, own) : null;
    const mine = cells ? legEnd(p, cells) : null;
    if (mine) out.push(mine);
    const unit = unitAt?.(p) ?? null;
    const entry = unit !== null ? entries.get(unit) : undefined;
    if (entry !== undefined && entry !== own) {
      const via = legCells(dirs, win!.width, entry);
      const end = via ? legEnd(p, via, [center(entry)]) : null;
      if (end) out.push(end);
    }
    if (out.length > 0) return { ends: out, beyond: false };
    for (const road of live) {
      const attach = nearestRoadAttach([road], p.x, p.z);
      if (!attach) continue;
      const lengthM = Math.hypot(attach.x - p.x, attach.z - p.z);
      out.push({ points: [p, { x: attach.x, z: attach.z }], lengthM, attach });
    }
    // nejbližší napřed – dražší konce se pak přeskočí podle dolní meze
    out.sort((u, v) => u.lengthM - v.lengthM);
    return { ends: out, beyond: true };
  };
  /** Trasa po síti a posledních kusech (WalkingRoute pro `sceneWalk`), nebo „rovně“ / null. */
  const legRoute = (a: Point, b: Point): WalkingRoute | 'straight' | null => {
    const dirs = towardOf();
    if (!dirs) return null;
    const from = endsAt(dirs, a);
    const to = endsAt(dirs, b);
    // oba konce mimo mapu – po cestách a rovně
    if (from.beyond && to.beyond) return null;
    let best: { route: WalkingRoute; legs: number } | null = null;
    for (const s of from.ends) {
      for (const e of to.ends) {
        // cena po síti je aspoň 0 – dražší konce trasu nezkrátí
        if (best && best.route.cost <= s.lengthM + e.lengthM) continue;
        const along = networkRoute(graphOf(), live, s.attach, e.attach);
        if (!along) continue;
        const cost = s.lengthM + along.cost + e.lengthM;
        if (best && best.route.cost <= cost) continue;
        const back = [...e.points].reverse();
        const points = [...s.points, ...along.points, ...back];
        const lengths = (pts: readonly Point[]): number[] =>
          pts.slice(1).map((q, k) => Math.hypot(q.x - pts[k]!.x, q.z - pts[k]!.z));
        // kusy mimo síť tempem přirozené chůze, napojení (týž bod) nulovým úsekem
        const costs = [...lengths(s.points), 0, ...along.costs, 0, ...lengths(back)];
        best = { route: { points, costs, cost }, legs: s.lengthM + e.lengthM };
      }
    }
    if (!best) return null;
    // krátký pohyb: rovně nejvýš tak daleko jako oba kusy mimo síť – k cestě a zpět by byla oklika
    if (Math.hypot(b.x - a.x, b.z - a.z) <= best.legs) return 'straight';
    return best.route;
  };
  const walks = new Map<string, SceneWalk>();
  const walking = (a: Point, b: Point): SceneWalk => {
    const key = `${a.x.toFixed(2)},${a.z.toFixed(2)},${b.x.toFixed(2)},${b.z.toFixed(2)}`;
    const known = walks.get(key);
    if (known) return known;
    const leg = legRoute(a, b);
    const found =
      leg === 'straight'
        ? straightWalk(a, b)
        : leg
          ? sceneWalk(leg)
          : sceneWalk(walkingRoute(graphOf(), a, b, groundOf()));
    if (walks.size >= MEMO_SIZE) walks.clear();
    walks.set(key, found);
    return found;
  };
  return {
    gates(a, b) {
      const walls = groundOf()?.walls;
      if (!walls || !cutsWall(walls, a, b)) return [];
      const via = wallDetour(walls, a, b);
      return Array.isArray(via) ? via : [];
    },
    walkLength(a, b) {
      const { span } = walking(a, b);
      return Number.isFinite(span) ? span : Math.hypot(b.x - a.x, b.z - a.z);
    },
    route(a, b) {
      const found = walking(a, b);
      if (!found.network) return null;
      // přesné konce (paměť dotazů zaokrouhluje)
      const points = found.points.slice();
      points[0] = [a.x, a.z];
      points[points.length - 1] = [b.x, b.z];
      return { points, pace: found.pace };
    },
    errand(_dwellingId, kind) {
      const place = kind === 'water' ? net?.places?.water : net?.places?.forest;
      return place ? { x: place.x, z: place.z } : null;
    },
  };
}

/** Krátký pohyb rovně tempem přirozené chůze. */
function straightWalk(a: Point, b: Point): SceneWalk {
  return {
    points: [
      [a.x, a.z],
      [b.x, b.z],
    ],
    pace: [1],
    span: Math.hypot(b.x - a.x, b.z - a.z),
    network: false,
  };
}

/**
 * Nejsvižnější tempo chůze postavy ve scéně (násobek přirozené chůze): jako po plné pěšině
 * (`PATH_WALK`) – rychleji krok vypadá jako běh. Pevná cesta zrychlí chůzi v ceně simulace
 * (vyšlapaná 1,5×, upravená 1,7× – `ROAD_WALK`), ve scéně jde postava po cestě tímto tempem a délka
 * chůze v rozvrhu se podle toho prodlouží (návrh Clauda 1. 11. 2026; jen vzhled).
 */
export const WALK_PACE_MAX = PATH_WALK.speed;
/** Nejpomalejší tempo úseku (mokřina 0,5× – níž by postava stála). */
const WALK_PACE_MIN = 0.4;

/** Trasa chodce pro scénu – body, tempo úseků a délka chůze pro rozvrh. */
interface SceneWalk {
  points: (readonly [number, number])[];
  pace: number[];
  /** Délka chůze tempem `pace` (m přirozené chůze) – délka činnosti v rozvrhu. */
  span: number;
  /** Trasa jde po síti (jinak rovně). */
  network: boolean;
}

/**
 * Trasa chodce z jádra (`walkingRoute`) pro scénu: bez nulových úseků; tempo úseku = délka ÷ cena
 * chůze (louka 1, pole 0,875, mokřina 0,5, pěšina až 1,3, cesta až 1,7 – `walking.ts`), oříznuté
 * na WALK_PACE_MIN–WALK_PACE_MAX; délka chůze pro rozvrh je pak součet délka ÷ tempo – cena
 * odhadu simulace, kde tempo nepřekročí mez, jinak o kus víc. Postava tak po nakreslené trase
 * v čase z rozvrhu nikdy nejde rychleji než WALK_PACE_MAX× přirozená chůze.
 */
function sceneWalk(found: WalkingRoute): SceneWalk {
  const first = found.points[0]!;
  const points: (readonly [number, number])[] = [[first.x, first.z]];
  const pace: number[] = [];
  let span = 0;
  let extra = 0;
  found.points.forEach((p, i) => {
    if (i === 0) return;
    const [qx, qz] = points[points.length - 1]!;
    const length = Math.hypot(p.x - qx, p.z - qz);
    const cost = found.costs[i - 1]!;
    if (length < 1e-6) {
      // nulový úsek (vstup na síť v bodě) – jeho cena se přičte k dalšímu
      extra += cost;
      return;
    }
    const total = cost + extra;
    extra = 0;
    const k =
      total > 0 && Number.isFinite(total)
        ? Math.min(WALK_PACE_MAX, Math.max(WALK_PACE_MIN, length / total))
        : 1;
    pace.push(k);
    span += length / k;
    points.push([p.x, p.z]);
  });
  if (points.length < 2) {
    points.push([
      found.points[found.points.length - 1]!.x,
      found.points[found.points.length - 1]!.z,
    ]);
    pace.push(1);
  }
  return { points, pace, span, network: found.points.length > 2 };
}
