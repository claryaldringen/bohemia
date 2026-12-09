// Měření hustot kostry světa: npx tsx packages/game/scripts/measure-skeleton.ts [--size 200] [--seeds 1,2,3]
// (world-skeleton.md – Hustota a stejné podmínky). Vypíše podíl map s řekou, stezkou, brodem…
// a podíl středů, kolem kterých je v prstencích 3–4 aspoň jedno místo daného druhu; u stezky
// i objížďku úseku (`cellTrailDetour`) a kolik míst stezky má objížďku aspoň mez průsmyku.
//
// Celý svět: npx tsx packages/game/scripts/measure-skeleton.ts --world [--seeds 1,2,3,500001,20270101]
// (world-skeleton.md – Hranice po horách, Výsledky měření hranice): na seed vnitřek a hory, poloměr
// vnitřku, průlomy, řeky uvnitř (podíl, šířky, rovně tekoucí, nejdelší rovný úsek), prameny, brány,
// zrušená spojení stezek, stezky a čas masky a odvodnění.
import {
  borderGates,
  cellTrailDetour,
  createSkeletonCache,
  riverWidthM,
  SKELETON,
  seatSlot,
  skeletonSlice,
  type SeatSlot,
  trailConnectionKind,
  trailEdgeRaw,
  trailNode,
  trailPathRaw,
  worldDrainage,
  worldMask,
} from '../src/domain/world/skeleton';
import type { MapSide, SkeletonSlice } from '../src/domain/landscape/skeleton/types';
import type { GridCell } from '../src/domain/village/people/world-grid';

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? (process.argv[i + 1] ?? fallback) : fallback;
}
const size = Number(arg('size', '200'));
const worldMode = process.argv.includes('--world');
const seeds = arg('seeds', worldMode ? '1,2,3,500001,20270101' : '1,2,3')
  .split(',')
  .map(Number);
const CENTERS = 1000;

const pct = (n: number, total: number): string => `${((100 * n) / total).toFixed(2)} %`;
const one = (n: number, total: number): string =>
  n > 0 ? `1 z ${Math.round(total / n)}` : 'nikdy';

const quantile = (list: readonly number[], q: number): number => {
  const sorted = [...list].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? NaN;
};

