import {
  generateLandscapeAttempt,
  obstaclesOf,
  rememberObstacles,
  skeletonKey,
  type Landscape,
  type LandscapeSource,
  type ObstacleLayer,
  type LayerVersions,
  type PremiumType,
  type SkeletonSlice,
} from '@bohemia/game';
import { landscapeDiskConfig, landscapeDiskFrom, type LandscapeDisk } from './landscape-disk';

// Mezipaměť krajin sídel pro server: krajina je čistá funkce seedu, verzí vrstev, prémiového typu
// a výřezu kostry, ale její generování trvá 0,3–2 s (s vrstvou překážek) – a ptá se na ni každá
// akce, celý dotaz na ves i každý den vsi ve workeru. V paměti LRU podle počtu a bajtů, pod ní
// volitelně trvalá mezipaměť na disku (`landscape-disk.ts`).

/**
 * Mapa s omezenou velikostí – při přeplnění zahodí nejdéle nepoužitou položku. Volitelně i podle
 * váhy položek (bajty – `maxWeight`): nad ní zahazuje nejdéle nepoužité, nejnovější položka ale
 * zůstane vždy.
 */
export class LruCache<K, V> {
  private readonly entries = new Map<K, { value: V; weight: number }>();
  private limit: number;
  private readonly maxWeight: number;
  private weightSum = 0;

  constructor(capacity: number, maxWeight = Infinity) {
    if (!(capacity >= 1)) throw new RangeError('Mezipaměť musí mít místo aspoň pro 1 položku.');
    if (!(maxWeight > 0)) throw new RangeError('Mez váhy mezipaměti musí být kladná.');
    this.limit = capacity;
    this.maxWeight = maxWeight;
  }

  /** Kolik položek se vejde. */
  get capacity(): number {
    return this.limit;
  }

  /** Součet vah držených položek. */
  get weight(): number {
    return this.weightSum;
  }

  /** Změní velikost; při zmenšení zahodí nejdéle nepoužité položky navíc. */
  resize(capacity: number): void {
    if (!(capacity >= 1)) throw new RangeError('Mezipaměť musí mít místo aspoň pro 1 položku.');
    this.limit = capacity;
    this.trim();
  }

  get size(): number {
    return this.entries.size;
  }

