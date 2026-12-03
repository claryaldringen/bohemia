import { detCos, detSin, length2 } from './det-math';
import { distanceToMask, smoothstep } from './grid';
import type { Random } from './random';
import {
  arcLengths,
  buildStream,
  heightAt,
  planStream,
  rasterize,
  type ChannelSample,
  type StreamPlan,
} from './stream';
import type { StreamGoal } from './terrain';
import type { Promontory } from './types';

// Soutok potoků s ostrožnou (landscape.md – Místa pro hrad v průměrné krajině, Martin 2. 12. 2026;
// tvar a čísla návrh Clauda): do potoka průměrné mapy přiteče od okraje mapy menší přítok a v klínu
// nad soutokem stojí ostrožna – plošina se šíjí do vyšší krajiny, boky neprůchodné, ne skála.
// Počítá jen server při generování terénu; jen deterministická matematika (det-math).

type Cell = { x: number; y: number };

/**
 * Soutok potoků (landscape.md – Místa pro hrad v průměrné krajině – Tvar; čísla návrh Clauda,
 * změřeno 2. 12. 2026): `chance` – los mapy bez smyčky (podíl map se soutokem ≈ 1 z 7, zbytek
 * nedovolí terén nebo pásmo); úhel přítoku k potoku v soutoku (stupně, proti proudu); soutok aspoň
 * `siteDistance` políček od místa pro vesnici a `edgeGap` od okraje, trasa přítoku aspoň `siteGap`
 * od vsi a `mainGap` od vody potoka (mimo posledních `straightCells`, kudy teče rovně do soutoku),
 * přímo k okraji `minLengthCells`–`maxLengthCells` (delší přítok přidá mapě moc úrodné nivy);
 * šířka a meandry přítoku jako podíl potoka; zkusí se `tries` nejlepších míst. Ostrožna: plocha
 * plošiny `plateauHa` (los; změřená plocha s horní hranou svahu vyjde o ≈ 0,2 ha větší),
 * `heightM` nad hladinou v soutoku, ovál v poměru `aspect` podél osy klínu nejvýš `maxAlongCells`
 * od soutoku; boky `flankM` m na políčko (0,42 m/m – neprůchodný svah nad `CLIMB_SLOPE` 0,30,
 * ne skála `STEEP_SLOPE` 0,45) k dnu údolí (`floorM` + `valleyM` m na políčko od vody, v klínu
 * do `zoneFadeCells` za šíjí), aspoň `minFlankM` vysoko – plošina se zvedne nad nejvyšší dno
 * údolí v pásu `footCells` políček za ní (toky nad soutokem stoupají, nízký bok by svah chránil
 * jen v pásu jednoho políčka – landscape.md, Místa pro hrad – Změřeno); šíje `neck` – hřbet `halfWidth` políček s poklesem `dipM` do vyšší
 * krajiny `back` (`riseM` nad plošinou, dozní do `fadeCells`). Přijme se plocha v `areaHa`.
 */
export const STREAM_CONFLUENCE = {
  chance: 0.45,
  angleDeg: [40, 60],
  siteDistance: 40,
  edgeGap: 18,
  siteGap: 26,
  mainGap: 6,
  straightCells: 8,
  maxAlongCells: 34,
  minLengthCells: 20,
  maxLengthCells: 44,
  widthShare: 0.6,
  amplitudeShare: 0.6,
  tries: 8,
  plateauHa: [0.5, 1.5],
  heightM: [13, 21],
  floorM: 0.3,
  valleyM: 0.3,
  zoneFadeCells: 6,
  aspect: 1.8,
  flankM: 6.3,
  minFlankM: 10,
  footCells: [1, 2],
  neck: { lengthCells: 3, halfWidth: 1.4, dipM: 1.5 },
  back: { lengthCells: 8, halfWidth: 5, riseM: 2, fadeCells: 10 },
  areaHa: [0.5, 2],
} as const;

