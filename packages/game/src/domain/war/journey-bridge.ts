import { sameCell } from '../village/people/world-grid';
import type { Point } from '../village/placement/polygon';
import { WOODEN_BRIDGE } from '../village/rules/rules-bridges';
import { MissingData, type TickContext, type TickOut } from './campaign-tick';
import { endAttack, mannedGroups } from './journey-fight';
import type {
  BridgeTarget,
  JourneyBridgeCut,
  JourneyGroup,
  JourneyParty,
  JourneyState,
} from './journey-types';
import { marchBridgesOf, type Pos } from './march-grid';
import { sendGroup } from './movement';
import { dist2 } from './orders';
import { WAR } from './rules-war';
import { hoursPerTick } from './ticks';

// Útok skupiny na most (bridges.md – Zničení ve válce; Martin 8. 12. 2026: „U mostu ať přesekají
// pilíře - i řeka se svažuje do hloubky a proudu postupně“): skupina s cílem dřevěný most
// (`BridgeTarget`) dojde k pilíři u břehu, kde je voda ještě mělká – konec mostu bližší k vůdci
// výběru (`bridgeCutSpot`; konec mostu je první suchý bod břehu, pilíř stojí hned vedle v mělké
// vodě – návrh Clauda) – a seká: muži jejích hloučků do `WAR.bridge.reachM` od místa, živí
// a nezranění, odvedou za takt člověkohodiny taktu (`WOODEN_BRIDGE.cutManHours` celkem). Kdo je
// v boji, neseká – napadená skupina útok ztratí (`engage`), skupina v boji `fightTick` přiblížení
// nedá; rozdělaná práce zůstane (`JourneyState.bridgeCuts`). Začátek sekání = útok na rod vsi
// (`attacks` – válka prvním útokem jako nájezd; vlastní rod válku nezačne – doručení). Hotovo –
// ves dostane `bridge-cut` na následující den (jako výsledek nájezdu – `cutBridge`), útok skončí.
// Kamenný most přesekat nejde (útok skončí, aplikace ho odmítne napřed). Jen det-math.

/**
 * Místo u pilíře, kde je u břehu voda ještě mělká: konec mostu bližší k bodu `from` (shoda – první
 * konec). Konec mostu je první suchý bod břehu (`bridgeSpanAt`), pilíř stojí hned vedle.
 */
export function bridgeCutSpot(ends: readonly [Point, Point], from: Pos): Pos {
  const a = { x: ends[0][0], z: ends[0][1] };
  const b = { x: ends[1][0], z: ends[1][1] };
  return dist2(b, from) < dist2(a, from) ? b : a;
}

/**
 * Přiblížení k mostu a sekání pilířů (`fightTick` – skupina s cílem most mimo boj): ves z mapy
 * zmizela, most nestojí nebo je kamenný, nebo ho už výprava přesekala – útok skončí (skupina stojí).
 * Hloučky mimo dosah pilíře jdou k němu; nedojde-li žádný (všechny stojí v cíli mimo dosah) – útok
 * skončí. Muži u pilíře sekají; padl-li most, ves dostane `bridge-cut`. Mění stav na místě.
 */
