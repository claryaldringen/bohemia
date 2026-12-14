import { villageClearings } from '../village/core/cleared-forest';
import { cartsAway, villageCarts } from '../village/crafts/carts';
import { freeGrainKg, takeGrain } from '../village/fortification/state/refugees';
import { oxenHome } from '../village/livestock/oxen';
import type { GridCell } from '../village/people/world-grid';
import { CARTS, DRAFT_OXEN } from '../village/rules';
import type { CartKind, VillageState } from '../village/types';
import { cellKey, gridOf, type OwnGates, type TickContext } from './tick-context';
import { forestInterior, withoutClearings } from './dense-forest';
import type { AdoptedCart } from './war-types';
import type { JourneyCart, JourneyCartLoad, JourneyGroup, JourneyState } from './journey-types';
import { MARCH_BRIDGE, MARCH_ROAD, type MarchGrid } from './march-grid';
import type { GridFn } from './movement';
import { mapHostId } from './map-host';

// Vozy s jídlem ve skupině (groups.md – body 4, 10 a 26; plán 2026-12-06-groups – Úloha B2): Martin
// 6. 12. 2026: „Skupina sebou také může mít vozy s jídlem čímže se doba strávená na cestě dá
// prodloužit.“ Vůz vsi se spřežením vyjede s lidmi ze vsi, naložený obilím ze zásob (nejvýš
// `CARTS.loadKg`, ves dá, co má); jede s jedním hloučkem a lidé hloučku z něj jedí, když jim vlastní
// jídlo nestačí (`eatOnRoad`). Skupina s vozem jde tempem spřežení (`paceOf` – voli jako stádo,
// `WAR.pace.herd`), mimo cestu přes louku pomaleji (cesta je v mřížce pochodu rychlejší); lesem ne –
// ani řidším okrajem, kudy pěší projdou (`cartGridOf`, bod 26); voda bez brodu a sráz jako pro pěší.
// Vůz se vrátí s hloučkem (`away-ends` s `cartIds`), na konci výpravy všechny.

/**
 * Vozy vsi `ids` vyjedou s výpravou `journeyId` ve dni `day` (mutuje – zámek vsi drží volající;
 * po jídle lidí `takeTravelFood`): vůz vsi, který není pryč (`cartsAway`), se spřežením doma
 * (`oxenHome` – vycvičení voli bez volů vozů pryč, `DRAFT_OXEN`); ostatní vypadnou. Každý naloží
 * obilí do `CARTS.loadKg` z volného obilí vsi (`freeGrainKg` – bez osiva a zapečetěných jam; ves dá,
 * co má) a dostane `journeyId`. Vrací naložené vozy v pořadí `ids`.
 */
export function takeTravelCarts(
  state: VillageState,
  ids: readonly number[],
  journeyId: string,
  day: number,
): JourneyCartLoad[] {
  const out: JourneyCartLoad[] = [];
  for (const id of ids) {
    const cart = villageCarts(state).find((c) => c.id === id);
    if (!cart || cartsAway(state).has(id)) continue;
    if (oxenHome(state, day) < DRAFT_OXEN[cart.kind]) continue;
    const foodKg = Math.min(CARTS.loadKg[cart.kind], freeGrainKg(state));
    takeGrain(state, foodKg);
    cart.journeyId = journeyId;
    out.push({ cartId: cart.id, kind: cart.kind, foodKg, builtDay: cart.builtDay });
  }
  return out;
}

/** Vozy výpravy (starší bod bez vozů – prázdné). */
export function journeyCarts(s: Pick<JourneyState, 'carts'>): JourneyCart[] {
  return s.carts ?? [];
}

/**
 * Nové vozy `loads` jedou s hloučkem `group` (mutuje); vůz, který ve výpravě už je (druhé doručení
 * záměru), se přeskočí.
 */
export function joinCarts(s: JourneyState, loads: readonly JourneyCartLoad[], group: number): void {
  if (loads.length === 0) return;
  const carts = journeyCarts(s);
  const known = new Set(carts.map((c) => c.cartId));
  const fresh = loads
    .filter((l) => !known.has(l.cartId))
    .map((l) => ({
      cartId: l.cartId,
      kind: l.kind,
      group,
      foodKg: l.foodKg,
      ...(l.builtDay === undefined ? {} : { builtDay: l.builtDay }),
    }));
  if (fresh.length > 0) s.carts = [...carts, ...fresh];
}