/** Naplánovaný soutok – přítok a místo ostrožny v klínu (políčka). */
export interface TributaryPlan {
  /** Bod osy potoka v soutoku a jeho index. */
  readonly junction: Cell;
  readonly junctionIndex: number;
  /** Osa klínu od soutoku (mezi oběma toky proti proudu) a kolmice k ní. */
  readonly axis: Cell;
  readonly lateral: Cell;
  /** Osa přítoku po proudu od okraje mapy, poslední bod u osy potoka. */
  readonly samples: ChannelSample[];
  /** Voda přítoku mimo vodu potoka. */
  readonly water: Uint8Array;
  /** Plošina: střed na ose klínu (vzdálenost od soutoku), poloviční délka úsečky a poloměr oválu. */
  readonly centerAlong: number;
  readonly halfLength: number;
  readonly radius: number;
  readonly heightM: number;
}

/**
 * Najde soutok: bod potoka daleko od vsi a okrajů, bez tůní a brodů kolem, s klínem, kam se vejde
 * plošina; přítok od okraje mapy po nejlevnější trase (`route` – `routeStream` s cílem) do bodu
 * `straightCells` před soutokem, dál rovně pod losovaným úhlem. Napřed klíny s vyšším terénem
 * (návrší, do kterého se toky zařízly). null = terén soutok nedovolí.
 */