/** Tvrdý, deterministický generátor středů (mulberry32) – měření je opakovatelné. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Měření okna `size` × `size` kolem středu (dosavadní režim). */
function measureWindow(): void {
  interface Counts {
    total: number;
    river: number;
    trail: number;
    both: number;
    ford: number;
    confluence: number;
    spring: number;
    junction: number;
    dry: number;
    ms: number;
  }

  const totals: Counts = {
    total: 0,
    river: 0,
    trail: 0,
    both: 0,
    ford: 0,
    confluence: 0,
    spring: 0,
    junction: 0,
    dry: 0,
    ms: 0,
  };
  const ringHits = { river: 0, trail: 0, ford: 0, centers: 0 };
  /** Dřívější mez průsmyku uvnitř světa (zrušena 4. 12. 2026 – průsmyk jen na hranici); měření dál.  */
  const PASS_DETOUR_MAPS = 100;
  /** Meze objížďky průsmyku k porovnání (mapy); `Infinity` = jen spojení bez objížďky v okně. */
  const PASS_LIMITS = [0, 60, 80, 94, PASS_DETOUR_MAPS, 150, 200, Infinity];
  /** Objížďky míst stezky (`seatSlot === 'trail'`), bez objížďky v okně = `Infinity`. */
  const trailDetours: number[] = [];
  /** Středy, kolem kterých je v prstencích 3–4 aspoň jedno místo stezky s objížďkou ≥ mez. */
  const passHits = PASS_LIMITS.map(() => 0);
  /** Kolik míst průsmyku (mez návrhu) je v prstencích 3–4 – součet přes středy. */
  let passSitesInRings = 0;
  /** Nejdelší objížďka stezky v prstencích 3–4 u středů, kde je stezka, ale žádné místo nad mez. */
  const bestBelowLimit: number[] = [];

  for (const seed of seeds) {
    const cache = createSkeletonCache(seed);
    const slot = new Map<string, SeatSlot | null>();
    const slices = new Map<string, SkeletonSlice | null>();
    const sliceAt = (x: number, y: number): SkeletonSlice | null => {
      const key = `${x},${y}`;
      if (!slices.has(key)) slices.set(key, skeletonSlice(seed, { x, y }, cache));
      return slices.get(key) ?? null;
    };
    const half = Math.floor(size / 2);
    const t0 = performance.now();
    for (let y = -half; y < size - half; y++) {
      for (let x = -half; x < size - half; x++) {
        const s = sliceAt(x, y);
        totals.total++;
        const rivers = s?.rivers ?? [];
        const trails = s?.trails ?? [];
        if (rivers.length > 0) totals.river++;
        if (trails.length > 0) totals.trail++;
        if (rivers.length > 0 && trails.length > 0) totals.both++;
        if (rivers.filter((p) => p.flow === 'in').length >= 2) totals.confluence++;
        if (rivers.length === 1 && rivers[0]?.flow === 'out') totals.spring++;
        if (trails.length >= 3) totals.junction++;
        if (rivers.length === 0 && trails.length === 0) totals.dry++;
        const seat = seatSlot(s);
        slot.set(`${x},${y}`, seat);
        if (seat === 'ford') totals.ford++;
      }
    }
    totals.ms += performance.now() - t0;
    const detourOf = new Map<string, number>();
    for (const [key, seat] of slot) {
      if (seat !== 'trail') continue;
      const [x, y] = key.split(',').map(Number) as [number, number];
      const detour = cellTrailDetour(seed, { x, y }, Infinity) ?? Infinity;
      detourOf.set(key, detour);
      trailDetours.push(detour);
    }

    // Prstence 3–4 (Čebyševova vzdálenost) kolem náhodných středů uvnitř vzorku.
    const rnd = mulberry32(seed * 7919 + 1);
    const margin = 4;
    for (let i = 0; i < CENTERS; i++) {
      const c: GridCell = {
        x: -half + margin + Math.floor(rnd() * (size - 2 * margin)),
        y: -half + margin + Math.floor(rnd() * (size - 2 * margin)),
      };
      const found = { river: false, trail: false, ford: false };
      let longest = -1;
      let passSites = 0;
      for (let dy = -4; dy <= 4; dy++) {
        for (let dx = -4; dx <= 4; dx++) {
          const ring = Math.max(Math.abs(dx), Math.abs(dy));
          if (ring < 3) continue;
          const key = `${c.x + dx},${c.y + dy}`;
          const seat = slot.get(key);
          if (seat === 'river' || seat === 'trail' || seat === 'ford') found[seat] = true;
          const detour = detourOf.get(key);
          if (detour === undefined) continue;
          longest = Math.max(longest, detour);
          if (detour >= PASS_DETOUR_MAPS) passSites++;
        }
      }
      PASS_LIMITS.forEach((limit, i) => {
        if (longest >= limit) passHits[i]!++;
      });
      passSitesInRings += passSites;
      if (longest >= 0 && passSites === 0) bestBelowLimit.push(longest);
      ringHits.centers++;
      if (found.river) ringHits.river++;
      if (found.trail) ringHits.trail++;
      if (found.ford) ringHits.ford++;
    }
  }

  const t = totals.total;
  console.log(
    `Kostra světa: ${seeds.length} seedů (${seeds.join(', ')}), ${size} × ${size} map, ${t} map`,
  );
  console.log(`řeka:            ${pct(totals.river, t)}  (${one(totals.river, t)})`);
  console.log(`stezka:          ${pct(totals.trail, t)}  (${one(totals.trail, t)})`);
  console.log(`řeka i stezka:   ${pct(totals.both, t)}  (${one(totals.both, t)})`);
  console.log(`brod:            ${pct(totals.ford, t)}  (${one(totals.ford, t)})`);
  console.log(`soutok řek:      ${pct(totals.confluence, t)}  (${one(totals.confluence, t)})`);
  console.log(`pramen:          ${pct(totals.spring, t)}  (${one(totals.spring, t)})`);
  console.log(`křižovatka:      ${pct(totals.junction, t)}  (${one(totals.junction, t)})`);
  console.log(`suchá:           ${pct(totals.dry, t)}`);
  console.log(`čas na výřez:    ${((totals.ms * 1000) / t).toFixed(1)} µs`);
  console.log(`Prstence 3–4 kolem ${ringHits.centers} středů – aspoň jedno místo:`);
  console.log(`  řeka:   ${pct(ringHits.river, ringHits.centers)}`);
  console.log(`  stezka: ${pct(ringHits.trail, ringHits.centers)}`);
  console.log(`  brod:   ${pct(ringHits.ford, ringHits.centers)}`);

  const none = trailDetours.filter((d) => d === Infinity).length;
  console.log(
    `Objížďka míst stezky (${trailDetours.length} míst, mapy): medián ${quantile(trailDetours, 0.5)}, ` +
      `25. p. ${quantile(trailDetours, 0.25)}, 75. p. ${quantile(trailDetours, 0.75)}, ` +
      `90. p. ${quantile(trailDetours, 0.9)}, bez objížďky v okně ${pct(none, trailDetours.length)}`,
  );
  const found = trailDetours.filter((d) => d !== Infinity);
  console.log(
    `  nalezené objížďky: 95. p. ${quantile(found, 0.95)}, 98. p. ${quantile(found, 0.98)}, ` +
      `nejdelší ${quantile(found, 1)}`,
  );
  for (const limit of PASS_LIMITS) {
    const share = trailDetours.filter((d) => d >= limit).length;
    console.log(`  objížďka ≥ ${limit}: ${pct(share, trailDetours.length)} míst stezky`);
  }
  console.log(`Prstence 3–4 – aspoň jedno místo stezky s objížďkou ≥ mez:`);
  PASS_LIMITS.forEach((limit, i) => {
    console.log(`  ≥ ${limit}: ${pct(passHits[i]!, ringHits.centers)}`);
  });
  console.log(
    `  míst průsmyku (≥ ${PASS_DETOUR_MAPS}) v prstencích na střed: ` +
      `${(passSitesInRings / ringHits.centers).toFixed(2)}`,
  );
  console.log(
    `  stezka v dosahu, ale pod mezí (${bestBelowLimit.length} středů) – nejdelší objížďka: ` +
      `medián ${quantile(bestBelowLimit, 0.5)}, 25. p. ${quantile(bestBelowLimit, 0.25)}, ` +
      `75. p. ${quantile(bestBelowLimit, 0.75)}`,
  );
}

