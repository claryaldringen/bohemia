// Vozy s jídlem za hloučkem výpravy ve scéně (groups.md – Rozhodnutí plánu 16, Vozy s jídlem;
// journey.md – Vozy s jídlem): vůz jede po stopě, kterou hlouček prošel – jho `gap` metrů za středem
// nakreslených mužů hloučku, korba za ním po téže stopě (v zatáčce opíše oblouk jako vůz ve vsi,
// cart-layout.ts). Plány pro CartRenderer jako vozy karavan (`CartCaravan` – trasu stopy `at`
// přepíše, jak hlouček jde). Čistá logika bez Babylonu.

import {
  CART_TURN_M,
  cartLength,
  cartRoute,
  type CartCaravan,
  type CartRoute,
} from './cart-layout';
import {
  journeyFormation,
  type RiderPose,
  type SceneJourney,
  type SceneJourneyCart,
} from './journey-riders';

/** Mezera (m) mezi posledním mužem hloučku a hlavami volů prvního vozu (návrh Clauda). */
const CART_BEHIND_M = 1.5;
/** Kam sahají voli před jho (m) – hlavy volů (composeDraft v plough-team.ts). */
const TEAM_AHEAD_M = 2.5;
/** Mezera (m) mezi zádí vozu a hlavami volů dalšího vozu hloučku. */
const CART_SPACING_M = 1.5;
/** Bod stopy přibude, když se střed hloučku posune aspoň o tolik (m). */
const TRAIL_STEP_M = 1;
/** Skok středu hloučku delší než tolik (m) – jiná mapa, nový začátek: stopa se založí znovu. */
const TRAIL_JUMP_M = 30;
/**
 * Nejvíc bodů stopy; pak se starší zahodí až na délku, kterou vůz potřebuje (zřídka – zkrácení
 * stopy pootočí kola, která se točí podle polohy na trase).
 */
const TRAIL_MAX_POINTS = 120;
/** Rovný kus stopy za vozem při založení (m) – korba stojí v ose hloučku. */
const TRAIL_TAIL_M = 12;
/** Nejvyšší krok volů a otáčení kol (m/s) – skok mezi stavy nerozběhne voly tryskem. */
const CART_MAX_STEP_M_S = 3;

interface Point {
  x: number;
  z: number;
}

/** Stopa hloučku pro jeden vůz: body (nejstarší první) a trasa vozu po nich. */
interface Trail {
  points: Point[];
  route: CartRoute;
}

/** Střed nakreslených mužů hloučku, jejich průměrný směr a rychlost. */
interface GroupCenter {
  x: number;
  z: number;
  hx: number;
  hz: number;
  speed: number;
}

const NORTH = { x: 0, z: 1 };
/** Trasa vozu, dokud hlouček ve scéně není (vůz skrytý). */
const NO_ROUTE = cartRoute(
  [
    { x: 0, z: 0 },
    { x: 0, z: 1 },
  ],
  { closed: false, turnRadius: 1 },
);
const HIDDEN = { leg: 'out', s: 0, speed: 0, visible: false } as const;

/** Jak daleko za středem hloučku (m) stojí jeho poslední muž – rozestavení čelem na sever. */
function behindOf(j: SceneJourney): number {
  const poses = journeyFormation(j, NORTH);
  if (poses.length === 0) return 0;
  const mean = poses.reduce((sum, p) => sum + p.z, 0) / poses.length;
  return Math.max(0, mean - Math.min(...poses.map((p) => p.z)));
}

/** Střed mužů hloučku `key`, jak je scéna nakreslila; hlouček na mapě není – null. */
function centerOf(riders: readonly RiderPose[], key: string): GroupCenter | null {
  let n = 0;
  const c = { x: 0, z: 0, hx: 0, hz: 0, speed: 0 };
  for (const p of riders) {
    if (p.journeyId !== key) continue;
    n++;
    c.x += p.x;
    c.z += p.z;
    c.hx += p.hx;
    c.hz += p.hz;
    c.speed += p.speed;
  }
  if (n === 0) return null;
  const h = Math.hypot(c.hx, c.hz);
  return {
    x: c.x / n,
    z: c.z / n,
    hx: h > 1e-6 ? c.hx / h : 0,
    hz: h > 1e-6 ? c.hz / h : 1,
    speed: Math.min(CART_MAX_STEP_M_S, c.speed / n),
  };
}

const dist = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z);

