import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import {
  buildForestField,
  cliffClearingOf,
  cliffWallsOf,
  CURRENT_LAYER_VERSIONS,
  defaultAsset,
  generateLandscape,
  transferPrecision,
} from '@bohemia/game';
import { describe, expect, it } from 'vitest';
import { HEIGHT_SCALE } from '../constants';
import { createForestCanopy } from '../forest-canopy';
import { buildRenderSurface } from '../render-surface';

// Plocha korun lesa u skalní stěny (landscape.md – Skalní stěny): nad čelem a pasekou lomu
// zapadne pod zem, jinak by v lese zakryla skálu roztaženou texturou korun.
describe('plocha korun u skalní stěny', () => {
  it('nad pasekou lomu a čelem je pod zemí, hluboko v lese nad ní', () => {
    const l = transferPrecision(
      generateLandscape(1, CURRENT_LAYER_VERSIONS, undefined, null, [defaultAsset('quarry')]),
    );
    const surface = buildRenderSurface(l);
    const canopy = createForestCanopy(new Scene(new NullEngine()), surface, buildForestField(l), l);
    expect(canopy).not.toBeNull();
    const positions = canopy!.mesh.getVerticesData(VertexBuffer.PositionKind)!;
    const clearing = cliffClearingOf(l);
    const quarry = cliffWallsOf(l).find((w) => w.kind === 'quarry')!;
    const near = (x: number, z: number): boolean =>
      quarry.points.some((p) => Math.abs(p.x - x) < 60 && Math.abs(p.z - z) < 60);
    let bare = 0;
    let above = 0;
    for (let k = 0; k < positions.length; k += 3) {
      const x = positions[k]!;
      const z = positions[k + 2]!;
      if (!near(x, z)) continue;
      const ground = surface.heightAt(x, z) * HEIGHT_SCALE;
      const hit = clearing.at(x, z);
      if (hit && hit.weight > 0.99 && hit.distanceM <= 0) {
        bare++;
        expect(positions[k + 1]!).toBeLessThanOrEqual(ground + 1e-3);
      } else if (!hit || hit.distanceM > 20) {
        if (positions[k + 1]! > ground + 3) above++;
      }
    }
    // lom stojí v lese (seed 1): plocha korun nad pasekou existuje a kolem ní les zůstane
    expect(bare).toBeGreaterThan(50);
    expect(above).toBeGreaterThan(50);
  });
});
