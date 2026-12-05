import {
  CARAVANS,
  CARTS,
  OXEN,
  TRAVEL,
  caravanMapPath,
  landscapeTrailLines,
  type CaravanOnCell,
  type GridCell,
  type Landscape,
} from '@bohemia/game';
import { ARMY_LOOKS, STAND_M_S, WALK_M_S, type ArmyAnimal, type ArmyFigure } from './army';
import { CARAVAN_GAP_M, CART_HELPER_SIDE_M } from './caravan';
import { CART_TURN_M, cartLength, cartRoute, type CartCaravan } from './cart-layout';

// Karavany kupců ve scéně vsi (docs/code/scene-village.md – Karavany kupců ve scéně; Martin
// 5. 12. 2026: „čekal bych, že v průsmyku uvidím chodit karavany“): dálková karavana světa karavan
// jede po ose zemské stezky mapy (`caravanMapPath` – stejná funkce jako server) od strany
// předchozí mapy ke straně další. Karavana jede s vozy (markets.md – Dálkové karavany, Martin
// 4. 12. 2026: „Vozy“): zvířata karavany (`CARAVANS.animals`) jsou spřežení volů, jeden vůz na
// spřežení (`OXEN.teamSize`, wagons.md), čtyřkoláky (obchod po stezce); u každého vozu vozka
// a vedle pomocník (`CARTS.tradeCrew` – lidé karavany `CARAVANS.people`). Čelo je na podílu
// (teď − vjezd) / (výjezd − vjezd) délky osy, vozy za ním po `CARAVAN_GAP_M.cart` jako karavana
// výpravy (caravan.ts). Kdo je ještě nebo už za krajem mapy, se nekreslí; u zatopeného brodu stojí
// celá karavana na kraji mapy. Den ve vsi (markets.md – Dálkové karavany, Den ve vsi; `stayMs`)
// stojí čelem na stezce u vsi (`merchantStopS`). Bez Babylonu; vozy kreslí CartRenderer, pomocníky
// army-renderer.ts.

/** Karavana kupců pro scénu – ze serveru a osa stezky na mapě scény. */
export interface SceneMerchantCaravan extends CaravanOnCell {
  /** Osa cesty po mapě (m, střed mapy 0,0). */
  path: readonly { x: number; z: number }[];
  /** Kde na ose (m od začátku) čelo stojí den ve vsi (`stayMs`). */
  stopS: number;
}

/** Druh vozu karavany – čtyřkolák jezdí jen po stezce, s obchodem (wagons.md). */
export const MERCHANT_CART_KIND = 'four-wheel';
/** Vozy karavany – jeden na spřežení (`CARAVANS.animals` ÷ `OXEN.teamSize`). */
export const MERCHANT_CARTS = Math.max(1, Math.floor(CARAVANS.animals / OXEN.teamSize));
/** Pomocníci u vozů – lidé karavany bez vozků (vozku kreslí vůz), nejvýš `CARTS.tradeCrew − 1` na vůz. */
export const MERCHANT_HELPERS = Math.min(
  Math.max(0, CARAVANS.people - MERCHANT_CARTS),
  MERCHANT_CARTS * (CARTS.tradeCrew - 1),
);
/**
 * Nad tuto rychlost (m/s) se krok nohou a kola nezrychlují: karavana jede tempem výprav (markets.md
 * – Dálkové karavany, Tempo výprav) – nejrychleji pochodem po vozové cestě (`TRAVEL` –
 * `marchMetersPerSecond` × `roadPace.wagon`, ≈ 6 m/s); rychlejší bývá jen osa scény delší než stezka světa.
 */
const MAX_STEP_M_S = TRAVEL.marchMetersPerSecond * TRAVEL.roadPace.wagon;

/** Osy stezky karavan na mapě `cell` krajiny scény a místo zastávky na nich. */
export function sceneMerchantCaravans(
  list: readonly CaravanOnCell[],
  landscape: Landscape | null,
  cell: GridCell,
): SceneMerchantCaravan[] {
  return list.map((c) => {
    const path = caravanMapPath(landscape, cell, c.prev, c.next);
    return { ...c, path, stopS: merchantStopS(landscape, path) };
  });
}

/**
 * Kde na ose `path` karavana stojí den ve vsi (návrh Clauda): na stezce kostry u vsi – vrchol osy
 * nejblíž bodu obejití vsi, kde se úseky stezky kostry potkávají (konec úseku
 * `landscapeTrailLines`); prémiová stezka od kraje ke kraji a mapa bez krajiny v půli délky osy.
 */
export function merchantStopS(
  landscape: Landscape | null,
  path: readonly { x: number; z: number }[],
): number {
  const { segs, total } = lengths(path);
  const lines = landscape ? landscapeTrailLines(landscape) : [];
  const site = lines.length >= 2 ? lines[0]![lines[0]!.length - 1] : undefined;
  if (site === undefined) return total / 2;
  let best = 0;
  let bestD = Infinity;
  let s = 0;
  path.forEach((p, i) => {
    if (i > 0) s += segs[i - 1]!;
    const d = Math.hypot(p.x - site.x, p.z - site.z);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  });
  return best;
}

/** Délka karavany (m) – od jha prvního vozu po zadek posledního. */
export function merchantColumnLength(): number {
  return (MERCHANT_CARTS - 1) * CARAVAN_GAP_M.cart + cartLength(MERCHANT_CART_KIND);
}

/** Délky úseků osy a celková délka. */
function lengths(path: readonly { x: number; z: number }[]): { segs: number[]; total: number } {
  const segs: number[] = [];
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const d = Math.hypot(path[i]!.x - path[i - 1]!.x, path[i]!.z - path[i - 1]!.z);
    segs.push(d);
    total += d;
  }
  return { segs, total };
}

