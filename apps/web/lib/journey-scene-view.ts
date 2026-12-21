import type {
  CaptureRef,
  Construction,
  GridCell,
  JourneyView,
  Landscape,
  SeenCell,
  SeenData,
  SeenFortification,
  SeenPart,
  VillageState,
} from '@bohemia/game';
import { demolitionSiteProgress } from './demolition-view';
import { sceneFortifications } from './fort-view';
import type {
  SceneKiln,
  SceneBurningHouse,
  SceneKilnRemnant,
  SceneSacred,
  SceneThreshingFloor,
  SceneVillage,
} from './village-view-scene-types';
import { scenePlot } from './village-view-scene-types';
import type { VillageTarget } from './scene/village-picking';
import { nextSelection, type CaptivesOf, type PartyOf } from './scene/village-selection';
import { sceneSacredRuinOf } from './village-view-buildings';
import { sceneKilnRemnantOf, sceneKilnStateOf } from './village-view-crafts';
import { sceneRuinOf } from './village-view-scene';

// Cizí ves ve scéně výjezdu (lord-control.md – Co vojvoda vidí; plán 2026-11-13 – Úloha 9a): jen
// z toho, co rod ví (`SeenCell`). Stejné tvary scény jako u vlastní vsi (`sceneVillage`), jen
// z údajů znalosti. Scéna cizí vsi VYNECHÁVÁ, co z znalosti nemá z čeho kreslit: lidi a jejich
// činnosti (kouř dílen, postavy), pole, zvířata, zásoby a stohy, cesty a pěšiny (`since`),
// průběh rozšiřování ohrady, pec a jámy staveniště kostela, hřbitovy, sady, duby a háje.

/** Políčko, na které se scéna přepne za vojvodou; null – vojvoda je doma, nebo výjezd neběží. */
export function journeyCellOf(view: JourneyView | null, home: GridCell): GridCell | null {
  if (!view) return null;
  return view.cell.x === home.x && view.cell.y === home.y ? null : view.cell;
}

/**
 * Mapa scény při sledování vojvody (lord-control.md – Co hráč vidí – Na cestě; journey.md – Scéna
 * cizí mapy): sleduje-li ho hráč (`following` – klik na portrét v liště), políčko cizí mapy, na
 * které skupina je – scéna jde za ní z mapy na mapu; null – scéna vsi: hráč nesleduje, výjezd
 * skončil, nebo je skupina zpět na domovské mapě (po čekání či Domů ji ukazuje scéna vsi).
 */
export function watchedJourneyCell(following: boolean, view: JourneyView | null): GridCell | null {
  return following && view ? journeyCellOf(view, view.home) : null;
}

/**
 * Výběr klikem ve scéně cizí mapy výjezdu (lord-control.md – Co hráč vidí: klik na vojvodu ve
 * scéně): jako ve vsi (`nextSelection`) – klik na muže vlastní výpravy ho vybere (celou skupinu, s Shiftem
 * přidá; pravé tlačítko dává rozkazy), obdélník přes vlastní bojovníky v boji je přidá (Úloha B6),
 * klik na zajatce vlastní výpravy vybere zajatce jeho skupiny (`captivesOf` – Úloha 6 plánu
 * 2026-12-08-captives-forest-herds), klik do prázdna výběr zruší, s Ctrl / Shift nechá. Stavby
 * cizí vsi a zvěř se z vlastní vsi nevybírají – jejich id patří cizí vsi, ne té, jejíž výběr se drží
 * – proto jsou klik do prázdna.
 */
