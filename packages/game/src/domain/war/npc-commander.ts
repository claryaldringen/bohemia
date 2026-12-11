import type { WorldClock } from '../calendar';
import { fortHasWall, fortsContaining } from '../village/fortification';
import { untakenRefuges, type BattleField, type BattleState, type Fighter } from './battle';
import type { CampaignPlace, IntentBody } from './war-types';
import { approachStep, fastestApproach, passageOpen } from './npc-assault';
import { dist2, inFight, nearest, orderHeard } from './orders';
import type { RaidHostState } from './raid-host';
import { WAR } from './rules-war';
import { forceOf, outmatches } from './strength';
import { hoursPerTick, TICKS_PER_SECOND } from './ticks';

// NPC velitel (war.md – Velení a příprava tažení; plán 2026-11-03 – Úloha 6.12): vede tažení, když
// velí jiný muž než hráčův, když je hráč pryč a vede zástupce, nebo když velitel padl. Rozhoduje
// jen ze stavu tažení a světa – záměry platí v taktu, ve kterém je spočítá (stejně po kouscích).
// Pochod jde nejkratší průchozí cestou po mřížce map (řeky po brodech – `marchPath`), průchod
// opevněním: velitel vede skupinu k místu nejrychlejšího postupu (`npc-assault.ts`), u hradby pak
// každý muž volí postup místa sám (boj – `approach`). Jen det-math.

const SIGHT2 = WAR.sight.openM * WAR.sight.openM;
/** O kolik se smí poloha obránce posunout, než NPC velitele pošle znovu (m). */
const REGOAL_M = 10;
/** Velitel je u místa postupu přes hradbu (a odtud napadne), stojí-li do tolika metrů (m). */
const AT_APPROACH_M = 3;

/** Co NPC velitel v nájezdu čte – boj a cíl (tažení i skupina výpravy – `journey-npc.ts`). */
export type NpcRaidHost = Pick<RaidHostState, 'battle' | 'target'>;

/**
 * Bojovník, kterého NPC velitel v boji řídí: velitel, dokud bojuje (i prolamuje), jinak zástupce;
 * nikdo – null.
 */
export function npcLeader(b: BattleState): Fighter | null {
  for (const id of [b.commander, b.deputy]) {
    const f = id === null ? undefined : b.fighters.find((x) => x.id === id);
    if (f && inFight(f)) return f;
  }
  return null;
}

/**
 * Herní dny chůze z místa `from` do `to` vzdušnou čarou tempem pěšího vojska (`WAR.pace`) – cesta
 * domů tažení (`daysHome`) i dezertéra (deserterHomeDay (zrušené tažení)); `sideM` = strana mapy políčka (m).
 */
export function walkDays(
  from: CampaignPlace,
  to: CampaignPlace,
  sideM: number,
  clock: WorldClock,
): number {
  const dx = (from.cell.x - to.cell.x) * sideM + from.pos.x - to.pos.x;
  const dz = (from.cell.y - to.cell.y) * sideM + from.pos.z - to.pos.z;
  const secondsPerDay = 24 / hoursPerTick(clock) / TICKS_PER_SECOND;
  return Math.sqrt(dx * dx + dz * dz) / WAR.pace.metersPerSecond / secondsPerDay;
}

/**
 * Nájezd (war.md – Velení; fortifications.md – Obrana bez násobku, NPC velitel): velitel napadá
 * skupiny domů od nejslabší v dohledu (součet sil obránců – násobek obrany zrušen 8. 11. 2026),
 * má-li vojsko aspoň 1,5 × její sílu. Stojí-li všichni obránci uvnitř obvodu opevnění, ve kterém
 * velitel není, napadne jen s nejrychlejším postupem přes hradbu nejvýš 1 herní den
 * (`fastestApproach`) – vede skupinu k místu postupu a odtud napadne; jinak vezme, co je venku
 * (`plunder`). Bez opevnění se slabší vojsko obrátí. Nevidí-li nikoho, jde k nejbližším obráncům
 * (ví, kde ves stojí). Otevře-li se průchod hradbou, pošle skupiny dovnitř (`insideOrders`).
 * Totéž dělá NPC velitel skupiny výpravy (`npcRaidOrders` – plán 2026-12-06-groups, Úloha B7).
 */
export function npcRaidIntents(s: NpcRaidHost, field: BattleField | null): IntentBody[] {
  const b = s.battle;
  if (!b || b.outcome !== 'ongoing') return [];
  const leader = npcLeader(b);
  if (!leader) return [];
  return [...insideOrders(field, b, leader), ...leaderIntents(s, field, b, leader)];
}

/**
 * Průchod hradbou je otevřený (mezera či průlom, lezec nahoře, útočník za hradbou – `passageOpen`)
 * a obránci stojí za ní → skupiny, které velitele slyší a nemají „útočit na vše“, pošle dovnitř
 * (`set-order`; war.md – Změna rozkazu; plán hradeb, Úloha 20 – návrh Clauda). Velitel sám smí
 * zůstat u průchodu (luk), skupina venku stát nesmí.
 */
