// Stopy přepadení karavan na mapě vsi (docs/design/news.md – Přepadení karavany, bod 2; Martin
// 8. 12. 2026: „ves se to dozví až když kolem místa přepadení někdo projde“ a „Ano“ na návrh
// Clauda – kdokoli do 150 m, i vesničan, který tam pracuje na poli nebo v lese). Svět karavan
// zapíše stopy do schránky vsi (`raid-traces`), ves si je poznamená a na konci každého dne se
// podívá, kde dnes její lidé byli: doma, při práci dne (`VillageState.labor` – kam práce opravdu
// šla) a na cestách vsi, po kterých se chodí. Výsledek závisí jen na stavu vsi na konci dne –
// dopočet po kouscích dává totéž.

import type { Landscape, ObstacleLayer } from '../../landscape';
import { tileCenterWorld } from '../../landscape';
import { TIDINGS } from '../../world/rules-tidings';
import type { TidingFact } from '../../world/tidings';
import { villageCemeteries } from '../buildings/cemetery';
import { villageOrchards } from '../buildings/orchard';
import { villageVineyards } from '../buildings/vineyard';
import { villagePens } from '../livestock/oxen';
import { obstaclePosition } from '../paths/terrain';
import { squareCenter } from '../placement/square-grid';
import { landscapeTrailLines } from '../trade/premium-route';
import type { LaborTarget, SquareGrid, TileCell, VillageState } from '../types';
import { fishingPools } from '../wildlife/wildlife-land';
import { hearTidings } from './tidings';

type RaidFact = Extract<TidingFact, { kind: 'raid' }>;

interface Spot {
  x: number;
  z: number;
}

/**
 * Kde dnes lidé vsi byli: body a čtverce (střed a poloměr – čtverec jako kruh opsaný, o pár metrů
 * víc než jeho roh) a lomené čáry (cesty, stezka).
 */
interface PeopleSpots {
  round: { x: number; z: number; r: number }[];
  lines: (readonly Spot[])[];
}

const sameRaid = (a: RaidFact, b: RaidFact): boolean =>
  a.day === b.day && a.cell.x === b.cell.x && a.cell.y === b.cell.y;

/** Zná ves zprávu o tomto přepadení? */
function knowsRaid(state: Pick<VillageState, 'tidings'>, fact: RaidFact): boolean {
  return (state.tidings ?? []).some((t) => t.fact.kind === 'raid' && sameRaid(t.fact, fact));
}

/**
 * Událost schránky `raid-traces` (mutuje stav): ves si stopy poznamená, pokud o přepadení ještě
 * neví; tytéž stopy podruhé nic.
 */
export function noteRaidTraces(state: VillageState, fact: RaidFact, at: Spot): void {
  if (knowsRaid(state, fact)) return;
  const list = (state.raidTraces ??= []);
  if (list.some((t) => sameRaid(t.fact, fact) && t.x === at.x && t.z === at.z)) return;
  list.push({ fact: { kind: 'raid', cell: { ...fact.cell }, day: fact.day }, x: at.x, z: at.z });
}

/**
 * Konec dne `day` (mutuje stav – simulate.ts po práci dne): stopy, kolem kterých dnes byl někdo
 * z lidí vsi do `TIDINGS.traceReachM` (`peopleSpotsOf`), ves pozná – zprávu slyší se zdrojem
 * `traces` (`hearTidings` – kronika); stopy starší než `TIDINGS.raidDays` a přepadení, o kterém
 * ves mezitím slyšela jinak, zmizí. `landscape` a `obstacles` jako u dopočtu – bez krajiny jen
 * domy, body práce a cesty (čtverce polí a sadů ne).
 */
export function raidTracesDay(
  state: VillageState,
  day: number,
  landscape: Landscape | null,
  obstacles: ObstacleLayer | null,
): void {
  const list = state.raidTraces;
  if (list === undefined) return;
  const live = list.filter(
    (t) => day <= t.fact.day + TIDINGS.raidDays && !knowsRaid(state, t.fact),
  );
  const spots = live.length > 0 ? peopleSpotsOf(state, day, landscape, obstacles) : null;
  const seen = spots ? live.filter((t) => isNear(spots, t, TIDINGS.traceReachM)) : [];
  if (seen.length > 0) {
    hearTidings(
      state,
      seen.map((t) => t.fact),
      day,
      'traces',
    );
  }
  const rest = live.filter((t) => !seen.includes(t));
  if (rest.length > 0) state.raidTraces = rest;
  else delete state.raidTraces;
}

/** Je bod `p` do `reach` m od některého místa, kde lidé dnes byli? */
function isNear(spots: PeopleSpots, p: Spot, reach: number): boolean {
  for (const s of spots.round) {
    const dx = s.x - p.x;
    const dz = s.z - p.z;
    const r = reach + s.r;
    if (dx * dx + dz * dz <= r * r) return true;
  }
  return spots.lines.some((line) => lineDistance(line, p) <= reach);
}

/** Vzdálenost bodu od lomené čáry (m); jeden bod – k němu, prázdná – nekonečno. */
function lineDistance(line: readonly Spot[], p: Spot): number {
  let best = Infinity;
  for (let i = 0; i < line.length; i++) {
    const a = line[i]!;
    const b = line[i + 1] ?? a;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len2 = dx * dx + dz * dz;
    const f = len2 > 0 ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / len2)) : 0;
    const ex = a.x + dx * f - p.x;
    const ez = a.z + dz * f - p.z;
    best = Math.min(best, Math.sqrt(ex * ex + ez * ez));
  }
  return best;
}

