import {
  CURRENT_LAYER_VERSIONS,
  bridgeSpanAt,
  checkBridgePlacement,
  watercourses,
  type BridgeSpan,
  type Landscape,
  type PlacementVillage,
  type SkeletonSlice,
} from '@bohemia/game';
import { query } from './village-helpers';

// Mosty v e2e (bridges.spec.ts, bridge-attack.spec.ts): mapa s řekou kostry a místo pro most.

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
