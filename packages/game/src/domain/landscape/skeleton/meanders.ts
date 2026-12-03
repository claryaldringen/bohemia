import { detCos, detSin, length2, smoothstep } from '../det-math';
import type { Random } from '../random';
import type { MeanderSpurForm } from '../types';
import { SKELETON_MAP } from './rules-map';

// Meandry říční nivy (premium-landscapes.md – Říční niva; Víc meandrů, slepá ramena a ostrov):
// hlavní tok mapy z kostry se mezi rovnými úseky u bodů okraje stočí do pěti ohybů – smyčka, malý,
// velký, malý, smyčka. Osa je křivka se sinusovým směrem (θ = A · cos φ, „sine-generated curve“
// skutečných meandrů): ohyb se stočením přes 90° se zakulatí do smyčky s užším hrdlem; v jádru
// velkého ohybu uprostřed se vejde terasa pro hradiště (`premium/river-floodplain.ts`), krajní
// smyčky mají hrdlo úzké – řeka ho může prorazit. Náběh a doběh (čtvrt ohybu) mají stočení
// krajních ohybů, takže tok končí zase u přímky mezi rovnými úseky – pás meandrů leží na jedné
// straně té přímky (druhá zůstane vsi). Krajní smyčky ze seedu: proražené hrdlo a smyčka
// odškrcená jako slepé rameno (stojatá voda spojená s řekou jen dolním koncem, uvnitř poloostrov
// s úzkou šíjí), nebo smyčka zůstane; na třetině map je místo jedné krajní smyčky mírně zakřivený
// úsek a na něm ostrov ve tvaru kanoe (řeka se nad ním rozdělí na dvě ramena a pod ním se spojí).
// Body okraje ani graf kostry se nemění, jen tvar toku uvnitř mapy. Čísla jsou návrh Clauda.

/** Pás meandrů říční nivy (návrh Clauda, 30. 11. 2026). */
export const FLOODPLAIN_MEANDERS = {
  /**
   * Krajní smyčky (dvě): stočení na vrcholu ohybu (stupně) a délka osy ohybu (políčka) – úzké hrdlo,
   * z nich slepá ramena a ostrov.
   */
  loopTurnDeg: [118, 124],
  loopLengthCells: [48, 54],
  /** Velký ohyb uprostřed – v jádru terasa pro hradiště. */
  bigTurnDeg: [100, 108],
  bigLengthCells: [62, 68],
  /** Malé ohyby mezi smyčkami a velkým ohybem (na druhou stranu). */
  smallTurnDeg: [50, 60],
  smallLengthCells: [18, 22],
  /**
   * Pás smí být nejvýš o tolik menší než návrh (měřítko), když se mezi rovné úseky nevejde; když
   * se nevejde k okraji mapy, zkusí se i menší měřítka `smallerScales`.
   */
  minScale: 0.9,
  smallerScales: [0.95, 0.9],
  /** Rovně od konce rovného úseku u bodu okraje, než začne náběh (políčka). */
  straightCells: 4,
  /** Osa aspoň tolik políček od okraje mapy a od jiné vody (navíc k polovině šířky toku). */
  roomCells: 2,
  /** Krok osy (políčka). */
  stepCells: 0.5,
  /**
   * Široká rovná niva: rovina podél vody (políčka) – místo `RIVER.floodplainCells`; jádra smyček
   * tak leží v nivě a terasu na nich zvedne až průchod typu.
   */
  floodplainCells: 6,
  /**
   * Podíl map s ostrovem (los ze seedu): místo jedné krajní smyčky mírně zakřivený úsek s ostrovem,
   * druhá smyčka je slepé rameno.
   */
  islandShare: 1 / 3,
  /** Mírně zakřivený úsek s ostrovem místo krajní smyčky: stočení (stupně) a délka osy (políčka). */
  islandBendTurnDeg: [30, 40],
  islandBendLengthCells: [28, 32],
  /**
   * Ostrov ve tvaru kanoe shora (Martin 30. 11. 2026): šířka souše uprostřed (políčka – 120–132 m)
   * a kolikrát je osa ramen delší (špičky zaplaví voda ramen – souš vyjde ≈ 4–5× delší než široká);
   * oba konce do špičky (šířka 1 − |2u − 1|³ podél ostrova).
   */
  islandWidthCells: [8, 8.8],
  islandLengthRatio: [4.8, 5.4],
  /** Ramena se rozdělí a spojí plynule – na takovém podílu délky ostrova u každého konce. */
  islandTipShare: 0.12,
  /** Ostrov aspoň tolik políček od rovného úseku u bodu okraje a od konce mírného úseku. */
  islandMarginCells: 2,
  /** Mapa bez ostrova: podíl map se dvěma slepými rameny (jinak jedno a druhá smyčka zůstane). */
  twoOxbowsShare: 0.5,
  /**
   * Ucpaný horní konec slepého ramene (šíje poloostrova): osa ramene začíná aspoň tolik políček od
   * osy řeky.
   */
  oxbowPlugCells: 5,
  /** Šířka slepého ramene a užšího ramene kolem ostrova jako podíl šířky řeky (to jde přebrodit). */
  oxbowWidthShare: 0.7,
  islandArmWidthShare: 0.6,
} as const;

