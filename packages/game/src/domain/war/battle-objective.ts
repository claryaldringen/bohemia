import { FORTIFICATIONS } from '../village/rules/rules-fortifications';
import { canShoot } from './arrows';
import type { BattleField, BattleGroup, BattleState, Fighter, Walls } from './battle';
import type { GroupAssault } from './campaign-types';
import { dist2 } from './dist';
import type { Pos } from './march-grid';
import { aimsWell, canAttack, inFight, nearest, type PlanContext } from './orders';
import { WAR } from './rules-war';
import type { StrikeKind } from './wall-defense';

// Cíl hloučku v boji u vsi (plán 2026-12-10-wooden-fire – Úloha 3; groups.md – Útok na dřevěné
// stavby – rozhodnutí plánu 2–8; Martin 10. 12. 2026: „Když dá hráč útok na palisádu, tak to
// znamená jen útok na určitý úsek. A pak to je tak, že nestřelci se snaží palisádu různými způsoby
// (podsekání, zapálení, rozebrání) zničit a střelci jen ostřelují lidi na palisádě“). Hlouček
// s cílem prolamuje jen místa prolomení svého úseku či brány (nejrychlejší z ničících postupů,
// nejvýš 4 muži na místo – bez žebříků a přelézání), u ohrady jde jen průchodem k přístřešku a muž
// u něj zapálí; střelci stojí v dostřelu venku a ostřelují lidi na hradbě (`canShoot` – střelec bez
// šípů je nestřelec). Bez cíle se boj nemění. Modul nezná tělo boje (`battle.ts`) – co potřebuje,
// dostane v `ObjectiveWorld`. Jen det-math.

/** Cíl hloučku v boji (Rozhodnutí plánu 3–8). */
export type BattleObjective =
  /** Úsek hradby – díly `segments` opevnění `fortificationId` (bez dílu s branou). */
  | { kind: 'wall'; fortificationId: number; segments: number[] }
  /** Brána na dílu `segment`. */
  | { kind: 'gate'; fortificationId: number; segment: number }
  /** Zapálit doškový přístřešek ohrady na místě `pos` (nestřelec do `WAR.burn.reachM`). */
  | { kind: 'light'; pos: Pos }
  /**
   * Podetnout modlu `id` na místě `pos` (u svatyně modlu uprostřed; Martin 10. 12. 2026:
   * „Podetnout“) – sekerou jako prosekat plot (`assault.manHours.cutFence`), nejvýš 4 muži, bez
   * otepí a ohně.
   */
  | { kind: 'chop'; id: number; structure: 'idol' | 'shrine'; pos: Pos };

/** Klíč průlomu podetnutí modly (`BattleBreach.key`). */
export function chopKey(o: Extract<BattleObjective, { kind: 'chop' }>): string {
  return `sacred:${o.id}`;
}

/** Co krok muže s cílem čte z taktu boje – dodává `battle.ts`. */
export interface ObjectiveWorld {
  field: BattleField;
  walls: Walls;
  b: BattleState;
  /**
   * Volné místo prolomení z `only` v opevnění `fort` (nejrychlejší z ničících postupů, `assault`
   * má přednost, `men` – kolik mužů skupiny pracuje): otevře průlom a pošle muže. Žádné volné
   * místo – false.
   */
  startBreach(
    f: Fighter,
    fort: number,
    only: ReadonlySet<string>,
    assault: GroupAssault | undefined,
    men: number,
  ): boolean;
  /**
   * Podetnutí modly (`BattleBreach` s `fort` −1): muž jde průchodem k místu `at`; u něj (do 1,5 m)
   * se přidá k sekání, má-li místo (nejvýš 4 muži), jinak čeká. Práci `hours` mužohodin otevře
   * první muž.
   */
  chop(f: Fighter, key: string, at: Pos, hours: number): void;
  /** Krok k bodu po mřížce boje (objížďka lesa a vody), hradbou neprolamuje ani nepřelézá. */
  walkTo(f: Fighter, to: Pos, key: string): void;
  /** Krok k bodu jen průchodem hradbou (brána, mezera, průlom); bez průchodu stojí. */
  passTo(f: Fighter, to: Pos, key: string): void;
  /** Druh rány `f` na `t` odsud (dosah, hradby mezi nimi), nebo null. */
  strike(f: Fighter, t: Fighter): StrikeKind | null;
}

