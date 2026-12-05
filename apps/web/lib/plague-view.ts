// Mor a dobytčí mor pro scénu (disasters.md – Co hráč vidí a ve scéně): které domy jsou nemocné
// (žlutý prapor u dveří, nikdo z nich nevychází), kolik lidí čeká za zavřenou vsí v táboře
// karantény a kolik kusů skotu v ohradě dnes leží a kolik je zahrabaných. Jen zobrazení stavu
// vsi v den `day` – nikdy budoucí rozpis. Čistý modul na serveru.
import { CATTLE_PLAGUE, PLAGUE, isAway, type Position, type VillageState } from '@bohemia/game';

/** Nemocný dům (mor): střed obydlí a jeho natočení. */
export interface ScenePlagueHouse {
  id: number;
  x: number;
  z: number;
  rotation: number;
}

/**
 * Mor ve scéně: nemocné domy a tábor karantény – lidé, kteří se vrátili k zavřené vsi a čekají
 * za ní (`away` druhu `quarantine`). Stálý klíč tábora `seed` – kde stojí, určuje scéna.
 */
export interface ScenePlague {
  sick: ScenePlagueHouse[];
  camp?: { people: number; seed: number };
}

/** Uhynulý skot v ohradě `penId`: kusy, které dnes (a včera) leží, a ty, co už jsou zahrabané. */
export interface SceneCattleDead {
  penId: number;
  lying: number;
  buried: number;
}

/** Nejvýš tolik kusů ležících a mohyl v jedné ohradě (víc se ve výběhu nevejde). */
export const MAX_CARCASSES = 8;
export const MAX_BURIED = 8;
/** Nejvýš tolik lidí v táboře (víc se jich nakreslí jen jako dvanáct). */
export const MAX_CAMP_PEOPLE = 12;

/** Nemocný dům je nemocný od dne onemocnění (`until − sickDays`) do dne uzdravení. */
function isSickOn(until: number, day: number): boolean {
  return day >= until - PLAGUE.sickDays && day < until;
}

/** Mor ve scéně v den `day`, nebo null (bez nemocných domů a bez tábora). */
export function scenePlague(
  state: Pick<VillageState, 'plague' | 'dwellings' | 'people'>,
  day: number,
): ScenePlague | null {
  const sick: ScenePlagueHouse[] = [];
  for (const [key, until] of Object.entries(state.plague?.sick ?? {})) {
    if (!isSickOn(until, day)) continue;
    const id = Number(key);
    const at: Position | undefined = state.dwellings.find((d) => d.id === id)?.position;
    if (at) sick.push({ id, x: at.x, z: at.z, rotation: at.rotation });
  }
  sick.sort((a, b) => a.id - b.id);
  const waiting = state.people.filter((p) => p.away?.kind === 'quarantine' && isAway(p, day));
  const camp =
    waiting.length > 0
      ? { people: Math.min(MAX_CAMP_PEOPLE, waiting.length), seed: waiting[0]!.id }
      : undefined;
  if (sick.length === 0 && !camp) return null;
  return { sick, ...(camp ? { camp } : {}) };
}

/** Kolik kusů nakažené ohrady uhynulo k `k`. dni po nákaze (rovnoměrně po `deathDays`). */
export function cattleDeadBy(heads: number, k: number): number {
  if (k <= 0) return 0;
  const total = Math.round(heads * CATTLE_PLAGUE.deathShare);
  return Math.round((total * Math.min(k, CATTLE_PLAGUE.deathDays)) / CATTLE_PLAGUE.deathDays);
}

/**
 * Uhynulý skot v ohradách v den `day`: kusy z posledních dvou dní leží, starší jsou zahrabané.
 * Skot bez ohrady (záporné id) ve scéně ohradu nemá – nekreslí se. Bez dobytčího moru null.
 */
export function sceneCattleDead(
  state: Pick<VillageState, 'cattlePlague'>,
  day: number,
): SceneCattleDead[] | null {
  const sick = state.cattlePlague?.sick ?? [];
  const out: SceneCattleDead[] = [];
  for (const entry of sick) {
    if (entry.penId <= 0) continue;
    const heads = entry.cows + entry.oxen;
    const k = day - entry.since;
    const dead = cattleDeadBy(heads, k);
    if (dead <= 0) continue;
    const buried = cattleDeadBy(heads, k - 2);
    out.push({
      penId: entry.penId,
      lying: Math.min(MAX_CARCASSES, dead - buried),
      buried: Math.min(MAX_BURIED, buried),
    });
  }
  return out.length > 0 ? out : null;
}