type Cell = { x: number; y: number };

/** Rameno mimo hlavní tok – slepé rameno nebo rameno kolem ostrova; osa po proudu (políčka). */
export interface BeltArm {
  readonly kind: 'oxbow' | 'island';
  /**
   * Slepé rameno: od ucpaného horního konce k ústí do řeky (poslední bod leží na ose řeky). Ostrov:
   * od rozdvojení k soutoku (první i poslední bod na ose řeky).
   */
  readonly line: Cell[];
}

/** Osa toku s pásem meandrů. */
export interface MeanderBelt {
  /**
   * Osa po proudu (políčka) – rovný úsek u vtoku, náběh, pět ohybů (u odškrcené smyčky průraz
   * hrdlem), doběh, rovný úsek u výtoku.
   */
  readonly line: Cell[];
  /** Úseky délky osy `line` (od, do – políčka podél osy) smyček a velkého ohybu – brod se jim vyhne. */
  readonly bigBends: readonly (readonly [number, number])[];
  /** Slepá ramena a rameno kolem ostrova. */
  readonly arms: readonly BeltArm[];
  /** Zaklesnuté meandry (`incisedBelt`): podoba Loket, nebo Krumlov; pás nivy ji nemá. */
  readonly form?: MeanderSpurForm;
  /** Zaklesnuté meandry: úsek ohybu s ostrožnou (jeden z `bigBends`) – brod hned vedle něj. */
  readonly spurBend?: readonly [number, number];
}

interface Bend {
  readonly turn: number;
  readonly length: number;
}

/**
 * Co se stane s krajní smyčkou: zůstane, odškrtí se jako slepé rameno, nebo je místo ní mírně
 * zakřivený úsek s ostrovem.
 */
type LoopFate = 'keep' | 'oxbow' | 'island';

/**
 * Osa pásu v místních souřadnicích (x podél přímky, y na stranu ohybů), krok `stepCells`, a fáze φ
 * v každém bodě. Ohyb b leží mezi φ = bπ a (b + 1)π; stočení a délka se mezi středy ohybů mění
 * plynule.
 */
