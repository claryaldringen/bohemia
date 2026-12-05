// Mor a dobytčí mor ve scéně bez Babylonu (disasters.md – Mor, Dobytčí mor, Ve scéně): kde stojí
// tábor lidí čekajících za zavřenou vsí (stany a oheň), kde stojí lidé u ohně, kde u nemocného
// domu visí žlutý prapor a kde v ohradě leží uhynulý skot a jeho zahrabané mohyly. Čisté funkce –
// stejný vstup dá stejné místo, takže tábor, který kreslí renderer, a lidé, které rozmístí plán
// postav, sedí na sebe. Kreslí se jen při změně (klíče `plagueKey`, `carcassKey`).
import { hash01 } from './smoke-schedule';

export interface Point {
  x: number;
  z: number;
}

/** Tábor se staví tolik metrů za nejvzdálenější dům (m) – dost daleko, aby se nemoc nepřenesla. */
export const CAMP_DISTANCE_M = 32;
/** Stan: kolik lidí se do jednoho vejde, nejvýš tolik stanů a vzdálenost stanů od ohně (m). */
export const PEOPLE_PER_TENT = 3;
export const MAX_TENTS = 4;
export const TENT_RING_M = 4.6;
/** Lidé stojí u ohně tak daleko od jeho středu (m). */
export const FOLK_RING_M = 2.1;
/** Prapor stojí tak daleko od středu nemocného domu (m) – před stěnou. */
export const FLAG_OFFSET_M = 3.6;

/** Místo tábora: střed ohně a natočení (rad) – stany se otáčejí k němu. */
export interface CampSite extends Point {
  rotation: number;
}

/**
 * Kde stojí tábor: za vsí, na souši. Od středu domů se jde ve směru ze seedu tábora (jedno
 * z osmi, další podle pořadí, dokud nevyjde souš v okolí ohně); bez domů nikde (null).
 */
export function campSite(
  dwellings: readonly { x: number; z: number }[],
  seed: number,
  walkable?: (x: number, z: number) => boolean,
): CampSite | null {
  if (dwellings.length === 0) return null;
  const cx = dwellings.reduce((sum, d) => sum + d.x, 0) / dwellings.length;
  const cz = dwellings.reduce((sum, d) => sum + d.z, 0) / dwellings.length;
  const reach = dwellings.reduce((max, d) => Math.max(max, Math.hypot(d.x - cx, d.z - cz)), 0);
  const distance = reach + CAMP_DISTANCE_M;
  const first = Math.floor(hash01(seed, 31, 7) * 8);
  let fallback: CampSite | null = null;
  for (let k = 0; k < 8; k++) {
    const angle = (((first + k) % 8) / 8) * Math.PI * 2;
    const x = cx + Math.cos(angle) * distance;
    const z = cz + Math.sin(angle) * distance;
    const site = { x, z, rotation: angle + Math.PI };
    fallback ??= site;
    if (!walkable) return site;
    const ring = [
      [0, 0],
      [TENT_RING_M + 2, 0],
      [-TENT_RING_M - 2, 0],
      [0, TENT_RING_M + 2],
      [0, -TENT_RING_M - 2],
    ] as const;
    if (ring.every(([dx, dz]) => walkable(x + dx, z + dz))) return site;
  }
  return fallback;
}

/** Stany tábora: počet podle lidí a jejich místa kolem ohně (natočené k němu, vchodem k ohni). */
export function campTents(site: CampSite, people: number): (Point & { rotation: number })[] {
  const count = Math.min(MAX_TENTS, Math.max(1, Math.ceil(people / PEOPLE_PER_TENT)));
  return Array.from({ length: count }, (_, i) => {
    const angle = site.rotation + ((i + 0.5) / count) * Math.PI * 1.4 - Math.PI * 0.7;
    return {
      x: site.x + Math.cos(angle) * TENT_RING_M,
      z: site.z + Math.sin(angle) * TENT_RING_M,
      // vchod stanu k ohni
      rotation: Math.atan2(
        site.x - (site.x + Math.cos(angle) * TENT_RING_M),
        site.z - (site.z + Math.sin(angle) * TENT_RING_M),
      ),
    };
  });
}

/** Lidé u ohně: kolem něj, čelem k němu (`heading` = vektor směru pohledu). */
export function campFolk(site: CampSite, people: number): (Point & { hx: number; hz: number })[] {
  return Array.from({ length: people }, (_, i) => {
    const angle = (i / Math.max(1, people)) * Math.PI * 2 + hash01(i, 5, 13) * 0.3;
    const x = site.x + Math.cos(angle) * FOLK_RING_M;
    const z = site.z + Math.sin(angle) * FOLK_RING_M;
    return { x, z, hx: site.x - x, hz: site.z - z };
  });
}

/** Místo prapor na nemocném domě: kus od středu podle natočení domu. */
export function flagSite(house: { x: number; z: number; rotation: number }): Point {
  return {
    x: house.x + Math.sin(house.rotation) * FLAG_OFFSET_M,
    z: house.z + Math.cos(house.rotation) * FLAG_OFFSET_M,
  };
}

/** Klíč tábora a nemocných domů – scéna se přestaví jen při změně. */
export function plagueKey(plague: {
  sick: readonly { id: number }[];
  camp?: { people: number; seed: number };
}): string {
  const camp = plague.camp ? `${plague.camp.people}:${plague.camp.seed}` : '';
  return `${plague.sick.map((h) => h.id).join(',')}|${camp}`;
}

/** Jedno uhynulé zvíře: poloha a natočení (rad) – leží na boku, nebo je zahrabané (mohyla). */
export interface Carcass extends Point {
  rotation: number;
  buried: boolean;
}

/**
 * Uhynulý skot v ohradě: ležící kusy na posledních místech ohrady (živá zvířata stojí na
 * prvních), zahrabané mohyly na místech před nimi. `spots` jsou místa ohrady v pořadí, v jakém je
 * obsazují zvířata (`PenLayout.spots`); míst je méně než kusů – kreslí se, kolik se vejde.
 */
export function carcassesOf(
  spots: readonly Point[],
  lying: number,
  buried: number,
  seed: number,
): Carcass[] {
  const out: Carcass[] = [];
  const last = spots.length - 1;
  const place = (index: number, isBuried: boolean): void => {
    const spot = spots[index];
    if (!spot) return;
    out.push({
      x: spot.x,
      z: spot.z,
      rotation: hash01(seed, index, 17) * Math.PI * 2,
      buried: isBuried,
    });
  };
  for (let i = 0; i < lying; i++) place(last - i, false);
  for (let i = 0; i < buried; i++) place(last - lying - i, true);
  return out;
}

/** Klíč uhynulého skotu v ohradách – scéna se přestaví jen při změně. */
export function carcassKey(
  dead: readonly { penId: number; lying: number; buried: number }[],
): string {
  return dead.map((d) => `${d.penId}:${d.lying}:${d.buried}`).join('|');
}
