import { sameCell } from '../village/people/world-grid';
import { nearestReachableForest } from './forest-doors';
import { churchOf, markChurch } from './journey-church';
import { houseReachable, plunderersIn } from './journey-plunder';
import { atSite, type SiteTarget } from './journey-site';
import type { ChurchTarget, JourneyGroup, JourneyLadder, JourneyState } from './journey-types';
import { ladderMakeTicks } from './ladders';
import type { MarchGrid, Pos } from './march-grid';
import { sendGroup } from './movement';
import { dist2 } from './orders';
import { WAR } from './rules-war';

// Žebřík na střechu kostela (groups.md – řádek 55; plán 2026-12-10-church-attack – Rozhodnutí plánu
// 3, Úloha 5): nemá-li skupina střelce, jeden hlouček se schopným mužem (živý, nezraněný, ne zajatec)
// dojde k nejbližšímu dosažitelnému okraji hustého lesa (`nearestReachableForest`), vyrobí žebřík
// (`ladderMakeTicks` – 4 mužohodiny `FORTIFICATIONS.assault.manHours.ladder`, jako žebřík na
// hradbu), donese ho ke zdi kostela (k dveřím do `WAR.burn.reachM`, jako plenění) a v taktu příchodu
// střecha chytne – naštípání šindele a zapálení bez doby práce (Martin 9. 12. 2026: „… osmihodinové
// zapalování šindele také“). Výroba běží po taktech (odpočet `ticksLeft` ve stavu výpravy), takže
// krok po 1 / 7 / 40 taktech dá týž výsledek. Žebřík nese hlouček – padne-li nosič, nese ho další
// muž hloučku; nezbude-li v hloučku nikdo schopný, žebřík zůstane ležet a k lesu jde jiný hlouček.
// Jen det-math.

/** Co se v taktu žebříku stalo: střecha chytla, hlouček jde či vyrábí, nebo žebřík nejde. */
export type LadderOutcome = 'lit' | 'going' | 'none';

/**
 * Takt žebříku skupiny na střechu kostela cíle `t` (hloučky `own` – živé hloučky skupiny; mřížka
 * mapy cíle `grid`; `hoursPerTick` – herní hodiny taktu): žebřík zatím nikdo nedělá, nebo hlouček
 * nosiče už nikoho schopného nemá – vybere se hlouček (`carrierOf`), zapíše se `JourneyChurch.ladder`
 * a hlouček jde k lesu (`fetch`). U lesa (došel a stojí do `WAR.burn.reachM` od okraje) vyrábí
 * (`make` – první takt u lesa se počítá, `ticksLeft` ubývá po taktu); hotový žebřík nese ke dveřím
 * kostela (`carry`). `lit` – nosič stojí do `WAR.burn.reachM` od dveří (střecha chytne, zapálí
 * volající); `going` – jde či vyrábí; `none` – les není dosažitelný, ke kostelu se nedá dojít, nikdo
 * schopný, nebo hlouček stojí v cíli mimo místo (nedošel). Mění stav na místě.
 */
export function ladderStep(
  s: JourneyState,
  own: readonly JourneyGroup[],
  t: ChurchTarget,
  grid: MarchGrid,
  hoursPerTick: number,
): LadderOutcome {
  const job = churchOf(s, t);
  const known = job?.ladder;
  let g = known ? own.find((x) => x.id === known.groupId) : undefined;
  let l: JourneyLadder;
  if (known && g !== undefined && sameCell(g.cell, t.cell) && able(s, g)) l = known;
  else {
    // žebřík ještě nikdo nedělá, nebo hlouček nosiče nemá nikoho schopného – žebřík zůstal ležet
    const pick = carrierOf(s, own, t, grid);
    if (pick === null) {
      if (job) delete job.ladder;
      return 'none';
    }
    g = pick.group;
    l = { groupId: g.id, phase: 'fetch', forest: pick.forest };
    markChurch(s, t, { ladder: l });
  }
  if (l.phase !== 'carry') {
    const forest = { cell: t.cell, pos: l.forest };
    if (!g.arrived || !atSite(g, forest, WAR.burn.reachM)) {
      return walk(g, forest) ? 'going' : 'none';
    }
    if (l.phase === 'fetch') {
      l.phase = 'make';
      l.ticksLeft = ladderMakeTicks(hoursPerTick);
    }
    l.ticksLeft = (l.ticksLeft ?? 0) - 1;
    if (l.ticksLeft > 0) return 'going';
    l.phase = 'carry';
    delete l.ticksLeft;
  }
  if (atSite(g, t, WAR.burn.reachM)) return 'lit';
  return walk(g, t) ? 'going' : 'none';
}

/** Má hlouček `g` muže, který žebřík vyrobí a donese (`plunderersIn` – živý, nezraněný, ne zajatec)? */
function able(s: JourneyState, g: JourneyGroup): boolean {
  return plunderersIn(s, [g.id]).length > 0;
}

/**
 * Hlouček, který pro žebřík půjde: na mapě cíle, se schopným mužem (`able`), ke dveřím kostela dojde
 * (`houseReachable`) a k hustému lesu také (`nearestReachableForest`); z takových ten, kdo má les
 * nejblíž (remíza – pořadí `own`). Žádný – null.
 */
function carrierOf(
  s: JourneyState,
  own: readonly JourneyGroup[],
  t: ChurchTarget,
  grid: MarchGrid,
): { group: JourneyGroup; forest: Pos } | null {
  let best: { group: JourneyGroup; forest: Pos } | null = null;
  let bestD = Infinity;
  for (const g of own) {
    if (!sameCell(g.cell, t.cell) || !able(s, g) || !houseReachable(grid, g.pos, t.pos)) continue;
    const forest = nearestReachableForest(grid, g.pos);
    if (forest === null) continue;
    const d = dist2(g.pos, forest);
    if (d < bestD) {
      bestD = d;
      best = { group: g, forest };
    }
  }
  return best;
}

/**
 * Hlouček `g` jde k místu `to` (ještě tam nejde – vyrazí); stojí-li už v cíli mimo dosah místa
 * (nedojde) – false.
 */
function walk(g: JourneyGroup, to: SiteTarget): boolean {
  const goal = g.goal;
  const sent =
    goal !== null && sameCell(goal.cell, to.cell) && samePos(g.orderedPos ?? goal.pos, to.pos);
  if (!sent) {
    sendGroup(g, { cell: { ...to.cell }, pos: { ...to.pos } });
    return true;
  }
  return !g.arrived;
}

function samePos(a: Pos, b: Pos): boolean {
  return a.x === b.x && a.z === b.z;
}
