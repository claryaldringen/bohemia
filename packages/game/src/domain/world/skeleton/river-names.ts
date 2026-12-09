import { deriveSeed } from '../../landscape/random';
import type { GridCell } from '../../village/people/world-grid';
import { riverWidthM, worldDrainage } from './drainage';
import { cellHash } from './hash';
import { RIVER_NAME_EXCLUDED, RIVER_NAME_ROOTS, RIVER_NAME_SUFFIXES } from './river-names-data';
import { worldMask } from './world-mask';

// Jména řek (world-skeleton.md – Jména řek, Martin 9. 12. 2026): jedno jméno na tok od pramene;
// na soutoku pokračuje jméno většího toku (větší povodí, remíza N, E, S, W jako hlavní přítok
// v popisu světa), menší tok tam končí. Jméno = kořen + přípona (`river-names-data.ts`) losované
// hashem seedu světa a pramene, v jednom světě se neopakuje. Kostra se jen čte; počítá se jednou
// na seed (mezipaměť po seedu) – jen celá čísla, server i prohlížeč stejně.

/** Tok – jedno jméno od pramene po soutok s větším tokem nebo po výtok z kotliny (průlom). */
export interface RiverCourse {
  readonly name: string;
  /** Políčka toku po proudu – první je pramen (žádná řeka do něj nepřitéká). */
  readonly cells: readonly GridCell[];
}

/** Jména řek jednoho světa. */
export interface WorldRiverNames {
  readonly worldSeed: number;
  /** Toky od největšího (povodí na konci toku), remíza podle pramene (y, x). */
  readonly courses: readonly RiverCourse[];
  /** Jméno řeky, která políčkem teče (odtéká z něj); null = políčkem řeka neteče. */
  nameAt(cell: GridCell): string | null;
  /** Toky, které na políčku končí – vlévají se do většího (od největšího povodí); jinak []. */
  endingAt(cell: GridCell): readonly string[];
}

/** Pád jména řeky ve větě – 1., 2., 4. a 7. pád. */
export type RiverNameForm = 'nom' | 'gen' | 'acc' | 'ins';

/** Koncovky tří vzorů jmen (ženský rod na -a, na -e a přídavné jméno na -á). */
const ENDINGS: Readonly<Record<string, Readonly<Record<RiverNameForm, string>>>> = {
  a: { nom: 'a', gen: 'y', acc: 'u', ins: 'ou' },
  e: { nom: 'e', gen: 'e', acc: 'i', ins: 'í' },
  á: { nom: 'á', gen: 'é', acc: 'ou', ins: 'ou' },
};

/**
 * Jméno řeky v pádu – mění se jen koncovka posledního slova (Brodava – Brodavy, Lipice – Lipici,
 * Lipná – Lipné); přívlastek Horní, Dolní… se v těchto pádech nemění.
 */
export function riverNameForm(name: string, form: RiverNameForm): string {
  const endings = ENDINGS[name.slice(-1)];
  return endings === undefined ? name : `${name.slice(0, -1)}${endings[form]}`;
}

/** Přívlastky, když by jednoduchá jména došla (svět s víc toky než jmen) – v pádech se nemění. */
const OVERFLOW_PREFIXES = ['Horní', 'Dolní', 'Zadní', 'Přední'] as const;

let candidates: readonly string[] | null = null;

/** Všechna jména z kořenů a přípon v pevném pořadí (kořen po kořeni), bez vyřazených. */
export function riverNameCandidates(): readonly string[] {
  if (candidates !== null) return candidates;
  const excluded = new Set(RIVER_NAME_EXCLUDED);
  const out: string[] = [];
  for (const root of RIVER_NAME_ROOTS) {
    for (const suffix of RIVER_NAME_SUFFIXES) {
      if (root.slice(-1) === suffix[0]) continue;
      const stem = root.endsWith('r') && suffix === 'ice' ? `${root.slice(0, -1)}ř` : root;
      const name = `${stem}${suffix}`;
      if (!excluded.has(name)) out.push(name);
    }
  }
  candidates = Object.freeze(out);
  return candidates;
}

/** Pokusy o jméno hashem, než se vezme první volné po řadě. */
const HASH_TRIES = 16;

/** Sousedé N, E, S, W – pořadí remízy hlavního přítoku. */
const NESW: readonly (readonly [dx: number, dy: number])[] = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
];

