import {
  CARAVANS,
  CARTS,
  OXEN,
  TRAVEL,
  landscapeTrailLines,
  travelMapPath,
  type CartKind,
  type GridCell,
  type Landscape,
  type TravellerOnCell,
} from '@bohemia/game';
import { ARMY_LOOKS, STAND_M_S, WALK_M_S, type ArmyAnimal, type ArmyFigure } from './army';
import { CARAVAN_ANIMAL_SIDE_M, CARAVAN_GAP_M, CART_HELPER_SIDE_M } from './caravan';
import { CART_TURN_M, cartLength, cartRoute, type CartCaravan } from './cart-layout';

// Kdo jde mapou vsi ve scéně (docs/code/scene-village.md – Karavany kupců ve scéně, Cesty mezi
// vsemi ve scéně; travel.md – Pravidla 4, Martin 5. 12. 2026: „2, stejné tempo a vidět je ve
// scéně“) – z odpovědi `travellersOnCell` (lib/travellers-view.ts).
//
// Karavana kupců (Martin 5. 12. 2026: „čekal bych, že v průsmyku uvidím chodit karavany“): dálková
// karavana světa karavan jede po ose zemské stezky mapy (`travelMapPath` – stejná funkce jako
// server) od strany předchozí mapy ke straně další. Karavana jede s vozy (markets.md – Dálkové
// karavany, Martin 4. 12. 2026: „Vozy“): zvířata karavany (`CARAVANS.animals`) jsou spřežení volů,
// jeden vůz na spřežení (`OXEN.teamSize`, wagons.md), čtyřkoláky (obchod po stezce); u každého vozu
// vozka a vedle pomocník (`CARTS.tradeCrew` – lidé karavany `CARAVANS.people`). Den ve vsi
// (markets.md – Dálkové karavany, Den ve vsi; `stayMs`) stojí čelem na stezce u vsi
// (`merchantStopS`).
//
// Cesty mezi vsemi (výprava na trh, zásilka, lidé na robotě, ve službě a na ochraně, stěhování –
// nohy registru cest): od kraje mapy po stezce k brance vsi na mapě (`prev` / `next` null) a od
// ní ke kraji, přes mapu jako karavana. Zástup z posádky nohy (`TravelParty`): vozy v čele
// (dvoukoláky – druh vozu noha nenese, návrh Clauda), vozka na voze a vedle pomocník, za vozy
// dobytek po dvou, za ním lidé pěšky. Nohy, které kreslí vlastní scéna ze stavu vsi (výprava na trh
// podle `expeditionId`, zásilka), se vynechají. Vedené koně (`party.horses`) se nekreslí – neumí to
// ani karavana vlastní výpravy.
//
// Čelo je na podílu (teď − vjezd) / (výjezd − vjezd) délky osy, zástup za ním po rozestupech
// karavany výpravy (caravan.ts). Kdo je ještě nebo už za krajem mapy (či v brance), se nekreslí;
// u zatopeného brodu stojí celý zástup na kraji mapy. Bez Babylonu; vozy kreslí CartRenderer, lidi
// a dobytek army-renderer.ts.

/** Bod na mapě scény (m, střed mapy 0,0). */
type Pos = { x: number; z: number };

/** Rozestupy zástupu – jako karavana výpravy (caravan.ts). */
const GAP = CARAVAN_GAP_M;

/** Zástup cesty: vozy v čele, pomocníci vedle vozů, dobytek po dvou za nimi a lidé pěšky. */
export interface TravellerColumn {
  cartKind: CartKind;
  carts: number;
  /** Pomocníci vlevo vedle vozů (vozku kreslí vůz). */
  helpers: number;
  cattle: number;
  /** Lidé pěšky za dobytkem. */
  walkers: number;
}

/** Kdo jde mapou pro scénu – ze serveru, osa cesty na mapě scény a zástup. */
export interface SceneTraveller extends Pick<
  TravellerOnCell,
  'key' | 'kind' | 'enterMs' | 'exitMs' | 'waiting' | 'stayMs' | 'heldMs'
> {
  /** Osa cesty po mapě (m, střed mapy 0,0). */
  path: readonly Pos[];
  /** Kde na ose (m od začátku) čelo stojí den ve vsi (`stayMs`). */
  stopS: number;
  column: TravellerColumn;
}