export function planTributary(
  main: readonly ChannelSample[],
  mainWater: Uint8Array,
  heights: Float32Array,
  size: number,
  site: Cell,
  random: Random,
  route: (goal: StreamGoal) => number[],
): TributaryPlan | null {
  const C = STREAM_CONFLUENCE;
  const angle = (range(random, C.angleDeg) * Math.PI) / 180;
  const plateauHa = range(random, C.plateauHa);
  const heightM = range(random, C.heightM);
  // Ovál plošiny: úsečka 2·halfLength s poloměrem radius, délka : šířka = aspect.
  const areaCells = (plateauHa * 10_000) / 225;
  const radius = Math.sqrt(areaCells / (Math.PI + 4 * (C.aspect - 1)));
  const halfLength = (C.aspect - 1) * radius;
  const mainDistance = distanceToMask(mainWater, size);
  const inside = (p: Cell, margin: number): boolean =>
    p.x >= margin && p.y >= margin && p.x <= size - 1 - margin && p.y <= size - 1 - margin;

  type Candidate = { k: number; up: Cell; axis: Cell; score: number; edge: Cell };
  const candidates: Candidate[] = [];
  for (let k = 0; k < main.length; k += 4) {
    const p = main[k]!;
    if (!inside(p, C.edgeGap)) continue;
    if (length2(p.x - site.x, p.y - site.y) < C.siteDistance) continue;
    // Tůně a mělčiny (brody) potoka zůstanou daleko od soutoku.
    if (main.some((q) => Math.abs(q.s - p.s) < 5 && (q.pool || q.shallow))) continue;
    for (const side of [1, -1]) {
      const back = { x: -p.tx, y: -p.ty };
      const a = side * angle;
      const up = {
        x: back.x * detCos(a) - back.y * detSin(a),
        y: back.x * detSin(a) + back.y * detCos(a),
      };
      const sum = length2(back.x + up.x, back.y + up.y);
      const axis = { x: (back.x + up.x) / sum, y: (back.y + up.y) / sum };
      const wedge = { x: p.x + axis.x * 14, y: p.y + axis.y * 14 };
      if (!inside(wedge, 6)) continue;
      if (length2(wedge.x - site.x, wedge.y - site.y) < C.siteDistance) continue;
      if (mainDistance[cellIndex(wedge, size)]! < 4) continue;
      // Kudy přítok přiteče: od soutoku proti proudu přítoku k okraji mapy.
      let length = 0;
      while (inside({ x: p.x + up.x * (length + 1), y: p.y + up.y * (length + 1) }, 0)) length++;
      if (length < C.minLengthCells || length > C.maxLengthCells) continue;
      const edge = { x: p.x + up.x * length, y: p.y + up.y * length };
      const score = meanInDisk(heights, size, wedge, 5) - heightAt(heights, size, p);
      candidates.push({ k, up, axis, score, edge });
    }
  }
  candidates.sort((a, b) => b.score - a.score || a.k - b.k);

  for (const { k, up, axis, edge } of candidates.slice(0, C.tries)) {
    const junction = { x: main[k]!.x, y: main[k]!.y };
    const head = {
      x: junction.x + up.x * C.straightCells,
      y: junction.y + up.y * C.straightCells,
    };
    const path = route({
      start: cellIndex(edge, size),
      isGoal: (i) => length2((i % size) - head.x, Math.floor(i / size) - head.y) <= 1.5,
      extraCost: (i) => {
        const x = i % size;
        const y = Math.floor(i / size);
        if (length2(x - site.x, y - site.y) < C.siteGap) return Infinity;
        if (mainDistance[i]! < C.mainGap && length2(x - head.x, y - head.y) > 4) return Infinity;
        return 0;
      },
    });
    if (path.length === 0) continue;
    // Posledních straightCells rovně do soutoku.
    const last = path.at(-1)!;
    const from = { x: last % size, y: Math.floor(last / size) };
    const steps = Math.ceil(length2(junction.x - from.x, junction.y - from.y) * 2);
    for (let j = 1; j <= steps; j++) {
      const index = cellIndex(
        {
          x: from.x + ((junction.x - from.x) * j) / steps,
          y: from.y + ((junction.y - from.y) * j) / steps,
        },
        size,
      );
      if (index !== path.at(-1)) path.push(index);
    }
    // Po proudu od okraje – planStream staví od vyššího konce, přítok s okrajem níž než soutok
    // se otočí zpět (koryto pak teče po spádu dna, `carveStream`).
    const planned = planStream(path, heights, size, random);
    const end = planned.base.at(-1)!;
    const raw =
      length2(end.x - junction.x, end.y - junction.y) > 1.5 ? reversedPlan(planned) : planned;
    const plan: StreamPlan = {
      ...raw,
      left: raw.left.map((w) => w * C.widthShare),
      right: raw.right.map((w) => w * C.widthShare),
      amplitude: raw.amplitude * C.amplitudeShare,
    };
    const built = buildStream(plan, heights, size, null);
    if (!built) continue;
    // Osa končí u osy potoka (první bod do půl políčka od soutoku).
    let stop = built.samples.findIndex((q) => length2(q.x - junction.x, q.y - junction.y) <= 0.5);
    if (stop < 0) stop = built.samples.length - 1;
    const samples = built.samples.slice(0, stop + 1);
    const all = rasterize(samples, heights, size);
    const water = new Uint8Array(size * size);
    let touches = false;
    for (let i = 0; i < water.length; i++) {
      if (!all[i] || mainWater[i]) continue;
      water[i] = 1;
      const x = i % size;
      const y = Math.floor(i / size);
      if (mainDistance[i]! <= 2 && length2(x - junction.x, y - junction.y) > 5) touches = true;
    }
    if (touches) continue;
    // Plošina na ose klínu co nejblíž soutoku – boky od vody aspoň na výšku ostrožny svahem flankM.
    const both = Uint8Array.from(water, (v, i) => v | mainWater[i]!);
    const distance = distanceToMask(both, size);
    const lateral = { x: -axis.y, y: axis.x };
    const clearance = heightM / C.flankM + 1.5;
    const ridgeEnd = 2 * radius + C.neck.lengthCells + C.back.lengthCells / 2;
    let centerAlong = -1;
    for (let along = halfLength + radius + 2; along <= C.maxAlongCells; along += 0.5) {
      if (!fits(junction, axis, lateral, along, halfLength, radius, distance, size, clearance)) {
        continue;
      }
      const ridgeClear = [0.5, 0.75, 1].every((t) => {
        const p = at(junction, axis, lateral, along + halfLength + ridgeEnd * t, 0);
        return inside(p, 2) && distance[cellIndex(p, size)]! >= 3;
      });
      if (ridgeClear) {
        centerAlong = along;
        break;
      }
    }
    if (centerAlong < 0) continue;
    const center = at(junction, axis, lateral, centerAlong, 0);
    if (length2(center.x - site.x, center.y - site.y) < C.siteDistance) continue;
    return {
      junction,
      junctionIndex: k,
      axis,
      lateral,
      samples,
      water,
      centerAlong,
      halfLength,
      radius,
      heightM,
    };
  }
  return null;
}

