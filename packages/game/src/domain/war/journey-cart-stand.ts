import { cloneData } from '../village/core/clone';
import { sameCell } from '../village/people/world-grid';
import { gridOf, type TickContext } from './campaign-tick';
import { forestDoorFor, forestRegionAt } from './forest-regions';
import { journeyCarts, moveCarts } from './journey-carts';
import { isCaptive } from './journey-homes';
import { plunderersIn } from './journey-plunder';
import type {
  EnterTarget,
  JourneyCart,
  JourneyGroup,
  JourneyMember,
  JourneyParty,
  JourneyState,
} from './journey-types';
import type { Pos } from './march-grid';
import { marchSpeed } from './march';
import { CARTS } from '../village/rules';
import { HERDS, WAR } from './rules-war';
import { TICKS_PER_SECOND } from './ticks';

// Vozy u hustého lesa (groups.md – doplnění 10. 12. 2026, body 44, 46 a 49; návrh Clauda): hlouček
// s vozem dojde k okraji lesa, kam vůz nesmí (`cartGridOf`) – lidé (i dobytek s pastevci) vejdou do
// lesa (jdou po svých ke dveřím lesa a vejdou jako vždy), vozy se spřežením zůstanou stát, kde
// zůstaly, v nové skupině bez lidí – vůz bez vozky. Lidé vozy vynášejí (`haulAtDoor`): každý
// nezraněný 25 kg na cestu od vozu ke dveřím lesa a zpět, dokud není vůz prázdný; spřežení se vypřáhne
// (`unyoked`) a jde do lesa s lidmi. Vůz bez vozky stojí a sám domů nejde;
// kdokoli vlastní, kdo k němu přijde (do `HERDS.herderM` od vozu, nebo od dveří lesa, kam jeho lidé
// vešli), ho vezme – jako stádo bez pasáka (`journey-animals.ts`). Cizí výprava si vůz zatím nevezme
// (vůz patří vsi výpravy), a to ani vypřažený – bez tažných zvířat ho nikdo cizí neodtáhne. Jen det-math.

const R2 = HERDS.herderM * HERDS.herderM;

function dist2(a: Pos, b: Pos): number {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return dx * dx + dz * dz;
}

/** Hlouček je vůz bez vozky: nese vozy a nikdo v něm nežije (ani zajatec). */
export function cartOnly(s: Pick<JourneyState, 'carts' | 'members'>, g: JourneyGroup): boolean {
  return (
    (s.carts ?? []).some((c) => c.group === g.id) &&
    !s.members.some((m) => m.group === g.id && m.status === 'active')
  );
}

/** Vozy hloučku `g` jsou vypřažené (bez spřežení je cizí neodtáhne – `giveHerd`). */
export function unyoked(s: Pick<JourneyState, 'carts'>, g: JourneyGroup): boolean {
  const mine = (s.carts ?? []).filter((c) => c.group === g.id);
  return mine.length > 0 && mine.every((c) => c.unyoked === true);
}

/**
 * Hlouček `g` došel ke dveřím lesa `t` s vozy, kam vozy nesmí: lidé jdou po svých k nejbližším
 * dveřím lesa a vejdou tam (`entering` se nastaví znovu), vozy zůstanou na místě v nové skupině
 * (vůz bez vozky) – lidé je pak u dveří vynášejí (`haulAtDoor`). Vrací `true`, když se hlouček rozdělil (vstup do
 * lesa se zkusí, až lidé dojdou ke dveřím), `false`, když nebylo co dělat (bez vozů, bez vlastních
 * lidí, les bez dosažitelných dveří).
 */
