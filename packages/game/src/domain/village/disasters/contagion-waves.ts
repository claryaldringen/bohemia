// Vlny nákaz přes svět (disasters.md – Nákazy a sarančata; plán 2026-12-04-plagues.md – Rozhodnutí
// plánu, body 3, 4 a 13): čisté funkce seedu nákaz světa a políčka mapy – vzor `yearWeather`
// a `yearTornadoes`. Seed nákaz zná jen server, takže vlny se počítají jen tam; ves nese kopii
// seedu se svým políčkem a spočítá vlny na své mapě sama.
//
// Rámec vln (world-skeleton.md – Hranice po horách, Rozhodnutí plánu 12): ves nese jen seed nákaz,
// ne seed světa, takže tvar hranice po horách nezná – vlny běží v kruhu `WORLD_BORDER.frameMaps`
// (největší poloměr vnitřku), který celý vnitřek každého světa obsahuje. Mor vstoupí z bodu na
// kružnici rámce (na hranici nebo za ní), sarančata letí od strany rámce.

import { dateOfDayIndex, dayIndexOf, isLeapYear, TOTAL_GAME_DAYS } from '../../calendar';
import { detCos, detSin } from '../../landscape/det-math';
import { createRandom, deriveSeed, type Random } from '../../landscape/random';
import { WORLD_BORDER } from '../../world/rules-world';
import { GRID_STEPS, type GridCell } from '../people/world-grid';
import { CATTLE_PLAGUE, LOCUSTS, PLAGUE } from '../rules/rules-contagion';
import type {
  CattlePlagueWave,
  ContagionMap,
  LocustSide,
  LocustSwarm,
} from '../types/types-contagion';

/** Zamoření mapy – den příchodu vlny (`from`) a první den po zamoření (`until`). */
export interface InfestedWindow {
  from: number;
  until: number;
}

/**
 * Seed nákaz světa (Rozhodnutí plánu, bod 2) – z hlavního seedu světa jako `cellWeatherSeed`, bez
 * nové tabulky. Jen server – seed světa klient nezná.
 */
export function contagionSeed(worldSeed: number): number {
  return deriveSeed(worldSeed, 'contagion');
}

/**
 * Kopie seedu nákaz s políčkem mapy pro ves (`VillageState.contagion` – úložiště ji dá při
 * načtení, `VillageRepository.contagionOf`). Sídlo bez políčka světa (odříznutý nováček) null –
 * nákazy ho nezasáhnou, dokud se nepřipojí (newcomers.md – místní mřížka není mapa světa).
 */
export function contagionMapAt(worldSeed: number, cell: GridCell | null): ContagionMap | null {
  return cell === null ? null : { seed: contagionSeed(worldSeed), x: cell.x, y: cell.y };
}

/** Poloměr rámce vln v mapách – kruh, ve kterém leží vnitřek každého světa. */
const R = WORLD_BORDER.frameMaps;
/** Roky běhu světa (1. 1. 500 – 31. 12. 1499) – mimo ně vlny nejsou. */
const FIRST_YEAR = dateOfDayIndex(0).year;
const LAST_YEAR = dateOfDayIndex(TOTAL_GAME_DAYS - 1).year;
/** Nejdelší vzdálenost dvou políček uvnitř rámce – průměr rámce v mapách. */
const WORLD_SPAN_MAPS = 2 * R;
/**
 * Kolik let zpět může zasahovat vlna dobytčího moru: přejde svět nejvýš za `WORLD_SPAN_MAPS ÷
 * mapsPerDay` dní a poslední mapa je pak zamořená `infestedDays`.
 */
const CATTLE_LOOKBACK_YEARS = Math.ceil(
  (Math.floor(WORLD_SPAN_MAPS / CATTLE_PLAGUE.mapsPerDay) + CATTLE_PLAGUE.infestedDays) / 365,
);
/** Čelo roje přeletí rámec za tolik dní (od strany rámce k protější). */
const LOCUST_CROSS_DAYS = Math.floor(WORLD_SPAN_MAPS / LOCUSTS.mapsPerDay);
/** Pevné pořadí stran – mění se jen s novou verzí pravidel (jinak se změní nálety všech světů). */
const LOCUST_SIDES: readonly LocustSide[] = ['N', 'E', 'S', 'W'];
const NO_WAVES: readonly CattlePlagueWave[] = Object.freeze([]);

/** Vlny a nálety podle seedu a roku – drží jen čisté výsledky, žádný stav vsi. */
const cattleMemo = new Map<string, readonly CattlePlagueWave[]>();
const locustMemo = new Map<string, LocustSwarm | null>();
const MEMO_LIMIT = 4096;

function inWorldYears(year: number): boolean {
  return Number.isInteger(year) && year >= FIRST_YEAR && year <= LAST_YEAR;
}

/**
 * Políčko v rámci vln (kruh `WORLD_BORDER.frameMaps`) – za ním vlny nejsou. Vsi leží jen uvnitř
 * hranice světa, a ta je celá v rámci.
 */
