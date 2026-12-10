import { cloneData } from '../village/core/clone';
import { sameCell } from '../village/people/world-grid';
import { gridOf, type TickContext } from './campaign-tick';
import { forestDoorFor, forestRegionAt } from './forest-regions';
import { journeyCarts, moveCarts } from './journey-carts';
import { isCaptive } from './journey-homes';
import { plunderersIn } from './journey-plunder';
import { roomOf } from './journey-raid';
import type { EnterTarget, JourneyGroup, JourneyParty, JourneyState } from './journey-types';
import type { Pos } from './march-grid';
import { HERDS } from './rules-war';

// Vozy u hustého lesa (groups.md – doplnění 10. 12. 2026, body 44, 46 a 49; návrh Clauda): hlouček
// s vozem dojde k okraji lesa, kam vůz nesmí (`cartGridOf`) – lidé (i dobytek s pastevci) vejdou do
// lesa (jdou po svých ke dveřím lesa a vejdou jako vždy), vozy se spřežením zůstanou stát, kde
// zůstaly, v nové skupině bez lidí – vůz bez vozky. Každý člověk si z vozů vezme zásoby (jídlo
// a kořist), kolik unese (`roomOf`), zbytek zůstane na voze. Vůz bez vozky stojí a sám domů nejde;
// kdokoli vlastní, kdo k němu přijde (do `HERDS.herderM` od vozu, nebo od dveří lesa, kam jeho lidé
// vešli), ho vezme – jako stádo bez pasáka (`journey-animals.ts`). Cizí výprava si vůz zatím nevezme
// (vůz patří vsi výpravy). Jen det-math.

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

/**
 * Hlouček `g` došel ke dveřím lesa `t` s vozy, kam vozy nesmí: lidé jdou po svých k nejbližším
 * dveřím lesa a vejdou tam (`entering` se nastaví znovu), vozy zůstanou na místě v nové skupině
 * (vůz bez vozky) – napřed si lidé vezmou zásoby. Vrací `true`, když se hlouček rozdělil (vstup do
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
  // lidé si vezmou zásoby z vozů, kolik unesou
  for (const m of plunderersIn(s, [g.id])) {
    for (const c of mine) {
      const food = Math.min(c.foodKg, Math.max(0, roomOf(m)));
      if (food > 0) {
        c.foodKg -= food;
        m.foodKg = (m.foodKg ?? 0) + food;
      }
      const loot = Math.min(c.lootKg ?? 0, Math.max(0, roomOf(m)));
      if (loot > 0) {
        c.lootKg = (c.lootKg ?? 0) - loot;
        m.lootKg = (m.lootKg ?? 0) + loot;
      }
    }
  }
  for (const c of mine) if (c.lootKg !== undefined && c.lootKg <= 0) delete c.lootKg;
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

/**
 * Vozy bez vozky po pohybu taktu: vlastní hlouček, který stojí venku do `HERDS.herderM` od vozu
 * (nebo od dveří lesa, kde lidé vozu vešli) a má živého člověka, který není zajatec, vozy vezme
 * (nejbližší hlouček) – skupina bez vozky zmizí. Vůz sám domů nejde.
 */
export function claimStandingCarts(s: JourneyState): void {
  if (!s.carts?.length) return;
  const emptied = new Set<number>();
  for (const c of s.groups) {
    if (c.inside !== undefined || !cartOnly(s, c)) continue;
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
    emptied.add(c.id);
  }
  if (emptied.size === 0) return;
  s.groups = s.groups.filter((g) => !emptied.has(g.id));
  s.parties = s.parties.filter((p) => s.groups.some((g) => g.party === p.id));
}
