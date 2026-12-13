import { churchRoofed } from '../village/buildings/church-roof';
import { churchDoor } from '../village/buildings/church-geometry';
import { sameCell, type GridCell } from '../village/people/world-grid';
import type { CaptureRef } from '../village/types';
import { gridOf, MissingData, type TickContext, type TickOut } from './tick-context';
import { homeVillageIds } from './journey-homes';
import { buildingAtHand } from './journey-inside';
import { applyCommand, chosenMembers } from './journey-parties';
import { houseReachable } from './journey-plunder';
import type {
  BuildingTarget,
  ChurchTarget,
  JourneyCommand,
  JourneyMember,
  JourneyState,
} from './journey-types';
import type { MarchGrid, Pos } from './march-grid';
import { dist2 } from './orders';

// Zapálit tlačítkem (plán Dobývání budov – Úloha 6; building-capture.md – Zapálit; Rozhodnutí
// koordinátora 13. 12. 2026 – návrh Clauda: věc, která ve hře nedává smysl, je chyba): budova cizí
// vsi, kterou má výprava k dispozici, se nezapálí z dálky – k budově jde nejbližší schopný muž
// výpravy na mapě vsi (`torchBearer`; jako Útok s Ctrl na vybraného muže: `applyCommand` `attack`
// s cílem `mode: 'burn'`) a budova chytne v taktu, kdy dojde do `WAR.burn.reachM`; shoří s tím, co
// v ní je, lidé výpravy uvnitř vyjdou. Žádný schopný muž – nic.

/**
 * Nejbližší schopný muž výpravy `s` k místu `at` na mapě `cell`: živý, nezraněný, ne zajatec, venku
 * (ne v budově), nebojující (napadená skupina, skupina v boji), z hloučku na mapě `cell`, který k
 * místu `at` dojde (`houseReachable`); stejně vzdálení – první v pořadí `members`. Nikdo – null.
 */
export function torchBearer(
  s: JourneyState,
  cell: GridCell,
  at: Pos,
  grid: MarchGrid,
): JourneyMember | null {
  const groups = new Map(s.groups.map((g) => [g.id, g]));
  const fighting = new Set((s.fights ?? []).flatMap((f) => f.parties));
  const partyOf = new Map(s.groups.map((g) => [g.id, g.party]));
  let best: { m: JourneyMember; d: number } | null = null;
  for (const m of chosenMembers(s, undefined)) {
    const g = groups.get(m.group);
    if (!g || m.wounded || !sameCell(g.cell, cell) || fighting.has(partyOf.get(g.id)!)) continue;
    if (!houseReachable(grid, g.pos, at)) continue;
    const d = dist2(g.pos, at);
    if (best === null || d < best.d) best = { m, d };
  }
  return best?.m ?? null;
}

/** Mapa výpravy, na které stojí ves `villageId`; žádná – null. */
function mapOfVillage(s: JourneyState, villageId: string, ctx: TickContext): GridCell | null {
  for (const g of s.groups) {
    const map = ctx.world.landscapeOf(g.cell);
    if (map === null) throw new MissingData([{ ...g.cell }], []);
    if (map.villageIds.includes(villageId)) return g.cell;
  }
  return null;
}

/**
 * Zapálit (`set-fire`): budova `command.building` vsi `command.villageId` je k dispozici (ves ve
 * válce, na mapě výpravy, bez lidí jiného rodu uvnitř – `buildingAtHand`), stojí (obydlí; kostel se
 * střechou) a stojí u ní schopný muž, který k ní dojde (`torchBearer`) – ten dostane Útok `burn`
 * na ni (`applyCommand` `attack`; kostel s `hand` – bez šípů a žebříku). Jinak se nic nestane.
 */
export function setFire(
  s: JourneyState,
  command: Extract<JourneyCommand, { kind: 'set-fire' }>,
  ctx: TickContext,
  out: TickOut,
): void {
  const { villageId, building } = command;
  // vlastní ves výpravy se nezapaluje
  if (homeVillageIds(s).includes(villageId)) return;
  const cell = mapOfVillage(s, villageId, ctx);
  if (cell === null || !buildingAtHand(s, villageId, building, cell, ctx)) return;
  const owner = ctx.world.alarmOf?.(villageId);
  const target = owner ? targetOf(s, villageId, building, owner.houseId, cell, ctx) : null;
  if (target === null) return;
  const bearer = torchBearer(s, cell, target.pos, gridOf(cell, s.day, ctx));
  if (bearer === null) return;
  applyCommand(s, { kind: 'attack', people: [bearer.ref.personId], target }, ctx, out);
}

/** Cíl Útoku `burn` na budovu `building` (dům, dílnu, dvorec, kostel); nestojí – null. */
function targetOf(
  s: JourneyState,
  villageId: string,
  building: CaptureRef,
  houseId: string | null,
  cell: GridCell,
  ctx: TickContext,
): BuildingTarget | ChurchTarget | null {
  const village = ctx.world.villageAt(villageId, s.day);
  if (village === null) throw new MissingData([], [villageId]);
  if (houseId === null) return null;
  if (building.kind === 'church') {
    const church = village.churches?.find((c) => c.id === building.churchId);
    if (church === undefined || !churchRoofed(church)) return null;
    const door = churchDoor(church.type, church.dims, church.position);
    return {
      kind: 'church',
      villageId,
      churchId: church.id,
      houseId,
      cell: { ...cell },
      pos: { x: door.x, z: door.z },
      roof: { x: church.position.x, z: church.position.z },
      way: 'roof',
      mode: 'burn',
      hand: true,
      raided: true,
    };
  }
  const dwelling = village.dwellings.find((d) => d.id === building.dwellingId);
  if (dwelling === undefined) return null;
  return {
    kind: 'building',
    villageId,
    dwellingId: dwelling.id,
    houseId,
    cell: { ...cell },
    pos: { x: dwelling.position.x, z: dwelling.position.z },
    mode: 'burn',
    raided: true,
  };
}