/**
 * Kde dnes lidé vsi byli (news.md – Přepadení karavany, bod 2; návrh Clauda, jak „kolem místa
 * projde“ číst ze stavu vsi):
 * - **doma** – obydlí, ve kterých někdo bydlí;
 * - **při práci dne** – cíle rozdělení práce dne (`VillageState.labor` ze dne `day`): díly pole,
 *   přes které práce dnes postoupila (bez nich celé pole), sad, vinice, hřbitov, ohrada, louka
 *   v seči, kácené stromy, stavby a staveniště, milíř, rudiště a hliniště, lom, humno, obilná jáma,
 *   voda pro vůz, tůň na ryby, čelo vozové cesty, kraj mapy, zemská stezka a pevná cesta;
 * - **cestou** – cesty vsi, po kterých se chodí: ne opuštěné, s provozem v poslední roční kontrole
 *   (`Road.traffic`) nebo ještě bez ní (nová cesta).
 */
function peopleSpotsOf(
  state: VillageState,
  day: number,
  landscape: Landscape | null,
  obstacles: ObstacleLayer | null,
): PeopleSpots {
  const round: PeopleSpots['round'] = [];
  const lines: PeopleSpots['lines'] = [];
  const point = (p: Spot | null | undefined): void => {
    if (p) round.push({ x: p.x, z: p.z, r: 0 });
  };
  // čtverec o hraně `size` – kruh opsaný (polovina úhlopříčky ≈ 0,71 hrany)
  const square = (c: Spot, size: number): void => {
    round.push({ x: c.x, z: c.z, r: size * 0.7072 });
  };
  const gridSquare = (cell: TileCell, grid: SquareGrid | undefined): void => {
    if (landscape) square(squareCenter(landscape, grid, cell), landscape.cellSizeM);
  };
  const occupied = new Set(state.people.map((p) => p.dwellingId));
  for (const d of state.dwellings) if (occupied.has(d.id)) point(d.position);
  const roads = state.roads?.roads ?? [];
  for (const r of roads) {
    const last = r.traffic[r.traffic.length - 1];
    if (!r.abandoned && (last === undefined || last > 0)) lines.push(r.points);
  }
  if (state.labor?.day !== day) return { round, lines };
  for (const share of state.labor.shares) {
    laborSpots(share.target);
  }
  return { round, lines };

  function laborSpots(t: LaborTarget): void {
    switch (t.kind) {
      case 'field': {
        const grid = state.fields.find((f) => f.id === t.id)?.grid;
        const only = t.parts ? new Set(t.parts) : null;
        for (const p of state.parts) {
          if (p.fieldId !== t.id || p.cell === undefined || (only && !only.has(p.id))) continue;
          gridSquare(p.cell, grid);
        }
        return;
      }
      case 'orchard':
      case 'vineyard': {
        const stands = t.kind === 'orchard' ? villageOrchards(state) : villageVineyards(state);
        const stand = stands.find((o) => o.id === t.id);
        for (const sq of stand?.squares ?? []) gridSquare(sq.cell, stand?.grid);
        return;
      }
      case 'cemetery': {
        const c = villageCemeteries(state).find((x) => x.id === t.id);
        for (const sq of c?.squares ?? []) square(sq, c!.squareSizeM);
        return;
      }
      case 'pen': {
        const pen = villagePens(state).find((x) => x.id === t.id);
        const size = landscape?.cellSizeM ?? 0;
        if (pen) square(pen, size);
        for (const sq of pen?.extraSquares ?? []) square(sq, size);
        return;
      }
      case 'meadow':
        if (landscape) {
          for (const c of t.cells) {
            square(tileCenterWorld(landscape, c.x, c.y), landscape.cellSizeM);
          }
        }
        return;
      case 'trees':
        if (obstacles) for (const id of t.ids) point(obstaclePosition(obstacles, id));
        return;
      case 'dwelling':
        point(state.dwellings.find((d) => d.id === t.id)?.position);
        return;
      case 'site':
        point(state.constructions.find((c) => c.id === t.id)?.position);
        return;
      case 'sacred':
        point(state.sacredBuildings?.find((b) => b.id === t.id)?.position);
        return;
      case 'threshing-floor':
        point(state.threshingFloors?.find((f) => f.id === t.id)?.position);
        return;
      case 'quarry':
        point(state.quarries?.find((q) => q.outcropId === t.id));
        return;
      case 'road': {
        const road = roads.find((r) => r.id === t.id);
        if (road) lines.push(road.points);
        return;
      }
      case 'trail': {
        // nosiči k sousedovi jdou po zemské stezce vsi – její úseky, jinak stezka krajiny
        const trail = state.trails?.find((x) => x.id === t.id);
        const pieces = new Set(trail?.pieces.map((p) => p.roadId) ?? []);
        const own = roads.filter((r) => pieces.has(r.id));
        if (own.length > 0) for (const r of own) lines.push(r.points);
        else if (landscape) lines.push(...landscapeTrailLines(landscape));
        return;
      }
      case 'pool':
        if (landscape) point(fishingPools(landscape, state)[t.index]);
        return;
      case 'wagon':
      case 'kiln':
      case 'ore':
      case 'clay':
      case 'edge':
      case 'water':
      case 'grain-pit':
        point(t);
        return;
      case 'village':
        return;
    }
  }
}