export function approachBridge(
  s: JourneyState,
  p: JourneyParty,
  ctx: TickContext,
  out: TickOut,
): void {
  const own = mannedGroups(s, p);
  if (own.length === 0) return;
  const t = p.attack as BridgeTarget;
  const job = (s.bridgeCuts ?? []).find(
    (c) => c.villageId === t.villageId && c.bridgeId === t.bridgeId,
  );
  if (job?.fell || !bridgeStands(s, t, ctx)) {
    endAttack(s, p, out);
    return;
  }
  const reach = WAR.bridge.reachM * WAR.bridge.reachM;
  const near = (g: JourneyGroup): boolean =>
    sameCell(g.cell, t.cell) && dist2(g.pos, t.pos) <= reach;
  const sent = (g: JourneyGroup): boolean =>
    g.goal !== null && sameCell(g.goal.cell, t.cell) && samePos(g.orderedPos ?? g.goal.pos, t.pos);
  const at = own.filter(near);
  for (const g of own) {
    if (!near(g) && !sent(g)) sendGroup(g, { cell: { ...t.cell }, pos: { ...t.pos } });
  }
  if (at.length === 0) {
    // k pilíři se nedá dojít (hloučky stojí v cíli mimo dosah)
    if (own.every((g) => sent(g) && g.arrived)) endAttack(s, p, out);
    return;
  }
  const groups = new Set(at.map((g) => g.id));
  const men = s.members.filter(
    (m) => m.status === 'active' && !m.wounded && groups.has(m.group),
  ).length;
  if (men === 0) return;
  if (cut(s, t, job, men * hoursPerTick(ctx.world.clock), out)) endAttack(s, p, out);
}

/**
 * Pilíř, u kterého muži hloučku `g` sekají (pohled pro scénu – muži v pozici práce; Martin 8. 12.
 * 2026: „U mostu ať přesekají pilíře“): skupina hloučku má za cíl Útoku most, hlouček stojí na mapě
 * cíle do `WAR.bridge.reachM` od pilíře a výprava most ještě nepřesekala; jinak null. Zda ves a most
 * stojí, ověří krok (`approachBridge`) – pohled jen kreslí.
 */
export function bridgeCutAt(s: JourneyState, g: JourneyGroup): Pos | null {
  const t = s.parties.find((p) => p.id === g.party)?.attack;
  if (t?.kind !== 'bridge' || !sameCell(g.cell, t.cell)) return null;
  if (dist2(g.pos, t.pos) > WAR.bridge.reachM * WAR.bridge.reachM) return null;
  const job = (s.bridgeCuts ?? []).find(
    (c) => c.villageId === t.villageId && c.bridgeId === t.bridgeId,
  );
  return job?.fell ? null : { x: t.pos.x, z: t.pos.z };
}

/** Stojí na mapě cíle ves `t.villageId` a její dřevěný most `t.bridgeId` v den výpravy? */
function bridgeStands(s: JourneyState, t: BridgeTarget, ctx: TickContext): boolean {
  const map = ctx.world.landscapeOf(t.cell);
  if (map === null) throw new MissingData([{ ...t.cell }], []);
  if (!map.villageIds.includes(t.villageId)) return false;
  const village = ctx.world.villageAt(t.villageId, s.day);
  if (village === null) throw new MissingData([], [t.villageId]);
  const bridge = marchBridgesOf(village, s.day).find((b) => b.id === t.bridgeId);
  return bridge !== undefined && bridge.kind === 'wood';
}

/**
 * `manHours` práce na pilířích mostu `t`: první sekání = útok na rod vsi (`attacks`); hotovo –
 * `fell` a událost `bridge-cut` vsi na následující den. Vrátí, zda most padl.
 */
function cut(
  s: JourneyState,
  t: BridgeTarget,
  known: JourneyBridgeCut | undefined,
  manHours: number,
  out: TickOut,
): boolean {
  let job = known;
  if (job === undefined) {
    job = { villageId: t.villageId, bridgeId: t.bridgeId, done: 0 };
    (s.bridgeCuts ??= []).push(job);
    (out.attacks ??= []).push({ defenderHouseId: t.houseId, day: s.day });
  }
  job.done = Math.min(WOODEN_BRIDGE.cutManHours, job.done + manHours);
  if (job.done < WOODEN_BRIDGE.cutManHours - 1e-9) return false;
  job.fell = true;
  out.events.push({
    villageId: t.villageId,
    day: s.day + 1,
    ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
    body: { kind: 'bridge-cut', journeyId: s.id, bridgeId: t.bridgeId },
  });
  return true;
}

function samePos(a: Pos, b: Pos): boolean {
  return a.x === b.x && a.z === b.z;
}