/** Plán potoka obráceně (od druhého konce) – vlny meandrů zůstanou. */
function reversedPlan(plan: StreamPlan): StreamPlan {
  const base = [...plan.base].reverse();
  return {
    ...plan,
    base,
    along: arcLengths(base),
    flat: [...plan.flat].reverse(),
    left: [...plan.left].reverse(),
    right: [...plan.right].reverse(),
    pool: [...plan.pool].reverse(),
    shallow: [...plan.shallow].reverse(),
  };
}

/** Vejde se ovál plošiny celý aspoň `clearance` políček od vody? */
function fits(
  origin: Cell,
  axis: Cell,
  lateral: Cell,
  centerAlong: number,
  halfLength: number,
  radius: number,
  distance: Float32Array,
  size: number,
  clearance: number,
): boolean {
  for (let u = -halfLength - radius; u <= halfLength + radius; u += 0.5) {
    for (let v = -radius; v <= radius; v += 0.5) {
      if (capsule(u, v, -halfLength, halfLength, radius) > 0) continue;
      const p = at(origin, axis, lateral, centerAlong + u, v);
      if (p.x < 0 || p.y < 0 || p.x > size - 1 || p.y > size - 1) return false;
      if (distance[cellIndex(p, size)]! < clearance) return false;
    }
  }
  return true;
}

/** Tok s hladinou v bodech osy (po vyhloubení koryta). */
export interface CarvedCourse {
  readonly samples: readonly ChannelSample[];
  readonly levels: readonly number[];
}

/**
 * Ostrožna v klínu soutoku nad vyhloubenými koryty (`heights` mění na místě): plošina v rovině
 * `heightM` nad hladinou v soutoku, boky svahem `flankM` m na políčko k dnu údolí (souš klínu
 * souvislá s plošinou klesne, i když byla výš), šíje – hřbet s mírným poklesem do vyšší krajiny
 * za ní, která dozní do okolí. Nic nevystoupí nad kužel `flankM` od hladiny nejbližší vody
 * (svahy k vodě neprůchodné, ne skála). Voda zůstane. Vrací ostrožnu, null = plošina nevyšla
 * (`STREAM_CONFLUENCE.areaHa`) a terén zůstane beze změny.
 */