function localBelt(bends: readonly Bend[], scale: number): { points: Cell[]; phase: number[] } {
  const n = bends.length;
  const at = (phi: number): Bend => {
    const c = phi / Math.PI - 0.5;
    const b = Math.max(0, Math.min(n - 1, Math.floor(c)));
    const next = Math.min(n - 1, b + 1);
    const t = c < 0 ? 0 : smoothstep(0, 1, c - b);
    return {
      turn: bends[b]!.turn + (bends[next]!.turn - bends[b]!.turn) * t,
      length: bends[b]!.length + (bends[next]!.length - bends[b]!.length) * t,
    };
  };
  const from = -Math.PI / 2;
  const to = (n + 0.5) * Math.PI;
  // Jemný krok fáze – osa se převzorkuje po `stepCells`.
  const steps = 4000;
  const dphi = (to - from) / steps;
  let x = 0;
  let y = 0;
  const points: Cell[] = [{ x: 0, y: 0 }];
  const phase: number[] = [from];
  let since = 0;
  for (let k = 0; k < steps; k++) {
    const phi = from + (k + 0.5) * dphi;
    const { turn, length } = at(phi);
    const theta = turn * detCos(phi);
    const ds = ((length * scale) / Math.PI) * dphi;
    x += detCos(theta) * ds;
    y += detSin(theta) * ds;
    since += ds;
    if (since >= FLOODPLAIN_MEANDERS.stepCells || k === steps - 1) {
      points.push({ x, y });
      phase.push(from + (k + 1) * dphi);
      since = 0;
    }
  }
  // Konec přesně na přímce (krajní ohyby jsou stejné – odchylka je jen zaokrouhlení).
  const end = points.at(-1)!;
  for (const p of points) p.y -= (end.y * p.x) / end.x;
  return { points, phase };
}

/** Pás z místních souřadnic na přímku od `a` ve směru `u`, posunutý o `offset`, ohyby na `side`. */
function placeBelt(
  points: readonly Cell[],
  a: Cell,
  u: Cell,
  offset: number,
  side: number,
): Cell[] {
  const n = { x: -u.y * side, y: u.x * side };
  return points.map((p) => ({
    x: a.x + u.x * (offset + p.x) + n.x * p.y,
    y: a.y + u.y * (offset + p.x) + n.y * p.y,
  }));
}

/** Rovný úsek mezi body (bez krajních bodů) po `stepCells`. */
function straight(from: Cell, to: Cell): Cell[] {
  const d = length2(to.x - from.x, to.y - from.y);
  const steps = Math.max(1, Math.ceil(d / FLOODPLAIN_MEANDERS.stepCells));
  return Array.from({ length: steps - 1 }, (_, k) => ({
    x: from.x + ((to.x - from.x) * (k + 1)) / steps,
    y: from.y + ((to.y - from.y) * (k + 1)) / steps,
  }));
}

/** Hrdlo smyčky: indexy bodů pásu na horním a dolním rameni smyčky, nejblíž u sebe. */
function loopNeck(
  belt: readonly Cell[],
  phase: readonly number[],
  bend: number,
  length: number,
): { from: number; to: number } {
  const low = (bend - 0.5) * Math.PI;
  const apex = (bend + 0.5) * Math.PI;
  const high = (bend + 1.5) * Math.PI;
  const along: number[] = [0];
  for (let k = 1; k < belt.length; k++) {
    along.push(along[k - 1]! + length2(belt[k]!.x - belt[k - 1]!.x, belt[k]!.y - belt[k - 1]!.y));
  }
  let best = { from: 0, to: belt.length - 1, d: Infinity };
  for (let a = 0; a < belt.length; a++) {
    if (phase[a]! < low || phase[a]! > apex) continue;
    for (let b = a + 1; b < belt.length; b++) {
      if (phase[b]! > high) break;
      // Hrdlo, ne sousední body u vrcholu: ramena aspoň půl ohybu od sebe podél osy.
      if (phase[b]! < apex || along[b]! - along[a]! < 0.5 * length) continue;
      const d = length2(belt[b]!.x - belt[a]!.x, belt[b]!.y - belt[a]!.y);
      if (d < best.d) best = { from: a, to: b, d };
    }
  }
  return { from: best.from, to: best.to };
}

/**
 * Průraz hrdlem (bez krajních bodů): Hermitova křivka z `a` do `b` se směry toku v nich – řeka
 * hrdlem zahne obloukem.
 */
