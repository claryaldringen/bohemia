import type { BattleSide, BattleState, Fighter } from './battle';
import { MARCH_WATER, marchCellAt, type MarchGrid, type Pos } from './march-grid';
import { WAR } from './rules-war';
import { TICKS_PER_SECOND } from './ticks';

// Toulec, šípy ležící na bojišti a jejich sbírání (docs/design/archery.md – Pravidla 1, 4, 5).
// Hra nesleduje jednotlivé šípy – jen počet v toulci muže a počet ve čtverci bojiště 5 × 5 m
// (`BattleState.arrows`, jen nenulové). Čisté funkce, bez losu; pořadí vždy podle `b.fighters`.

const SQUARE_M = WAR.archery.squareM;
const BOW_TICKS = WAR.combat.bowSeconds * TICKS_PER_SECOND;

/** Klíč čtverce 5 × 5 m (`WAR.archery.squareM`) od počátku mapy – `"i:j"`. */
export function arrowSquare(p: Pos): string {
  return `${Math.floor(p.x / SQUARE_M)}:${Math.floor(p.z / SQUARE_M)}`;
}

/** Šípy v toulci muže: bez luku 0; chybí `quiver` (starší bod boje) – plný toulec. */
export function quiverOf(f: Pick<Fighter, 'bow' | 'quiver'>): number {
  if (!f.bow) return 0;
  return f.quiver ?? WAR.archery.quiver;
}

/**
 * Střílí muž lukem: má luk a aspoň jeden šíp a nesedí na koni (Martin 10. 12. 2026: „Střelci
 * z luků budou vždy pěší“ – jezdec bojuje zblízka, luk a toulec mu zůstanou).
 */
export function canShoot(f: Pick<Fighter, 'bow' | 'quiver'> & { mounted?: boolean }): boolean {
  return f.mounted !== true && quiverOf(f) > 0;
}

/** Šíp, který minul: do čtverce místa dopadu, ve vodě zmizí. Mění `b` na místě. */
export function dropArrow(b: BattleState, grid: MarchGrid, at: Pos): void {
  if ((grid.flags[marchCellAt(grid, at)]! & MARCH_WATER) !== 0) return;
  const key = arrowSquare(at);
  const squares = b.arrows ?? (b.arrows = {});
  squares[key] = (squares[key] ?? 0) + 1;
}

/** Bojuje muž na nohou (ne padlý, ne utečený, ne vzdaný)? */
function onFeet(f: Fighter): boolean {
  return f.state !== 'down' && f.state !== 'fled' && f.state !== 'flee' && f.surrendered !== true;
}

/**
 * Sbírání v taktu (archery.md – Pravidla 5.3): muž s lukem, který stojí (`moved` – pozice se
 * v taktu změnila), nemá plný toulec, nemá odstup a nestřílel (`shot`), sebere jeden šíp ze
 * svého čtverce a dostane odstup jedné rány. V pořadí bojovníků, sbírá i nepřítel.
 */
export function gatherArrows(
  b: BattleState,
  moved: ReadonlySet<string>,
  shot: ReadonlySet<string>,
): void {
  const squares = b.arrows;
  if (!squares) return;
  for (const f of b.fighters) {
    if (!f.bow || f.state !== 'fight' || f.waiting || f.cooldown > 0) continue;
    if (moved.has(f.id) || shot.has(f.id)) continue;
    if (quiverOf(f) >= WAR.archery.quiver) continue;
    const key = arrowSquare(f.pos);
    const there = squares[key] ?? 0;
    if (there <= 0) continue;
    if (there === 1) delete squares[key];
    else squares[key] = there - 1;
    f.quiver = quiverOf(f) + 1;
    f.cooldown = BOW_TICKS;
  }
  if (Object.keys(squares).length === 0) delete b.arrows;
}

/** Co po boji sebrala strana, která bojiště drží. */
export interface FieldSweep {
  side: BattleSide;
  /** Šípy, které zbyly po doplnění toulců (do zásoby vsi / kořist). */
  arrows: number;
  /** Luky padlých obou stran. */
  bows: number;
  /** Kolik šípů dostal který střelec do toulce (id bojovníka). */
  refilled: Map<string, number>;
  /** Komu padlému nebo vzdanému se vzal luk (id bojovníka, v pořadí bojovníků). */
  bowsFrom: string[];
}

/**
 * Po boji (archery.md – Pravidla 5.4): bojiště drží `attackers` útočník, `defenders` a `withdrawn`
 * obránce. Její střelci na nohou si v pořadí bojovníků doplní toulce ze všech šípů bojiště (země
 * a toulce padlých), zbytek a luky padlých obou stran jsou její. Padlý je zabitý (`killed`) – raněný
 * luk i toulec nese dál se svými (výprava, ves – plán luku, Úloha 5a). Vzdaný (`surrendered`, na
 * nohou) o luk i toulec přijde také (Martin 10. 12. 2026: „Ano“ – vítěz mu je vezme jako kořist);
 * `yielded` false – vzdaného nikdo nezajme (výprava končí), nechá si je. Mění `b` (doplněné toulce,
 * prázdné čtverce, padlým a vzdaným bez luku a toulce – podruhé už nic nezbyde); běží-li boj, null.
 */
export function sweepField(b: BattleState, yielded = true): FieldSweep | null {
  if (b.outcome === 'ongoing') return null;
  const side: BattleSide = b.outcome === 'attackers' ? 'attack' : 'defend';
  let pool = 0;
  for (const v of Object.values(b.arrows ?? {})) pool += v;
  delete b.arrows;
  let bows = 0;
  const bowsFrom: string[] = [];
  for (const f of b.fighters) {
    if (!f.bow) continue;
    const fell = f.state === 'down' && f.killed;
    const gaveUp = yielded && f.surrendered === true && f.state !== 'down';
    if (!fell && !gaveUp) continue;
    pool += quiverOf(f);
    bows++;
    bowsFrom.push(f.id);
    f.quiver = 0;
    f.bow = false;
  }
  const refilled = new Map<string, number>();
  for (const f of b.fighters) {
    if (pool <= 0) break;
    if (f.side !== side || !f.bow || !onFeet(f)) continue;
    const need = WAR.archery.quiver - quiverOf(f);
    if (need <= 0) continue;
    const take = Math.min(need, pool);
    f.quiver = quiverOf(f) + take;
    pool -= take;
    refilled.set(f.id, take);
  }
  return { side, arrows: pool, bows, refilled, bowsFrom };
}
