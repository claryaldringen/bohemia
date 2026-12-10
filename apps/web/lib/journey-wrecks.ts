import type { ExpeditionVisitor } from '@bohemia/game';
import type { SceneBurningHouse, SceneFire, SceneVillage } from './village-view-scene-types';

// Co výpravy ve vsi zničily dřív, než se to ves dozví (groups.md – Rozhodnutí Martina 31–35;
// `journeyWrecks` v jádru): ves dostane událost až další herní den, scéna vsi ukáže přeseknutý most
// a hořící obydlí hned – nikdo nesmí vidět stát stavbu, která už padla nebo hoří; zapálená střecha
// kostela hoří hned (plán 2026-12-10-church-attack, Úloha 12).

/**
 * Přeseknuté mosty (id), zapálená obydlí (id a herní den zapálení) a kostely se zapálenou střechou
 * (`churches` – id a den zapálení; žádný – chybí).
 */
export interface SceneWrecks {
  bridges: readonly number[];
  burning: readonly { id: number; day: number }[];
  churches?: readonly { id: number; day: number }[];
}

/** Zničené od všech výprav mezi návštěvníky vsi (`ExpeditionVisitor.wrecks`); nic – null. */
export function wrecksOf(
  visitors: readonly Pick<ExpeditionVisitor, 'wrecks'>[],
): SceneWrecks | null {
  const bridges = new Set<number>();
  const burning = new Map<number, number>();
  const churches = new Map<number, number>();
  for (const v of visitors) {
    for (const id of v.wrecks?.bridges ?? []) bridges.add(id);
    for (const b of v.wrecks?.burning ?? [])
      burning.set(b.id, Math.min(burning.get(b.id) ?? b.day, b.day));
    for (const c of v.wrecks?.churches ?? [])
      churches.set(c.id, Math.min(churches.get(c.id) ?? c.day, c.day));
  }
  if (bridges.size === 0 && burning.size === 0 && churches.size === 0) return null;
  const byId = (m: Map<number, number>): { id: number; day: number }[] =>
    [...m].sort((a, b) => a[0] - b[0]).map(([id, day]) => ({ id, day }));
  return {
    bridges: [...bridges].sort((a, b) => a - b),
    burning: byId(burning),
    ...(churches.size > 0 ? { churches: byId(churches) } : {}),
  };
}

/** Klíč zničeného – scéna vsi se přestaví jen při změně. */
export function wrecksKey(w: SceneWrecks | null): string {
  if (!w) return '';
  const days = (list: readonly { id: number; day: number }[]): string =>
    list.map((b) => `${b.id}@${b.day}`).join(',');
  const churches = w.churches?.length ? `|${days(w.churches)}` : '';
  return `${w.bridges.join(',')}|${days(w.burning)}${churches}`;
}

/**
 * Ves scény se zničeným od výprav: přeseknutý most má `gone: 'cut'` (zbytky pilot), zapálené
 * obydlí hoří (`SceneVillage.fire` – den zapálení, požár vsi téhož dne má přednost), zapálený
 * kostel má plameny na střeše (`SceneChurch.roofFire` – jen dokud ves neví, že vyhořel). Obydlí, které
 * ves už nemá (shořelo), se přeskočí. Nic – `village` beze změny (týž objekt).
 */
export function withWrecks(village: SceneVillage, w: SceneWrecks | null): SceneVillage {
  if (!w) return village;
  let out = village;
  const litChurches = new Map((w.churches ?? []).map((c) => [c.id, c.day]));
  if (village.churches?.some((c) => litChurches.has(c.id) && !c.roofBurned && !c.site)) {
    out = {
      ...out,
      churches: village.churches.map((c) =>
        litChurches.has(c.id) && !c.roofBurned && !c.site
          ? { ...c, roofFire: litChurches.get(c.id)! }
          : c,
      ),
    };
  }
  if (w.bridges.length > 0 && village.bridges?.some((b) => w.bridges.includes(b.id) && !b.gone)) {
    out = {
      ...out,
      bridges: village.bridges.map((b) =>
        w.bridges.includes(b.id) && !b.gone ? { ...b, gone: 'cut' } : b,
      ),
    };
  }
  const known = new Set(village.fire?.burning.map((b) => b.id) ?? []);
  const lit: SceneBurningHouse[] = [];
  let day: number | null = null;
  for (const b of w.burning) {
    const d = village.dwellings.find((x) => x.id === b.id && x.built);
    if (!d || known.has(d.id)) continue;
    // požár vsi (den podle kroniky) má přednost – jinak den zapálení
    if (village.fire && village.fire.day !== b.day) continue;
    day ??= b.day;
    if (b.day !== day) continue;
    lit.push({
      id: d.id,
      x: d.position.x,
      z: d.position.z,
      type: d.type,
      rotation: d.position.rotation,
      started: true,
    });
  }
  if (lit.length === 0 || day === null) return out;
  const fire: SceneFire = village.fire
    ? { ...village.fire, burning: [...village.fire.burning, ...lit] }
    : { day, burning: lit };
  return { ...out, fire };
}
