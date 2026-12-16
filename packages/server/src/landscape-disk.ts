import { createHash, randomBytes } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Deserializer, Serializer } from 'node:v8';
import { constants, zstdCompressSync, zstdDecompressSync } from 'node:zlib';
import type { Landscape, ObstacleLayer } from '@bohemia/game';

// Trvalá mezipaměť krajin na disku (docs/code/worker.md – Mezipaměť krajin na disku): vygenerovaná
// krajina a její vrstva překážek jsou čistá funkce klíče (seed, verze vrstev, prémiový typ, výřez
// kostry) a kódu generátoru – uloží se jednou a další proces nebo další obchůzka vsí je načte
// v milisekundách místo 0,5–2 s generování. Soubor = zstd (s kontrolním součtem) ze serializace V8
// (`node:v8` – typovaná pole, -0, NaN i chybějící a `undefined` vlastnosti beze změny, každé pole
// s vlastním bufferem jako po generování). Do spuštění se generátor mění přímo ve stávající verzi
// vrstvy, proto podsložka nese otisk zdrojového kódu jádra (`landscapeCodeFingerprint`).

/** Formát souboru – zvýšit při změně zápisu (starší soubory se pak nepoužijí a vygenerují znovu). */
const FORMAT = 1;
/** Úroveň zstd – krajina s překážkami je z velké části Float32, vyšší úrovně skoro nezmenší. */
const ZSTD_LEVEL = 3;
/** Výchozí horní mez složky (MB). */
export const LANDSCAPE_DISK_MAX_MB = 2048;
/** Po překročení meze se mažou nejdéle nepoužité soubory až pod tento podíl meze. */
const PRUNE_TO = 0.9;
/** Rozepsané dočasné soubory (spadlý proces) starší než tohle se při úklidu smažou. */
const STALE_TMP_MS = 60 * 60 * 1000;

/** Krajina s vrstvou překážek (null = krajina bez uložené vrstvy). */
export interface StoredLandscape {
  readonly landscape: Landscape;
  readonly obstacles: ObstacleLayer | null;
}

interface DiskRecord {
  format: number;
  fingerprint: string;
  key: string;
  landscape: Landscape;
  obstacles: ObstacleLayer | null;
}

export interface LandscapeDiskStats {
  hits: number;
  misses: number;
  writes: number;
  /** Chyby čtení, zápisu a poškozené soubory – hra jede dál, krajina se vygeneruje. */
  errors: number;
  /** Smazané soubory kvůli horní mezi složky. */
  evicted: number;
}

export interface LandscapeDisk {
  /** Podsložka otisku kódu – soubory jen pro tento kód generátoru. */
  readonly dir: string;
  readonly fingerprint: string;
  readonly maxBytes: number;
  readonly stats: LandscapeDiskStats;
  /** Uložená krajina klíče, nebo null (chybí, poškozená, jiný kód nebo nedostupný disk). */
  load(key: string): StoredLandscape | null;
  /** Uloží krajinu klíče atomicky (dočasný soubor + přejmenování); chyba se jen započítá. */
  save(key: string, entry: StoredLandscape): void;
}

export interface LandscapeDiskOptions {
  /** Kořenová složka mezipaměti (podsložky podle otisku kódu). */
  root: string;
  fingerprint: string;
  maxBytes: number;
  /** Varování (nedostupný disk, poškozený soubor) – posílá se jen 1., 10., 100. … chyba. */
  warn?: (message: string) => void;
}

/**
 * Otevře mezipaměť na disku – založí složku a sečte, kolik zabírá (nad mezí uklidí). Nejde-li
 * složka založit ani přečíst, vrátí null (hra jede s mezipamětí jen v paměti).
 */