const OPPOSITE: Record<MapSide, MapSide> = { N: 'S', S: 'N', E: 'W', W: 'E' };
const STEPS: readonly (readonly [number, number])[] = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
];

/** Měření celého světa jednoho seedu – maska, odvodnění, řeky, brány a stezky (plán hranice, Úloha 8). */
function measureWorld(): void {
  const { widths, minUpstream, costSpread, valleyWavelength, mountainCost } = SKELETON.river;
  console.log(
    `Kostra celého světa – minUpstream ${minUpstream}, šířky ${widths.map(([u, w]) => `${u}→${w}`).join(' ')}, ` +
      `costSpread ${costSpread}, valleyWavelength ${valleyWavelength}, mountainCost ${mountainCost}`,
  );
  for (const seed of seeds) {
    const t0 = performance.now();
    const mask = worldMask(seed);
    const t1 = performance.now();
    const drainage = worldDrainage(seed);
    const t2 = performance.now();
    const cache = createSkeletonCache(seed);
    const { minX, maxX, minY, maxY } = mask.outer;

    // Vnitřek a hory, poloměr vnitřku (políčka uvnitř se sousedem mimo vnitřek).
    let mountains = 0;
    let rMin = Infinity;
    let rMax = 0;
    const inside = (x: number, y: number): boolean => mask.inside({ x, y });
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (mask.mountain({ x, y })) mountains++;
        if (!inside(x, y)) continue;
        if (STEPS.every(([dx, dy]) => inside(x + dx, y + dy))) continue;
        const r = Math.sqrt(x * x + y * y);
        rMin = Math.min(rMin, r);
        rMax = Math.max(rMax, r);
      }
    }

    // Vzdálenost od hor (4-vzdálenost přes vnitřek) – pro prameny.
    const width = maxX - minX + 1;
    const idx = (x: number, y: number): number => (y - minY) * width + (x - minX);
    const toMountain = new Int32Array(width * (maxY - minY + 1)).fill(-1);
    let queue: GridCell[] = [];
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (mask.mountain({ x, y })) {
          toMountain[idx(x, y)] = 0;
          queue.push({ x, y });
        }
      }
    }
    for (let d = 1; queue.length > 0; d++) {
      const next: GridCell[] = [];
      for (const c of queue) {
        for (const [dx, dy] of STEPS) {
          const x = c.x + dx;
          const y = c.y + dy;
          if (!inside(x, y) || toMountain[idx(x, y)] !== -1) continue;
          toMountain[idx(x, y)] = d;
          next.push({ x, y });
        }
      }
      queue = next;
    }

    // Řeky uvnitř: podíl, šířky (podle povodí mapy), rovně tekoucí, prameny; řeky v horách.
    let insideRiver = 0;
    let straight = 0;
    let straightAny = 0;
    let mountainRiver = 0;
    let springsInside = 0;
    let springsMountain = 0;
    const springDistances: number[] = [];
    const widthCounts = new Map<number, number>();
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const cell = { x, y };
        const isInside = mask.inside(cell);
        if (!isInside && !mask.mountain(cell)) continue;
        const rivers = skeletonSlice(seed, cell, cache)?.rivers ?? [];
        if (rivers.length === 0) continue;
        const ins = rivers.filter((p) => p.flow === 'in');
        const out = rivers.find((p) => p.flow === 'out');
        const spring = ins.length === 0;
        if (spring && isInside) {
          springsInside++;
          springDistances.push(toMountain[idx(x, y)] ?? -1);
        }
        if (spring && !isInside) springsMountain++;
        if (!isInside) {
          mountainRiver++;
          continue;
        }
        insideRiver++;
        const w = riverWidthM(drainage.upstream(cell)) ?? 0;
        widthCounts.set(w, (widthCounts.get(w) ?? 0) + 1);
        if (out === undefined) continue;
        const opposite = ins.some((p) => p.side === OPPOSITE[out.side]);
        if (opposite) straightAny++;
        if (opposite && ins.length === 1) straight++;
      }
    }

    // Rovné úseky: po proudu řeky, kolik map za sebou teče stejným směrem (jen uvnitř).
    const runs: number[] = [];
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const cell = { x, y };
        if (!mask.inside(cell) || riverWidthM(drainage.upstream(cell)) === null) continue;
        const to = drainage.drain(cell);
        if (to === null) continue;
        const dx = to.x - x;
        const dy = to.y - y;
        // Začátek úseku: předchozí mapa po proudu (vtok se stejným směrem) neexistuje.
        const prev = { x: x - dx, y: y - dy };
        const prevTo = drainage.drain(prev);
        const continues =
          mask.inside(prev) &&
          riverWidthM(drainage.upstream(prev)) !== null &&
          prevTo !== null &&
          prevTo.x === x &&
          prevTo.y === y;
        if (continues) continue;
        let length = 0;
        let c: GridCell = cell;
        for (;;) {
          const t = drainage.drain(c);
          if (t === null || t.x - c.x !== dx || t.y - c.y !== dy || !mask.inside(c)) break;
          length++;
          c = t;
        }
        runs.push(length);
      }
    }

    // Brány, zrušená spojení a stezky uvnitř.
    const gates = borderGates(seed);
    const gaps = gates.map((g) => g.mapsToNext);
    const block = SKELETON.trail.block;
    let cutTouching = 0;
    let cutInner = 0;
    for (let by = Math.floor(minY / block) - 1; by <= Math.floor(maxY / block) + 1; by++) {
      for (let bx = Math.floor(minX / block) - 1; bx <= Math.floor(maxX / block) + 1; bx++) {
        for (const dir of ['E', 'N'] as const) {
          const b = { x: bx, y: by };
          if (!trailEdgeRaw(seed, b, dir)) continue;
          if (trailConnectionKind(seed, { block: b, dir }) !== 'cut') continue;
          const path = trailPathRaw(seed, { block: b, dir }) ?? [];
          if (!path.some((c) => mask.inside(c))) continue;
          cutTouching++;
          const other = dir === 'E' ? { x: bx + 1, y: by } : { x: bx, y: by + 1 };
          if (mask.inside(trailNode(seed, b)) && mask.inside(trailNode(seed, other))) cutInner++;
        }
      }
    }
    let trailMaps = 0;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (!mask.inside({ x, y })) continue;
        if ((skeletonSlice(seed, { x, y }, cache)?.trails.length ?? 0) > 0) trailMaps++;
      }
    }

    const n = mask.insideCount;
    const outletInfo = drainage.outlets
      .map((o) => `(${o.x}, ${o.y}) povodí ${drainage.upstream(o)}`)
      .join(', ');
    const widthText = [...widthCounts.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([w, c]) => `${w} m ${pct(c, insideRiver)}`)
      .join(', ');
    const longRuns = runs.filter((r) => r >= 10).length;
    console.log(`\nSeed ${seed}`);
    console.log(
      `  mapy uvnitř ${n}, hory ${mountains}, poloměr vnitřku ${rMin.toFixed(1)}–${rMax.toFixed(1)}`,
    );
    console.log(`  průlomy ${drainage.outlets.length}: ${outletInfo}`);
    console.log(
      `  řeka uvnitř ${pct(insideRiver, n)} (${insideRiver} map), v horách ${mountainRiver} map`,
    );
    console.log(`  šířky: ${widthText}`);
    console.log(
      `  rovně tekoucí ${pct(straight, insideRiver)} (s přítokem ${pct(straightAny, insideRiver)}); ` +
        `rovné úseky: medián ${quantile(runs, 0.5)}, 90. p. ${quantile(runs, 0.9)}, ` +
        `nejdelší ${quantile(runs, 1)}, ≥ 10 map ${longRuns}`,
    );
    console.log(
      `  prameny uvnitř ${springsInside}, v horách ${springsMountain}; od hor medián ` +
        `${quantile(springDistances, 0.5)} map (25. p. ${quantile(springDistances, 0.25)}, ` +
        `75. p. ${quantile(springDistances, 0.75)})`,
    );
    console.log(
      `  brány ${gates.length}, mapsToNext ${Math.min(...gaps)}–${Math.max(...gaps)}; zrušená spojení ` +
        `${cutTouching} (z toho vnitřní ${cutInner}); stezka uvnitř ${pct(trailMaps, n)}`,
    );
    console.log(`  čas: maska ${(t1 - t0).toFixed(0)} ms, odvodnění ${(t2 - t1).toFixed(0)} ms`);
  }
}

if (worldMode) measureWorld();
else measureWindow();