function insideFrame(cell: GridCell): boolean {
  return cell.x * cell.x + cell.y * cell.y <= R * R;
}

/** Celočíselná odmocnina (dolů) – vzdálenost v mapách bez `Math.hypot`. */
function isqrt(n: number): number {
  let r = Math.floor(Math.sqrt(n));
  while (r * r > n) r--;
  while ((r + 1) * (r + 1) <= n) r++;
  return r;
}

/** `u` na celou mocninu násobením – přesné a stejné na každém stroji. */
function powInt(u: number, exponent: number): number {
  let p = 1;
  for (let i = 0; i < exponent; i++) p *= u;
  return p;
}

/** Políčko kružnice rámce pod úhlem `angle` od středu – oříznuté k nule, takže leží v rámci. */
function borderCell(angle: number): GridCell {
  let x = Math.trunc(R * detCos(angle)) + 0;
  let y = Math.trunc(R * detSin(angle)) + 0;
  while (x * x + y * y > R * R) {
    if (Math.abs(x) >= Math.abs(y)) x -= Math.sign(x);
    else y -= Math.sign(y);
  }
  return { x, y };
}

function remember<T>(memo: Map<string, T>, key: string, value: T): T {
  if (memo.size >= MEMO_LIMIT) memo.clear();
  memo.set(key, value);
  return value;
}

/** Jedna vlna – vždy stejný počet losů (den, úhel vstupu, poloměr). */
function drawCattleWave(random: Random, firstDay: number, days: number): CattlePlagueWave {
  const start = firstDay + Math.floor(random.next() * days);
  const entry = borderCell(random.next() * 2 * Math.PI);
  const { min, max } = CATTLE_PLAGUE.radiusMaps;
  const radius =
    min + Math.floor((max - min + 1) * powInt(random.next(), CATTLE_PLAGUE.radiusSkew));
  return Object.freeze({ start, entry: Object.freeze(entry), radius });
}

/**
 * Vlny dobytčího moru, které vjedou do světa v roce `year` (Rozhodnutí plánu, bod 4): počet
 * v průměru `wavesPerYear`, každá v den roku, na políčku kružnice rámce pod úhlem a s poloměrem
 * `radiusMaps` (malé vlny častěji – `radiusSkew`), vše ze seedu nákaz; seřazené podle dne
 * vjezdu. Mimo roky běhu světa nic. Vrácené pole je sdílené a zmrazené.
 */
export function cattlePlagueWaves(seed: number, year: number): readonly CattlePlagueWave[] {
  if (!inWorldYears(year)) return NO_WAVES;
  const key = `${seed}:${year}`;
  const known = cattleMemo.get(key);
  if (known) return known;
  const random = createRandom(deriveSeed(seed, 'cattle:' + year));
  const whole = Math.floor(CATTLE_PLAGUE.wavesPerYear);
  const count = whole + (random.next() < CATTLE_PLAGUE.wavesPerYear - whole ? 1 : 0);
  const firstDay = dayIndexOf({ year, month: 1, day: 1 });
  const days = isLeapYear(year) ? 366 : 365;
  const waves: CattlePlagueWave[] = [];
  for (let i = 0; i < count; i++) waves.push(drawCattleWave(random, firstDay, days));
  waves.sort((a, b) => a.start - b.start);
  return remember(cattleMemo, key, Object.freeze(waves));
}

/**
 * Zamoření políčka vlnou: vlna přijde v den `start + vzdálenost ÷ mapsPerDay` (vzdálenost od
 * vstupu v mapách celočíselně) a mapa je zamořená `infestedDays`. Mimo poloměr vlny null.
 */
export function cattleWaveWindow(wave: CattlePlagueWave, cell: GridCell): InfestedWindow | null {
  if (!insideFrame(cell)) return null;
  const dx = cell.x - wave.entry.x;
  const dy = cell.y - wave.entry.y;
  const d2 = dx * dx + dy * dy;
  if (d2 > wave.radius * wave.radius) return null;
  const from = wave.start + Math.floor(isqrt(d2) / CATTLE_PLAGUE.mapsPerDay);
  return { from, until: from + CATTLE_PLAGUE.infestedDays };
}

/** Okno vlny, které obsahuje den `day` – při souběhu dvou vln to, které přišlo dřív. */
function windowOn(
  seed: number,
  day: number,
  yearsAhead: number,
  windowOf: (wave: CattlePlagueWave) => InfestedWindow | null,
): InfestedWindow | null {
  const year = dateOfDayIndex(day).year;
  let found: InfestedWindow | null = null;
  for (let y = year - CATTLE_LOOKBACK_YEARS; y <= year + yearsAhead; y++) {
    for (const wave of cattlePlagueWaves(seed, y)) {
      const window = windowOf(wave);
      if (!window || day < window.from || day >= window.until) continue;
      if (!found || window.from < found.from) found = window;
    }
  }
  return found;
}