export function openLandscapeDisk(options: LandscapeDiskOptions): LandscapeDisk | null {
  const { root, fingerprint, maxBytes } = options;
  const dir = join(root, fingerprint.slice(0, 16));
  const stats: LandscapeDiskStats = { hits: 0, misses: 0, writes: 0, errors: 0, evicted: 0 };
  const fail = (what: string, error: unknown): void => {
    stats.errors++;
    if (Number.isInteger(Math.log10(stats.errors))) {
      const reason = error instanceof Error ? error.message : String(error);
      options.warn?.(
        `mezipaměť krajin na disku: ${what} (${reason}) – chyb celkem ${stats.errors}`,
      );
    }
  };
  try {
    mkdirSync(dir, { recursive: true });
  } catch (error) {
    fail(`složku ${root} nejde založit, jede se bez ní`, error);
    return null;
  }

  /** Soubory všech otisků s velikostí a časem posledního použití. */
  function scan(): { path: string; size: number; used: number }[] {
    const files: { path: string; size: number; used: number }[] = [];
    for (const sub of readdirSync(root, { withFileTypes: true })) {
      if (!sub.isDirectory()) continue;
      const subdir = join(root, sub.name);
      for (const name of readdirSync(subdir)) {
        const path = join(subdir, name);
        try {
          const stat = statSync(path);
          if (stat.isFile()) files.push({ path, size: stat.size, used: stat.mtimeMs });
        } catch {
          // soubor mezitím smazal jiný proces
        }
      }
    }
    return files;
  }

  let bytes = 0;
  /** Smaže nejdéle nepoužité soubory (i jiných otisků), až je složka pod `PRUNE_TO` meze. */
  function prune(now: number): void {
    const files = scan();
    bytes = files.reduce((sum, f) => sum + f.size, 0);
    files.sort((a, b) => a.used - b.used);
    for (const file of files) {
      const stale = file.path.endsWith('.tmp') && now - file.used > STALE_TMP_MS;
      if (!stale && bytes <= maxBytes * PRUNE_TO) continue;
      try {
        unlinkSync(file.path);
        bytes -= file.size;
        if (!file.path.endsWith('.tmp')) stats.evicted++;
      } catch {
        // smazal ho jiný proces
      }
    }
  }

  try {
    prune(Date.now());
  } catch (error) {
    fail(`složku ${root} nejde přečíst, jede se bez ní`, error);
    return null;
  }

  const pathOf = (key: string): string =>
    join(dir, `${createHash('sha256').update(key).digest('hex').slice(0, 40)}.bin`);

  return {
    dir,
    fingerprint,
    maxBytes,
    stats,
    load(key) {
      const path = pathOf(key);
      let file: Buffer;
      try {
        file = readFileSync(path);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') fail(`čtení ${path}`, error);
        stats.misses++;
        return null;
      }
      try {
        const record = decode(file);
        if (record.format !== FORMAT || record.fingerprint !== fingerprint || record.key !== key) {
          throw new Error('soubor patří jinému klíči nebo kódu');
        }
        checkShape(record);
        stats.hits++;
        const now = new Date();
        try {
          // čas použití pro úklid nejdéle nepoužitých
          utimesSync(path, now, now);
        } catch {
          // jen pořadí úklidu
        }
        return { landscape: record.landscape, obstacles: record.obstacles };
      } catch (error) {
        fail(`poškozený soubor ${path} se vygeneruje znovu`, error);
        try {
          unlinkSync(path);
        } catch {
          // zapíše se přes něj
        }
        stats.misses++;
        return null;
      }
    },
    save(key, entry) {
      const path = pathOf(key);
      const tmp = `${path}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
      try {
        const data = encode({ format: FORMAT, fingerprint, key, ...entry });
        writeFileSync(tmp, data);
        renameSync(tmp, path);
        stats.writes++;
        bytes += data.length;
        if (bytes > maxBytes) prune(Date.now());
      } catch (error) {
        fail(`zápis ${path}`, error);
        try {
          unlinkSync(tmp);
        } catch {
          // dočasný soubor nevznikl
        }
      }
    },
  };
}

function encode(record: DiskRecord): Buffer {
  const serializer = new Serializer();
  serializer.writeHeader();
  serializer.writeValue(record);
  return zstdCompressSync(serializer.releaseBuffer(), {
    params: {
      [constants.ZSTD_c_compressionLevel]: ZSTD_LEVEL,
      [constants.ZSTD_c_checksumFlag]: 1,
    },
  });
}

function decode(file: Buffer): DiskRecord {
  const deserializer = new Deserializer(zstdDecompressSync(file));
  deserializer.readHeader();
  return deserializer.readValue() as DiskRecord;
}

/** Pojistka nad kontrolním součtem zstd: krajina i vrstva mají pole čekaných typů a délek. */
function checkShape(record: DiskRecord): void {
  const l = record.landscape;
  const cells = l.size * l.size;
  const ok =
    l.heights instanceof Float32Array &&
    l.heights.length === cells &&
    l.surface instanceof Uint8Array &&
    l.surface.length === cells &&
    l.fertility instanceof Uint8Array &&
    l.fertility.length === cells &&
    Array.isArray(l.stream);
  if (!ok) throw new Error('krajina nemá čekaný tvar');
  const o = record.obstacles;
  if (o === null) return;
  if (!(
    o.id instanceof Uint32Array &&
    o.id.length === o.count &&
    o.tileStart.length === cells + 1
  )) {
    throw new Error('vrstva překážek nemá čekaný tvar');
  }
}

/**
 * Otisk kódu, ze kterého krajina vzniká: sha256 všech zdrojových souborů domény herního jádra
 * (bez testů) a `application/cell-landscape.ts` (krajina prázdného políčka). Generátor krajiny
 * zasahuje i do pravidel vsi (pásmo srovnatelnosti, prémiové kontroly cest), proto celá doména –
 * jiný kód = jiná podsložka, staré soubory dožijí úklidem podle meze složky.
 */
export function landscapeCodeFingerprint(gameSrc: string): string {
  const files: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== '__tests__') walk(path);
      } else if (!entry.name.endsWith('.test.ts')) {
        files.push(path);
      }
    }
  };
  walk(join(gameSrc, 'domain'));
  files.push(join(gameSrc, 'application', 'cell-landscape.ts'));
  const hash = createHash('sha256').update(`format ${FORMAT}\0`);
  for (const path of files.map((f) => relative(gameSrc, f)).sort()) {
    hash
      .update(`${path}\0`)
      .update(readFileSync(join(gameSrc, path)))
      .update('\0');
  }
  return hash.digest('hex');
}

const LANDSCAPE_INDEX = join('domain', 'landscape', 'index.ts');

/**
 * Zdrojový kód herního jádra (`packages/game/src`) – vedle tohoto modulu (worker přes tsx), jinak
 * nahoru od pracovní složky procesu (web – `next dev` i `next start` běží v `apps/web`). Bez
 * zdrojů (sestavení zkopírované jinam) null – otisk kódu nejde spočítat.
 */
export function findGameSource(
  cwd: string = process.cwd(),
  moduleUrl: string = import.meta.url,
): string | null {
  const candidates: string[] = [];
  try {
    candidates.push(resolve(dirname(fileURLToPath(moduleUrl)), '..', '..', 'game', 'src'));
  } catch {
    // modul bez souborové adresy (sestavení)
  }
  // turbopackIgnore: sestavení webu by jinak do výstupu trasovalo celý projekt
  for (let dir = resolve(/*turbopackIgnore: true*/ cwd), i = 0; i < 8; i++, dir = dirname(dir)) {
    candidates.push(join(dir, 'packages', 'game', 'src'));
    if (dirname(dir) === dir) break;
  }
  return candidates.find((c) => existsSync(join(c, LANDSCAPE_INDEX))) ?? null;
}

/** Nastavení mezipaměti na disku z prostředí (`LANDSCAPE_CACHE_DIR`, `LANDSCAPE_CACHE_MAX_MB`). */
export interface LandscapeDiskConfig {
  /** null = vypnuto (`LANDSCAPE_CACHE_DIR=off`). */
  root: string | null;
  maxBytes: number;
}

/**
 * `LANDSCAPE_CACHE_DIR` – složka (výchozí `$XDG_CACHE_HOME/bohemia/landscapes`, jinak
 * `~/.cache/bohemia/landscapes`), `off` = vypnuto; `LANDSCAPE_CACHE_MAX_MB` – horní mez složky
 * (výchozí `LANDSCAPE_DISK_MAX_MB`, nejméně 16). Neplatná hodnota = chyba (česky).
 */
export function landscapeDiskConfig(
  env: Readonly<Record<string, string | undefined>>,
): LandscapeDiskConfig {
  const rawMb = env.LANDSCAPE_CACHE_MAX_MB?.trim();
  const mb = rawMb ? Number(rawMb) : LANDSCAPE_DISK_MAX_MB;
  if (!Number.isInteger(mb) || mb < 16) {
    throw new RangeError(`LANDSCAPE_CACHE_MAX_MB musí být celé číslo od 16, je „${rawMb}“.`);
  }
  const raw = env.LANDSCAPE_CACHE_DIR?.trim();
  const cacheHome = env.XDG_CACHE_HOME?.trim() || join(homedir(), '.cache');
  const root = raw === 'off' ? null : resolve(raw ? raw : join(cacheHome, 'bohemia', 'landscapes'));
  return { root, maxBytes: mb * 1024 * 1024 };
}

/**
 * Mezipaměť krajin na disku pro vstupní bod: složka z nastavení, otisk zdrojového kódu jádra.
 * Vypnutá, bez zdrojů jádra nebo s nedostupnou složkou vrátí null (s varováním) – hra jede dál.
 */
export function landscapeDiskFrom(
  config: LandscapeDiskConfig,
  warn: (message: string) => void,
  gameSrc: string | null = findGameSource(),
): LandscapeDisk | null {
  if (config.root === null) return null;
  if (gameSrc === null) {
    warn('mezipaměť krajin na disku vypnutá – zdrojový kód herního jádra nenalezen (otisk kódu)');
    return null;
  }
  let fingerprint: string;
  try {
    fingerprint = landscapeCodeFingerprint(gameSrc);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    warn(`mezipaměť krajin na disku vypnutá – otisk kódu nejde spočítat (${reason})`);
    return null;
  }
  return openLandscapeDisk({ root: config.root, fingerprint, maxBytes: config.maxBytes, warn });
}
