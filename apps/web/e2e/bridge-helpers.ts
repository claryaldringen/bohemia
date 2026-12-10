import {
  CURRENT_LAYER_VERSIONS,
  bridgeSpanAt,
  checkBridgePlacement,
  watercourses,
  type Bridge,
  type BridgeSpan,
  type GridCell,
  type Landscape,
  type PlacementVillage,
  type SkeletonSlice,
} from '@bohemia/game';
import { query, villageIdOf, villageOnNextMap } from './village-helpers';

// Mosty v e2e (bridges.spec.ts, bridge-attack.spec.ts, bridge-defence.spec.ts): mapa s řekou kostry,
// místo pro most a políčko světa za mostem.

/** Rovná řeka kostry shora dolů (výřez jako v boats.spec.ts). */
const RIVER_SLICE: SkeletonSlice = {
  world: 1,
  rivers: [
    { side: 'N', at: 60, widthM: 35, flow: 'in' },
    { side: 'S', at: 70, widthM: 35, flow: 'out' },
  ],
  trails: [],
};

/** Přepíše krajinu sídla hráče (před založením vsi) – seed 1 s řekou kostry. */
export async function riverMap(email: string): Promise<void> {
  await query(
    `UPDATE settlement s SET landscape_seed = 1, premium_type = NULL, layer_versions = $2::jsonb,
            skeleton = $3::jsonb
       FROM "user" u WHERE u.id = s.owner_id AND u.email = $1 AND s.is_seat AND s.archived_at IS NULL`,
    [
      email,
      JSON.stringify({ ...CURRENT_LAYER_VERSIONS, skeleton: 1 }),
      JSON.stringify(RIVER_SLICE),
    ],
  );
}

/** Bod kliku na řece nejblíž `near`, kde server most přijme (stejné funkce jako náhled). */
export function bridgeSite(
  l: Landscape,
  village: PlacementVillage,
  near: { x: number; z: number },
): { x: number; z: number; span: BridgeSpan } {
  let best: { x: number; z: number; span: BridgeSpan } | null = null;
  let bestD = Infinity;
  for (const course of watercourses(l)) {
    const pts = course.line.points;
    for (let i = 0; i < pts.length; i += 2) {
      const p = pts[i]!;
      const d = Math.hypot(p.x - near.x, p.z - near.z);
      if (d >= bestD) continue;
      const span = bridgeSpanAt(l, p.x, p.z, 0);
      if (span && checkBridgePlacement(l, village, span).ok) {
        best = { x: p.x, z: p.z, span };
        bestD = d;
      }
    }
  }
  if (!best) throw new Error('Na řece není přijatelné místo pro most.');
  return best;
}

/**
 * Sousední políčko světa za mostem (plán 2026-12-10-bridge-defence – Úloha 7): ve směru od branky
 * dvorce `gate` ke vzdálenějšímu konci mostu, po ose x, nebo z (řádek y) podle většího rozdílu.
 * Posily odtud přijdou přes okraj mapy vsi na té straně (`bridgeValue`).
 */
export function farSideCell(
  bridge: Pick<Bridge, 'ends'>,
  gate: { x: number; z: number },
  cell: GridCell,
): GridCell {
  const [e0, e1] = bridge.ends;
  const d = (e: readonly [number, number]): number => Math.hypot(e[0] - gate.x, e[1] - gate.z);
  const far = d(e0) >= d(e1) ? e0 : e1;
  const dx = far[0] - gate.x;
  const dz = far[1] - gate.z;
  return Math.abs(dx) >= Math.abs(dz)
    ? { x: cell.x + Math.sign(dx), y: cell.y }
    : { x: cell.x, y: cell.y + Math.sign(dz) };
}

/**
 * Ves na políčku světa `cell`: leží-li tam už sídlo se vsí, ta; jinak kopie vsi sídla
 * `settlementId` na tom políčku (`villageOnNextMap` – cizí ves rodu). Vrátí id vsi.
 */
export async function villageOnCell(
  settlementId: string,
  cell: GridCell,
  name: string,
): Promise<string> {
  const [there] = await query<{ id: string }>(
    `SELECT s.id FROM settlement s
       WHERE s.grid_x = $1 AND s.grid_y = $2 AND s.archived_at IS NULL`,
    [cell.x, cell.y],
  );
  if (there) return villageIdOf(there.id);
  return (await villageOnNextMap(settlementId, name, { cell })).id;
}