function insideOrders(field: BattleField | null, b: BattleState, leader: Fighter): IntentBody[] {
  if (!field) return [];
  const groups = b.groups.filter(
    (g) =>
      g.side === 'attack' &&
      !g.broken &&
      g.order !== 'attack-all' &&
      b.fighters.some(
        (f) => f.side === 'attack' && f.group === g.id && f.id !== leader.id && inFight(f),
      ) &&
      orderHeard(b, g.id),
  );
  if (groups.length === 0) return [];
  const forts = field.forts.map((bf) => bf.fort).filter((f) => fortHasWall(f, field.day));
  if (forts.length === 0) return [];
  const foes = b.fighters.filter((f) => f.side === 'defend' && inFight(f));
  const inside = fortsContaining(
    field.geo,
    forts,
    foes.map((f) => f.pos),
  ).some((fort) => fort !== null);
  if (!inside || !passageOpen(field, b)) return [];
  return groups.map((g) => ({ kind: 'set-order', group: g.id, order: 'attack-all' }));
}

/** Záměry velitele samého: koho napadnout, kam jít, nebo vzít, co je venku, či se obrátit. */
function leaderIntents(
  s: NpcRaidHost,
  field: BattleField | null,
  b: BattleState,
  leader: Fighter,
): IntentBody[] {
  const chosen =
    leader.chosen === null ? undefined : b.fighters.find((f) => f.id === leader.chosen);
  if (chosen && chosen.side === 'defend' && inFight(chosen)) return [];
  const army = b.fighters.filter((f) => f.side === 'attack' && inFight(f));
  const foes = b.fighters.filter((f) => f.side === 'defend' && inFight(f));
  if (foes.length === 0) return emptyRefuge(field, b, army.length, leader);
  const seen = foes.filter((d) => army.some((a) => dist2(a.pos, d.pos) <= SIGHT2));
  if (seen.length === 0) {
    const near = nearest(leader.pos, foes)!;
    const goal = leader.goal;
    if (goal && dist2(goal, near.pos) <= REGOAL_M * REGOAL_M) return [];
    return [{ kind: 'march', to: { cell: { ...s.target.cell }, pos: { ...near.pos } } }];
  }
  const groupOf = (g: number): Fighter[] => foes.filter((f) => f.group === g);
  let weakest: number | null = null;
  let weakestForce = 0;
  for (const g of [...new Set(seen.map((f) => f.group))].sort((x, y) => x - y)) {
    const force = forceOf(groupOf(g));
    if (weakest === null || force < weakestForce - 1e-9) {
      weakest = g;
      weakestForce = force;
    }
  }
  const defenders = groupOf(weakest!);
  // stejná míra jako správce vsi (`stewardDefends`) – síla v boji (návrh Clauda 9. 12. 2026)
  const strong = outmatches(army, defenders, WAR.npc.attackRatio);
  const target = nearest(leader.pos, defenders)!;
  if (!field || !behindWalls(field, leader, foes)) {
    return strong
      ? [{ kind: 'strike', target: target.id }]
      : [{ kind: 'turn-back', reason: 'order' }];
  }
  // za hradbou: napadne jen s postupem nejvýš 1 herní den, jinak vezme, co je venku
  const way = strong ? fastestApproach(field, b, army.length, leader.pos) : null;
  if (!way || way.hours > WAR.npc.maxAssaultHours + 1e-9) return [{ kind: 'plunder' }];
  if (dist2(leader.pos, way.at) <= AT_APPROACH_M * AT_APPROACH_M) {
    return [{ kind: 'strike', target: target.id }];
  }
  // k místu kolem hradby (`approachStep`); nový bod dá, až se posune o víc než 3 m
  const next = approachStep(field, leader.pos, way);
  if (leader.goal && dist2(leader.goal, next) <= AT_APPROACH_M * AT_APPROACH_M) return [];
  return [{ kind: 'march', to: { cell: { ...s.target.cell }, pos: next } }];
}

/**
 * Nikdo už nebojuje, ale útočiště je nedobyté (fortifications.md – Bod zlomu a probíjení – dobyté,
 * až je útočník uvnitř): muži jdou dovnitř sami (`battle.ts`); trvá-li nejrychlejší postup přes
 * hradbu déle než 1 herní den, velitel vezme, co je venku (`plunder`).
 */
function emptyRefuge(
  field: BattleField | null,
  b: BattleState,
  men: number,
  leader: Fighter,
): IntentBody[] {
  if (!field || untakenRefuges(field, b).length === 0) return [];
  const way = fastestApproach(field, b, men, leader.pos);
  return !way || way.hours > WAR.npc.maxAssaultHours + 1e-9 ? [{ kind: 'plunder' }] : [];
}

/**
 * Stojí všichni obránci uvnitř obvodu opevnění bojiště s aspoň jedním stojícím úsekem (v den
 * boje), ve kterém velitel není? Obvod každého opevnění se spočítá jednou.
 */
function behindWalls(field: BattleField, leader: Fighter, foes: readonly Fighter[]): boolean {
  const forts = field.forts.map((bf) => bf.fort).filter((f) => fortHasWall(f, field.day));
  if (forts.length === 0) return false;
  const [mine, ...theirs] = fortsContaining(field.geo, forts, [
    leader.pos,
    ...foes.map((f) => f.pos),
  ]);
  return theirs.every((fort) => fort !== null && fort !== undefined && fort !== mine);
}