export function sculptConfluenceSpur(
  heights: Float32Array,
  water: Uint8Array,
  main: CarvedCourse,
  tributary: CarvedCourse,
  plan: TributaryPlan,
  size: number,
): Promontory | null {
  const C = STREAM_CONFLUENCE;
  const { junction, axis, lateral, centerAlong, halfLength, radius } = plan;
  const level = main.levels[plan.junctionIndex]!;
  const p0 = centerAlong - halfLength;
  const p1 = centerAlong + halfLength;
  const neckStart = p1 + radius;
  const neckEnd = neckStart + C.neck.lengthCells;
  const backEnd = neckEnd + C.back.lengthCells;
  const reach = backEnd + C.back.halfWidth + C.back.fadeCells;
  const local = (x: number, y: number): { u: number; v: number } => ({
    u: (x - junction.x) * axis.x + (y - junction.y) * axis.y,
    v: (x - junction.x) * lateral.x + (y - junction.y) * lateral.y,
  });

  const x0 = Math.max(0, Math.floor(junction.x - reach));
  const x1 = Math.min(size - 1, Math.ceil(junction.x + reach));
  const y0 = Math.max(0, Math.floor(junction.y - reach));
  const y1 = Math.min(size - 1, Math.ceil(junction.y + reach));
  const zoneEnd = neckEnd + C.zoneFadeCells;

  // Klín kolem ostrožny: souš souvislá s plošinou (4 sousedé, přes vodu ne) až kousek za šíji –
  // tady terén dostane tvar ostrožny, i když je okolí výš (svahy klesnou na dno údolí).
  const zone = new Uint8Array(size * size);
  const start = cellIndex(at(junction, axis, lateral, centerAlong, 0), size);
  const queue = [start];
  zone[start] = 1;
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q]!;
    const x = i % size;
    const y = Math.floor(i / size);
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < x0 || ny < y0 || nx > x1 || ny > y1) continue;
      const n = ny * size + nx;
      if (zone[n] || water[n] || local(nx, ny).u > zoneEnd) continue;
      zone[n] = 1;
      queue.push(n);
    }
  }

  const courses = [main, tributary];
  /**
   * Kužel od hladiny nejbližší vody (svah k vodě nejvýš `flankM` na políčko) a dno údolí (sklon
   * `valleyM` jako údolí potoka) – níž terén kolem ostrožny neklesne.
   */
  const valley = (x: number, y: number, ground: number): { cap: number; floor: number } => {
    let cap = Infinity;
    let floor = ground;
    for (const course of courses) {
      course.samples.forEach((p, k) => {
        const d = Math.max(0, length2(x - p.x, y - p.y) - Math.max(p.left, p.right));
        if (d > reach) return;
        const at = course.levels[k]!;
        cap = Math.min(cap, at + C.flankM * d);
        floor = Math.min(floor, at + C.floorM + C.valleyM * d);
      });
    }
    return { cap, floor };
  };
  // Boky aspoň `minFlankM` nad dnem údolí u paty (pás `footCells` za plošinou, mimo šíji) – toky
  // nad soutokem stoupají a široké dno klínu leží výš než hladina v soutoku.
  let foot = -Infinity;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = y * size + x;
      if (!zone[i]) continue;
      const { u, v } = local(x, y);
      const dPlateau = capsule(u, v, p0, p1, radius);
      if (u > neckStart || dPlateau < C.footCells[0] || dPlateau > C.footCells[1]) continue;
      foot = Math.max(foot, valley(x, y, heights[i]!).floor);
    }
  }
  const top = Math.max(level + plan.heightM, foot + C.minFlankM);
  const backTop = top + C.back.riseM;

  const out = heights.slice();
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = y * size + x;
      if (water[i]) continue;
      const { u, v } = local(x, y);
      const dPlateau = capsule(u, v, p0, p1, radius);
      const t = Math.min(1, Math.max(0, (u - neckStart) / C.neck.lengthCells));
      const ridge = top + (backTop - top) * smoothstep(t) - C.neck.dipM * detSin(Math.PI * t);
      const dNeck = capsule(u, v, p1, neckEnd, C.neck.halfWidth);
      const dBack = capsule(u, v, neckEnd, backEnd, C.back.halfWidth);
      const ground = heights[i]!;
      const { cap, floor } = valley(x, y, ground);
      const spur = Math.min(
        cap,
        Math.max(top - C.flankM * Math.max(0, dPlateau), ridge - C.flankM * Math.max(0, dNeck)),
      );
      if (dPlateau <= 0) {
        out[i] = spur;
        continue;
      }
      const front = Math.max(floor, spur);
      const rise = Math.max(0, backTop - ground);
      const back = ground + rise * (1 - smoothstep(Math.max(0, dBack) / C.back.fadeCells));
      const behind = Math.max(ground, Math.min(cap, Math.max(spur, back)));
      const w = zone[i] ? 1 - smoothstep((u - neckEnd) / C.zoneFadeCells) : 0;
      out[i] = behind + (front - behind) * w;
    }
  }

  // Obrys plošiny (32 paprsků od středu, do konce oválu – šíje už ne), plocha, šíje.
  const center = at(junction, axis, lateral, centerAlong, 0);
  const edge = top - 2;
  const high = (p: Cell): boolean => heightAt(out, size, p) >= edge;
  const outline: Cell[] = [];
  const RAYS = 32;
  for (let j = 0; j < RAYS; j++) {
    const a = (2 * Math.PI * j) / RAYS;
    const dx = detCos(a);
    const dy = detSin(a);
    let r = 0;
    for (; r < halfLength + radius + 2; r += 0.1) {
      const p = { x: center.x + dx * (r + 0.1), y: center.y + dy * (r + 0.1) };
      if (!high(p) || local(p.x, p.y).u > neckStart) break;
    }
    outline.push({ x: center.x + dx * r, y: center.y + dy * r });
  }
  let area = 0;
  outline.forEach((p, j) => {
    const q = outline[(j + 1) % outline.length]!;
    area += p.x * q.y - q.x * p.y;
  });
  const areaHa = (Math.abs(area) / 2) * 0.0225;
  if (areaHa < C.areaHa[0] || areaHa > C.areaHa[1]) return null;
  // Šíje: napříč hřbetem uprostřed, dokud je terén nahoře (nad hřbetem bez poklesu o 2 m).
  const mid = at(junction, axis, lateral, (neckStart + neckEnd) / 2, 0);
  const ridgeMid = heightAt(out, size, mid);
  const walk = (dir: number): Cell => {
    let s = 0;
    while (s < 6) {
      const p = { x: mid.x + lateral.x * dir * (s + 0.1), y: mid.y + lateral.y * dir * (s + 0.1) };
      if (heightAt(out, size, p) < ridgeMid - 2) break;
      s += 0.1;
    }
    return { x: mid.x + lateral.x * dir * s, y: mid.y + lateral.y * dir * s };
  };
  heights.set(out);
  return {
    kind: 'stream-confluence',
    outline,
    neck: [walk(-1), walk(1)],
    center,
    heightM: top - level,
    areaHa,
  };
}