/**
 * Cizí vozy `carts` (`adopt` – groups.md, Doplnění 10. 12. 2026) jedou s hloučkem `group` jako
 * kořist: číslo ve výpravě je záporné (`won`), vůz žádné vsi výpravy nepatří.
 */
export function receiveCarts(
  s: JourneyState,
  carts: readonly AdoptedCart[],
  group: JourneyGroup,
): void {
  if (carts.length === 0) return;
  const won = carts.map((c): JourneyCart => ({
    cartId: -s.nextId++,
    kind: c.kind,
    group: group.id,
    foodKg: c.foodKg,
    ...(c.lootKg === undefined ? {} : { lootKg: c.lootKg }),
    ...(c.builtDay === undefined ? {} : { builtDay: c.builtDay }),
    won: true,
  }));
  s.carts = [...journeyCarts(s), ...won];
}

/**
 * Vozy hloučku `g` bez vozky odvede cizí výprava (`giveHerd`; mutuje): vozy z výpravy zmizí, vrací
 * je i s nákladem a id vlastních vozů vsi (`cartIds` – ves je ztratí událostí `cart-lost`). Vůz
 * odvedený dřív cizí výpravě (`won`) nepatří žádné vsi.
 */
export function takeCarts(
  s: JourneyState,
  group: number,
): { taken: JourneyCart[]; cartIds: number[] } {
  const taken = journeyCarts(s).filter((c) => c.group === group);
  if (taken.length === 0) return { taken, cartIds: [] };
  const rest = journeyCarts(s).filter((c) => c.group !== group);
  if (rest.length > 0) s.carts = rest;
  else delete s.carts;
  return { taken, cartIds: taken.filter((c) => c.won !== true).map((c) => c.cartId) };
}

/** Vozy hloučku `from` přejdou k hloučku `to` (spojení hloučků, odchod celého hloučku – mutuje). */
export function moveCarts(s: JourneyState, from: number, to: number): void {
  for (const c of journeyCarts(s)) if (c.group === from) c.group = to;
  // stádo kořisti jde za hloučkem jako vůz (Úloha B4), kusy dobytka taky (Úloha 13 plánu
  // 2026-12-08-captives-forest-herds)
  if (s.herd?.group === from) s.herd.group = to;
  for (const a of s.animals ?? []) if (a.group === from) a.group = to;
}

/**
 * Vozy hloučků, které ze stavu zmizely (nikdo v nich nežije – `afterLosses`), výprava dál nevede
 * (mutuje): jídlo na nich propadne jako jídlo padlých a ves je dostane zpět s koncem výpravy
 * (`away-ends` bez `personIds`) – kořist vozů přijde s rabováním (Úloha B4; návrh Clauda).
 */
export function dropLostCarts(s: JourneyState): void {
  if (!s.carts) return;
  const groups = new Set(s.groups.map((g) => g.id));
  const kept = s.carts.filter((c) => groups.has(c.group));
  if (kept.length === s.carts.length) return;
  if (kept.length > 0) s.carts = kept;
  else delete s.carts;
}

/**
 * Vozy hloučku `group`, který došel domů (`finishGroup` – mutuje): zmizí z výpravy; vrací jejich
 * id (do `away-ends`) a obilí, které vezou zpět do zásob.
 */
export function cartsHome(
  s: JourneyState,
  group: number,
): { cartIds: number[]; foodKg: number; won: CartKind[]; wonBuiltDays: number[] } {
  const mine = journeyCarts(s).filter((c) => c.group === group);
  if (mine.length === 0) return { cartIds: [], foodKg: 0, won: [], wonBuiltDays: [] };
  const rest = journeyCarts(s).filter((c) => c.group !== group);
  if (rest.length > 0) s.carts = rest;
  else delete s.carts;
  return {
    cartIds: mine.filter((c) => c.won !== true).map((c) => c.cartId),
    foodKg: mine.reduce((sum, c) => sum + c.foodKg, 0),
    // odvedené cizí vozy: ves je dostane jako kořist (`cart-won`)
    won: mine.filter((c) => c.won === true).map((c) => c.kind),
    // stáří odvedeného vozu (chybí-li u starého stavu: dnes, jako nový)
    wonBuiltDays: mine.filter((c) => c.won === true).map((c) => c.builtDay ?? s.day + 1),
  };
}

