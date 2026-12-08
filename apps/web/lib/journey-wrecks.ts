import type { ExpeditionVisitor } from '@bohemia/game';
import type { SceneBurningHouse, SceneFire, SceneVillage } from './village-view-scene-types';

// Co výpravy ve vsi zničily dřív, než se to ves dozví (groups.md – Rozhodnutí Martina 31–35;
// `journeyWrecks` v jádru): ves dostane událost až další herní den, scéna vsi ukáže přeseknutý most
// a hořící obydlí hned – nikdo nesmí vidět stát stavbu, která už padla nebo hoří.

/** Přeseknuté mosty (id) a zapálená obydlí (id a herní den zapálení). */
export interface SceneWrecks {
  bridges: readonly number[];
  burning: readonly { id: number; day: number }[];
}

/** Zničené od všech výprav mezi návštěvníky vsi (`ExpeditionVisitor.wrecks`); nic – null. */
export function wrecksOf(
  visitors: readonly Pick<ExpeditionVisitor, 'wrecks'>[],
): SceneWrecks | null {
  const bridges = new Set<number>();
  const burning = new Map<number, number>();
  for (const v of visitors) {
    for (const id of v.wrecks?.bridges ?? []) bridges.add(id);
    for (const b of v.wrecks?.burning ?? [])
      burning.set(b.id, Math.min(burning.get(b.id) ?? b.day, b.day));
  }
  if (bridges.size === 0 && burning.size === 0) return null;
  return {
    bridges: [...bridges].sort((a, b) => a - b),
    burning: [...burning].sort((a, b) => a[0] - b[0]).map(([id, day]) => ({ id, day })),
  };
}

/** Klíč zničeného – scéna vsi se přestaví jen při změně. */
export function wrecksKey(w: SceneWrecks | null): string {
  if (!w) return '';
  return `${w.bridges.join(',')}|${w.burning.map((b) => `${b.id}@${b.day}`).join(',')}`;
}

/**
 * Ves scény se zničeným od výprav: přeseknutý most má `gone: 'cut'` (zbytky pilot), zapálené
 * obydlí hoří (`SceneVillage.fire` – den zapálení, požár vsi téhož dne má přednost). Obydlí, které
 * ves už nemá (shořelo), se přeskočí. Nic – `village` beze změny (týž objekt).
 */
export function withWrecks(village: SceneVillage, w: SceneWrecks | null): SceneVillage {
  if (!w) return village;
  let out = village;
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