export function leaveCartsAtForest(
  s: JourneyState,
  g: JourneyGroup,
  t: Extract<EnterTarget, { kind: 'forest' }>,
  ctx: TickContext,
): boolean {
  const mine = journeyCarts(s).filter((c) => c.group === g.id);
  if (mine.length === 0) return false;
  if (!s.members.some((m) => m.group === g.id && m.status === 'active' && !isCaptive(m))) {
    return false;
  }
  const grid = gridOf(t.cell, s.day, ctx);
  const forestId = forestRegionAt(grid, t.pos);
  if (forestId === null) return false;
  const door = forestDoorFor(grid, forestId, g.pos, t.pos);
  if (door === null) return false;
  // spřežení se vypřáhne a jde do lesa s lidmi (nejde o kusy dobytka – ves o voly ví přes vůz)
  for (const c of mine) c.unyoked = true;
  // vozy v nové skupině bez lidí na místě hlučku
  const party: JourneyParty = { id: s.nextId++, phase: 'out', arrivedTick: s.tick };
  const stand: JourneyGroup = {
    ...cloneData(g),
    id: s.nextId++,
    party: party.id,
    goal: null,
    route: [],
    leg: null,
    arrived: true,
    cartDoor: { ...door },
    haul: { by: g.id, nextTick: null },
  };
  delete stand.entering;
  delete stand.patrolHeld;
  delete stand.strayTick;
  delete stand.inside;
  s.parties.push(party);
  s.groups.push(stand);
  moveCarts(s, g.id, stand.id);
  // moveCarts vzal i stádo hloučku – kusy jdou s lidmi do lesa
  for (const a of s.animals ?? []) if (a.group === stand.id) a.group = g.id;
  if (s.herd?.group === stand.id) s.herd.group = g.id;
  // lidé jdou ke dveřím a vejdou
  g.goal = { cell: { ...t.cell }, pos: { ...door } };
  g.route = [];
  g.leg = null;
  g.arrived = false;
  g.entering = { ...t };
  delete g.stuckDay;
  delete g.orderedPos;
  delete g.retrace;
  const own = s.parties.find((p) => p.id === g.party);
  if (own) own.arrivedTick = null;
  return true;
}

/** Zbývá na vozech `carts` náklad (jídlo nebo kořist)? */
function loaded(carts: readonly JourneyCart[]): boolean {
  return carts.some((c) => c.foodKg > 0 || (c.lootKg ?? 0) > 0);
}

/**
 * Jedna cesta: každý nezraněný člověk hloučku `group` donese z vozů `carts` nejvýš `WAR.carryKg.man`
 * (jídlo, pak kořist) do lesa – patří mu, jedí z něj (`eatOnRoad`). Mutuje vozy a členy.
 */
function carryTrip(s: JourneyState, group: number, carts: readonly JourneyCart[]): void {
  for (const m of plunderersIn(s, [group])) {
    let room: number = WAR.carryKg.man;
    for (const c of carts) {
      const food = Math.min(c.foodKg, room);
      if (food > 0) {
        c.foodKg -= food;
        m.foodKg = (m.foodKg ?? 0) + food;
        room -= food;
      }
      const loot = Math.min(c.lootKg ?? 0, room);
      if (loot > 0) {
        c.lootKg = (c.lootKg ?? 0) - loot;
        m.lootKg = (m.lootKg ?? 0) + loot;
        room -= loot;
      }
    }
  }
  for (const c of carts) if (c.lootKg !== undefined && c.lootKg <= 0) delete c.lootKg;
}

/** Trvání jedné cesty (tam i zpět) mezi dveřmi lesa a vozem hloučku `stand` v taktech (pěšky). */
function tripTicks(s: JourneyState, g: JourneyGroup, stand: JourneyGroup): number {
  const carriers = plunderersIn(s, [g.id]).length;
  const door = stand.cartDoor ?? g.pos;
  const walkM = Math.sqrt(dist2(stand.pos, door)) * 2;
  const mPerTick =
    marchSpeed({ onFoot: Math.max(1, carriers), riders: 0, woundedOnFoot: 0, herd: 0 }, s.day) /
    TICKS_PER_SECOND;
  return Math.max(1, Math.ceil(walkM / mPerTick));
}

/**
 * Hlouček `g` stojí u dveří lesa `t` a u kraje stojí jeho vozy (`leaveCartsAtForest`) – lidé vynášejí
 * (groups.md, doplnění 10. 12. 2026 – Vynášení; návrh Clauda): první cestu donesli po cestě ke dveřím,
 * každá další je chůze od dveří k vozu a zpět (`marchSpeed` pěšky, vzdálenost vozu ke dveřím), cest je
 * tolik, než je vůz prázdný. Dokud se nosí, hlouček je venku u dveří (`entering` se nastaví znovu –
 * vidí ho a smí ho napadnout; scéna ukazuje jen, že stojí u dveří); přijde-li boj (`engaged`, `attack`)
 * nebo rozkaz (smaže `entering`), nosit se přestane a co zbylo, zůstane na voze. Vrací `true`, když
 * hlouček zůstává venku (nevejde), `false` – vejde.
 */