/** Bod v osách klínu (u podél osy od soutoku, v napříč). */
function at(origin: Cell, axis: Cell, lateral: Cell, u: number, v: number): Cell {
  return { x: origin.x + axis.x * u + lateral.x * v, y: origin.y + axis.y * u + lateral.y * v };
}

/** Vzdálenost bodu (u, v) od oválu – úsečka u0–u1 na ose s poloměrem r (uvnitř záporná). */
function capsule(u: number, v: number, u0: number, u1: number, r: number): number {
  const du = u < u0 ? u0 - u : u > u1 ? u - u1 : 0;
  return length2(du, v) - r;
}

function cellIndex(p: Cell, size: number): number {
  const x = Math.min(size - 1, Math.max(0, Math.round(p.x)));
  const y = Math.min(size - 1, Math.max(0, Math.round(p.y)));
  return y * size + x;
}

function meanInDisk(heights: Float32Array, size: number, center: Cell, radius: number): number {
  let sum = 0;
  let count = 0;
  for (
    let y = Math.max(0, Math.floor(center.y - radius));
    y <= Math.min(size - 1, Math.ceil(center.y + radius));
    y++
  ) {
    for (
      let x = Math.max(0, Math.floor(center.x - radius));
      x <= Math.min(size - 1, Math.ceil(center.x + radius));
      x++
    ) {
      if (length2(x - center.x, y - center.y) > radius) continue;
      sum += heights[y * size + x]!;
      count++;
    }
  }
  return count > 0 ? sum / count : 0;
}

function range(random: Random, [min, max]: readonly [number, number]): number {
  return min + random.next() * (max - min);
}
