import { describe, expect, it } from 'vitest';
import { STEEP_SLOPE } from '@bohemia/game';
import { SUN_DIRECTION } from '../constants';
import { REFERENCE_DAY, seasonLook } from '../season-look';
import {
  CLIFF_EDGE,
  CLIFF_FACE,
  CLIFF_HELPERS_GLSL,
  CLIFF_HELPERS_WGSL,
  CLIFF_LIGHT,
  sceneNormalY,
  TERRAIN_LAYER_SLOTS,
  TERRAIN_UV_GLSL,
  TERRAIN_UV_WGSL,
  terrainCliffCode,
  terrainCliffLightCode,
  terrainLayersCode,
} from '../terrain-shader';

describe('míchání vrstev terénu – jen vrstvy s nenulovou vahou', () => {
  it('vrstvy mají stejné váhy a opakování jako dřív (pořadí sčítání se nemění)', () => {
    expect(TERRAIN_LAYER_SLOTS.map((s) => `${s.weight}|${s.repeat}`)).toEqual([
      'wA.r|layerRepeatA.x',
      'wA.g|layerRepeatA.y',
      'wA.b|layerRepeatA.z',
      'wA.a|layerRepeatA.w',
      'wB.r|layerRepeatB.x',
      'wB.g|layerRepeatB.y',
      'wC.r|layerRepeatC.x',
      'wC.g|layerRepeatC.y',
      'wB.a|layerRepeatB.z',
      'wC.b|layerRepeatC.z',
      'wC.a|layerRepeatC.w',
    ]);
  });

  for (const language of ['glsl', 'wgsl'] as const) {
    it(`${language}: každá vrstva se čte jednou, jen při váze > 0, s gradientem spočteným předem`, () => {
      const code = terrainLayersCode(language);
      const lines = code.split('\n');
      // derivace mimo podmínky – na začátku
      expect(lines[0]).toMatch(language === 'glsl' ? /dFdx\(terrainXz\)/ : /dpdx\(terrainXz\)/);
      expect(lines[1]).toMatch(language === 'glsl' ? /dFdy\(terrainXz\)/ : /dpdy\(terrainXz\)/);
      TERRAIN_LAYER_SLOTS.forEach(({ weight, repeat, steep }, i) => {
        const fn = steep ? 'terrainSteepLayer' : 'terrainLayer';
        const line = lines.find((l) => l.includes(`${fn}(layer${i},`))!;
        expect(line.startsWith(`if (${weight} > 0.0) { terrainColor += ${fn}(`)).toBe(true);
        expect(line).toContain(repeat);
        expect(line.endsWith(`* ${weight}; }`)).toBe(true);
      });
      // derivace polohy pro boční mapování skály a suti také předem (před první vrstvou)
      const firstLayer = lines.findIndex((l) => l.includes('(layer0,'));
      const posDerivative = lines.findIndex((l) =>
        l.includes(language === 'glsl' ? 'dFdy(terrainPos)' : 'dpdy(terrainPos)'),
      );
      expect(posDerivative).toBeGreaterThan(1);
      expect(posDerivative).toBeLessThan(firstLayer);
      // žádné čtení vrstvy bez gradientu (v podmínce by derivace nebyly definované)
      expect(code).not.toMatch(/texture2D\(layer|textureSample\(layer|texture\(layer/);
    });
  }

  it('boční mapování jen pro suť a skálu (čelo skalní stěny), čtení s gradientem z derivací polohy', () => {
    expect(TERRAIN_LAYER_SLOTS.flatMap((s, i) => (s.steep ? [i] : []))).toEqual([6, 10]);
    for (const helpers of [TERRAIN_UV_GLSL, TERRAIN_UV_WGSL]) {
      // svislé roviny z–y a x–y; gradient = tytéž složky derivací polohy
      expect(helpers).toMatch(/\(p\.z, -p\.y\) \/ repeatM, vec2f?\(dpx\.z, -dpx\.y\) \/ repeatM/);
      expect(helpers).toMatch(/\(p\.x, -p\.y\) \/ repeatM, vec2f?\(dpx\.x, -dpx\.y\) \/ repeatM/);
      // na mírném terénu (side.z = 0) jen rovinné mapování jako u ostatních vrstev
      expect(helpers).toMatch(
        /if \(side\.z < 1\.0\) \{ c \+= \(1\.0 - side\.z\) \* terrainLayer\(/,
      );
    }
  });

  it('UV vrstvy je lineární část + posun: gradient UV = tatáž lineární část derivací (GLSL i WGSL)', () => {
    for (const helpers of [TERRAIN_UV_GLSL, TERRAIN_UV_WGSL]) {
      expect(helpers).toMatch(/return terrainLayerDir\(xz, repeatM\);/);
      expect(helpers).toMatch(/return terrainLayerDir2\(xz, repeatM\) \+ vec2f?\(0\.37, 0\.71\);/);
      // lineární části bez konstanty – jen násobky složek d
      expect(helpers).toMatch(/\(d\.x \+ d\.y, d\.y - d\.x\) \* 0\.70710678 \/ repeatM;/);
      expect(helpers).toMatch(
        /\(d\.x \* 0\.94 - d\.y \* 0\.34, d\.x \* 0\.34 \+ d\.y \* 0\.94\) \/ \(repeatM \* 2\.3\);/,
      );
      // obě čtení vrstvy s gradientem z lineární části derivací
      expect(helpers).toMatch(/terrainLayerDir\(dx, repeatM\), terrainLayerDir\(dy, repeatM\)/);
      expect(helpers).toMatch(/terrainLayerDir2\(dx, repeatM\), terrainLayerDir2\(dy, repeatM\)/);
      expect(helpers).toMatch(/0\.55 \* texture(SampleGrad|Grad)\(/);
      expect(helpers).toMatch(/\+ 0\.45 \* texture(SampleGrad|Grad)\(/);
    }
  });

  it('lineární část je opravdu lineární: UV(xz + d) − UV(xz) = Dir(d)', () => {
    const dir = (x: number, z: number, r: number): [number, number] => [
      ((x + z) * 0.70710678) / r,
      ((z - x) * 0.70710678) / r,
    ];
    const dir2 = (x: number, z: number, r: number): [number, number] => [
      (x * 0.94 - z * 0.34) / (r * 2.3),
      (x * 0.34 + z * 0.94) / (r * 2.3),
    ];
    const uv2 = (x: number, z: number, r: number): [number, number] => {
      const [u, v] = dir2(x, z, r);
      return [u + 0.37, v + 0.71];
    };
    for (const [x, z, dx, dz, r] of [
      [120.5, -340.25, 0.031, 0.004, 65],
      [-800, 700, 0.5, -0.2, 12],
    ] as const) {
      const a = uv2(x, z, r);
      const b = uv2(x + dx, z + dz, r);
      const d = dir2(dx, dz, r);
      expect(b[0] - a[0]).toBeCloseTo(d[0], 9);
      expect(b[1] - a[1]).toBeCloseTo(d[1], 9);
      const p = dir(x, z, r);
      const q = dir(x + dx, z + dz, r);
      const e = dir(dx, dz, r);
      expect(q[0] - p[0]).toBeCloseTo(e[0], 9);
      expect(q[1] - p[1]).toBeCloseTo(e[1], 9);
    }
  });
});

describe('skála na skoro svislé ploše (CLIFF_FACE)', () => {
  it('skála plně od meze srázu STEEP_SLOPE (převýšení ×3), krátký přechod jen pod ní', () => {
    // herní 0,45 m/m ×3 = 1,35 → ≈ 53,5°, normála y ≈ 0,595
    expect(CLIFF_FACE.full).toBeCloseTo(sceneNormalY(STEEP_SLOPE), 9);
    expect(CLIFF_FACE.full).toBeCloseTo(0.595, 3);
    // ve shaderu je mez na tisíciny – posun pod 0,1° nevadí
    expect(Math.abs(Number(CLIFF_FACE.full.toFixed(3)) - CLIFF_FACE.full)).toBeLessThan(0.001);
    // přechod: skála začíná nejvýš o pětinu méně strmě než mez
    expect(CLIFF_FACE.none).toBeLessThan(sceneNormalY(STEEP_SLOPE * 0.8));
  });

  it('váha podle strmější z normály trojúhelníku a vrcholové, hranice podle šumu jen pod mezí', () => {
    expect(CLIFF_FACE.full).toBeLessThan(CLIFF_FACE.none);
    // mírnější než boční mapování ostatních vrstev nezačíná – skála jen na opravdu strmé ploše
    expect(CLIFF_FACE.none).toBeLessThan(0.8);
    // šum hranice posouvá jen mírnější konec přechodu (skála přesahuje pod mez, nad ní je celá)
    expect(CLIFF_EDGE.reach).toBeGreaterThan(CLIFF_FACE.none);
    expect(CLIFF_EDGE.reach).toBeLessThan(0.8);
    // suť s trávou až za skálou, na mírnějším svahu
    expect(CLIFF_EDGE.screeTo).toBeGreaterThan(CLIFF_FACE.none);
    for (const language of ['glsl', 'wgsl'] as const) {
      const code = terrainCliffCode(language);
      expect(code).toContain('terrainSteepY = min(abs(terrainFaceN.y), abs(normalW.y));');
      expect(code).toContain(
        `smoothstep(${CLIFF_FACE.full.toFixed(3)}, ${CLIFF_FACE.none.toFixed(3)} + ${(CLIFF_EDGE.reach - CLIFF_FACE.none).toFixed(3)} * terrainEdgeNoise, terrainSteepY)`,
      );
      expect(code).toMatch(
        /if \(terrainCliff > 0\.0\) \{\n {2}\S+ crTex = terrainSideLayer\(cliffRock,/,
      );
    }
  });

  it('skála bez sampleru navíc a bez derivací v podmínce (WGSL by je odmítl)', () => {
    for (const code of [
      terrainCliffCode('glsl'),
      terrainCliffCode('wgsl'),
      CLIFF_HELPERS_GLSL,
      CLIFF_HELPERS_WGSL,
      terrainCliffLightCode('glsl'),
      terrainCliffLightCode('wgsl'),
    ]) {
      // čte jen cliffRock a vrstvy grass (layer0) a rocky (layer10) – samplery, které už jsou
      const textures = new Set(code.match(/\b(cliffRock|layer\d+|splat\d)\b/g) ?? []);
      for (const t of textures) expect(['cliffRock', 'layer0', 'layer10']).toContain(t);
      // čtení jen přes gradient (terrainSideLayer / terrainLayer), žádná derivace
      expect(code).not.toMatch(/dFdx|dFdy|dpdx|dpdy|fwidth|texture2D\(|textureSample\(|texture\(/);
    }
  });

  it('GLSL i WGSL dávají stejné výstupy skály, římsy a suti', () => {
    const outputs = (code: string): string[] =>
      [...code.matchAll(/^(?:float|vec3|let|var) (terrain\w+)/gm)].map((m) => m[1]!).sort();
    expect(outputs(terrainCliffCode('wgsl'))).toEqual(outputs(terrainCliffCode('glsl')));
    expect(outputs(terrainCliffCode('glsl'))).toEqual([
      'terrainCliff',
      'terrainCliffBump',
      'terrainCliffColor',
      'terrainEdgeNoise',
      'terrainLedge',
      'terrainScree',
      'terrainScreeColor',
      'terrainSteepY',
    ]);
    for (const language of ['glsl', 'wgsl'] as const) {
      expect(terrainCliffLightCode(language)).toMatch(
        /^normalW = normalize\(normalW \+ terrainCliff \* \(terrainCliffBump \+ vec3f?\(0\.0, [\d.]+, 0\.0\)\)\);$/,
      );
    }
  });

  it('čelo odvrácené od slunce: dřív ≈ třetina světla roviny, s ohnutím k obloze aspoň polovina', () => {
    // letní světlo scény (season-look.ts) – polokoule 'sky' (0,2; 1; 0,1) a slunce SUN_DIRECTION
    const { light } = seasonLook(REFERENCE_DAY);
    const norm = (v: readonly number[]): number[] => {
      const l = Math.hypot(...v);
      return v.map((c) => c / l);
    };
    const dot = (a: readonly number[], b: readonly number[]): number =>
      a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
    const sky = norm([0.2, 1, 0.1]);
    const toSun = norm([-SUN_DIRECTION.x, -SUN_DIRECTION.y, -SUN_DIRECTION.z]);
    const lum = (c: readonly number[]): number => (c[0]! + c[1]! + c[2]!) / 3;
    const lit = (n: readonly number[]): number => {
      const k = 0.5 + 0.5 * dot(n, sky);
      const hemi =
        light.skyIntensity *
        (lum(light.groundColor) + k * (lum(light.skyColor) - lum(light.groundColor)));
      return hemi + light.sunIntensity * lum(light.sunColor) * Math.max(0, dot(n, toSun));
    };
    // čelo srázu na soutoku (seed 58) – normála změřená ve scéně
    const face = norm([0.02, 0.25, -0.97]);
    const flat = lit([0, 1, 0]);
    expect(lit(face) / flat).toBeLessThan(0.35);
    const bent = norm([face[0]!, face[1]! + CLIFF_LIGHT.lift, face[2]!]);
    expect(lit(bent) / flat).toBeGreaterThan(0.5);
  });
});
