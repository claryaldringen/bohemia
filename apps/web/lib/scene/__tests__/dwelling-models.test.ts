import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DWELLING_FOOTPRINT_M } from '@bohemia/game';

// manor.md – Druhy dvorce: rychta má jiný vzhled než srubový dvorec, ale stejný půdorys;
// ikony rychty a kamenného dvorce kreslí tools/blender/icons.py.

const PUBLIC = join(__dirname, '../../../public');
const MODELS = join(PUBLIC, 'models/dwellings');
const ICONS = join(PUBLIC, 'icons/build');

interface GltfJson {
  nodes: { name?: string }[];
  accessors: { min?: number[]; max?: number[]; type: string }[];
}

/** JSON část GLB (první chunk za hlavičkou). */
function chunkJson(glb: Buffer): string {
  const length = glb.readUInt32LE(12);
  return glb.subarray(20, 20 + length).toString('utf8');
}

/** Rozsah pozic (x, y, z) podle `min` / `max` přístupů typu VEC3. */
function sizeOf(json: GltfJson): [number, number, number] {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const a of json.accessors) {
    if (a.type !== 'VEC3' || !a.min || !a.max) continue;
    for (let i = 0; i < 3; i++) {
      lo[i] = Math.min(lo[i] ?? Infinity, a.min[i] ?? Infinity);
      hi[i] = Math.max(hi[i] ?? -Infinity, a.max[i] ?? -Infinity);
    }
  }
  return [(hi[0] ?? 0) - (lo[0] ?? 0), (hi[1] ?? 0) - (lo[1] ?? 0), (hi[2] ?? 0) - (lo[2] ?? 0)];
}

describe('modely obydlí – rychta', () => {
  it('rychta.glb – glTF s uzlem rychta a půdorysem srubového dvorce', () => {
    const glb = readFileSync(join(MODELS, 'rychta.glb'));
    expect(glb.subarray(0, 4).toString('ascii')).toBe('glTF');
    const json = JSON.parse(chunkJson(glb)) as GltfJson;
    expect(json.nodes.map((n) => n.name)).toContain('rychta');
    const [w, , d] = sizeOf(json);
    // přesah střechy srubového dvorce (overhang) je 0,9 m
    expect(w).toBeLessThanOrEqual(DWELLING_FOOTPRINT_M['dvorec-srub'].width + 2 * 0.9);
    expect(d).toBeLessThanOrEqual(DWELLING_FOOTPRINT_M['dvorec-srub'].depth + 2 * 0.9);
  });

  it('ikony rychta a dvorec-kamen existují', () => {
    for (const icon of ['rychta', 'dvorec-kamen'])
      expect(existsSync(join(ICONS, `${icon}.png`))).toBe(true);
  });
});
