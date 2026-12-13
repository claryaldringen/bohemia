// Vchody staveb pro cesty ke stavbám (building-paths.md – Pravidla 1 a 3; Martin 5. 12. 2026:
// „když se postaví nová stavba, vyšlape se už během stavby k této nové stavbě cesta“). Ke stavbě,
// kam se chodí, vede cesta až k jejímu vchodu – vchody stejnými funkcemi jako cíle tras
// (`network-targets.ts`, paths.md – Vchody). Deterministická vrstva (jen přesná aritmetika –
// soubor hlídá ESLint jako síť pěšin).

import { villageSeat } from '../people/seat';
import type { VillageState } from '../types';
import {
  bridgeEntrance,
  cemeteryEntrance,
  churchEntrance,
  penGateToward,
  penSquaresEntrance,
  pierEntrance,
  quarryEntrance,
  sacredEntrance,
  threshingFloorEntrance,
} from './entrances';
import { gateOf } from './network-grid';
import { penPathSquares } from './network-keys';
import { villageBuildings } from './network-search';
import type { PathVillage } from './network-types';

/**
 * Vchod stavby, ke které vede cesta: klíč stavby (`dwelling:<id>`, `cemetery:<id>`, `pen:<id>`,
 * `threshing-floor:<id>`, `idol:<id>`, `shrine:<id>`, `church:<id>`, `pier:<id>`,
 * `quarry:<id výchozu>`, `bridge:<id>`; rozestavěné obydlí `site:<id stavby>`), bod vchodu (m)
 * a jestli je stavba hotová.
 */
export interface BuildingEntrance {
  key: string;
  x: number;
  z: number;
  built: boolean;
}

/**
 * Vchody staveb vsi (paths.md – Vchody): obydlí bránou (`gateOf`, i rozestavěná – klíč
 * `site:<id>`), hřbitov brankou (bez hotového obydlí vchod nemá), ohrada brankou k nejbližšímu
 * obydlí, humno a modla se svatyní vstupem na předku. Hřbitov, ohrada, humno a posvátná stavba
 * i rozestavěné – klíč jako hotové. Kostel, molo, lom a most (`PathVillage.structures` –
 * `villageStructurePoints`) a místa bez stavění (`PathVillage.places`, jako hotové) bodem vchodu.
 * Pořadí: obydlí, hřbitovy, ohrady, humna, posvátné stavby, kostely, mola, lomy, mosty, místa.
 */
export function villageEntrances(village: PathVillage): BuildingEntrance[] {
  const out: BuildingEntrance[] = [];
  const add = (key: string, at: { x: number; z: number }, built: boolean): void => {
    out.push({ key, x: at.x, z: at.z, built });
  };
  const { dwellings } = villageBuildings(village);
  for (const d of village.dwellings) {
    const b = dwellings.get(d.id);
    if (b) add(d.built ? `dwelling:${d.id}` : `site:${d.id}`, gateOf(b), d.built);
  }
  for (const c of village.cemeteries ?? []) {
    const gate = cemeteryEntrance(c, village.dwellings);
    if (gate) add(`cemetery:${c.id}`, gate, c.built !== false);
  }
  for (const p of village.pens ?? []) {
    const squares = penPathSquares(p);
    add(
      `pen:${p.id}`,
      penSquaresEntrance(squares, penGateToward(squares, village.dwellings)),
      p.built,
    );
  }
  for (const f of village.threshingFloors ?? []) {
    add(`threshing-floor:${f.id}`, threshingFloorEntrance(f.position), f.built);
  }
  for (const b of village.sacred?.buildings ?? []) {
    add(`${b.kind}:${b.id}`, sacredEntrance(b), b.built);
  }
  for (const p of village.structures ?? []) add(p.key, p, p.built);
  for (const p of village.places ?? []) add(p.key, p, true);
  return out;
}

/** Vchod kostela, mola, lomu nebo mostu – klíč, bod (m) a jestli stavba stojí. */
export interface StructurePoint {
  key: string;
  x: number;
  z: number;
  built: boolean;
}

/**
 * Dvorec vsi pro vchod lomu a mostu (nejblíž dvorci); bez něj první obydlí nebo staveniště, bez
 * nich počátek – jako `villageCentre`.
 */