export function haulAtDoor(
  s: JourneyState,
  g: JourneyGroup,
  t: Extract<EnterTarget, { kind: 'forest' }>,
  tick: number,
): boolean {
  const stand = s.groups.find((x) => x.haul?.by === g.id && x.haul.load === undefined);
  const haul = stand?.haul;
  if (stand === undefined || haul === undefined) return false;
  const carts = journeyCarts(s).filter((c) => c.group === stand.id);
  const party = s.parties.find((p) => p.id === g.party);
  const fighting = party?.engaged !== undefined || party?.attack !== undefined;
  if (fighting || !s.members.some((m) => m.group === g.id && m.status === 'active')) {
    delete stand.haul;
    return false;
  }
  if (haul.nextTick === null || tick >= haul.nextTick) {
    carryTrip(s, g.id, carts);
    haul.nextTick = tick + tripTicks(s, g, stand);
  }
  if (!loaded(carts)) {
    delete stand.haul;
    return false;
  }
  // ještě se nosí – hlouček zůstává venku a nečeká (jako cesta po mapě)
  g.entering = { ...t };
  if (party) party.arrivedTick = null;
  return true;
}

/** Co člověk nese nad nosnost (`WAR.carryKg.man`). */
function overOf(m: JourneyMember): number {
  return Math.max(0, (m.foodKg ?? 0) + (m.lootKg ?? 0) - WAR.carryKg.man);
}

/** Klíč cíle hloučku – změna znamená nový rozkaz (nakládání se přeruší). */
function goalKey(g: JourneyGroup): string {
  return g.goal === null ? '' : JSON.stringify(g.goal);
}

/** Volné místo na voze `c`. */
function space(c: JourneyCart): number {
  return Math.max(0, CARTS.loadKg[c.kind] - c.foodKg - (c.lootKg ?? 0));
}

/**
 * Hlouček `g` vyšel z lesa na `door` (`leave`, `leaveWhenSent`; groups.md, doplnění 10. 12. 2026 –
 * Vynášení; návrh Clauda 11. 12. 2026): nikdo nenese víc než svou nosnost (`WAR.carryKg.man`). Co je nad
 * ní, lidé nosí zpět na vlastní vůz bez vozky u dveří (`cartDoor`) po cestách jako při vynášení
 * (`loadStep`) – dokud se nakládá, stojí u dveří venku. Není-li tam vůz (odvedl ho cizí) nebo je plný,
 * zbytek zůstane v lese – ztráta.
 */
export function unloadOnExit(s: JourneyState, g: JourneyGroup, door: Pos): void {
  const carriers = plunderersIn(s, [g.id]).filter((m) => overOf(m) > 0);
  if (carriers.length === 0) return;
  const stand = s.groups.find(
    (c) =>
      c !== g &&
      c.inside === undefined &&
      c.haul === undefined &&
      cartOnly(s, c) &&
      sameCell(c.cell, g.cell) &&
      Math.min(dist2(door, c.pos), c.cartDoor === undefined ? Infinity : dist2(door, c.cartDoor)) <=
        R2,
  );
  const carts = stand === undefined ? [] : journeyCarts(s).filter((c) => c.group === stand.id);
  if (stand === undefined || !carts.some((c) => space(c) > 0)) {
    trimOver(carriers);
    return;
  }
  stand.haul = { by: g.id, nextTick: s.tick + tripTicks(s, g, stand), load: { goal: goalKey(g) } };
}

/** Co lidé nesou nad nosnost, zůstane v lese (kořist napřed). */
function trimOver(people: readonly JourneyMember[]): void {
  for (const m of people) {
    let over = overOf(m);
    for (const kind of ['lootKg', 'foodKg'] as const) {
      const have = m[kind] ?? 0;
      const cut = Math.min(over, have);
      over -= cut;
      m[kind] = have - cut;
      if (m[kind] === 0) delete m[kind];
    }
  }
}

/** Hlouček `g` se nakládá (stojí u dveří, nehýbe se – `moveGroups`)? */
export function loadingAtDoor(s: Pick<JourneyState, 'groups'>, g: JourneyGroup): boolean {
  return s.groups.some((x) => x.haul?.load !== undefined && x.haul.by === g.id);
}