/** Bod osy ve vzdálenosti `s` od začátku a směr (jednotkový). */
export function pointAlong(
  path: readonly { x: number; z: number }[],
  segs: readonly number[],
  s: number,
): { x: number; z: number; hx: number; hz: number } {
  let rest = s;
  for (let i = 0; i < segs.length; i++) {
    const d = segs[i]!;
    if (rest <= d || i === segs.length - 1) {
      const a = path[i]!;
      const b = path[i + 1]!;
      const f = d > 0 ? Math.min(1, Math.max(0, rest / d)) : 0;
      const hx = d > 0 ? (b.x - a.x) / d : 1;
      const hz = d > 0 ? (b.z - a.z) / d : 0;
      return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, hx, hz };
    }
    rest -= d;
  }
  const p = path[0] ?? { x: 0, z: 0 };
  return { x: p.x, z: p.z, hx: 1, hz: 0 };
}

/**
 * Čelo karavany v okamžiku `nowMs`: vzdálenost po ose (m; může být za koncem – řada dojde ven)
 * a rychlost (m/s). U brodu stojí s celou řadou uvnitř mapy. Den ve vsi (`stayMs`) stojí čelem
 * v `stopS` – jede jen zbytek doby na mapě.
 */
export function merchantHead(
  c: Pick<CaravanOnCell, 'enterMs' | 'exitMs' | 'waiting' | 'stayMs'>,
  total: number,
  nowMs: number,
  stopS = total / 2,
): { s: number; speed: number } {
  const stay = Math.max(0, c.stayMs ?? 0);
  const span = Math.max(1, c.exitMs - c.enterMs - stay);
  const speed = (total / span) * 1000;
  let elapsed = nowMs - c.enterMs;
  if (nowMs < c.enterMs) {
    // čeká u brodu na kraji mapy; jinak ještě nevjela
    if (c.waiting) return { s: Math.min(total, merchantColumnLength()), speed: 0 };
  } else if (stay > 0) {
    const arrive = (span * Math.min(total, Math.max(0, stopS))) / Math.max(1e-9, total);
    if (elapsed >= arrive && elapsed < arrive + stay) return { s: stopS, speed: 0 };
    if (elapsed >= arrive + stay) elapsed -= stay;
  }
  return { s: (total * elapsed) / span, speed };
}

/**
 * Vozy karavan pro CartRenderer – vůz `k` jede jhem `k × CARAVAN_GAP_M.cart` za čelem po ose
 * stezky; za krajem mapy skrytý. Rychlost pro kola a nohy volů nejvýš `MAX_STEP_M_S`.
 */
export function merchantCartPlans(list: readonly SceneMerchantCaravan[]): CartCaravan[] {
  const plans: CartCaravan[] = [];
  for (const c of list) {
    if (c.path.length < 2) continue;
    const { total } = lengths(c.path);
    const turnRadius = CART_TURN_M[MERCHANT_CART_KIND];
    const out = cartRoute(c.path, { closed: false, turnRadius });
    const back = cartRoute([...c.path].reverse(), { closed: false, turnRadius });
    const scale = total > 0 ? out.length / total : 1;
    for (let k = 0; k < MERCHANT_CARTS; k++) {
      plans.push({
        kind: MERCHANT_CART_KIND,
        cargo: 'goods',
        routes: { out, back },
        at: (nowMs) => {
          const head = merchantHead(c, total, nowMs, c.stopS);
          const s = (head.s - k * CARAVAN_GAP_M.cart) * scale;
          const visible = s >= 0 && s <= out.length;
          return {
            leg: 'out',
            s: Math.min(out.length, Math.max(0, s)),
            speed: visible ? Math.min(MAX_STEP_M_S, head.speed) : 0,
            visible,
          };
        },
      });
    }
  }
  return plans;
}

/**
 * Pomocníci karavan v okamžiku `nowMs` (army-renderer.ts): vlevo vedle korby svého vozu, jdou
 * s ním. `moving` – některý jde.
 */
export function merchantFigures(
  list: readonly SceneMerchantCaravan[],
  nowMs: number,
): { figures: ArmyFigure[]; animals: ArmyAnimal[]; moving: boolean } {
  const figures: ArmyFigure[] = [];
  let moving = false;
  const body = cartLength(MERCHANT_CART_KIND) / 2;
  for (const c of list) {
    if (c.path.length < 2) continue;
    const { segs, total } = lengths(c.path);
    const head = merchantHead(c, total, nowMs, c.stopS);
    const walking = head.speed > STAND_M_S;
    const step = Math.min(MAX_STEP_M_S, head.speed);
    for (let i = 0; i < MERCHANT_HELPERS; i++) {
      const k = i % MERCHANT_CARTS;
      const s = head.s - k * CARAVAN_GAP_M.cart - body - Math.floor(i / MERCHANT_CARTS) * 1.5;
      if (s < 0 || s > total) continue;
      const p = pointAlong(c.path, segs, s);
      if (walking) moving = true;
      figures.push({
        key: `mc:${c.key}:${i}`,
        kind: 'man',
        // vlevo od osy (jako pomocník u vozu výpravy – caravan.ts)
        x: p.x - p.hz * CART_HELPER_SIDE_M,
        z: p.z + p.hx * CART_HELPER_SIDE_M,
        hx: p.hx,
        hz: p.hz,
        clip: walking ? 'walk' : 'idle',
        pace: walking ? Math.min(2, Math.max(0.5, step / WALK_M_S)) : 1,
        lift: 0,
        lying: false,
        side: 'folk',
        look: ARMY_LOOKS.folk,
      });
    }
  }
  return { figures, animals: [], moving };
}
