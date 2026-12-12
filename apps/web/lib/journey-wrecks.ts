import { breachFortification, gateUsable, type ExpeditionVisitor } from '@bohemia/game';

type Wrecks = NonNullable<ExpeditionVisitor['wrecks']>;
import { sceneSacredRuinOf } from './village-view-buildings';
import type { SceneBurningHouse, SceneFire, SceneVillage } from './village-view-scene-types';

// Co výpravy ve vsi zničily dřív, než se to ves dozví (groups.md – Rozhodnutí Martina 31–35;
// `journeyWrecks` v jádru): ves dostane událost až další herní den, scéna vsi ukáže přeseknutý most
// a hořící obydlí hned – nikdo nesmí vidět stát stavbu, která už padla nebo hoří; zapálená střecha
// kostela hoří hned (plán 2026-12-10-church-attack, Úloha 12), stejně hořící ohrada a prolomený úsek
// opevnění (plán 2026-12-10-wooden-fire, Úloha 8) a podetnutá modla leží jako zbytek (Úloha 10).

/**
 * Přeseknuté mosty (id), zapálená obydlí (id a herní den zapálení) a kostely se zapálenou střechou
 * (`churches` – id a den zapálení; žádný – chybí).
 */
export interface SceneWrecks {
  bridges: readonly number[];
  burning: readonly { id: number; day: number }[];
  churches?: readonly { id: number; day: number }[];
  /** Ohrady zapálené útokem (`JourneyWrecks.structures`); žádné – chybí. */
  structures?: NonNullable<Wrecks['structures']>;
  /** Průlomy opevnění z bojů nájezdů (`JourneyWrecks.breaches`); žádné – chybí. */
  breaches?: NonNullable<Wrecks['breaches']>;
  /** Podetnuté modly a svatyně (`JourneyWrecks.felled`); žádné – chybí. */
  felled?: NonNullable<Wrecks['felled']>;
  /** Brány vsi zavřel správce a ves to ještě neví (`JourneyWrecks.gatesShut`); jinak chybí. */
  gatesShut?: true;
}

/** Klíč zapálené stavby (`ref`) – tentýž útok od víc návštěvníků se sloučí. */
function structureId(ref: { structure: string; id?: number }): string {
  return `${ref.structure}:${ref.id ?? ''}`;
}

/** Zničené od všech výprav mezi návštěvníky vsi (`ExpeditionVisitor.wrecks`); nic – null. */
export function wrecksOf(
  visitors: readonly Pick<ExpeditionVisitor, 'wrecks'>[],
): SceneWrecks | null {
  const bridges = new Set<number>();
  const burning = new Map<number, number>();
  const churches = new Map<number, number>();
  const structures = new Map<string, NonNullable<Wrecks['structures']>[number]>();
  const breaches = new Map<string, NonNullable<Wrecks['breaches']>[number]>();
  const felled = new Map<string, NonNullable<Wrecks['felled']>[number]>();
  const gatesShut = visitors.some((v) => v.wrecks?.gatesShut === true);
  for (const v of visitors) {
    for (const id of v.wrecks?.bridges ?? []) bridges.add(id);
    for (const b of v.wrecks?.burning ?? [])
      burning.set(b.id, Math.min(burning.get(b.id) ?? b.day, b.day));
    for (const c of v.wrecks?.churches ?? [])
      churches.set(c.id, Math.min(churches.get(c.id) ?? c.day, c.day));
    for (const f of v.wrecks?.structures ?? []) {
      const key = structureId(f.ref as { structure: string; id?: number });
      const old = structures.get(key);
      if (!old || f.day < old.day) structures.set(key, f);
    }
    for (const b of v.wrecks?.breaches ?? []) breaches.set(JSON.stringify(b), b);
    for (const f of v.wrecks?.felled ?? []) felled.set(structureId(f.ref), f);
  }
  if (
    bridges.size === 0 &&
    burning.size === 0 &&
    churches.size === 0 &&
    structures.size === 0 &&
    breaches.size === 0 &&
    felled.size === 0 &&
    !gatesShut
  ) {
    return null;
  }
  const byId = (m: Map<number, number>): { id: number; day: number }[] =>
    [...m].sort((a, b) => a[0] - b[0]).map(([id, day]) => ({ id, day }));
  return {
    bridges: [...bridges].sort((a, b) => a - b),
    burning: byId(burning),
    ...(churches.size > 0 ? { churches: byId(churches) } : {}),
    ...(structures.size > 0
      ? {
          structures: [...structures].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([, f]) => f),
        }
      : {}),
    ...(breaches.size > 0
      ? {
          breaches: [...breaches].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([, b]) => b),
        }
      : {}),
    ...(felled.size > 0
      ? { felled: [...felled].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([, f]) => f) }
      : {}),
    ...(gatesShut ? { gatesShut: true as const } : {}),
  };
}