function manorPoint(
  state: Pick<VillageState, 'manorId' | 'dwellings' | 'constructions' | 'people' | 'dynasty'>,
): {
  x: number;
  z: number;
} {
  const p =
    villageSeat(state)?.position ??
    state.dwellings[0]?.position ??
    state.constructions.find((c) => c.position !== null)?.position ??
    null;
  return p ? { x: p.x, z: p.z } : { x: 0, z: 0 };
}

/**
 * Vchody kostelů, mol, lomů a mostů (building-paths.md – Rozhodnutí Martina, 5. 12. 2026 podle
 * doporučení: „cestu dostanou i kostel, molo a lom, most se napojí bližším koncem“): kostel metr
 * před průčelím (`churchEntrance`; rozestavěný ze staveniště – po střeše stojí), molo za koncem
 * na břehu (`pierEntrance`; rozestavěné má `builtDay` null), lom za okrajem plochy nejblíž dvorci
 * (`quarryEntrance`, klíč id výchozu), most koncem bližším dvorci (`bridgeEntrance`; rozestavěný
 * ze stavby, spadlý a stržený vchod nemá). Pořadí: kostely, mola, lomy, mosty – vždy hotové, pak
 * rozestavěné.
 */
export function villageStructurePoints(
  state: Pick<
    VillageState,
    | 'churches'
    | 'piers'
    | 'quarries'
    | 'bridges'
    | 'constructions'
    | 'dwellings'
    | 'manorId'
    | 'people'
    | 'dynasty'
  >,
): StructurePoint[] {
  const out: StructurePoint[] = [];
  const add = (key: string, at: { x: number; z: number }, built: boolean): void => {
    out.push({ key, x: at.x, z: at.z, built });
  };
  const churches = state.churches ?? [];
  for (const c of churches) add(`church:${c.id}`, churchEntrance(c), true);
  for (const c of state.constructions) {
    if (c.kind !== 'church' || !c.church || c.position === null) continue;
    if (churches.some((k) => k.id === c.id)) continue;
    add(`church:${c.id}`, churchEntrance({ ...c.church, position: c.position }), false);
  }
  for (const p of state.piers ?? []) {
    add(`pier:${p.id}`, pierEntrance(p.position), p.builtDay !== null);
  }
  // dvorec jen pro lom a most
  let manor: { x: number; z: number } | null = null;
  const toward = (): { x: number; z: number } => (manor ??= manorPoint(state));
  const quarries = state.quarries ?? [];
  for (const q of quarries) {
    const area = { x: q.x, z: q.z, rotation: q.rotation };
    add(`quarry:${q.outcropId}`, quarryEntrance(area, toward()), true);
  }
  for (const c of state.constructions) {
    if (c.kind !== 'quarry' || c.quarryOutcrop === undefined || c.position === null) continue;
    const outcrop = c.quarryOutcrop;
    if (quarries.some((q) => q.outcropId === outcrop)) continue;
    add(`quarry:${outcrop}`, quarryEntrance(c.position, toward()), false);
  }
  for (const b of state.bridges ?? []) {
    if (b.goneDay === undefined) add(`bridge:${b.id}`, bridgeEntrance(b.ends, toward()), true);
  }
  for (const c of state.constructions) {
    if (c.kind === 'bridge' && c.bridge) {
      add(`bridge:${c.id}`, bridgeEntrance(c.bridge.ends, toward()), false);
    }
  }
  return out;
}

/** Místo bez stavění s cestou – klíč a bod (m). */
export interface PlacePoint {
  key: string;
  x: number;
  z: number;
}

/**
 * Místa bez stavění, ke kterým vede cesta (building-paths.md – Rozhodnutí Martina, 5. 12. 2026:
 * „rudiště u vody je považováno také za stavbu. Místo u vody, kde se nabírá voda na pití také
 * můžeme považovat za stavbu i když není vidět“; hliniště „ano“): místo pro vodu a lesní místo
 * (`water:<id>`, `forest:<id>` – `VillageState.places`), rudiště kováře
 * (`ore:<id obydlí>@<den výběru>` – `Workshop.oreSite`) a hliniště hrnčíře
 * (`clay:<id obydlí>@<den výběru>` – `Workshop.claySite`). Vyčerpané ložisko klíč ztratí (další
 * rudiště má jiný den). Pořadí: místa, pak dílny po obydlích.
 */