export function foreignJourneySelection(
  current: VillageTarget | null,
  clicked: VillageTarget | null,
  additive: boolean,
  double = false,
  partyOf?: PartyOf,
  captivesOf?: CaptivesOf,
  building = false,
): VillageTarget | null {
  const kind = clicked?.kind;
  return nextSelection(
    current,
    // člověk, obdélník přes vlastní bojovníky v boji (Úloha B6), zajatec, nebo kus dobytka výpravy;
    // cizí budova jen k dispozici výpravě (`building` – `foreignBuildingAt`, Úloha 11)
    kind === 'person' || kind === 'people' || kind === 'captives' || kind === 'animals'
      ? clicked
      : building && (kind === 'dwelling' || kind === 'church')
        ? clicked
        : null,
    additive,
    double,
    partyOf,
    captivesOf,
  );
}

/**
 * Cizí budova, kterou má výprava k dispozici (`ExpeditionView.atHand`; plán Dobývání budov – Úloha 11):
 * klik na obydlí či kostel vsi `villageId` na cizí mapě; ves a budova z `atHand`, jinak null (budova
 * mimo `atHand` se nevybírá – nejde zapálit ani vejít).
 */
export function foreignBuildingAt(
  target: VillageTarget | null,
  villageId: string | null,
  atHand: readonly { villageId: string; buildings: readonly CaptureRef[] }[],
): { villageId: string; building: CaptureRef } | null {
  if (target === null || villageId === null) return null;
  const buildings = atHand.filter((a) => a.villageId === villageId).flatMap((a) => a.buildings);
  if (target.kind === 'dwelling') {
    const hit = buildings.find((b) => b.kind === 'dwelling' && b.dwellingId === target.id);
    return hit ? { villageId, building: hit } : null;
  }
  if (target.kind === 'church') {
    const hit = buildings.find((b) => b.kind === 'church' && b.churchId === target.id);
    return hit ? { villageId, building: hit } : null;
  }
  return null;
}

/** Prolomené díly opevnění ze znalosti (`~wood` v klíči) – změna průlomu přestaví scénu. */
function breachMark(fort: {
  segments: readonly { index: number; breachedDay?: number }[];
}): string {
  return fort.segments
    .filter((s) => s.breachedDay !== undefined)
    .map((s) => s.index)
    .join('.');
}

/**
 * Klíč znalosti mapy pro scénu – cizí ves se přestaví, jen když se změní: nová stavba, nový pohled
 * na známou (den) nebo jiná ves na mapě. Stejná znalost z dalšího dotazu dá týž klíč.
 */
export function seenSceneKey(seen: SeenCell | null): string {
  if (!seen) return '';
  // most, který týž den padl, má týž den záznamu – klíč nese i zánik (scéna nakreslí zbytky pilot)
  // týž den chycené obydlí (zapálila ho výprava – groups.md 31–35) také
  // týž den zapálená či zřícená střecha kostela také (plán 2026-12-10-church-attack)
  const part = (p: SeenPart): string =>
    p.data.kind === 'bridge' && p.data.gone
      ? `${p.key}@${p.day}~${p.data.gone}`
      : p.data.kind === 'dwelling' && p.data.burning
        ? `${p.key}@${p.day}~burning`
        : p.data.kind === 'church' && p.data.roofBurnedDay !== undefined
          ? `${p.key}@${p.day}~burned`
          : p.data.kind === 'church' && p.data.roofFire !== undefined
            ? `${p.key}@${p.day}~fire`
            : p.data.kind === 'sacredRuin'
              ? `${p.key}@${p.day}~ruin`
              : p.data.kind === 'pen' && p.data.burning
                ? `${p.key}@${p.day}~wood`
                : p.data.kind === 'fortification' && breachMark(p.data.fort)
                  ? `${p.key}@${p.day}~wood${breachMark(p.data.fort)}`
                  : `${p.key}@${p.day}`;
  return `${seen.villageId ?? ''}|${seen.parts.map(part).join(',')}`;
}

/**
 * Cizí ves ve scéně podle znalosti; null – nic známého. `landscape` je krajina cizí mapy (pozemky
 * a obvod opevnění). Každá stavba nese stav z dne, kdy ji muži viděli (stará zpráva).
 */