/** Pořadí opevnění cíle na bojišti (klíče míst prolomení začínají jím); neznámé −1. */
function fortIndex(field: BattleField, o: BattleObjective): number {
  if (o.kind === 'light' || o.kind === 'chop') return -1;
  return field.forts.findIndex((bf) => bf.fort.id === o.fortificationId);
}

/** Díly, jejichž místa prolomení cíl chce (úsek – díly, brána – její díl). */
function objectiveSegments(o: BattleObjective): number[] {
  if (o.kind === 'wall') return o.segments;
  if (o.kind === 'gate') return [o.segment];
  return [];
}

/**
 * Klíče míst prolomení cíle v tomto taktu (`Walls.spots` – místo zdi dílů úseku, vrata brány), jen
 * dílů, které ještě stojí; díl prolomený či zbořený místo nemá. Světlo žádná.
 */
export function objectiveSpots(walls: Walls, field: BattleField, o: BattleObjective): Set<string> {
  const keys = new Set<string>();
  const fi = fortIndex(field, o);
  if (fi < 0) return keys;
  const spot = o.kind === 'gate' ? 'gate' : 'wall';
  for (const seg of objectiveSegments(o)) {
    for (const s of walls.spots[fi] ?? []) {
      if (s.segment === seg && s.spot === spot) keys.add(s.key);
    }
  }
  return keys;
}

/** Díl `seg` opevnění `fi` už nestojí – nemá místo prolomení, nebo má v boji hotový průlom. */
function segmentGone(b: BattleState, walls: Walls, fi: number, seg: number): boolean {
  const breached = b.breaches.some(
    (x) => x.fort === fi && x.segment === seg && x.progress.breached,
  );
  return breached || !(walls.spots[fi] ?? []).some((s) => s.segment === seg);
}

/**
 * Padl cíl? Úsek – každý jeho díl má hotový průlom nebo už nestojí; brána – její díl je prolomený
 * (vrata hotová); světlo – hlouček zapálil (`lit`); sekání – modla podetnutá. Hlouček bez cíle nic nesplnil – false.
 */
export function objectiveDone(
  b: BattleState,
  field: BattleField,
  walls: Walls,
  g: BattleGroup,
): boolean {
  const o = g.objective;
  if (!o) return false;
  if (o.kind === 'light') return g.lit !== undefined;
  if (o.kind === 'chop') {
    const key = chopKey(o);
    return b.breaches.some((x) => x.key === key && x.progress.breached);
  }
  const fi = fortIndex(field, o);
  if (fi < 0) return true;
  return objectiveSegments(o).every((seg) => segmentGone(b, walls, fi, seg));
}

/** Nesplněný cíl skupiny, kterou ještě někdo bojuje – boj tím nekončí vítězstvím útočníka. */
export function objectivePending(b: BattleState, field: BattleField, walls: Walls): boolean {
  return b.groups.some(
    (g) =>
      g.side === 'attack' &&
      g.objective !== undefined &&
      !objectiveDone(b, field, walls, g) &&
      b.fighters.some((f) => f.side === 'attack' && f.group === g.id && inFight(f)),
  );
}

/** Do kolika metrů od místa nestřelec čekající na místo prolomení stojí (jako návrat k místu). */
const STAND_M = 2;

/** Kam se muž s cílem hlouček staví: nejbližší místo prolomení cíle, u světla přístřešek. */
function anchorOf(
  f: Fighter,
  o: BattleObjective,
  only: ReadonlySet<string>,
  w: ObjectiveWorld,
): Pos | null {
  if (o.kind === 'light' || o.kind === 'chop') return o.pos;
  const fi = fortIndex(w.field, o);
  let best: Pos | null = null;
  let bestD = Infinity;
  for (const s of w.walls.spots[fi] ?? []) {
    if (!only.has(s.key)) continue;
    const d = dist2(f.pos, s.at);
    if (d < bestD) {
      bestD = d;
      best = s.at;
    }
  }
  return best;
}

