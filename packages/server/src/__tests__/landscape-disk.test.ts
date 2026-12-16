import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  cellLandscapeSeed,
  cellSkeletonVersions,
  createSkeletonCache,
  CURRENT_LAYER_VERSIONS,
  generateLandscapeAttempt,
  generateObstacles,
  INITIAL_LAYER_VERSIONS,
  obstaclesOf,
  premiumFeaturesOf,
  skeletonSlice,
  type Landscape,
  type LandscapeSource,
  type LayerVersions,
  type PremiumType,
  type SkeletonSlice,
} from '@bohemia/game';
import { cachedLandscapes } from '../landscape-cache';
import {
  findGameSource,
  landscapeCodeFingerprint,
  landscapeDiskConfig,
  openLandscapeDisk,
  type LandscapeDisk,
} from '../landscape-disk';

// Trvalá mezipaměť krajin na disku (docs/code/worker.md – Mezipaměť krajin na disku): krajina
// z disku musí být bitově shodná s vygenerovanou, jinak by se ves počítala jinak po načtení
// z disku než po vygenerování.

const roots: string[] = [];
afterAll(() => {
  for (const root of roots) {
    chmodSync(root, 0o700);
    rmSync(root, { recursive: true, force: true });
  }
});

function tempRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'bohemia-landscape-disk-'));
  roots.push(root);
  return root;
}

function disk(root: string, fingerprint = 'test', maxBytes = 1 << 30): LandscapeDisk {
  const opened = openLandscapeDisk({ root, fingerprint, maxBytes });
  if (opened === null) throw new Error('disk se neotevřel');
  return opened;
}

/** Porovná dvě hodnoty bit po bitu – typovaná pole po bajtech, čísla `Object.is` (-0, NaN). */
function bitwiseDiff(a: unknown, b: unknown, path: string, arrays: { count: number }): string[] {
  if (ArrayBuffer.isView(a) || ArrayBuffer.isView(b)) {
    if (!ArrayBuffer.isView(a) || !ArrayBuffer.isView(b)) return [`${path}: jen jedno je pole`];
    if (a.constructor !== b.constructor) return [`${path}: jiný typ pole`];
    arrays.count++;
    const left = Buffer.from(a.buffer, a.byteOffset, a.byteLength);
    const right = Buffer.from(b.buffer, b.byteOffset, b.byteLength);
    return left.equals(right) ? [] : [`${path}: jiné bajty`];
  }
  if (typeof a === 'number' || typeof b === 'number') {
    return Object.is(a, b) ? [] : [`${path}: ${String(a)} ≠ ${String(b)}`];
  }
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    return a === b ? [] : [`${path}: ${String(a)} ≠ ${String(b)}`];
  }
  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return [`${path}: jiný prototyp`];
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.join('|') !== keysB.join('|')) {
    return [`${path}: klíče ${keysA.join(',')} ≠ ${keysB.join(',')}`];
  }
  const recordA = a as Record<string, unknown>;
  const recordB = b as Record<string, unknown>;
  return keysA.flatMap((k) => bitwiseDiff(recordA[k], recordB[k], `${path}.${k}`, arrays));
}

interface Case {
  seed: number;
  versions: LayerVersions;
  premium?: PremiumType;
  skeleton?: SkeletonSlice | null;
}

/** Políčko světa 4242 s řekou kostry (hledá se od středu – výřez je levný, krajina ne). */
function riverCell(): Case {
  const cache = createSkeletonCache(4242);
  for (let r = 0; r < 12; r++) {
    for (let x = -r; x <= r; x++) {
      for (const y of [-r, r]) {
        const slice = skeletonSlice(4242, { x, y }, cache);
        if (slice && slice.rivers.length > 0) {
          return {
            seed: cellLandscapeSeed(4242, { x, y }),
            versions: cellSkeletonVersions(slice),
            skeleton: slice,
          };
        }
      }
    }
  }
  throw new Error('svět 4242 nemá u středu řeku kostry');
}

