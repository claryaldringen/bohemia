// Měření mezipaměti krajin na disku (docs/code/worker.md – Mezipaměť krajin na disku): krajina
// s vrstvou překážek studená (generování), z disku (nový proces – prázdná paměť) a teplá (LRU).
//   npx tsx packages/server/scripts/measure-landscape-disk.ts [počet průměrných map]
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  cellLandscapeSeed,
  cellSkeletonVersions,
  createSkeletonCache,
  CURRENT_LAYER_VERSIONS,
  generateLandscapeAttempt,
  generateObstacles,
  obstaclesOf,
  rememberObstacles,
  skeletonSlice,
  type LayerVersions,
  type PremiumType,
  type SkeletonSlice,
} from '@bohemia/game';
import { cachedLandscapes, landscapeBytes } from '../src/landscape-cache';
import { openLandscapeDisk, type LandscapeDisk } from '../src/landscape-disk';

interface Case {
  name: string;
  seed: number;
  versions: LayerVersions;
  premium?: PremiumType;
  skeleton?: SkeletonSlice | null;
}

const averages = Number(process.argv[2] ?? 3);
const cases: Case[] = [];
for (let i = 0; i < averages; i++) {
  cases.push({ name: `průměrná ${i + 1}`, seed: 1000 + i, versions: CURRENT_LAYER_VERSIONS });
}
cases.push({
  name: 'prémie soutok',
  seed: 7,
  versions: { ...CURRENT_LAYER_VERSIONS, premium: 1 },
  premium: 'confluence',
});
const cache = createSkeletonCache(4242);
let rivers = 0;
for (let x = -6; x <= 6 && rivers < 3; x++) {
  const slice = skeletonSlice(4242, { x, y: 2 }, cache);
  if (!slice || slice.rivers.length === 0) continue;
  rivers++;
  cases.push({
    name: `kostra s řekou ${x},2`,
    seed: cellLandscapeSeed(4242, { x, y: 2 }),
    versions: cellSkeletonVersions(slice),
    skeleton: slice,
  });
}

const root = mkdtempSync(join(tmpdir(), 'bohemia-measure-disk-'));
const open = (): LandscapeDisk => {
  const disk = openLandscapeDisk({ root, fingerprint: 'measure', maxBytes: 1 << 30 });
  if (!disk) throw new Error('disk se neotevřel');
  return disk;
};
const ms = (from: number): number => performance.now() - from;
const median = (values: number[]): number => [...values].sort((a, b) => a - b)[values.length >> 1]!;
const f = (n: number): string => n.toFixed(n < 10 ? 2 : 0);

console.log(
  'mapa | data MB | soubor MB | generování ms | překážky ms | zápis ms | z disku ms (medián 5) | teplá µs',
);
for (const c of cases) {
  const args = [c.seed, c.versions, c.premium, c.skeleton] as const;
  let t = performance.now();
  const landscape = generateLandscapeAttempt(...args);
  const generate = ms(t);
  t = performance.now();
  const obstacles = generateObstacles(landscape);
  const obstacleMs = ms(t);
  const disk = open();
  // zápis jako ve zdroji krajin (klíč sídla, krajina s vrstvou) – vrstva už je spočítaná
  rememberObstacles(landscape, obstacles);
  t = performance.now();
  cachedLandscapes(1, () => landscape, { disk }).landscapeOf(...args);
  const write = ms(t);
  const loads: number[] = [];
  let warm = 0;
  for (let i = 0; i < 5; i++) {
    const source = cachedLandscapes(
      1,
      () => {
        throw new Error('měla se načíst z disku');
      },
      { disk: open() },
    );
    t = performance.now();
    const loaded = source.landscapeOf(...args);
    obstaclesOf(loaded);
    loads.push(ms(t));
    t = performance.now();
    for (let k = 0; k < 1000; k++) source.landscapeOf(...args);
    warm = ms(t); // 1000 dotazů v ms = µs na dotaz
  }
  const file = readdirSync(disk.dir)
    .map((name) => statSync(join(disk.dir, name)).size)
    .reduce((a, b) => Math.max(a, b), 0);
  rmSync(disk.dir, { recursive: true, force: true });
  console.log(
    [
      c.name,
      f(landscapeBytes(landscape, obstacles) / 1048576),
      f(file / 1048576),
      f(generate),
      f(obstacleMs),
      f(write),
      f(median(loads)),
      f(warm),
    ].join(' | '),
  );
}
rmSync(root, { recursive: true, force: true });
