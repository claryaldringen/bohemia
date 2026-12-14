import { sameCell } from '../village/people/world-grid';
import { isCaptive } from './journey-homes';
import { memberHasBow, memberQuiver, setMemberQuiver } from './journey-quiver';
import type { BuildingTarget, JourneyGroup, JourneyMember, JourneyState } from './journey-types';
import { reachableGoal } from './march';
import { marchCellAt, marchCellCenter, type MarchGrid, type Pos } from './march-grid';
import { marchArea } from './march-search';
import { sendGroup } from './movement';
import { dist2 } from './orders';
import { WAR } from './rules-war';

// Zápalné šípy – dům za vodou (groups.md – řádky 59, 60, 62; Útok na dům – rozhodnutí plánu 9; plán
// 2026-12-09-house-plunder – Úloha 7). Dům, ke kterému muži skupiny po vyhraném nájezdu nedojdou
// (`houseReachable` – za řekou bez brodu a mostu), zapalují střelci: lidé s lukem a aspoň jedním
// šípem v toulci (`memberHasBow`, `memberQuiver` – archery.md, Rozhodnutí plánu 16), živí, nezranění,
// ne zajatci; zapálení stojí jeden šíp prvního střelce v dostřelu. Hloučky se střelcem jdou na místo, odkud střed domu
// dostřelí (`arrowSpot` – luk 3–60 m, `WAR.combat.bowMinM`–`bowMaxM`) a kam dojdou; doškový dům
// chytne hned, jak první střelec stojí v dostřelu (Martin 9. 12. 2026: „Hodinové zapalování došků je
// píčovina“) – žádná doba ani nové číslo. Šípy nic nevynesou – dům shoří i se zásobami. Jen
// det-math.

/**
 * Nese člověk `m` luk do boje: živý, nezraněný, ne zajatec, s lukem (`memberHasBow`) a pěší –
 * střelci jsou vždy pěší (Martin 10. 12. 2026), jezdec z luku nestřílí.
 */
export function isBowman(m: JourneyMember): boolean {
  return (
    m.status === 'active' &&
    memberHasBow(m) &&
    m.disarmed !== true &&
    !m.mounted &&
    !m.wounded &&
    !isCaptive(m)
  );
}

/** Střílí člověk `m` zápalné šípy: nese luk (`isBowman`) a má aspoň jeden šíp (`memberQuiver`)? */
export function isArcher(m: JourneyMember): boolean {
  return isBowman(m) && memberQuiver(m) > 0;
}

/** Střelci hloučků `groups` (`isArcher`, v pořadí `members`). */
export function archersOf(s: JourneyState, groups: ReadonlySet<number>): JourneyMember[] {
  return s.members.filter((m) => isArcher(m) && groups.has(m.group));
}

/** Leží bod `p` v dostřelu luku od středu domu `house` (luk 3–60 m, `WAR.combat.bowMinM`–`bowMaxM`)? */
export function inBowRange(p: Pos, house: Pos): boolean {
  const { bowMinM, bowMaxM } = WAR.combat;
  const d2 = dist2(p, house);
  return d2 >= bowMinM * bowMinM && d2 <= bowMaxM * bowMaxM;
}

/**
 * Místo střelby na dům `house` pro hlouček v bodě `from`: střed průchodné buňky mřížky, ze kterého
 * je střed domu v dostřelu (`inBowRange`) a kam z `from` dojdou (souvislá oblast, kam skupina
 * vyráží – po úniku z neprůchodné buňky jako `reachableGoal`) a které přijme `accept` (v boji – venku
 * před hradbou); z takových nejblíž k `from` (remíza – nižší index buňky). Žádné – null.
 */
