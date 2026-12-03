import { describe, expect, it } from 'vitest';
import { generateLandscape, springsOf, wetlandsOf } from '@bohemia/game';
import { terrainMeshHeight } from '../drape';
import { buildRenderSurface } from '../render-surface';
import { WETLAND_WATER, pondRadius, wetlandWaterPatch } from '../wetland-water';

// Tůňky a stružky mokřadů ve scéně: terén sítě je do tůněk sklopený, hladina jde do sítě vody
// potoka (stejný shader), stružka je souvislá blána po terénu.

const landscape = generateLandscape(42);
const surface = buildRenderSurface(landscape);
const waters = surface.wetlands!;

describe('tůňky a stružky mokřadů', () => {
  it('krajina seedu 42 má tůňky i prameniště', () => {
    expect(wetlandsOf(landscape).length + springsOf(landscape).length).toBeGreaterThan(0);
    expect(waters.ponds.length).toBeGreaterThan(0);
  });

  it('terén ve středu tůňky leží pod hladinou, na břehu nad ní', () => {
    for (const p of waters.ponds) {
      const center = surface.heightAt(p.x, p.z);
      expect(center).toBeLessThan(p.level);
      const a = 0.7;
      const out = pondRadius(p, a) * 1.6;
      expect(surface.heightAt(p.x + Math.cos(a) * out, p.z + Math.sin(a) * out)).toBeGreaterThan(
        center,
      );
    }
  });

  it('obrys tůňky je nepravidelný (poloměr se mění se směrem)', () => {
    const p = waters.ponds[0]!;
    const radii = Array.from({ length: 16 }, (_, k) => pondRadius(p, (k / 16) * Math.PI * 2));
    expect(Math.max(...radii) - Math.min(...radii)).toBeGreaterThan(1.5);
  });

  it('hladina má konečné vrcholy a indexy v mezích; stružka je souvislá po terénu', () => {
    const patch = wetlandWaterPatch(waters, (x, z) => terrainMeshHeight(surface, x, z));
    const count = patch.positions.length / 3;
    expect(count).toBeGreaterThan(0);
    expect(patch.flow.length).toBe(count * 4);
    expect(patch.info.length).toBe(count * 4);
    expect(patch.positions.every(Number.isFinite)).toBe(true);
    expect(Math.max(...patch.indices)).toBeLessThan(count);
    // sousední vzorky osy stružky (každý třetí vrchol) jsou od sebe nejvýš o krok
    const rivulet = wetlandWaterPatch(
      { ponds: [], rivulets: waters.rivulets.slice(0, 1) },
      (x, z) => terrainMeshHeight(surface, x, z),
    );
    for (let v = 3; v + 3 < rivulet.positions.length / 3; v += 3) {
      const a = (v + 1) * 3;
      const b = (v + 4) * 3;
      const d = Math.hypot(
        rivulet.positions[a]! - rivulet.positions[b]!,
        rivulet.positions[a + 2]! - rivulet.positions[b + 2]!,
      );
      expect(d).toBeLessThanOrEqual(WETLAND_WATER.rivuletStepM * 1.5);
    }
  });
});