/** Zahodí nejstarší body stopy, dokud zbytek měří aspoň `needM` (m). */
function trim(points: Point[], needM: number): void {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += dist(points[i - 1]!, points[i]!);
  while (points.length > 2 && total - dist(points[0]!, points[1]!) >= needM) {
    total -= dist(points[0]!, points[1]!);
    points.shift();
  }
}

/**
 * Stopy hloučků výprav pro jejich vozy (`plans`): drží se mezi stavy ze serveru, vůz hloučku, který
 * ze scény zmizel, stopu zahodí.
 */
export class JourneyCartTrails {
  private trails = new Map<string, Trail>();

  /**
   * Plány vozů hloučků `journeys` pro CartRenderer – vůz za svým hloučkem, další vozy hloučku za
   * sebou; `riders` – muži výprav, jak je scéna právě nakreslila (army-renderer `journeyRiders`).
   * Vozy nemají id (klik na ně výběr nedělá – hlouček vybere klik na jeho lidi).
   */
  plans(journeys: readonly SceneJourney[], riders: () => readonly RiderPose[]): CartCaravan[] {
    const plans: CartCaravan[] = [];
    const live = new Set<string>();
    for (const j of journeys) {
      const carts = j.carts ?? [];
      if (carts.length === 0) continue;
      let gap = behindOf(j) + CART_BEHIND_M;
      for (const cart of carts) {
        const key = `${j.journeyId}:${cart.cartId}`;
        live.add(key);
        gap += TEAM_AHEAD_M;
        // vůz bez vozky (hlouček bez mužů – groups.md, doplnění 10. 12. 2026) stojí na místě hloučku
        const stand = j.men.length === 0 ? { x: j.pos.x, z: j.pos.z } : null;
        plans.push(this.plan(key, j.journeyId, cart, gap, riders, stand));
        gap += cartLength(cart.kind) + CART_SPACING_M;
      }
    }
    for (const key of [...this.trails.keys()]) if (!live.has(key)) this.trails.delete(key);
    return plans;
  }

  /** Plán vozu `cart` hloučku `group` s jhem `gap` metrů za středem hloučku po jeho stopě. */
  private plan(
    key: string,
    group: string,
    cart: SceneJourneyCart,
    gap: number,
    riders: () => readonly RiderPose[],
    stand: Point | null,
  ): CartCaravan {
    const route = this.trails.get(key)?.route ?? NO_ROUTE;
    const plan: CartCaravan = {
      kind: cart.kind,
      cargo: cart.foodKg > 0 ? 'goods' : 'empty',
      routes: { out: route, back: route },
      at: () => {
        const c = stand ? { ...stand, hx: 0, hz: 1, speed: 0 } : centerOf(riders(), group);
        if (!c) return HIDDEN;
        const trail = this.follow(key, cart.kind, c, gap);
        plan.routes.out = trail.route;
        plan.routes.back = trail.route;
        // jho `gap` za středem po stopě – střed je kus za posledním bodem stopy
        const last = trail.points[trail.points.length - 1]!;
        const s = trail.route.length + dist(c, last) - gap;
        return {
          leg: 'out',
          s: Math.min(trail.route.length, Math.max(0, s)),
          speed: c.speed,
          visible: true,
        };
      },
    };
    // stopa hned z mužů, jak jsou nakreslení (obal vozů – CartRenderer.setCarts)
    plan.at(0);
    return plan;
  }

  /** Stopa vozu `key` po posunu středu hloučku do `c` (skok – nová stopa za hloučkem). */
  private follow(key: string, kind: SceneJourneyCart['kind'], c: GroupCenter, gap: number): Trail {
    const turn = { closed: false, turnRadius: CART_TURN_M[kind] };
    const need = gap + cartLength(kind) + TRAIL_TAIL_M;
    const trail = this.trails.get(key);
    const last = trail?.points[trail.points.length - 1];
    if (!trail || !last || dist(c, last) > TRAIL_JUMP_M) {
      const points = [
        { x: c.x - c.hx * need, z: c.z - c.hz * need },
        { x: c.x, z: c.z },
      ];
      const fresh = { points, route: cartRoute(points, turn) };
      this.trails.set(key, fresh);
      return fresh;
    }
    if (dist(c, last) < TRAIL_STEP_M) return trail;
    trail.points.push({ x: c.x, z: c.z });
    if (trail.points.length > TRAIL_MAX_POINTS) trim(trail.points, need);
    trail.route = cartRoute(trail.points, turn);
    return trail;
  }
}