function cutThrough(a: Cell, ta: Cell, b: Cell, tb: Cell): Cell[] {
  const d = length2(b.x - a.x, b.y - a.y);
  const steps = Math.max(2, Math.ceil(d / FLOODPLAIN_MEANDERS.stepCells));
  const points: Cell[] = [];
  for (let k = 1; k < steps; k++) {
    const t = k / steps;
    const t2 = t * t;
    const t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;
    points.push({
      x: h00 * a.x + h10 * d * ta.x + h01 * b.x + h11 * d * tb.x,
      y: h00 * a.y + h10 * d * ta.y + h01 * b.y + h11 * d * tb.y,
    });
  }
  return points;
}

/** Jednotkový směr pásu v bodě k. */
function tangent(belt: readonly Cell[], k: number): Cell {
  const a = belt[Math.max(0, k - 1)]!;
  const b = belt[Math.min(belt.length - 1, k + 1)]!;
  const d = length2(b.x - a.x, b.y - a.y);
  return { x: (b.x - a.x) / d, y: (b.y - a.y) / d };
}

/** Ostrov ve tvaru kanoe: rozměry (políčka), poloviční šířky vody ramen a strana užšího ramene. */
interface IslandPlan {
  /** Na kterém konci pásu je mírný úsek s ostrovem. */
  readonly end: 'first' | 'last';
  readonly widthCells: number;
  readonly lengthCells: number;
  /** Poloviční šířka vody hlavního (širšího) a užšího ramene (políčka). */
  readonly mainHalfCells: number;
  readonly armHalfCells: number;
  /** Strana užšího ramene (1 / −1 vlevo / vpravo od směru toku). */
  readonly armSide: number;
}

/**
 * Ostrov ve tvaru kanoe na ose `line` mezi délkami `from` a `to` (políčka podél osy): souš má
 * uprostřed šířku `widthCells` a k oběma koncům se zužuje do špičky (1 − |2u − 1|³); hlavní tok
 * obteče ostrov širším ramenem, užší rameno jde druhou stranou. Ramena se od osy odkloní a zase
 * k ní vrátí plynule (`islandTipShare`). Vrací osu hlavního toku s širším ramenem a osu užšího
 * ramene (první a poslední bod na ose hlavního toku).
 */
function canoeIsland(
  line: readonly Cell[],
  along: readonly number[],
  from: number,
  to: number,
  plan: IslandPlan,
): { line: Cell[]; main: Cell[]; arm: Cell[] } {
  const M = FLOODPLAIN_MEANDERS;
  const first = along.findIndex((s) => s >= from);
  let last = first;
  while (last + 1 < line.length && along[last + 1]! <= to) last++;
  const main: Cell[] = [];
  const arm: Cell[] = [];
  for (let k = first; k <= last; k++) {
    const u = (along[k]! - along[first]!) / Math.max(1e-9, along[last]! - along[first]!);
    const c = Math.abs(2 * u - 1);
    const half = (plan.widthCells / 2) * (1 - c * c * c);
    const ease = smoothstep(0, M.islandTipShare, u) * smoothstep(0, M.islandTipShare, 1 - u);
    const t = tangent(line, k);
    const n = { x: -t.y * plan.armSide, y: t.x * plan.armSide };
    const p = line[k]!;
    const armOffset = (half + plan.armHalfCells) * ease;
    const mainOffset = -(half + plan.mainHalfCells) * ease;
    arm.push({ x: p.x + n.x * armOffset, y: p.y + n.y * armOffset });
    main.push({ x: p.x + n.x * mainOffset, y: p.y + n.y * mainOffset });
  }
  return { line: [...line.slice(0, first), ...main, ...line.slice(last + 1)], main, arm };
}

/**
 * Celá osa – rovné úseky u bodů okraje, spojky a pás s průrazy hrdel odškrcených smyček a ostrovem
 * na mírném úseku – úseky smyček, velkého ohybu a ostrova na ní a ramena mimo hlavní tok. Null =
 * ramena kolem ostrova nemají `roomCells` od okraje mapy a jiné vody.
 */
