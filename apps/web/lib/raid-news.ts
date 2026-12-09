import { heardRaids, type Direction8, type GridCell, type Tiding } from '@bohemia/game';
import { DIRECTION_NAMES } from './trade-names';
import { plural } from './village-format';

// Zprávy o přepadení karavan v rozhraní (news.md – Co hráč vidí; plán zpráv – Úloha 8): kde to
// bylo od vsi („3 mapy na západ“) a přepadení, o kterých hráč ví, pro upozornění. Čistý modul –
// smí i do prohlížeče.

/** tan 22,5° – hranice mezi stranou a šikmým směrem. */
const OCTANT = 0.414_213_56;

/** Směr z políčka `from` na `to` v osmi stranách (sever +y, východ +x); stejné políčko null. */
export function cellDirection(from: GridCell, to: GridCell): Direction8 | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 0) return null;
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  const ns = dy > 0 ? 'N' : 'S';
  const ew = dx > 0 ? 'E' : 'W';
  if (ax <= ay * OCTANT) return ns;
  if (ay <= ax * OCTANT) return ew;
  return `${ns}${ew}` as Direction8;
}

/**
 * Kde přepadení na políčku `raid` bylo od vsi na políčku `village` (news.md – Co hráč vidí, návrh
 * Clauda): „ – 3 mapy na západ“ (mapy Čebyševovou vzdáleností jako cesta uprchlého kupce), na mapě
 * vsi „ – na mapě vsi“; ves bez polohy ve světě (odříznutá) prázdné.
 */
export function raidWhere(village: GridCell | null | undefined, raid: GridCell): string {
  if (!village) return '';
  const direction = cellDirection(village, raid);
  if (direction === null) return ' – na mapě vsi';
  const maps = Math.max(Math.abs(raid.x - village.x), Math.abs(raid.y - village.y));
  return ` – ${maps} ${plural(maps, 'mapa', 'mapy', 'map')} na ${DIRECTION_NAMES[direction].name}`;
}

/** Přepadení, o kterém hráč ví – pro upozornění (`VillageView.raidNews`). */
export interface RaidNewsItem {
  /** Klíč zprávy (`tidingKey`) – upozornění jednou za přepadení. */
  key: string;
  /** Ves hráče, kam zpráva došla první. */
  villageId: string;
  /** Kde to bylo od té vsi (`raidWhere`). */
  where: string;
}

/**
 * Přepadení, o kterých vsi hráče vědí v den `day` (`heardRaids` – každé jednou, ves, kam zpráva
 * došla první), s místem od té vsi. Vsi v pořadí přepínače.
 */
export function raidNews(
  villages: readonly { id: string; cell: GridCell | null; tidings?: readonly Tiding[] }[],
  day: number,
): RaidNewsItem[] {
  const cells = new Map(villages.map((v) => [v.id, v.cell]));
  return heardRaids(villages, day).map((raid) => ({
    key: raid.key,
    villageId: raid.villageId,
    where: raidWhere(cells.get(raid.villageId), raid.cell),
  }));
}