  /** Hodnota klíče (a posun mezi naposledy použité), nebo undefined. */
  get(key: K): V | undefined {
    const entry = this.entries.get(key);
    if (entry === undefined) return undefined;
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  /** Uloží hodnotu s váhou (bajty; výchozí 0 = počítá se jen počet). */
  set(key: K, value: V, weight = 0): void {
    this.remove(key);
    this.entries.set(key, { value, weight });
    this.weightSum += weight;
    this.trim();
  }

  private remove(key: K): void {
    const entry = this.entries.get(key);
    if (entry === undefined) return;
    this.entries.delete(key);
    this.weightSum -= entry.weight;
  }

  private trim(): void {
    while (
      this.entries.size > this.limit ||
      (this.weightSum > this.maxWeight && this.entries.size > 1)
    ) {
      const oldest = this.entries.keys().next();
      if (oldest.done) break;
      this.remove(oldest.value);
    }
  }
}

/** Bajty typovaných polí krajiny a vrstvy překážek (váha v LRU; drobná data os a výřezu ne). */
export function landscapeBytes(landscape: Landscape, obstacles: ObstacleLayer | null): number {
  let bytes = 0;
  for (const value of [...Object.values(landscape), ...Object.values(obstacles ?? {})]) {
    if (ArrayBuffer.isView(value)) bytes += value.byteLength;
  }
  return bytes;
}

function landscapeKey(
  seed: number,
  versions: LayerVersions,
  premium?: PremiumType,
  skeleton?: SkeletonSlice | null,
): string {
  const { terrain, vegetation, fertility, obstacles = 1 } = versions;
  const base = `${seed}|${terrain}.${vegetation}.${fertility}.${obstacles}`;
  // prémiová krajina (typ a verze průchodu) je jiná krajina než průměrná ze stejného seedu;
  // assety se odvozují z typu, verze a výřezu (dorovnání – premium-landscapes.md, Kalibrace),
  // takže je klíč nemusí nést; průměrná mapa s verzí průchodu (odříznutý nováček – dorovnaná
  // assety) má vlastní klíč
  const untyped = versions.premium === undefined ? base : `${base}|-.${versions.premium}`;
  const typed = premium === undefined ? untyped : `${base}|${premium}.${versions.premium ?? 1}`;
  // mapa z kostry (verze vrstvy a výřez) je jiná krajina než suchá ze stejného seedu – sousedé
  // se stejným seedem a verzemi, ale jiným výřezem, dostanou každý svou (suchá mapa: klíč jako dřív)
  const slice = skeletonKey(skeleton ?? null);
  return slice === '' ? typed : `${typed}|${versions.skeleton ?? 0}:${slice}`;
}

export interface CachedLandscapeOptions {
  /** Horní mez paměti podle bajtů typovaných polí krajin a jejich vrstev překážek. */
  maxBytes?: number;
  /**
   * Trvalá mezipaměť na disku (`landscape-disk.ts`): krajina z disku i s vrstvou překážek, jinak
   * vygenerovat, hned spočítat vrstvu překážek a obojí uložit.
   */
  disk?: LandscapeDisk | null;
}

/**
 * Zdroj krajin sídel s LRU mezipamětí. Krajina se po vygenerování nemění (nikdo ji nepřepisuje),
 * proto se vrací stále stejný objekt – a s ním i jeho vrstva překážek (`obstaclesOf` si ji
 * pamatuje podle objektu krajiny a zahodí ji s ním). S diskem jde krajina, která z paměti
 * vypadla, načíst zpět v milisekundách (vrstvu překážek dostane `rememberObstacles`).
 */
export function cachedLandscapes(
  capacity: number,
  generate: LandscapeSource['landscapeOf'] = generateLandscapeAttempt,
  options: CachedLandscapeOptions = {},
): LandscapeSource {
  const cache = new LruCache<string, Landscape>(capacity, options.maxBytes);
  const disk = options.disk ?? null;
  // vrstva překážek hned s krajinou: uloží se na disk a váha v LRU podle bajtů je úplná
  const eager = disk !== null || options.maxBytes !== undefined;
  return {
    landscapeOf(seed, versions, premium, skeleton) {
      const key = landscapeKey(seed, versions, premium, skeleton);
      const cached = cache.get(key);
      if (cached) return cached;
      const stored = disk?.load(`settlement|${key}`) ?? null;
      if (stored !== null) {
        if (stored.obstacles !== null) rememberObstacles(stored.landscape, stored.obstacles);
        cache.set(key, stored.landscape, landscapeBytes(stored.landscape, stored.obstacles));
        return stored.landscape;
      }
      const landscape = generate(seed, versions, premium, skeleton);
      // vsi vrstvu překážek potřebují skoro vždy – spočítat ji teď stojí stejně jako později
      const obstacles = eager ? obstaclesOf(landscape) : null;
      disk?.save(`settlement|${key}`, { landscape, obstacles });
      cache.set(key, landscape, landscapeBytes(landscape, obstacles));
      return landscape;
    },
  };
}

/**
 * Zdroj krajin webu: LRU podle počtu a bajtů a mezipaměť na disku z prostředí
 * (`LANDSCAPE_CACHE_DIR`, `LANDSCAPE_CACHE_MAX_MB`) – založí se až s první krajinou (sestavení
 * webu modul jen importuje). Chybné nastavení nebo nedostupný disk = varování a jen paměť.
 */
export function lazyServerLandscapes(
  capacity: number,
  maxBytes: number,
  env: Readonly<Record<string, string | undefined>>,
  warn: (message: string) => void,
): LandscapeSource {
  let source: LandscapeSource | null = null;
  return {
    landscapeOf(...args) {
      if (source === null) {
        let disk: LandscapeDisk | null = null;
        try {
          disk = landscapeDiskFrom(landscapeDiskConfig(env), warn);
        } catch (error) {
          warn(`mezipaměť krajin na disku vypnutá – ${(error as Error).message}`);
        }
        source = cachedLandscapes(capacity, undefined, { maxBytes, disk });
      }
      return source.landscapeOf(...args);
    },
  };
}