function withStraights(
  head: readonly Cell[],
  tail: readonly Cell[],
  belt: readonly Cell[],
  phase: readonly number[],
  bends: readonly Bend[],
  fates: readonly LoopFate[],
  island: IslandPlan | null,
  room: (p: Cell) => number,
  isBig: (b: number) => boolean = (b) => b % 2 === 0,
): MeanderBelt | null {
  const M = FLOODPLAIN_MEANDERS;
  // Odškrcené krajní smyčky (ohyb 0 a poslední): hrdlo a průraz.
  const last = bends.length - 1;
  const cuts = ([0, last] as const)
    .map((bend, k) => ({ bend, fate: fates[k]! }))
    .filter(({ fate }) => fate === 'oxbow')
    .map(({ bend }) => ({ bend, ...loopNeck(belt, phase, bend, bends[bend]!.length) }));
  const kept: Cell[] = [];
  /** Index bodu pásu v ose `kept` (−1 = smyčka za průrazem). */
  const index: number[] = [];
  let k = 0;
  while (k < belt.length) {
    const cut = cuts.find((c) => c.from === k);
    index.push(kept.length);
    kept.push(belt[k]!);
    if (!cut) {
      k++;
      continue;
    }
    kept.push(
      ...cutThrough(belt[cut.from]!, tangent(belt, cut.from), belt[cut.to]!, tangent(belt, cut.to)),
    );
    for (let skip = cut.from + 1; skip < cut.to; skip++) index.push(-1);
    k = cut.to;
  }
  const before = straight(head.at(-1)!, kept[0]!);
  const after = straight(kept.at(-1)!, tail[0]!);
  let line = [...head, ...before, ...kept, ...after, ...tail];
  const alongOf = (points: readonly Cell[]): number[] => {
    const out: number[] = [0];
    for (let j = 1; j < points.length; j++) {
      out.push(
        out[j - 1]! + length2(points[j]!.x - points[j - 1]!.x, points[j]!.y - points[j - 1]!.y),
      );
    }
    return out;
  };
  let along = alongOf(line);
  // Smyčky a velký ohyb: φ v [bπ, (b + 1)π] pro sudé b (malé ohyby jsou liché – u Lokte jen
  // velká smyčka uprostřed, `isBig`); odškrcená smyčka celá i s průrazem hrdla. Mírný úsek s ostrovem místo smyčky nahradí úsek ostrova.
  const start = head.length + before.length;
  const spanOf = (b: number): [number, number] => {
    const cut = cuts.find((c) => c.bend === b);
    const ks = phase.flatMap((phi, j) =>
      phi >= b * Math.PI && phi <= (b + 1) * Math.PI && index[j]! >= 0 ? [index[j]!] : [],
    );
    if (cut) ks.push(index[cut.from]!, index[cut.to]!);
    return [along[start + Math.min(...ks)]!, along[start + Math.max(...ks)]!];
  };
  const islandBend = island === null ? -1 : island.end === 'first' ? 0 : last;
  const bigBends = bends.flatMap((_, b) => (isBig(b) && b !== islandBend ? [spanOf(b)] : []));
  // Ramena: slepé rameno od ucpaného horního konce (dost daleko od osy řeky) k dolnímu konci hrdla.
  const arms = cuts.map(({ from, to }): BeltArm => {
    let first = from;
    const clear = (p: Cell): boolean =>
      kept.every((q) => length2(q.x - p.x, q.y - p.y) >= M.oxbowPlugCells);
    while (first < to && !clear(belt[first]!)) first++;
    return { kind: 'oxbow', line: belt.slice(first, to + 1) };
  });
  if (island) {
    // Mírný úsek: od rovného úseku u bodu okraje po konec mírného ohybu (u výtoku obráceně),
    // ostrov uprostřed něj.
    const ks = phase.flatMap((phi, j) =>
      (island.end === 'first' ? phi <= Math.PI : phi >= (last - 1) * Math.PI + Math.PI) &&
      index[j]! >= 0
        ? [start + index[j]!]
        : [],
    );
    const low = island.end === 'first' ? along[head.length]! : along[Math.min(...ks)]!;
    const high =
      island.end === 'first' ? along[Math.max(...ks)]! : along[line.length - tail.length]!;
    const space = high - low - 2 * M.islandMarginCells;
    const length = Math.min(island.lengthCells, space);
    const middle = (low + high) / 2;
    const split = canoeIsland(line, along, middle - length / 2, middle + length / 2, island);
    if (![...split.main, ...split.arm].every((p) => room(p) >= M.roomCells)) return null;
    line = split.line;
    arms.push({ kind: 'island', line: split.arm });
    along = alongOf(line);
    bigBends.push([middle - length / 2, middle + length / 2]);
  }
  return { line, bigBends, arms };
}