export function arrowSpot(
  grid: MarchGrid,
  from: Pos,
  house: Pos,
  accept: (p: Pos) => boolean = () => true,
): Pos | null {
  let area = marchArea(grid, marchCellAt(grid, from));
  if (area === 0) {
    const out = reachableGoal(grid, from, house);
    if (out === null) return null;
    area = marchArea(grid, marchCellAt(grid, out));
    if (area === 0) return null;
  }
  const w = grid.width;
  const center = marchCellAt(grid, house);
  const ci = center % w;
  const cj = (center - ci) / w;
  const r = Math.ceil(WAR.combat.bowMaxM / grid.cellM) + 1;
  let best: Pos | null = null;
  let bestD = Infinity;
  for (let j = Math.max(0, cj - r); j <= Math.min(grid.height - 1, cj + r); j++) {
    for (let i = Math.max(0, ci - r); i <= Math.min(w - 1, ci + r); i++) {
      const c = j * w + i;
      if (grid.pace[c]! <= 0 || marchArea(grid, c) !== area) continue;
      const p = marchCellCenter(grid, c);
      if (!inBowRange(p, house) || !accept(p)) continue;
      const d = dist2(p, from);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
  }
  return best;
}

/** Co se v taktu šípů stalo: dům chytl, hloučky jdou na místo střelby, nebo střílet nejde. */
export type ArrowOutcome = 'lit' | 'going' | 'none';

/**
 * Takt šípů skupiny `p` na dům cíle `t` za vodou (hloučky `own` – živé hloučky skupiny; mřížka
 * mapy cíle `grid`): stojí-li hlouček se střelcem (`archersOf`) v dostřelu domu – `lit` (dům chytne,
 * zapálí volající) a prvnímu střelci v dostřelu (pořadí `members`) ubude šíp (archery.md – Pravidla
 * 1.2). Jinak hloučky se střelcem na mapě cíle, které ještě nejdou na místo střelby,
 * vyrazí na své `arrowSpot` – `going`. Střelec žádný, místo žádné, nebo všechny hloučky se střelcem
 * stojí v cíli mimo dostřel – `none` (útok skončí). Hloučky bez střelce stojí. Mění stav na místě.
 * Cíl je bod na mapě – střed domu, nebo střed hlavní lodi kostela (střecha kostela – plán
 * 2026-12-10-church-attack, Rozhodnutí plánu 3).
 */
export function arrowStep(
  s: JourneyState,
  own: readonly JourneyGroup[],
  t: Pick<BuildingTarget, 'cell' | 'pos'>,
  grid: MarchGrid,
): ArrowOutcome {
  const shooters = new Set(archersOf(s, new Set(own.map((g) => g.id))).map((m) => m.group));
  const bowmen = own.filter((g) => shooters.has(g.id) && sameCell(g.cell, t.cell));
  if (bowmen.length === 0) return 'none';
  const ready = new Set(bowmen.filter((g) => inBowRange(g.pos, t.pos)).map((g) => g.id));
  if (ready.size > 0) {
    const shooter = archersOf(s, ready)[0]!;
    setMemberQuiver(shooter, memberQuiver(shooter) - 1);
    return 'lit';
  }
  const sent = (g: JourneyGroup): boolean =>
    g.goal !== null &&
    sameCell(g.goal.cell, t.cell) &&
    inBowRange(g.orderedPos ?? g.goal.pos, t.pos);
  let going = false;
  for (const g of bowmen) {
    if (sent(g)) {
      if (!g.arrived) going = true;
      continue;
    }
    const spot = arrowSpot(grid, g.pos, t.pos);
    if (spot === null) continue;
    sendGroup(g, { cell: { ...t.cell }, pos: spot });
    going = true;
  }
  return going ? 'going' : 'none';
}

/**
 * Dům, na který střelci hloučku `g` dnes vystřelili zápalné šípy (pohled pro scénu – plán
 * 2026-12-09-house-plunder, Úloha 9): záznam `burns` z dneška s `arrows` na mapě hloučku, hlouček
 * stojí v dostřelu (`inBowRange`) a má lidi s lukem (`isBowman` – i ten, kdo zápalem vystřílel
 * poslední šíp). Scéna do vzplanutí domu (druhý den) kreslí šípy s plamenem obloukem k domu. Střed
 * domu a počet střelců; jinak null.
 */
export function arrowsAt(s: JourneyState, g: JourneyGroup): { house: Pos; archers: number } | null {
  for (const b of s.burns ?? []) {
    const at = b.at;
    if (b.litDay !== s.day || !b.arrows || !at || !sameCell(at.cell, g.cell)) continue;
    if (!inBowRange(g.pos, at.house)) continue;
    const archers = s.members.filter((m) => isBowman(m) && m.group === g.id).length;
    if (archers > 0) return { house: { ...at.house }, archers };
  }
  return null;
}