/**
 * Zamoření mapy v den `day` (disasters.md – Dobytčí mor): den příchodu vlny a první den po
 * zamoření, nebo null. Projde vlny letošní a loňské (vlna přejde svět za méně než rok).
 */
export function cattlePlagueAt(seed: number, cell: GridCell, day: number): InfestedWindow | null {
  if (!insideFrame(cell)) return null;
  return windowOn(seed, day, 0, (wave) => cattleWaveWindow(wave, cell));
}

/**
 * Je dobytčí mor na mapě nebo sousední mapě? – reakce vesničanů (Rozhodnutí plánu, bod 6): když
 * vlna zamoří vlastní mapu, od `warnDays` před příchodem do konce zamoření; když jen sousední
 * mapu (okraj vlny), po dobu zamoření sousedních map. Jinak null.
 */
export function cattlePlagueNear(seed: number, cell: GridCell, day: number): InfestedWindow | null {
  if (!insideFrame(cell)) return null;
  return windowOn(seed, day, 1, (wave) => {
    const own = cattleWaveWindow(wave, cell);
    if (own) return { from: own.from - CATTLE_PLAGUE.warnDays, until: own.until };
    let near: InfestedWindow | null = null;
    for (const step of Object.values(GRID_STEPS)) {
      const window = cattleWaveWindow(wave, { x: cell.x + step.x, y: cell.y + step.y });
      if (!window) continue;
      near = near
        ? { from: Math.min(near.from, window.from), until: Math.max(near.until, window.until) }
        : window;
    }
    return near;
  });
}

/**
 * Rok vlny moru do celého světa (Rozhodnutí plánu, bod 3): každý rok s šancí `waveChance`
 * ze seedu nákaz – mezery mezi vlnami se liší.
 */
export function plagueWaveYear(seed: number, year: number): boolean {
  return createRandom(deriveSeed(seed, 'plague:' + year)).next() < PLAGUE.waveChance;
}

/**
 * Nese karavana s klíčem `key`, která vjela do světa v roce `year`, mor? V roce vlny každá
 * s šancí `caravanShare` – los podle klíče (Rozhodnutí plánu, bod 3).
 */
export function isPlagueCaravan(seed: number, key: string, year: number): boolean {
  if (!plagueWaveYear(seed, year)) return false;
  return createRandom(deriveSeed(seed, 'plague-caravan:' + key)).next() < PLAGUE.caravanShare;
}

/**
 * Nálet sarančat roku (Rozhodnutí plánu, bod 13), nebo null: rok s šancí `worldChance`, strana
 * rámce a den, kdy čelo vjede do světa – tak, aby přílet na každou mapu padl do okna `arrival`.
 * Pevné pořadí losů (nálet, strana, den). Mimo roky běhu světa null.
 */
export function locustSwarm(seed: number, year: number): LocustSwarm | null {
  if (!inWorldYears(year)) return null;
  const key = `${seed}:${year}`;
  const known = locustMemo.get(key);
  if (known !== undefined) return known;
  const random = createRandom(deriveSeed(seed, 'locusts:' + year));
  const comes = random.next() < LOCUSTS.worldChance;
  const sideDraw = random.next();
  const startDraw = random.next();
  if (!comes) return remember(locustMemo, key, null);
  const from = dayIndexOf({ year, ...LOCUSTS.arrival.from });
  const to = dayIndexOf({ year, ...LOCUSTS.arrival.to });
  const side = LOCUST_SIDES[Math.floor(sideDraw * LOCUST_SIDES.length)]!;
  const start = from + Math.floor(startDraw * (to - from - LOCUST_CROSS_DAYS + 1));
  return remember(locustMemo, key, Object.freeze({ year, side, start }));
}

/** Vzdálenost políčka od strany rámce, ze které roj letí (v mapách). */
function sideDistance(side: LocustSide, cell: GridCell): number {
  switch (side) {
    case 'N':
      return R - cell.y;
    case 'S':
      return R + cell.y;
    case 'E':
      return R - cell.x;
    case 'W':
      return R + cell.x;
  }
}

/**
 * Den, kdy roj na mapě sedne (Rozhodnutí plánu, bod 13): přílet `start + vzdálenost od strany ÷
 * mapsPerDay`, sedne s šancí `landChance` (los podle roku a políčka). Null, když letos nálet
 * není, roj přeletí, nebo je políčko za rámcem.
 */
export function locustLanding(seed: number, cell: GridCell, year: number): number | null {
  const swarm = locustSwarm(seed, year);
  if (!swarm || !insideFrame(cell)) return null;
  const draw = createRandom(deriveSeed(seed, `locust-land:${year}:${cell.x},${cell.y}`)).next();
  if (draw >= LOCUSTS.landChance) return null;
  return swarm.start + Math.floor(sideDistance(swarm.side, cell) / LOCUSTS.mapsPerDay);
}