/** Osudy krajních smyček ze seedu: ostrov na `islandShare` map, slepá ramena 1–2. */
function loopFates(random: Random): [LoopFate, LoopFate] {
  const M = FLOODPLAIN_MEANDERS;
  const island = random.next() < M.islandShare;
  const two = random.next() < M.twoOxbowsShare;
  const firstOxbow = random.next() < 0.5;
  if (island) return firstOxbow ? ['oxbow', 'island'] : ['island', 'oxbow'];
  if (two) return ['oxbow', 'oxbow'];
  return firstOxbow ? ['oxbow', 'keep'] : ['keep', 'oxbow'];
}

/**
 * Osa hlavního toku s pásem meandrů nad trasou `cells` (`planRiverCourses`): rovné úseky u bodů
 * okraje zůstanou, mezi nimi pás pěti ohybů na přímce mezi konci rovných úseků (posunutý podél ní
 * ze seedu). Strana ohybů ze seedu, kde se pás vejde (`room` v políčkách od okraje mapy a jiné
 * vody – i s rameny kolem ostrova). Krajní smyčky podle `loopFates` – slepá ramena a ostrov jako
 * ramena (`arms`); `halfWidthCells` je poloviční šířka vody toku (políčka) pro ramena kolem
 * ostrova. Null = pás se nevejde ani zmenšený (`minScale`) – tok pak dostane obvyklé meandry.
 */
export function meanderBelt(
  cells: readonly Cell[],
  random: Random,
  room: (p: Cell) => number,
  halfWidthCells: number,
): MeanderBelt | null {
  const M = FLOODPLAIN_MEANDERS;
  const lead = SKELETON_MAP.portLeadCells;
  if (cells.length < 2 * lead + 4) return null;
  const head = cells.slice(0, lead + 1);
  const tail = cells.slice(cells.length - 1 - lead);
  const a = head.at(-1)!;
  const b = tail[0]!;
  const chord = length2(b.x - a.x, b.y - a.y);
  const u = { x: (b.x - a.x) / chord, y: (b.y - a.y) / chord };
  const range = (r: readonly [number, number]): number => r[0] + (r[1] - r[0]) * random.next();
  const deg = Math.PI / 180;
  const loop = (): Bend => ({ turn: range(M.loopTurnDeg) * deg, length: range(M.loopLengthCells) });
  const small = (): Bend => ({
    turn: range(M.smallTurnDeg) * deg,
    length: range(M.smallLengthCells),
  });
  const first = loop();
  const smallBefore = small();
  const big = { turn: range(M.bigTurnDeg) * deg, length: range(M.bigLengthCells) };
  const smallAfter = small();
  const fates = loopFates(random);
  // Mírný úsek s ostrovem místo krajní smyčky a rozměry ostrova.
  const gentle = {
    turn: range(M.islandBendTurnDeg) * deg,
    length: range(M.islandBendLengthCells),
  };
  const widthCells = range(M.islandWidthCells);
  const lengthCells = widthCells * range(M.islandLengthRatio);
  const armSide = random.next() < 0.5 ? 1 : -1;
  const islandEnd = fates[0] === 'island' ? 'first' : fates[1] === 'island' ? 'last' : null;
  // Krajní smyčky stejné – tok končí na přímce (náběh a doběh mají jejich stočení); s ostrovem
  // je jedna krajní mírná a konec na přímku srovná `localBelt`.
  const bends: Bend[] = [
    islandEnd === 'first' ? gentle : first,
    smallBefore,
    big,
    smallAfter,
    islandEnd === 'last' ? gentle : first,
  ];
  const shift = random.next();
  const firstSide = random.next() < 0.5 ? 1 : -1;
  const free = chord - 2 * M.straightCells;
  const natural = localBelt(bends, 1).points.at(-1)!.x;
  const fit = Math.min(1, free / natural);
  if (fit < M.minScale) return null;
  const island: IslandPlan | null =
    islandEnd === null
      ? null
      : {
          end: islandEnd,
          widthCells,
          lengthCells,
          mainHalfCells: halfWidthCells,
          armHalfCells: halfWidthCells * M.islandArmWidthShare,
          armSide,
        };
  // Pás co největší; když se nevejde, jinde podél přímky, na druhé straně a nakonec menší.
  for (const scale of [fit, ...M.smallerScales.filter((k) => k < fit && k >= M.minScale)]) {
    const { points, phase } = localBelt(bends, scale);
    const slack = Math.max(0, free - points.at(-1)!.x);
    const scaled = bends.map((bend) => ({ ...bend, length: bend.length * scale }));
    for (const along of [shift, 0.5, 0, 1]) {
      const offset = M.straightCells + along * slack;
      for (const side of [firstSide, -firstSide]) {
        const belt = placeBelt(points, a, u, offset, side);
        if (!belt.every((p) => room(p) >= M.roomCells)) continue;
        // Ramena kolem ostrova se taky musí vejít.
        const result = withStraights(head, tail, belt, phase, scaled, fates, island, room);
        if (result) return result;
      }
    }
  }
  return null;
}