/** Volů, kteří táhnou vozy hloučků `groups` (tempo skupiny – `paceOf`). */
export function cartOxen(s: Pick<JourneyState, 'carts'>, groups: ReadonlySet<number>): number {
  let n = 0;
  for (const c of journeyCarts(s)) {
    if (groups.has(c.group) && c.unyoked !== true) n += DRAFT_OXEN[c.kind];
  }
  return n;
}

/**
 * Sní z vozů `carts` (v pořadí) nejvýš `kg` obilí (mutuje `foodKg`); vrací, kolik snědl.
 */
export function eatFromCarts(carts: readonly JourneyCart[], kg: number): number {
  let eaten = 0;
  for (const c of carts) {
    if (eaten >= kg) break;
    const take = Math.min(c.foodKg, kg - eaten);
    c.foodKg -= take;
    eaten += take;
  }
  return eaten;
}

/**
 * Mřížka pochodu pro pohyb hloučku `group`: s vozem `cartGridOf`, jinak `gridOf`. Lidé rodu výpravy
 * projdou zavřenou branou vsí svého rodu (`journeyOwnGates`; fortifications.md – Kdo zavírá bránu,
 * plán 2026-12-12-gate-control – Rozhodnutí plánu 5) – i obránci mostu (`defends`), oba směry.
 */
export function gridForGroup(
  s: Pick<JourneyState, 'carts' | 'houseId' | 'home'>,
  group: number,
): GridFn {
  const own = journeyOwnGates(s);
  return journeyCarts(s).some((c) => c.group === group)
    ? (cell, day, ctx) => cartGridOf(cell, day, ctx, own)
    : (cell, day, ctx) => gridOf(cell, day, ctx, own);
}

/** Lidé výpravy – rod výpravy a domovská ves (`OwnGates`). */
export function journeyOwnGates(s: Pick<JourneyState, 'houseId' | 'home'>): OwnGates {
  return { houseId: s.houseId, villageIds: [s.home.villageId] };
}

/**
 * Mřížka pochodu vozu (groups.md – bod 26; Martin 6. 12. 2026 k otázce plánu 5: „Souhlas“): mřížka
 * mapy (`gridOf`), v níž je neprůchodný i řidší les – celý les krajiny (`forestInterior` s mezí 0)
 * bez pasek vsi (`villageClearings` – vymýcená políčka a plochy staveb), kromě průseků cest
 * a mostů (`MARCH_ROAD`, `MARCH_BRIDGE`). Voda bez brodu, sráz, skály a stavby už neprůchodné jsou.
 * Paměť jako `gridOf` (políčko a den v `ctx.grids`). Paseky nejsou det-math – jen server.
 */
export function cartGridOf(
  cell: GridCell,
  day: number,
  ctx: TickContext,
  own?: OwnGates,
): MarchGrid {
  // brány vlastní vsi otevřené (`gridOf` s `own`) – jiná mřížka, jiný klíč
  const grid = gridOf(cell, day, ctx, own);
  const open = own !== undefined && grid !== gridOf(cell, day, ctx);
  const key = `cart:${cellKey(cell)}@${day}${open ? ':open' : ''}`;
  const cached = ctx.grids.get(key);
  if (cached) return cached;
  // mapu i ves načetl už `gridOf` (jinak `MissingData`)
  const map = ctx.world.landscapeOf(cell)!;
  const villageId = mapHostId(map);
  const village = villageId === undefined ? null : ctx.world.villageAt(villageId, day);
  const all = forestInterior(map.landscape, grid, 0);
  const forest =
    map.obstacles && village
      ? withoutClearings(all, grid, villageClearings(map.landscape, map.obstacles, village, day), 0)
      : all;
  const pace = grid.pace.slice();
  for (let c = 0; c < pace.length; c++) {
    if (forest[c] === 1 && (grid.flags[c]! & (MARCH_ROAD | MARCH_BRIDGE)) === 0) pace[c] = 0;
  }
  const result: MarchGrid = { ...grid, pace };
  ctx.grids.set(key, result);
  return result;
}