/**
 * Koho muž v taktu napadne: nestřelec toho, kdo napadl jeho nebo muže hloučku, pokud na něj
 * dosáhne zblízka (sám nikoho nehledá). Střelec nejbližšího obránce na hradbě (ochoz,
 * koruna) či toho, kdo napadl muže hloučku, na koho dosáhne střelou – dnešní střelba
 * (`aim.ts`, šípy a mez v taktu boje). `unreached` – střelec takové cíle vidí, ale zatím na ně
 * nedosáhne (je dál než dostřel).
 */
function pickTarget(
  f: Fighter,
  mates: ReadonlySet<string>,
  w: ObjectiveWorld,
  ctx: PlanContext,
): { target: Fighter | null; unreached: boolean } {
  const shooter = canShoot(f);
  const foes = ctx.fighters.filter((e) => {
    if (!canAttack(f, e, false)) return false;
    const attacksUs = e.aim !== null && mates.has(e.aim);
    return attacksUs || (shooter && e.onWall === true);
  });
  const reached = foes.filter((e) => w.strike(f, e) !== null);
  return { target: nearest(f.pos, reached), unreached: reached.length < foes.length };
}

/**
 * Krok muže hloučku s cílem (plán 2026-12-10-wooden-fire – Rozhodnutí 4–6 a 8). Nestřelec úseku
 * či brány vezme volné místo prolomení cíle (`startBreach`), bez něj stojí u cíle a nastoupí za
 * padlého; u světla jde průchodem k přístřešku a muž, který zrovna nebojuje, v dosahu zapálí
 * (`BattleGroup.lit`). Střelec neprolamuje – jde do dostřelu cíle a tam stojí a střílí.
 */
export function objectiveStep(
  f: Fighter,
  g: BattleGroup,
  w: ObjectiveWorld,
  ctx: PlanContext,
): void {
  const o = g.objective;
  if (!o) return;
  const mates = new Set(
    w.b.fighters
      .filter((x) => x.side === 'attack' && x.group === g.id && inFight(x))
      .map((x) => x.id),
  );
  const pick = pickTarget(f, mates, w, ctx);
  f.aim = pick.target?.id ?? null;
  const done = objectiveDone(w.b, w.field, w.walls, g);
  const only = objectiveSpots(w.walls, w.field, o);
  if (canShoot(f)) {
    // střelec stojí v dostřelu cíle venku a střílí; za dostřel jde k místu (u ohrady k přístřešku),
    // a dokud vidí obránce na hradbě, na které nedosáhne či na které nemá šanci na svou mez
    // (`aimsWell` – jako Útok, archery.md – Pravidla 3), blíž
    const anchor = done ? null : anchorOf(f, o, only, w);
    const bow = WAR.combat.bowMaxM;
    const t = pick.target;
    const poor = t !== null && w.strike(f, t) === 'bow' && !aimsWell(f, t, ctx);
    if (anchor && (dist2(f.pos, anchor) > bow * bow || (t === null && pick.unreached) || poor)) {
      w.walkTo(f, anchor, 'objective:bow');
    }
    return;
  }
  if (o.kind === 'light') {
    if (g.lit !== undefined) return;
    const reach = WAR.burn.reachM;
    if (dist2(f.pos, o.pos) <= reach * reach) {
      if (f.aim === null) g.lit = w.b.ticks;
      return;
    }
    w.passTo(f, o.pos, 'objective:light');
    return;
  }
  if (done) return;
  if (o.kind === 'chop') {
    w.chop(f, chopKey(o), o.pos, FORTIFICATIONS.assault.manHours.cutFence);
    return;
  }
  const fi = fortIndex(w.field, o);
  const men = Math.min(
    FORTIFICATIONS.assault.maxMen,
    w.b.fighters.filter(
      (x) => x.side === 'attack' && x.group === g.id && inFight(x) && !canShoot(x),
    ).length,
  );
  if (only.size > 0 && w.startBreach(f, fi, only, g.assault, men)) return;
  // bez místa stojí u cíle a nastoupí za padlého
  const anchor = anchorOf(f, o, only, w);
  if (anchor && dist2(f.pos, anchor) > STAND_M * STAND_M) w.walkTo(f, anchor, 'objective:wait');
}