// ── Zaklesnuté meandry (skalní meandr) ──────────────────────────────────────

/**
 * Zaklesnuté meandry pro skalní meandr (premium-landscapes.md – Skalní ostrožna
 * v meandru řeky, návrh Clauda 30. 11. 2026): bez slepých ramen a ostrova (zaříznutá řeka smyčky
 * neodškrcuje). Dvě podoby ze seedu napůl (Martin 30. 11. 2026 – Dvě podoby, Loket a Krumlov):
 * Krumlov – pět ohybů (malý, velký, malý, velký, malý), v jádru jednoho velkého ohybu skalní
 * ostrožna a v jádru vedlejšího rovina města (`premium/meander-spur.ts`); Loket – jeden velký
 * meandr (malý ohyb, velká smyčka, malý ohyb), v jádru smyčky plošina pro hrad i celé město. Brod
 * je hned vedle ohybu s ostrožnou (`fordGapCells` podél toku, ohyb ze seedu) – pod ostrožnou.
 */
export const INCISED_MEANDERS = {
  /** Podíl pokusů podoby Loket (jinak Krumlov). */
  loketShare: 0.5,
  /**
   * Krumlov: dva velké ohyby (v jádru jednoho ostrožna, v jádru druhého rovina města ≈ 10 ha)
   * a malé ohyby před, mezi a za nimi.
   */
  bigTurnDeg: [108, 114],
  bigLengthCells: [60, 64],
  smallTurnDeg: [50, 60],
  smallLengthCells: [18, 22],
  /**
   * Loket: velká smyčka uprostřed (jádro ≈ 21 políček od osy – plošina 15–20 ha) a malé ohyby
   * před ní a za ní.
   */
  loketLoopTurnDeg: [118, 122],
  loketLoopLengthCells: [124, 130],
  loketSmallTurnDeg: [50, 60],
  loketSmallLengthCells: [20, 24],
  /** Úzké dno údolí – rovina podél vody (políčka) místo `RIVER.floodplainCells`. */
  floodplainCells: 1,
  /** Brod od ohybu s ostrožnou podél toku (políčka) – od, do; po proudu i proti proudu. */
  fordGapCells: [3, 16],
  /**
   * Soutok pod ostrožnou: potok mapy ústí nejvýš tolik políček od brodu, a ne do jádra smyčky –
   * z místa ústí nejvýš `mouthRayHits` ze 16 paprsků narazí do `mouthRayCells` na vodu řeky.
   */
  mouthCells: 14,
  mouthRayCells: 20,
  mouthRayHits: 8,
} as const;