/**
 * Nakládání zpět na vůz po výstupu z lesa (`unloadOnExit`): každá cesta (chůze od dveří k vozu a zpět,
 * `tripTicks`) naloží každému nezraněnému nejvýš `WAR.carryKg.man` z toho, co nese nad nosnost (kořist
 * napřed), do `CARTS.loadKg` vozů. Skončí, když nikdo nenese nic navíc nebo je vůz plný (zbytek
 * zůstane v lese), a přeruší ho boj, nový rozkaz (změní se cíl hloučku) nebo zánik hloučku – co se
 * nenaložilo, zůstane v lese. Po pohybu volat před `moveGroups`.
 */
export function loadStep(s: JourneyState, tick: number): void {
  for (const stand of [...s.groups]) {
    const haul = stand.haul;
    if (haul?.load === undefined) continue;
    const g = s.groups.find((x) => x.id === haul.by);
    const party = g === undefined ? undefined : s.parties.find((p) => p.id === g.party);
    const people = plunderersIn(s, [haul.by]);
    const fighting = party?.engaged !== undefined || party?.attack !== undefined;
    let done =
      g === undefined ||
      g.inside !== undefined ||
      fighting ||
      goalKey(g) !== haul.load.goal ||
      people.length === 0;
    if (!done && haul.nextTick !== null && tick >= haul.nextTick && g !== undefined) {
      const carts = journeyCarts(s).filter((c) => c.group === stand.id);
      for (const m of people) {
        let amount = Math.min(WAR.carryKg.man, overOf(m));
        for (const kind of ['lootKg', 'foodKg'] as const) {
          for (const c of carts) {
            const put = Math.min(amount, m[kind] ?? 0, space(c));
            if (put <= 0) continue;
            c[kind] = (c[kind] ?? 0) + put;
            m[kind] = (m[kind] ?? 0) - put;
            if (m[kind] === 0) delete m[kind];
            amount -= put;
          }
        }
      }
      done = !people.some((m) => overOf(m) > 0) || !carts.some((c) => space(c) > 0);
      if (!done) haul.nextTick = tick + tripTicks(s, g, stand);
    }
    if (!done) {
      // dokud se nakládá, výprava nečeká
      if (party) party.arrivedTick = null;
      continue;
    }
    trimOver(people);
    delete stand.haul;
    if (g !== undefined && party !== undefined && g.goal === null && g.arrived) {
      party.arrivedTick = tick;
    }
  }
}

/**
 * Vozy bez vozky po pohybu taktu: vlastní hlouček, který stojí venku do `HERDS.herderM` od vozu
 * (nebo od dveří lesa, kde lidé vozu vešli) a má živého člověka, který není zajatec, vozy vezme
 * (nejbližší hlouček) – skupina bez vozky zmizí. Vůz sám domů nejde.
 */
export function claimStandingCarts(s: JourneyState): void {
  if (!s.carts?.length) return;
  const emptied = new Set<number>();
  for (const c of s.groups) {
    // nosící hlouček, kterému přišel rozkaz (nemá `entering`) nebo zmizel, nosit přestal
    if (c.haul !== undefined && c.haul.load === undefined) {
      const by = s.groups.find((x) => x.id === c.haul?.by);
      if (by?.entering === undefined) delete c.haul;
    }
    if (c.haul !== undefined || c.inside !== undefined || !cartOnly(s, c)) continue;
    let best: JourneyGroup | undefined;
    let bestD = Infinity;
    for (const g of s.groups) {
      if (g === c || g.inside !== undefined || !g.arrived || !sameCell(g.cell, c.cell)) continue;
      if (!s.members.some((m) => m.group === g.id && m.status === 'active' && !isCaptive(m))) {
        continue;
      }
      const d = dist2(g.pos, c.pos);
      const dDoor = c.cartDoor === undefined ? Infinity : dist2(g.pos, c.cartDoor);
      const near = Math.min(d, dDoor);
      if (near <= R2 && near < bestD) {
        best = g;
        bestD = near;
      }
    }
    if (best === undefined) continue;
    moveCarts(s, c.id, best.id);
    // vlastní lidé vůz znovu zapřáhnou
    for (const cart of journeyCarts(s)) if (cart.group === best.id) delete cart.unyoked;
    emptied.add(c.id);
  }
  if (emptied.size === 0) return;
  s.groups = s.groups.filter((g) => !emptied.has(g.id));
  s.parties = s.parties.filter((p) => s.groups.some((g) => g.party === p.id));
}