export function seenVillageOf(seen: SeenCell | null, landscape: Landscape): SceneVillage | null {
  if (!seen || seen.parts.length === 0) return null;
  const scene: SceneVillage = { dwellings: [], fields: [] };
  const sacred: SceneSacred = { oaks: [], groves: [], buildings: [] };
  const pens: NonNullable<SceneVillage['pens']> = [];
  const churches: NonNullable<SceneVillage['churches']> = [];
  const floors: SceneThreshingFloor[] = [];
  const kilns: SceneKiln[] = [];
  const remnants: SceneKilnRemnant[] = [];
  const ruins: NonNullable<SceneVillage['ruins']> = [];
  const forts: NonNullable<SceneVillage['forts']> = [];
  const bridges: NonNullable<SceneVillage['bridges']> = [];
  const burning: SceneBurningHouse[] = [];
  for (const part of seen.parts) {
    const d: SeenData = part.data;
    switch (d.kind) {
      case 'dwelling': {
        const common = {
          id: d.id,
          type: d.type,
          position: d.position,
          ...(d.plot ? { plot: scenePlot(landscape, d.plot) } : {}),
          ...(d.craft ? { craft: d.craft } : {}),
          ...(d.plainShape ? { plainShape: true as const } : {}),
        };
        scene.dwellings.push(
          d.demolition !== undefined
            ? {
                ...common,
                built: false,
                progress: demolitionSiteProgress(d.demolition),
                demolition: d.demolition,
              }
            : {
                ...common,
                built: true,
                progress: 1,
                // nikdo tu není vidět bydlet – z domu nestoupá dým
                inhabited: false,
                ...(d.condition < 1 ? { condition: Math.round(d.condition * 1000) / 1000 } : {}),
              },
        );
        // obydlí zapálené výpravou hoří hned (`seenWithWrecks`; groups.md 31–35) – den záznamu
        if (d.burning && d.demolition === undefined) {
          burning.push({
            id: d.id,
            x: d.position.x,
            z: d.position.z,
            type: d.type,
            rotation: d.position.rotation,
            started: true,
          });
        }
        break;
      }
      case 'site':
        scene.dwellings.push({
          id: d.id,
          type: d.type,
          position: d.position,
          built: false,
          progress: d.progress,
          ...(d.plot ? { plot: scenePlot(landscape, d.plot) } : {}),
          ...(d.craft ? { craft: d.craft } : {}),
          ...(d.plainShape ? { plainShape: true as const } : {}),
        });
        break;
      case 'pen':
        pens.push({
          id: d.id,
          ...(d.species ? { species: d.species } : {}),
          cell: d.cell,
          ...(d.extraSquares
            ? {
                extraSquares: d.extraSquares.map((q) => ({
                  cell: q.cell,
                  x: q.x,
                  z: q.z,
                  ...(q.constructionId === undefined ? {} : { pending: true as const }),
                })),
              }
            : {}),
          ...(d.grid ? { grid: d.grid, rotation: d.grid.rotation } : {}),
          x: d.x,
          z: d.z,
          size: landscape.cellSizeM,
          built: d.built,
          progress: d.progress,
          // bez zvířat, bez zásoby sena – prázdná ohrada
          oxen: 0,
          trainees: 0,
          cows: 0,
          ...(d.built ? { stocked: false as const } : {}),
          // zapálená útokem hoří ode dne zapálení (`seenWithWrecks` – den záznamu)
          ...(d.burning ? { burning: part.day } : {}),
          ...(d.demolition !== undefined ? { demolition: d.demolition, demolitionSite: d.id } : {}),
          ...(d.condition !== undefined ? { condition: Math.floor(d.condition * 100) / 100 } : {}),
        });
        break;
      case 'sacred':
        sacred.buildings.push({
          id: d.id,
          kind: d.type,
          position: d.position,
          built: d.built,
          progress: d.progress,
          ...(d.condition !== undefined ? { condition: Math.floor(d.condition * 100) / 100 } : {}),
          ...(d.demolition !== undefined ? { demolition: d.demolition } : {}),
        });
        break;
      case 'sacredRuin':
        (sacred.ruins ??= []).push(
          sceneSacredRuinOf({ id: d.id, kind: d.type, position: d.position }, d.overgrowth),
        );
        break;
      case 'church':
        churches.push({
          id: d.id,
          type: d.type,
          dims: d.dims,
          position: d.position,
          progress: d.progress,
          decorated: d.decorated,
          built: d.built,
          priest: false,
          graves: 0,
          // vyhořelá střecha (v den zřícení dohořívá mezi zdmi), zapálená výpravou hoří hned
          ...(d.roofBurnedDay === undefined
            ? {}
            : { roofBurned: true as const, roofBurnedDay: d.roofBurnedDay }),
          ...(d.roofFire === undefined || d.roofBurnedDay !== undefined
            ? {}
            : { roofFire: d.roofFire }),
        });
        break;
      case 'threshing':
        floors.push({
          id: d.id,
          position: d.position,
          built: d.built,
          progress: d.demolition !== undefined ? demolitionSiteProgress(d.demolition) : d.progress,
          ...(d.demolition !== undefined ? { demolition: d.demolition } : {}),
        });
        break;
      case 'kiln':
        kilns.push({
          id: d.id,
          burnerId: d.burnerId,
          x: d.x,
          z: d.z,
          ...sceneKilnStateOf(d.stage, d.progress, d.charcoal),
        });
        break;
      case 'kilnRemnant':
        remnants.push(sceneKilnRemnantOf(d, d.overgrowth));
        break;
      case 'ruin':
        ruins.push(sceneRuinOf({ ...d, day: d.since }, d.overgrowth, landscape));
        break;
      case 'fortification':
        forts.push(...fortOf(d, part, landscape));
        break;
      // most hotový, nebo zbytky zaniklého – jako `sceneBridges` vlastní vsi
      case 'bridge':
        bridges.push({
          id: d.id,
          kind: d.bridge,
          ends: d.ends,
          built: true,
          progress: 1,
          ...(d.gone !== undefined ? { gone: d.gone } : {}),
        });
        break;
    }
  }
  if (sacred.buildings.length > 0 || sacred.ruins) scene.sacred = sacred;
  if (pens.length > 0) scene.pens = pens;
  if (churches.length > 0) scene.churches = churches;
  if (floors.length > 0) scene.threshingFloors = floors;
  if (kilns.length > 0) scene.kilns = kilns;
  if (remnants.length > 0) scene.kilnRemnants = remnants;
  if (ruins.length > 0) scene.ruins = ruins;
  if (forts.length > 0) scene.forts = forts;
  if (bridges.length > 0) scene.bridges = bridges;
  const fireDay = seen.parts.find((p) => p.data.kind === 'dwelling' && p.data.burning)?.day;
  if (burning.length > 0 && fireDay !== undefined) scene.fire = { day: fireDay, burning };
  return scene;
}

/**
 * Opevnění z dat znalosti stejným převodem jako vlastní ves; stáří úseků ke dni, kdy je muži
 * viděli (stará zpráva), stavby z `works` (průběh úseků a bran).
 */
function fortOf(
  d: SeenFortification,
  part: SeenPart,
  landscape: Landscape,
): NonNullable<SceneVillage['forts']> {
  const constructions = d.works.map(
    (w): Construction =>
      ({
        ...w,
        kind: 'fortification',
        fortificationId: d.fort.id,
        startedDay: part.day,
        cost: 0,
        dwellingType: null,
        position: null,
        dwellingId: null,
        fieldId: null,
      }) as unknown as Construction,
  );
  const state: Pick<VillageState, 'fortifications' | 'constructions'> = {
    fortifications: [d.fort],
    constructions,
  };
  // cizí ves: jen jedno opevnění bez mostů a cest – cesta ven kolem čáry se nepočítá
  return sceneFortifications(state, landscape, part.day, false);
}