/**
 * Osa hlavního toku se zaklesnutými meandry nad trasou `cells` (jako `meanderBelt`, ale smyčky
 * zůstanou celé a bez ostrova). Podoba ze seedu (`loketShare`); `bigBends` jsou úseky velkých
 * ohybů (Loket jen velká smyčka), `spurBend` ten pro ostrožnu. Null = pás se nevejde ani zmenšený.
 */
export function incisedBelt(
  cells: readonly Cell[],
  random: Random,
  room: (p: Cell) => number,
): MeanderBelt | null {
  const M = FLOODPLAIN_MEANDERS;
  const I = INCISED_MEANDERS;
  const lead = SKELETON_MAP.portLeadCells;
  if (cells.length < 2 * lead + 4) return null;
  const head = cells.slice(0, lead + 1);
  const tail = cells.slice(cells.length - 1 - lead);
  const a = head.at(-1)!;
  const b = tail[0]!;
  const chord = length2(b.x - a.x, b.y - a.y);
  const u = { x: (b.x - a.x) / chord, y: (b.y - a.y) / chord };
  const range = (r: readonly [number, number]): number => r[0] + (r[1] - r[0]) * random.next();
  const deg = Math.PI / 180;
  const form: MeanderSpurForm = random.next() < I.loketShare ? 'loket' : 'krumlov';
  const bend = (turn: readonly [number, number], length: readonly [number, number]): Bend => ({
    turn: range(turn) * deg,
    length: range(length),
  });
  let bends: Bend[];
  if (form === 'loket') {
    const small = bend(I.loketSmallTurnDeg, I.loketSmallLengthCells);
    const loop = bend(I.loketLoopTurnDeg, I.loketLoopLengthCells);
    // Malé ohyby stejné – tok končí na přímce.
    bends = [small, loop, small];
  } else {
    const small = bend(I.smallTurnDeg, I.smallLengthCells);
    const first = bend(I.bigTurnDeg, I.bigLengthCells);
    const middle = bend(I.smallTurnDeg, I.smallLengthCells);
    const second = bend(I.bigTurnDeg, I.bigLengthCells);
    bends = [small, first, middle, second, small];
  }
  // Velké ohyby jsou liché; ostrožna u Krumlova v prvním, nebo druhém (ze seedu).
  const isBig = (k: number): boolean => k % 2 === 1;
  const spurIndex = form === 'loket' || random.next() < 0.5 ? 0 : 1;
  const fates: LoopFate[] = ['keep', 'keep'];
  const shift = random.next();
  const firstSide = random.next() < 0.5 ? 1 : -1;
  const free = chord - 2 * M.straightCells;
  const natural = localBelt(bends, 1).points.at(-1)!.x;
  const fit = Math.min(1, free / natural);
  if (fit < M.minScale) return null;
  for (const scale of [fit, ...M.smallerScales.filter((k) => k < fit && k >= M.minScale)]) {
    const { points, phase } = localBelt(bends, scale);
    const slack = Math.max(0, free - points.at(-1)!.x);
    const scaled = bends.map((one) => ({ ...one, length: one.length * scale }));
    for (const along of [shift, 0.5, 0, 1]) {
      const offset = M.straightCells + along * slack;
      for (const side of [firstSide, -firstSide]) {
        const belt = placeBelt(points, a, u, offset, side);
        if (!belt.every((p) => room(p) >= M.roomCells)) continue;
        const result = withStraights(head, tail, belt, phase, scaled, fates, null, room, isBig);
        if (result) return { ...result, form, spurBend: result.bigBends[spurIndex]! };
      }
    }
  }
  return null;
}