/** Cesty, které kreslí vlastní scéna vsi ze stavu (karavana výpravy – caravan.ts). */
export interface OwnTravels {
  /** Ves scény; null – žádná (cizí mapa). */
  villageId: string | null;
  /** Id výprav vsi, které scéna kreslí (`SceneExpedition.id`). */
  expeditions: ReadonlySet<number | string>;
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
/** Zástup karavany kupců. */
const MERCHANT_COLUMN: TravellerColumn = {
  cartKind: MERCHANT_CART_KIND,
  carts: MERCHANT_CARTS,
  helpers: MERCHANT_HELPERS,
  cattle: 0,
  walkers: 0,
};
/** Karavana kupců v boji přepadení – vozy se spřežením stojí, pomocníci bojují. */
const HELD_COLUMN: TravellerColumn = { ...MERCHANT_COLUMN, helpers: 0 };
/** Druh vozu cesty mezi vsemi – noha druh nenese (návrh Clauda: dvoukolák jede všude). */
export const TRAVEL_CART_KIND = 'two-wheel';
/**
 * Nad tuto rychlost (m/s) se krok nohou a kola nezrychlují: cesty jdou tempem výprav (markets.md
 * – Dálkové karavany, Tempo výprav) – nejrychleji pochodem po vozové cestě (`TRAVEL` –
 * `marchMetersPerSecond` × `roadPace.wagon`, ≈ 6 m/s); rychlejší bývá jen osa scény delší než stezka světa.
 */
const MAX_STEP_M_S = TRAVEL.marchMetersPerSecond * TRAVEL.roadPace.wagon;

/**
 * Zástup nohy z posádky: vozy, vozka na každém (z lidí), pomocník vedle vozu (nejvýš
 * `CARTS.tradeCrew − 1` na vůz), zbytek lidí pěšky; dobytek po dvou. Karavana kupců jako dřív.
 */
function columnOf(t: TravellerOnCell): TravellerColumn | null {
  // karavana v boji přepadení (Úloha B14): kupci jsou v boji (kreslí je boj), u vozů nejdou
  if (t.kind === 'caravan' && !t.party)
    return t.heldMs !== undefined ? HELD_COLUMN : MERCHANT_COLUMN;
  // uprchlí kupci (news.md – Přepadení karavany, bod 1) jdou pěšky z posádky; v boji je kreslí boj
  if (t.kind === 'caravan' && t.heldMs !== undefined) return null;
  const party = t.party;
  if (!party) return null;
  const people = Math.max(0, party.people);
  const carts = Math.max(0, party.carts);
  const drivers = Math.min(carts, people);
  const helpers = Math.min(people - drivers, carts * (CARTS.tradeCrew - 1));
  const column: TravellerColumn = {
    cartKind: TRAVEL_CART_KIND,
    carts,
    helpers,
    cattle: Math.max(0, party.cattle),
    walkers: people - drivers - helpers,
  };
  return column.carts + column.helpers + column.cattle + column.walkers > 0 ? column : null;
}

/** Kreslí nohu vlastní scéna vsi ze stavu (výprava na trh podle id, zásilka)? */
function drawnByOwn(t: TravellerOnCell, own: OwnTravels): boolean {
  if (own.villageId === null || t.homeVillageId !== own.villageId) return false;
  // zásilka vsi je výprava `shipment` v `trade.expeditions` – kreslí ji karavana vsi
  if (t.kind === 'shipment') return true;
  return t.expeditionId !== undefined && own.expeditions.has(t.expeditionId);
}

/**
 * Kdo jde mapou `cell` krajiny scény: osa cesty (`travelMapPath` – mezi sousedními mapami, od
 * branky vsi `gate` a k ní; bez branky střed mapy), místo zastávky karavany a zástup. Vynechá
 * nohy, které kreslí vlastní scéna (`own`), a nohy bez posádky.
 */
export function sceneTravellers(
  list: readonly TravellerOnCell[],
  landscape: Landscape | null,
  cell: GridCell,
  gate: Pos | null,
  own: OwnTravels,
): SceneTraveller[] {
  const home = gate ?? { x: 0, z: 0 };
  const out: SceneTraveller[] = [];
  for (const t of list) {
    if (drawnByOwn(t, own)) continue;
    const column = columnOf(t);
    if (!column) continue;
    // kupci s dnem ve vsi zajedou k brance dvorce (markets.md – Dálkové karavany, Den ve vsi)
    const visit =
      t.kind === 'caravan' && t.stayMs !== undefined && gate !== null && t.prev && t.next
        ? merchantVisitPath(landscape, cell, t.prev, t.next, gate)
        : null;
    const path = visit?.path ?? travelMapPath(landscape, cell, t.prev ?? home, t.next ?? home);
    out.push({
      key: t.key,
      kind: t.kind,
      enterMs: t.enterMs,
      exitMs: t.exitMs,
      waiting: t.waiting,
      ...(t.stayMs !== undefined ? { stayMs: t.stayMs } : {}),
      ...(t.heldMs !== undefined ? { heldMs: t.heldMs } : {}),
      path,
      stopS:
        visit?.stopS ??
        (t.kind === 'caravan' ? merchantStopS(landscape, path) : lengths(path).total / 2),
      column,
    });
  }
  return out;
}

/**
 * Osa karavany kupců s dnem ve vsi, jejíž ves má dvorec (markets.md – Dálkové karavany, Den ve vsi;
 * Martin 6. 12. 2026 – „Asi ano“): od strany předchozí mapy po stezce a odbočkou k brance dvorce
 * `gate` (`travelMapPath` – jako noha cesty mezi vsemi, která ve vsi končí), u branky stojí čelem
 * (`stopS` – délka cesty k ní) a pak od branky zpět na stezku a dál ke straně další mapy (jako noha,
 * která ze vsi vychází). Čas na mapě se nemění – delší osa se rozloží do téhož okna.
 */
export function merchantVisitPath(
  landscape: Landscape | null,
  cell: GridCell,
  prev: GridCell,
  next: GridCell,
  gate: Pos,
): { path: Pos[]; stopS: number } {
  const there = travelMapPath(landscape, cell, prev, gate);
  const away = travelMapPath(landscape, cell, gate, next);
  return { path: [...there, ...away.slice(1)], stopS: lengths(there).total };
}

/**
 * Kde na ose `path` karavana stojí den ve vsi bez dvorce (návrh Clauda): na stezce kostry u vsi – vrchol osy
 * nejblíž bodu obejití vsi, kde se úseky stezky kostry potkávají (konec úseku
 * `landscapeTrailLines`); prémiová stezka od kraje ke kraji a mapa bez krajiny v půli délky osy.
 */
export function merchantStopS(landscape: Landscape | null, path: readonly Pos[]): number {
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

/** Délka zástupu (m) – od čela (jha prvního vozu) po posledního člena. */
export function travellerColumnLength(c: TravellerColumn): number {
  const { cartsEnd, cattleFrom, walkersFrom } = columnSpots(c);
  let end = c.carts > 0 ? cartsEnd : 0;
  if (c.cattle > 0) end = Math.max(end, cattleFrom + (Math.ceil(c.cattle / 2) - 1) * GAP.animal);
  if (c.walkers > 0) end = Math.max(end, walkersFrom + (c.walkers - 1) * GAP.person);
  return end;
}

/** Délka karavany kupců (m) – od jha prvního vozu po zadek posledního. */
export function merchantColumnLength(): number {
  return travellerColumnLength(MERCHANT_COLUMN);
}

/** Kde v zástupu začíná dobytek a lidé pěšky (m za čelem) a kde končí poslední vůz. */
function columnSpots(c: TravellerColumn): {
  cartsEnd: number;
  cattleFrom: number;
  walkersFrom: number;
} {
  const cartsEnd = c.carts > 0 ? (c.carts - 1) * GAP.cart + cartLength(c.cartKind) : 0;
  const cattleFrom = c.carts * GAP.cart;
  const walkersFrom = cattleFrom + Math.ceil(c.cattle / 2) * GAP.animal;
  return { cartsEnd, cattleFrom, walkersFrom };
}

/** Délky úseků osy a celková délka. */
function lengths(path: readonly Pos[]): { segs: number[]; total: number } {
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
  path: readonly Pos[],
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
 * Čelo zástupu v okamžiku `nowMs`: vzdálenost po ose (m; může být za koncem – řada dojde ven)
 * a rychlost (m/s). U brodu stojí s celou řadou (`columnLength`) uvnitř mapy. Den ve vsi
 * (`stayMs`) stojí čelem v `stopS` – jede jen zbytek doby na mapě. V boji přepadení (`heldMs`)
 * stojí, kde byla v okamžiku pohledu.
 */
export function travellerHead(
  c: Pick<SceneTraveller, 'enterMs' | 'exitMs' | 'waiting' | 'stayMs' | 'heldMs'>,
  total: number,
  nowMs: number,
  stopS = total / 2,
  columnLength = merchantColumnLength(),
): { s: number; speed: number } {
  // karavana v boji přepadení (Úloha B14) stojí, kde byla v okamžiku pohledu `heldMs`
  if (c.heldMs !== undefined) {
    const { heldMs, ...moving } = c;
    return { s: travellerHead(moving, total, heldMs, stopS, columnLength).s, speed: 0 };
  }
  const stay = Math.max(0, c.stayMs ?? 0);
  const span = Math.max(1, c.exitMs - c.enterMs - stay);
  const speed = (total / span) * 1000;
  let elapsed = nowMs - c.enterMs;
  if (nowMs < c.enterMs) {
    // čeká u brodu na kraji mapy; jinak ještě nevjela
    if (c.waiting) return { s: Math.min(total, columnLength), speed: 0 };
  } else if (stay > 0) {
    const arrive = (span * Math.min(total, Math.max(0, stopS))) / Math.max(1e-9, total);
    if (elapsed >= arrive && elapsed < arrive + stay) return { s: stopS, speed: 0 };
    if (elapsed >= arrive + stay) elapsed -= stay;
  }
  return { s: (total * elapsed) / span, speed };
}

/** Jak daleko od průmětu (px) ještě klik trefí karavanu – jako muže výjezdu (`JOURNEY_PICK_PX`). */
export const TRAVELLER_PICK_PX = 16;
/** Výška postavy a vozu pro výběr klikem (m) – úsečka od země k hlavě, resp. k plachtě. */
const TRAVELLER_PICK_HEIGHT_M = { person: 1.7, animal: 1.4, cart: 2.2 } as const;

/** Vzdálenost bodu od úsečky na obrazovce (px). */
function screenDistance(
  x: number,
  y: number,
  a: { x: number; y: number },
  b: { x: number; y: number },
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const f = len2 > 0 ? Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / len2)) : 0;
  return Math.hypot(x - (a.x + dx * f), y - (a.y + dy * f));
}

/**
 * Karavana pod kurzorem (CSS px) v okamžiku `nowMs` – vůz (s vozkou a spřežením), pomocník, člověk
 * nebo zvíře cesty vybere celou karavanu (markets.md – Dálkové karavany, Panel karavany). Bližší
 * průmět vyhraje; nic do `maxPx` – null. Polohy jako kreslení (`travellerFigures`, vozy po ose).
 */
export function pickTraveller(
  list: readonly SceneTraveller[],
  nowMs: number,
  x: number,
  y: number,
  project: (wx: number, wy: number, wz: number) => { x: number; y: number } | null,
  groundHeight: (x: number, z: number) => number,
  maxPx = TRAVELLER_PICK_PX,
): { key: string; distance: number } | null {
  let best: { key: string; distance: number } | null = null;
  const test = (key: string, wx: number, wz: number, height: number): void => {
    const gy = groundHeight(wx, wz);
    const foot = project(wx, gy, wz);
    const head = project(wx, gy + height, wz);
    if (!foot || !head) return;
    const d = screenDistance(x, y, foot, head);
    if (d <= maxPx && (!best || d < best.distance)) best = { key, distance: d };
  };
  for (const t of list) {
    if (t.path.length < 2) continue;
    const out = travellerFigures([t], nowMs);
    for (const f of out.figures) test(t.key, f.x, f.z, TRAVELLER_PICK_HEIGHT_M.person);
    for (const a of out.animals) test(t.key, a.x, a.z, TRAVELLER_PICK_HEIGHT_M.animal);
    // vozy: vůz `k` jhem `k × GAP.cart` za čelem – střed korby, jhu a spřežení po ose
    const { segs, total } = lengths(t.path);
    const head = headOf(t, total, nowMs);
    const body = cartLength(t.column.cartKind);
    for (let k = 0; k < t.column.carts; k++) {
      for (const back of [0, body / 2, body]) {
        const s = head.s - k * GAP.cart - back;
        if (s < 0 || s > total) continue;
        const p = pointAlong(t.path, segs, s);
        test(t.key, p.x, p.z, TRAVELLER_PICK_HEIGHT_M.cart);
      }
    }
  }
  return best;
}

/** Čelo zástupu `t` v okamžiku `nowMs` (`travellerHead` s jeho zastávkou a délkou zástupu). */
function headOf(t: SceneTraveller, total: number, nowMs: number): { s: number; speed: number } {
  return travellerHead(t, total, nowMs, t.stopS, travellerColumnLength(t.column));
}

/**
 * Vozy cest pro CartRenderer – vůz `k` jede jhem `k × CARAVAN_GAP_M.cart` za čelem po ose; za
 * krajem mapy skrytý. Rychlost pro kola a nohy volů nejvýš `MAX_STEP_M_S`.
 */
export function travellerCartPlans(list: readonly SceneTraveller[]): CartCaravan[] {
  const plans: CartCaravan[] = [];
  for (const t of list) {
    if (t.path.length < 2 || t.column.carts === 0) continue;
    const { total } = lengths(t.path);
    const kind = t.column.cartKind;
    const turnRadius = CART_TURN_M[kind];
    const out = cartRoute(t.path, { closed: false, turnRadius });
    const back = cartRoute([...t.path].reverse(), { closed: false, turnRadius });
    const scale = total > 0 ? out.length / total : 1;
    for (let k = 0; k < t.column.carts; k++) {
      plans.push({
        kind,
        cargo: 'goods',
        routes: { out, back },
        at: (nowMs) => {
          const head = headOf(t, total, nowMs);
          const s = (head.s - k * GAP.cart) * scale;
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
 * Lidé a dobytek cest v okamžiku `nowMs` (army-renderer.ts): pomocníci vlevo vedle korby svého
 * vozu, dobytek po dvou za vozy, lidé pěšky za ním. `moving` – některý jde.
 */
export function travellerFigures(
  list: readonly SceneTraveller[],
  nowMs: number,
): { figures: ArmyFigure[]; animals: ArmyAnimal[]; moving: boolean } {
  const figures: ArmyFigure[] = [];
  const animals: ArmyAnimal[] = [];
  let moving = false;
  for (const t of list) {
    if (t.path.length < 2) continue;
    const { segs, total } = lengths(t.path);
    const c = t.column;
    const head = headOf(t, total, nowMs);
    const walking = head.speed > STAND_M_S;
    const step = Math.min(MAX_STEP_M_S, head.speed);
    const on = (s: number): boolean => s >= 0 && s <= total;
    const person = (key: string, s: number, side: number): void => {
      const p = pointAlong(t.path, segs, s);
      if (walking) moving = true;
      figures.push({
        key,
        kind: 'man',
        // kladná strana vlevo od osy (jako pomocník u vozu výpravy – caravan.ts)
        x: p.x - p.hz * side,
        z: p.z + p.hx * side,
        hx: p.hx,
        hz: p.hz,
        clip: walking ? 'walk' : 'idle',
        pace: walking ? Math.min(2, Math.max(0.5, step / WALK_M_S)) : 1,
        lift: 0,
        lying: false,
        side: 'folk',
        look: ARMY_LOOKS.folk,
      });
    };
    const body = cartLength(c.cartKind) / 2;
    for (let i = 0; i < c.helpers; i++) {
      const k = i % c.carts;
      const s = head.s - k * GAP.cart - body - Math.floor(i / c.carts) * 1.5;
      if (on(s)) person(`mc:${t.key}:${i}`, s, CART_HELPER_SIDE_M);
    }
    const { cattleFrom, walkersFrom } = columnSpots(c);
    for (let i = 0; i < c.cattle; i++) {
      const s = head.s - cattleFrom - Math.floor(i / 2) * GAP.animal;
      if (!on(s)) continue;
      const side =
        c.cattle === 1 ? 0 : i % 2 === 0 ? CARAVAN_ANIMAL_SIDE_M : -CARAVAN_ANIMAL_SIDE_M;
      const p = pointAlong(t.path, segs, s);
      if (walking) moving = true;
      animals.push({
        key: `mc:${t.key}:c${i}`,
        species: 'cow',
        x: p.x - p.hz * side,
        z: p.z + p.hx * side,
        hx: p.hx,
        hz: p.hz,
        speed: walking ? step : 0,
      });
    }
    for (let i = 0; i < c.walkers; i++) {
      const s = head.s - walkersFrom - i * GAP.person;
      if (on(s)) person(`mc:${t.key}:w${i}`, s, 0);
    }
  }
  return { figures, animals, moving };
}