describe('mezipaměť krajin na disku – bitově shodná krajina', () => {
  const cases: [string, () => Case][] = [
    ['průměrná krajina, současné verze', () => ({ seed: 1, versions: CURRENT_LAYER_VERSIONS })],
    ['průměrná krajina, verze 1', () => ({ seed: 42, versions: INITIAL_LAYER_VERSIONS })],
    [
      'prémiová krajina (soutok)',
      () => ({
        seed: 7,
        versions: { ...CURRENT_LAYER_VERSIONS, premium: 1 },
        premium: 'confluence',
      }),
    ],
    ['mapa z kostry světa s řekou', riverCell],
  ];

  it.each(cases)(
    '%s – druhý proces ji načte z disku bez generování, krajina i překážky po bitech',
    (_name, make) => {
      const c = make();
      const root = tempRoot();
      const generated: Landscape[] = [];
      const first = cachedLandscapes(
        2,
        (...args) => {
          const landscape = generateLandscapeAttempt(...args);
          generated.push(landscape);
          return landscape;
        },
        { disk: disk(root) },
      );
      first.landscapeOf(c.seed, c.versions, c.premium, c.skeleton);
      expect(generated).toHaveLength(1);
      const original = generated[0]!;

      // nový proces – prázdná paměť, generovat se nesmí
      const second: LandscapeSource = cachedLandscapes(
        2,
        () => {
          throw new Error('krajina se měla načíst z disku');
        },
        { disk: disk(root) },
      );
      const loaded = second.landscapeOf(c.seed, c.versions, c.premium, c.skeleton);
      expect(loaded).not.toBe(original);

      const arrays = { count: 0 };
      expect(bitwiseDiff(loaded, original, 'krajina', arrays)).toEqual([]);
      // vrstva překážek z disku = nově vygenerovaná z původní krajiny
      expect(
        bitwiseDiff(obstaclesOf(loaded), generateObstacles(original), 'překážky', arrays),
      ).toEqual([]);
      expect(arrays.count).toBeGreaterThanOrEqual(3 + 10);
      expect(loaded).toStrictEqual(original);
      if (c.premium) {
        expect(premiumFeaturesOf(loaded)).toStrictEqual(premiumFeaturesOf(original));
      }
    },
    120_000,
  );
});

/** Malá krajina bez vrstvy překážek – rychlé testy chování souborů. */
function tiny(seed: number): Landscape {
  return {
    size: 2,
    cellSizeM: 15,
    heights: new Float32Array([seed, -0, Number.NaN, 1.5]),
    surface: new Uint8Array([0, 1, 2, 1]),
    fertility: new Uint8Array([seed % 100, 2, 3, 4]),
    villageSite: { x: 1, y: 1 },
    stream: [],
    obstacleLayer: null,
  };
}

function counting(root: string | LandscapeDisk): { source: LandscapeSource; calls: number[] } {
  const calls: number[] = [];
  const source = cachedLandscapes(
    1,
    (seed) => {
      calls.push(seed);
      return tiny(seed);
    },
    { disk: typeof root === 'string' ? disk(root) : root },
  );
  return { source, calls };
}

describe('mezipaměť krajin na disku – soubory', () => {
  it('krajina, která vypadla z paměti, se načte z disku místo generování', () => {
    const root = tempRoot();
    const { source, calls } = counting(root);
    source.landscapeOf(1, CURRENT_LAYER_VERSIONS);
    source.landscapeOf(2, CURRENT_LAYER_VERSIONS); // LRU pro 1 – krajina 1 vypadne
    const again = source.landscapeOf(1, CURRENT_LAYER_VERSIONS);
    expect(calls).toEqual([1, 2]);
    expect(Object.is(again.heights[1], -0)).toBe(true);
    expect(Number.isNaN(again.heights[2])).toBe(true);
  });

  it('poškozený soubor = vygenerovat znovu a přepsat', () => {
    const root = tempRoot();
    counting(root).source.landscapeOf(3, CURRENT_LAYER_VERSIONS);
    const sub = readdirSync(root)[0]!;
    const [file] = readdirSync(join(root, sub));
    writeFileSync(join(root, sub, file!), 'poškozeno');
    const broken = counting(root);
    expect(broken.source.landscapeOf(3, CURRENT_LAYER_VERSIONS).heights[0]).toBe(3);
    expect(broken.calls).toEqual([3]);
    // přepsaný soubor jde zase načíst
    const fixed = counting(root);
    fixed.source.landscapeOf(3, CURRENT_LAYER_VERSIONS);
    expect(fixed.calls).toEqual([]);
  });

  it('soubor jiného kódu generátoru (otisk) se nepoužije', () => {
    const root = tempRoot();
    counting(disk(root, 'kód-a')).source.landscapeOf(4, CURRENT_LAYER_VERSIONS);
    const other = counting(disk(root, 'kód-b'));
    other.source.landscapeOf(4, CURRENT_LAYER_VERSIONS);
    expect(other.calls).toEqual([4]);
  });

  it('nedostupná složka hru neshodí – krajina se vygeneruje', () => {
    const root = tempRoot();
    const blocker = join(root, 'soubor');
    writeFileSync(blocker, '');
    expect(openLandscapeDisk({ root: join(blocker, 'pod'), fingerprint: 'x', maxBytes: 1e6 })).toBe(
      null,
    );
    // složka přestane jít zapisovat až za běhu
    const store = disk(join(root, 'ro'));
    chmodSync(store.dir, 0o500);
    const { source, calls } = counting(store);
    expect(source.landscapeOf(5, CURRENT_LAYER_VERSIONS).heights[0]).toBe(5);
    expect(calls).toEqual([5]);
    expect(store.stats.errors).toBe(1);
    chmodSync(store.dir, 0o700);
  });

  it('horní mez složky – nejdéle nepoužité soubory se smažou', () => {
    const root = tempRoot();
    const probe = disk(join(root, 'probe'));
    probe.save('k', { landscape: tiny(0), obstacles: null });
    const fileSize = statSync(join(probe.dir, readdirSync(probe.dir)[0]!)).size;
    const store = disk(join(root, 'mez'), 'test', 4 * fileSize);
    for (let seed = 1; seed <= 12; seed++) {
      store.save(`k${seed}`, { landscape: tiny(seed), obstacles: null });
    }
    const files = readdirSync(store.dir);
    expect(files.length).toBeLessThan(12);
    expect(store.stats.evicted).toBeGreaterThan(0);
    expect(store.load('k12')).not.toBe(null);
    expect(store.load('k1')).toBe(null);
  });
});