/** Klíč zničeného – scéna vsi se přestaví jen při změně. */
export function wrecksKey(w: SceneWrecks | null): string {
  if (!w) return '';
  const days = (list: readonly { id: number; day: number }[]): string =>
    list.map((b) => `${b.id}@${b.day}`).join(',');
  const churches = w.churches?.length ? `|${days(w.churches)}` : '';
  const pens = (w.structures ?? [])
    .map((f) => `${structureId(f.ref as { structure: string; id?: number })}@${f.day}`)
    .join(',');
  const breaches = (w.breaches ?? [])
    .map(
      (b) =>
        `${b.fortificationId}@${b.day}:${b.segments.join('.')}:${(b.burned ?? []).join('.')}:${(b.gatesBurned ?? []).join('.')}`,
    )
    .join(',');
  const felled = (w.felled ?? []).map((f) => `${structureId(f.ref)}@${f.day}`).join(',');
  return `${w.bridges.join(',')}|${days(w.burning)}${churches}${pens ? `|${pens}` : ''}${breaches ? `|${breaches}` : ''}${felled ? `|${felled}` : ''}${w.gatesShut ? '|shut' : ''}`;
}

/**
 * Ves scény se zničeným od výprav: přeseknutý most má `gone: 'cut'` (zbytky pilot), zapálené
 * obydlí hoří (`SceneVillage.fire` – den zapálení, požár vsi téhož dne má přednost), zapálený
 * kostel má plameny na střeše (`SceneChurch.roofFire` – jen dokud ves neví, že vyhořel). Obydlí, které
 * ves už nemá (shořelo), se přeskočí. Zapálená ohrada hoří (`ScenePen.burning` – den zapálení), prolomený
 * úsek opevnění je prolomený jako po `fortification-breach` (`breachedDay`, ohořelý `burnedDay`),
 * podetnutá modla či svatyně leží jako zbytek (`SceneSacred.ruins`, zarostlost 0), brány zavřené
 * správcem jsou zavřené (`gatesShut` – stojící brány na postaveném dílu, jako `withGatesShut` v jádru).
 * Nic – `village` beze změny (týž objekt).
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
  const litPens = new Map(
    (w.structures ?? []).flatMap((f) => (f.ref.structure === 'pen' ? [[f.ref.id, f.day]] : [])),
  );
  if (village.pens?.some((p) => litPens.has(p.id) && p.burning === undefined)) {
    out = {
      ...out,
      pens: village.pens.map((p) =>
        litPens.has(p.id) && p.burning === undefined ? { ...p, burning: litPens.get(p.id)! } : p,
      ),
    };
  }
  const felled = new Set((w.felled ?? []).map((f) => f.ref.id));
  if (felled.size > 0 && village.sacred?.buildings.some((b) => felled.has(b.id))) {
    const fallen = village.sacred.buildings.filter((b) => felled.has(b.id));
    out = {
      ...out,
      sacred: {
        ...village.sacred,
        buildings: village.sacred.buildings.filter((b) => !felled.has(b.id)),
        ruins: [...(village.sacred.ruins ?? []), ...fallen.map((b) => sceneSacredRuinOf(b, 0))],
      },
    };
  }
  if (w.breaches?.length && village.forts?.length) {
    const forts = breachedForts(village.forts, w.breaches);
    if (forts !== village.forts) out = { ...out, forts };
  }
  if (w.gatesShut && out.forts?.length) {
    const forts = shutForts(out.forts);
    if (forts !== out.forts) out = { ...out, forts };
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

/**
 * Opevnění vsi s průlomy z výprav (`breachFortification` z jádra na kopii dílů a bran – stav vsi se
 * nemění); klešťová věž shořelé brány zmizí i z pohledu. Nezměnilo-li se nic, vrátí `forts` (týž objekt).
 */
function breachedForts(
  forts: NonNullable<SceneVillage['forts']>,
  breaches: NonNullable<SceneWrecks['breaches']>,
): NonNullable<SceneVillage['forts']> {
  let changed = false;
  const out = forts.map((f) => {
    const mine = breaches.filter((b) => b.fortificationId === f.id);
    if (mine.length === 0) return f;
    const copy = { segments: structuredClone(f.segments), gates: structuredClone(f.gates) };
    let hit = false;
    for (const b of mine) if (breachFortification(copy, b.day, b)) hit = true;
    if (!hit) return f;
    changed = true;
    const gateLooks = f.gateLooks?.map((look, i) => {
      if (!look.tower || copy.gates[i]?.towerDay !== undefined) return look;
      const rest = { ...look };
      delete rest.tower;
      return rest;
    });
    return { ...f, ...copy, ...(gateLooks ? { gateLooks } : {}) };
  });
  return changed ? out : forts;
}

/**
 * Opevnění vsi s branami zavřenými správcem (`closedGates` – všechny stojící brány na postaveném
 * dílu, `gateUsable` z jádra). Nezměnilo-li se nic, vrátí `forts` (týž objekt).
 */
function shutForts(forts: NonNullable<SceneVillage['forts']>): NonNullable<SceneVillage['forts']> {
  let changed = false;
  const out = forts.map((f) => {
    const shut = f.gates.filter((g) => gateUsable(f, g)).map((g) => g.segment);
    const closed = new Set(f.closedGates ?? []);
    if (shut.every((seg) => closed.has(seg))) return f;
    changed = true;
    for (const seg of shut) closed.add(seg);
    return { ...f, closedGates: [...closed].sort((a, b) => a - b) };
  });
  return changed ? out : forts;
}