function computeRiverNames(worldSeed: number): WorldRiverNames {
  const drainage = worldDrainage(worldSeed);
  const { minX, maxX, minY, maxY } = worldMask(worldSeed).outer;
  const width = maxX - minX + 1;
  const count = width * (maxY - minY + 1);
  const indexOf = (x: number, y: number): number =>
    x < minX || x > maxX || y < minY || y > maxY ? -1 : (y - minY) * width + (x - minX);
  const xOf = (i: number): number => (i % width) + minX;
  const yOf = (i: number): number => Math.floor(i / width) + minY;
  const cellOf = (i: number): GridCell => Object.freeze({ x: xOf(i), y: yOf(i) });

  const upstream = new Int32Array(count);
  const river = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    upstream[i] = drainage.upstream({ x: xOf(i), y: yOf(i) });
    if (riverWidthM(upstream[i] as number) !== null) river[i] = 1;
  }

  /** Přítoky s řekou, které do políčka `i` odtékají, v pořadí N, E, S, W. */
  const inflowsOf = (i: number): number[] => {
    const x = xOf(i);
    const y = yOf(i);
    const out: number[] = [];
    for (const [dx, dy] of NESW) {
      const j = indexOf(x + dx, y + dy);
      if (j < 0 || river[j] !== 1) continue;
      const target = drainage.drain({ x: x + dx, y: y + dy });
      if (target !== null && target.x === x && target.y === y) out.push(j);
    }
    return out;
  };

  // hlavní přítok – největší povodí, remíza N, E, S, W (první vyhrává); −1 = pramen
  const main = new Int32Array(count).fill(-1);
  const sources: number[] = [];
  for (let i = 0; i < count; i++) {
    if (river[i] !== 1) continue;
    let best = -1;
    for (const j of inflowsOf(i)) {
      if (best === -1 || (upstream[j] as number) > (upstream[best] as number)) best = j;
    }
    main[i] = best;
    if (best === -1) sources.push(i);
  }

  // tok od pramene po proudu, dokud je políčko po proudu řekou a tok je jeho hlavním přítokem
  const chains = sources.map((source) => {
    const chain = [source];
    let at = source;
    for (;;) {
      const target = drainage.drain({ x: xOf(at), y: yOf(at) });
      const j = target === null ? -1 : indexOf(target.x, target.y);
      if (j < 0 || river[j] !== 1 || main[j] !== at) break;
      chain.push(j);
      at = j;
    }
    return chain;
  });
  const endSize = (chain: readonly number[]): number =>
    upstream[chain[chain.length - 1]!] as number;
  chains.sort(
    (a, b) => endSize(b) - endSize(a) || yOf(a[0]!) - yOf(b[0]!) || xOf(a[0]!) - xOf(b[0]!),
  );

  // jména – hash seedu světa a pramene, obsazené jméno zkusí znovu, pak první volné po řadě
  const pool = riverNameCandidates();
  const base = deriveSeed(worldSeed, 'river-names');
  const used = new Set<string>();
  const pick = (source: number): string => {
    const x = xOf(source);
    const y = yOf(source);
    const round = Math.floor(used.size / pool.length);
    const prefix =
      round === 0 ? '' : `${OVERFLOW_PREFIXES[(round - 1) % OVERFLOW_PREFIXES.length]} `;
    let index = 0;
    for (let attempt = 0; attempt < HASH_TRIES; attempt++) {
      index = cellHash(base, attempt, x, y) % pool.length;
      if (!used.has(`${prefix}${pool[index]}`)) break;
    }
    for (let k = 0; k < pool.length; k++) {
      const name = `${prefix}${pool[(index + k) % pool.length]}`;
      if (!used.has(name)) return name;
    }
    throw new RangeError('Jména řek došla.');
  };

  const nameIndex = new Int32Array(count).fill(-1);
  const names: string[] = [];
  const courses = chains.map((chain) => {
    const name = pick(chain[0]!);
    used.add(name);
    for (const i of chain) nameIndex[i] = names.length;
    names.push(name);
    return Object.freeze({ name, cells: Object.freeze(chain.map(cellOf)) });
  });

  const nameOf = (i: number): string | null => (i < 0 ? null : (names[nameIndex[i]!] ?? null));
  return Object.freeze({
    worldSeed,
    courses: Object.freeze(courses),
    nameAt: (cell: GridCell): string | null => nameOf(indexOf(cell.x, cell.y)),
    endingAt: (cell: GridCell): readonly string[] => {
      const i = indexOf(cell.x, cell.y);
      if (i < 0 || river[i] !== 1) return Object.freeze([]);
      const ending = inflowsOf(i)
        .filter((j) => j !== main[i])
        // stabilní řazení – remíza zůstane v pořadí N, E, S, W
        .sort((a, b) => (upstream[b] as number) - (upstream[a] as number));
      return Object.freeze(ending.map((j) => nameOf(j) as string));
    },
  } satisfies WorldRiverNames);
}

/** Mezipaměť jmen po seedech světa – server zná jen jeden seed. */
const namesCache = new Map<number, WorldRiverNames>();
/** Strop mezipaměti (seedy světa) – pak se vyprázdní. */
const CACHE_LIMIT = 8;

/** Jména řek světa seedu – s mezipamětí po seedu; objekt je sdílený. */
export function riverNames(worldSeed: number): WorldRiverNames {
  const cached = namesCache.get(worldSeed);
  if (cached !== undefined) return cached;
  const names = computeRiverNames(worldSeed);
  if (namesCache.size >= CACHE_LIMIT) namesCache.clear();
  namesCache.set(worldSeed, names);
  return names;
}

/** Jméno řeky, která políčkem `cell` teče; null = políčkem řeka neteče. */
export function riverNameAt(worldSeed: number, cell: GridCell): string | null {
  return riverNames(worldSeed).nameAt(cell);
}