describe('otisk kódu generátoru', () => {
  function fakeSource(): string {
    const src = tempRoot();
    mkdirSync(join(src, 'domain', 'landscape', '__tests__'), { recursive: true });
    mkdirSync(join(src, 'application'));
    writeFileSync(join(src, 'domain', 'landscape', 'index.ts'), 'export const A = 1;');
    writeFileSync(join(src, 'domain', 'landscape', '__tests__', 'a.test.ts'), 'test');
    writeFileSync(join(src, 'application', 'cell-landscape.ts'), 'export const B = 1;');
    writeFileSync(join(src, 'application', 'other.ts'), 'export const C = 1;');
    return src;
  }

  it('změna domény nebo krajiny prázdného políčka = jiný otisk; testy a jiné use-casy ne', () => {
    const src = fakeSource();
    const base = landscapeCodeFingerprint(src);
    writeFileSync(join(src, 'domain', 'landscape', '__tests__', 'a.test.ts'), 'jiný test');
    writeFileSync(join(src, 'application', 'other.ts'), 'export const C = 2;');
    expect(landscapeCodeFingerprint(src)).toBe(base);
    writeFileSync(join(src, 'application', 'cell-landscape.ts'), 'export const B = 2;');
    const cell = landscapeCodeFingerprint(src);
    expect(cell).not.toBe(base);
    writeFileSync(join(src, 'domain', 'landscape', 'index.ts'), 'export const A = 2;');
    expect(landscapeCodeFingerprint(src)).not.toBe(cell);
  });

  it('zdroj jádra najde vedle modulu i nahoru od pracovní složky', () => {
    const found = findGameSource('/');
    expect(found).not.toBe(null);
    // modul bez souborové adresy (sestavení webu) – nahoru od `apps/web`
    const web = join(found!, '..', '..', '..', 'apps', 'web');
    expect(findGameSource(web, 'data:text/javascript,')).toBe(found);
    expect(findGameSource('/', 'data:text/javascript,')).toBe(null);
  });
});

describe('landscapeDiskConfig', () => {
  it('výchozí složka v ~/.cache (nebo XDG_CACHE_HOME), off vypne, mez v MB', () => {
    expect(landscapeDiskConfig({ XDG_CACHE_HOME: '/c' })).toEqual({
      root: '/c/bohemia/landscapes',
      maxBytes: 2048 * 1024 * 1024,
    });
    expect(landscapeDiskConfig({ LANDSCAPE_CACHE_DIR: 'off' }).root).toBe(null);
    expect(
      landscapeDiskConfig({ LANDSCAPE_CACHE_DIR: '/x', LANDSCAPE_CACHE_MAX_MB: '64' }),
    ).toEqual({ root: '/x', maxBytes: 64 * 1024 * 1024 });
    expect(() => landscapeDiskConfig({ LANDSCAPE_CACHE_MAX_MB: '1.5' })).toThrow(RangeError);
  });
});
