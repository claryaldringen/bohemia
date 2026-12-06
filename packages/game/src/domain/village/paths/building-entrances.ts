// Vchody staveb pro cesty ke stavbám (building-paths.md – Pravidla 1 a 3; Martin 5. 12. 2026:
// „když se postaví nová stavba, vyšlape se už během stavby k této nové stavbě cesta“). Ke stavbě,
// kam se chodí, vede cesta až k jejímu vchodu – vchody stejnými funkcemi jako cíle tras
// (`network-targets.ts`, paths.md – Vchody). Deterministická vrstva (jen přesná aritmetika –
// soubor hlídá ESLint jako síť pěšin).

import type { VillageState } from '../types';
import {
  cemeteryEntrance,
  penGateToward,
  penSquaresEntrance,
  sacredEntrance,
  threshingFloorEntrance,
} from './entrances';
import { gateOf } from './network-grid';
import { penPathSquares } from './network-keys';
import { villageBuildings } from './network-search';
import type { PathVillage } from './network-types';

/**
 * Vchod stavby, ke které vede cesta: klíč stavby (`dwelling:<id>`, `cemetery:<id>`, `pen:<id>`,
 * `threshing-floor:<id>`, `idol:<id>`, `shrine:<id>`; rozestavěné obydlí `site:<id stavby>`), bod
 * vchodu (m) a jestli je stavba hotová.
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
 * i rozestavěné – klíč jako hotové. Místa bez stavění (`PathVillage.places`) bodem místa jako
 * hotové. Pořadí: obydlí, hřbitovy, ohrady, humna, posvátné stavby, místa.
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
  for (const p of village.places ?? []) add(p.key, p, true);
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
 * které stav drží – spadlé a zbořené ve stavu nejsou; rozestavěné drží cestu `Road.siteId`. Navíc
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
  for (const p of villagePlacePoints(state)) keys.add(p.key);
  for (const k of fieldRoadKeys(state)) keys.add(k);
  return keys;
}