export function villagePlacePoints(
  state: Pick<VillageState, 'places' | 'dwellings'>,
): PlacePoint[] {
  const out: PlacePoint[] = (state.places ?? []).map((p) => ({
    key: `${p.kind}:${p.id}`,
    x: p.x,
    z: p.z,
  }));
  for (const d of state.dwellings) {
    const ore = d.workshop?.oreSite;
    if (ore) out.push({ key: `ore:${d.id}@${ore.day}`, x: ore.x, z: ore.z });
    const clay = d.workshop?.claySite;
    if (clay) out.push({ key: `clay:${d.id}@${clay.day}`, x: clay.x, z: clay.z });
  }
  return out;
}

/**
 * Klíče polí, sadů a vinic s cestou k okraji (building-paths.md – Rozhodnutí Martina, 5. 12. 2026:
 * „Pokud bude pole, sad či vinice dál od vsi, ať vede cesta k nejbližšímu okraji takového pole“):
 * celek s příznakem `roadDone` (`field:<id>`, `orchard:<id>`, `vineyard:<id>`), pole jen s aspoň
 * jedním dílem – zrušené založení nebo pole, ze kterého všechny díly vypadly, klíč nemá a jeho cesta
 * zarůstá (Pravidlo 3). Pořadí: pole, sady, vinice.
 */
export function fieldRoadKeys(
  state: Pick<VillageState, 'fields' | 'parts' | 'orchards' | 'vineyards'>,
): string[] {
  const withParts = new Set(state.parts.map((p) => p.fieldId));
  const out: string[] = [];
  for (const f of state.fields) if (f.roadDone && withParts.has(f.id)) out.push(`field:${f.id}`);
  for (const o of state.orchards ?? []) if (o.roadDone) out.push(`orchard:${o.id}`);
  for (const v of state.vineyards ?? []) if (v.roadDone) out.push(`vineyard:${v.id}`);
  return out;
}

/**
 * Klíče hotových stojících staveb (building-paths.md – Pravidlo 3: „Cesta zůstává, dokud stojí
 * stavba, ke které vede.“): obydlí (i dílny a dvorec), hřbitovy, ohrady, humna a posvátné stavby,
 * které stav drží – spadlé a zbořené ve stavu nejsou; rozestavěné drží cestu `Road.siteId`.
 * Kostely, hotová mola (i opuštěná – stojí), lomy a stojící mosty (spadlý a stržený most má
 * `goneDay`) – `villageStructurePoints`. Navíc
 * místa bez stavění (`villagePlacePoints` – místo pro vodu, lesní místo, rudiště, hliniště)
 * a pole, sady a vinice s cestou k okraji (`fieldRoadKeys`).
 */
export function standingBuildingKeys(
  state: Pick<
    VillageState,
    | 'dwellings'
    | 'cemeteries'
    | 'pens'
    | 'threshingFloors'
    | 'sacredBuildings'
    | 'places'
    | 'fields'
    | 'parts'
    | 'orchards'
    | 'vineyards'
    | 'churches'
    | 'piers'
    | 'quarries'
    | 'bridges'
  >,
): Set<string> {
  const keys = new Set<string>();
  for (const d of state.dwellings) keys.add(`dwelling:${d.id}`);
  for (const c of state.cemeteries ?? []) if (c.builtDay !== null) keys.add(`cemetery:${c.id}`);
  for (const p of state.pens ?? []) if (p.builtDay !== null) keys.add(`pen:${p.id}`);
  for (const f of state.threshingFloors ?? []) {
    if (f.builtDay !== null) keys.add(`threshing-floor:${f.id}`);
  }
  for (const b of state.sacredBuildings ?? []) keys.add(`${b.kind}:${b.id}`);
  for (const c of state.churches ?? []) keys.add(`church:${c.id}`);
  for (const p of state.piers ?? []) if (p.builtDay !== null) keys.add(`pier:${p.id}`);
  for (const q of state.quarries ?? []) keys.add(`quarry:${q.outcropId}`);
  for (const b of state.bridges ?? []) if (b.goneDay === undefined) keys.add(`bridge:${b.id}`);
  for (const p of villagePlacePoints(state)) keys.add(p.key);
  for (const k of fieldRoadKeys(state)) keys.add(k);
  return keys;
}
