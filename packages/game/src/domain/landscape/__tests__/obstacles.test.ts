import { describe, it, expect } from 'vitest';
import { detAtan2, detCos, detSin, wrapAngle } from '../det-math';
import { generateAcceptedLandscape, generateLandscape } from '../generate';
import { SKELETON_PREMIUM_VERSIONS } from '../premium/__tests__/skeleton-type-band';
import { SKELETON_BAND_CASES } from '../skeleton/__tests__/skeleton-band';
import { watersCenterline } from '../stream-geometry';
import {
  generateObstacles,
  obstacleGroups,
  obstaclesOf,
  scatterContext,
} from '../obstacles/generate';
import { CLEARED_KINDS } from '../obstacles/premium-rocks';
import {
  obstacleIndex,
  obstacleKind,
  obstacleLook,
  obstacleSpecies,
  obstaclesInTile,
  obstaclesNear,
} from '../obstacles/query';
import { OBSTACLE_SOURCES, obstacleId, type ObstacleLayer } from '../obstacles/types';
import { transferPrecision } from '../quantize';
import { isSteepAt } from '../steep';
import {
  CURRENT_LAYER_VERSIONS,
  INITIAL_LAYER_VERSIONS,
  PREVIOUS_LAYER_VERSIONS,
  type Landscape,
  type LayerVersions,
} from '../types';
import { tileOfWorldPoint } from '../world';

const landscape = generateLandscape(11);
const layer = generateObstacles(landscape);

/** Shodné vrstvy – stejná id, polohy, druhy, podoby i velikosti. */
function sameLayer(a: ObstacleLayer, b: ObstacleLayer): boolean {
  if (a.count !== b.count) return false;
  for (const key of ['id', 'x', 'z', 'kind', 'look', 'rotation', 'scale', 'impostor'] as const) {
    const left = a[key];
    const right = b[key];
    for (let i = 0; i < a.count; i++) if (left[i] !== right[i]) return false;
  }
  return true;
}

describe('generateObstacles – vrstva překážek', () => {
  it('má desítky tisíc stromů, tisíce keřů a stovky kamenů', () => {
    const count = (kind: string): number => {
      let n = 0;
      for (let i = 0; i < layer.count; i++) if (obstacleKind(layer, i) === kind) n++;
      return n;
    };
    expect(count('tree')).toBeGreaterThan(40_000);
    expect(count('youngTree')).toBeGreaterThan(300);
    expect(count('shrub')).toBeGreaterThan(4_000);
    expect(count('stone')).toBeGreaterThan(100);
    expect(count('snag') + count('fallenTree') + count('stump')).toBeGreaterThan(30);
  });

  it('id rostou (hledání půlením) a každé najde svou překážku', () => {
    for (let i = 1; i < layer.count; i++) expect(layer.id[i]!).toBeGreaterThan(layer.id[i - 1]!);
    for (let i = 0; i < layer.count; i += 97) expect(obstacleIndex(layer, layer.id[i]!)).toBe(i);
    expect(obstacleIndex(layer, 1)).toBe(-1);
  });

  it('stejná krajina = stejná vrstva (i jiný objekt krajiny)', () => {
    const again = generateObstacles({ ...landscape, surface: landscape.surface.slice() });
    expect(sameLayer(again, layer)).toBe(true);
  });

  it('z krajiny s přesností prohlížeče vyjde přesně stejná vrstva jako na serveru', () => {
    expect(sameLayer(generateObstacles(transferPrecision(landscape)), layer)).toBe(true);
  });

  it('jiný seed vrstvy = jiné rozmístění, terén se nemění', () => {
    const other: Landscape = { ...landscape, obstacleLayer: { seed: 99, version: 1 } };
    const otherLayer = generateObstacles(other);
    expect(sameLayer(otherLayer, layer)).toBe(false);
    // počty jsou podobné – mění se rozmístění, ne hustota
    expect(Math.abs(otherLayer.count - layer.count) / layer.count).toBeLessThan(0.05);
  });

  it('index po políčkách obsahuje každou překážku právě jednou, v jejím políčku', () => {
    let total = 0;
    for (let y = 0; y < landscape.size; y++) {
      for (let x = 0; x < landscape.size; x++) {
        for (const i of obstaclesInTile(layer, x, y)) {
          const tile = tileOfWorldPoint(landscape, layer.x[i]!, layer.z[i]!)!;
          expect(tile).toEqual({ x, y });
          total++;
        }
      }
    }
    expect(total).toBe(layer.count);
    const near = obstaclesNear(layer, -20, -20, 20, 20);
    for (const i of near) {
      expect(Math.abs(layer.x[i]!)).toBeLessThan(30 + 1e-3);
      expect(Math.abs(layer.z[i]!)).toBeLessThan(30 + 1e-3);
    }
  });

  it('stromy mají dřevinu, keře a kameny ne; impostory jsou jen dospělé stromy', () => {
    for (let i = 0; i < layer.count; i += 13) {
      const kind = obstacleKind(layer, i);
      const species = obstacleSpecies(layer, i);
      if (kind === 'tree' || kind === 'youngTree') expect(species).not.toBeNull();
      if (kind === 'shrub' || kind === 'stone' || kind === 'outcrop') expect(species).toBeNull();
      if (layer.impostor[i]) expect(kind).toBe('tree');
      expect(obstacleLook(layer, i)).toBeTypeOf('string');
    }
  });

  it('krajina bez vrstvy (ručně vyrobená) nemá překážky', () => {
    const empty = generateObstacles({ ...landscape, obstacleLayer: null });
    expect(empty.count).toBe(0);
    expect(obstaclesInTile(empty, 3, 3).length).toBe(0);
  });

  it('obstaclesOf počítá vrstvu jednou na objekt krajiny', () => {
    expect(obstaclesOf(landscape)).toBe(obstaclesOf(landscape));
  });
});

/** Otisk vrstvy: počet a FNV-1a přes bajty všech sloupců. */
function layerHash(l: ObstacleLayer): string {
  let h = 0x811c9dc5;
  const columns = [l.id, l.x, l.z, l.kind, l.look, l.rotation, l.scale, l.impostor];
  for (const column of columns) {
    const bytes = new Uint8Array(column.buffer, column.byteOffset, column.byteLength);
    for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i]!, 0x01000193);
  }
  return `${l.count}:${(h >>> 0).toString(16).padStart(8, '0')}`;
}

describe('vrstva překážek verze 1 – zlatý otisk', () => {
  // Vrstva po ostrém spuštění nesmí změnit ani bit (přepsala by krajiny hráčů). Když tenhle
  // test spadne, změnilo se něco, na čem vrstva stojí (rozmisťovače, pole lesa, osa potoka,
  // tvar terénu, det-math, generátor krajiny, simplex-noise…). Před spuštěním stačí otisk
  // vědomě přepsat; po spuštění je potřeba nová verze vrstvy a v1 zachovat.
  // Vrstva vychází z krajiny, takže má otisk pro každou kombinaci verzí ostatních vrstev.
  it.each([
    [1, '66989:537aa60a'],
    [42, '66959:75f4c88b'],
    [123, '70442:f720e62c'],
  ])('krajina z původních vrstev (do 18. 10. 2026), seed %i', (seed, expected) => {
    const l = generateLandscape(seed, INITIAL_LAYER_VERSIONS);
    expect(layerHash(generateObstacles(l))).toBe(expected);
  });

  const MORE_MEADOW: LayerVersions = PREVIOUS_LAYER_VERSIONS;
  it.each([
    [1, '64810:0c014c68'],
    [42, '64114:62e79722'],
    [123, '66651:2c475d8e'],
  ])('krajina s víc loukami (vegetace a úrodnost 2), seed %i', (seed, expected) => {
    const l = generateLandscape(seed, MORE_MEADOW);
    expect(layerHash(generateObstacles(l))).toBe(expected);
  });
});

describe('vrstva překážek verze 2 – zlatý otisk', () => {
  // Nové vrstvy (terén 2 se skalami u potoka, překážky 2 se skalami a sutí na stěnách). Přepsáno
  // 29. 11. 2026 před ostrým spuštěním – rokle a strže v terénu 2 (gullies.ts), pak mokřady
  // v nivě a prameniště (wetlands.ts); 30. 11. 2026 skalní stěny (cliff-walls.ts – skály na
  // hraně, suť, holé čelo) a souvislá stěna na čele ostrožny (seed 16); 1. 12. 2026 sráz je holá
  // skála (`clearSteepSlopes` – seed 123 o 1, seed 16 o 5 stromů a keřů na srázu méně); 2. 12. 2026
  // seed 16 – svah ostrožny ke středu smyčky je zalesněný svah bez skalní stěny a plošina výš
  // (stream-rocks.ts – `PROMONTORY`; skály a suť na straně ostrožny ubyly).
  it.each([
    [1, '64855:f7ec5337'],
    [42, '64390:77763fbd'],
    [123, '66690:ace3dc3e'],
    [16, '66030:4ffb7dec'],
  ])('krajina se skalami u potoka, seed %i', (seed, expected) => {
    const l = generateLandscape(seed, CURRENT_LAYER_VERSIONS);
    expect(layerHash(generateObstacles(l))).toBe(expected);
  });

  it('skály a suť na stěnách jen ve vrstvě 2 – vrstva 1 nad týmž terénem je nemá', () => {
    const l = generateLandscape(16, CURRENT_LAYER_VERSIONS);
    const cliffRocks = (layer: ObstacleLayer): number =>
      [...layer.id].filter((id) => Math.floor(id / 2 ** 22) === OBSTACLE_SOURCES.cliffRock).length;
    expect(cliffRocks(generateObstacles(l))).toBeGreaterThan(50);
    const v1 = generateObstacles({ ...l, obstacleLayer: { ...l.obstacleLayer!, version: 1 } });
    expect(cliffRocks(v1)).toBe(0);
  });
});

describe('sráz je holá skála (landscape.md – Sráz je skála)', () => {
  // Skalní meandr (výřez brod, seed 1) – masiv ostrožny má strmé boky (≈ 1 % plochy nad mezí; do
  // 2. 12. 2026 ≈ 7 % – strmé stěny údolí, premium-landscapes.md – Česká údolí, ne kaňony).
  const { landscape } = generateAcceptedLandscape(
    1,
    SKELETON_PREMIUM_VERSIONS,
    'meander-spur',
    SKELETON_BAND_CASES.brod,
  );
  const browser = transferPrecision(landscape);
  const onSteep = (layer: ObstacleLayer): { cleared: number; rocks: number } => {
    const out = { cleared: 0, rocks: 0 };
    for (let i = 0; i < layer.count; i++) {
      if (!isSteepAt(browser, layer.x[i]!, layer.z[i]!)) continue;
      if (CLEARED_KINDS.has(obstacleKind(layer, i))) out.cleared++;
      else out.rocks++;
    }
    return out;
  };

  it('ve vrstvě 2 na srázu nestojí strom ani keř, kameny zůstanou; vrstva 1 beze změny', () => {
    const v2 = onSteep(generateObstacles(landscape));
    expect(v2.cleared).toBe(0);
    expect(v2.rocks).toBeGreaterThan(20);
    const v1 = generateObstacles({
      ...landscape,
      obstacleLayer: { ...landscape.obstacleLayer!, version: 1 },
    });
    expect(onSteep(v1).cleared).toBeGreaterThan(500);
  });

  it('ve vrstvě 2 je na hraně srázu okraj lesa – 3D stromy, impostory až za nimi', () => {
    // stromy mimo sráz do 8 m od něj (8 směrů po 2 m): impostory vnitřku × 3D stromy okraje
    const nearSteep = (layer: ObstacleLayer): { impostor: number; edge: number } => {
      const out = { impostor: 0, edge: 0 };
      for (let i = 0; i < layer.count; i++) {
        if (obstacleKind(layer, i) !== 'tree') continue;
        const x = layer.x[i]!;
        const z = layer.z[i]!;
        if (isSteepAt(browser, x, z)) continue;
        let near = false;
        for (let a = 0; a < 8 && !near; a++) {
          const dx = detCos((a * Math.PI) / 4);
          const dz = detSin((a * Math.PI) / 4);
          for (let r = 2; r <= 8 && !near; r += 2)
            near = isSteepAt(browser, x + dx * r, z + dz * r);
        }
        if (!near) continue;
        if (layer.impostor[i]) out.impostor++;
        else out.edge++;
      }
      return out;
    };
    const v2 = nearSteep(generateObstacles(landscape));
    const v1 = nearSteep(
      generateObstacles({
        ...landscape,
        obstacleLayer: { ...landscape.obstacleLayer!, version: 1 },
      }),
    );
    expect(v1.impostor).toBeGreaterThan(300);
    expect(v2.impostor).toBeLessThan(v1.impostor / 20);
    expect(v2.edge).toBeGreaterThan(5 * v2.impostor);
    expect(v2.edge).toBeGreaterThan(v1.edge);
  });

  it('okraj lesa na srázu nemění skály ani stromy v loukách – pěšiny a pochod beze změny', () => {
    const ctx = scatterContext(landscape, landscape.obstacleLayer!.seed);
    expect(ctx.field).not.toBe(ctx.plainField);
    const steep = obstacleGroups(ctx);
    const plain = obstacleGroups({ ...ctx, field: ctx.plainField });
    const ROCKS = new Set(['stone', 'boulder', 'outcrop']);
    const rocks = (list: readonly { kind: string }[]): unknown[] =>
      list.filter((o) => ROCKS.has(o.kind));
    expect(rocks(steep.rocksAndShrubs)).toEqual(rocks(plain.rocksAndShrubs));
    expect(rocks(steep.rocksAndShrubs).length).toBeGreaterThan(500);
    expect(steep.meadow).toEqual(plain.meadow);
    // stromy se změnily (okraj lesa na hraně srázu)
    expect(steep.edge.length).toBeGreaterThan(plain.edge.length);
  });
});

describe('lužní les a doubravy – vrstva překážek říční nivy', () => {
  // premium-landscapes.md – Říční niva, Les: mapa s assetem `oak-forest` má na okraji lesa u vody
  // topoly a jilmy, na terasách duby, vnitřek (impostory) jen duby; buk, jedle ani bříza ne.
  const { landscape } = generateAcceptedLandscape(
    1,
    SKELETON_PREMIUM_VERSIONS,
    'river-floodplain',
    SKELETON_BAND_CASES.brod,
  );
  const layer = generateObstacles(landscape);

  // Přepsaný 30. 11. 2026 před ostrým spuštěním – pět ohybů, slepá ramena a ostrov (Říční niva),
  // znovu týž den – ostrov ve tvaru kanoe a bez skalní stěny na svahu terasy (`terraceM`).
  // Přepsaný 2. 12. 2026 (T2b) – niva dostává vylosovanou směs assetů (Kalibrace – Dorovnání
  // assety); jejich paseky a brtě mění vrstvu překážek. Přepsaný 2. 12. 2026 (T2b2) – lom se na
  // nivě znovu losuje (stěna mimo ostrožnu – `QUARRY_SPUR_CLEAR`) a meze rudy a hlíny 2,5: směs
  // má lom, jeho skalní stěna a suť mění vrstvu překážek. Přepsaný 4. 12. 2026 (T2f) – hodnota
  // assetů od roku, kdy je hra opravdu využívá (premium-landscapes.md – Dorovnání assety): směs
  // ruda 2,5 a lom 0,5 místo lomu 2, zlata a hlíny – menší stěna lomu a suť mění vrstvu překážek.
  // Přepsaný 4. 12. 2026 (T2g) – ruda jako úspora tavby krevelu (Martin: „Výtěžnost bahenní rudy
  // byla 10 - 20%, výtěžnost krevelu byla 30 - 45%“), jednotka 455 místo 1 008: směs ruda 2,5,
  // lom 2, hluboké zlato a brtě 8 – větší stěna lomu, suť a brtě mění vrstvu překážek.
  // Přepsaný 4. 12. 2026 (plán mostů, Úloha 4b – obchod z toku dálkových karavan): cíl dorovnání
  // 24 700 místo 25 700 (premium-landscapes.md – Kalibrace, Změřeno – obchod z toku karavan); výřez
  // testu je bez toku i objížďky, mění se jen rozdíl k cíli: směs ruda 2,5 a lom 1,32 (bez
  // hlubokého zlata a brtí) – menší stěna lomu a suť, bez brtí mění vrstvu překážek.
  // 16. 12. 2026 – cíl 17 700 a hodnoty klády, kamene a kůže podle práce (premium-landscapes.md – Přeměřeno 16. 12. 2026).
  it('zlatý otisk (výřez brod, seed 1)', () => {
    expect(layerHash(layer)).toBe('66369:362ca64e');
  });

  it('jen duby, jilmy a topoly; u vody hlavně topoly a jilmy, vnitřek lesa duby', () => {
    const waters = watersCenterline(landscape);
    const water = { poplarElm: 0, all: 0 };
    for (let i = 0; i < layer.count; i++) {
      const look = obstacleLook(layer, i);
      expect(look).not.toMatch(/^(beech|spruce|birch|fir)/);
      if (layer.impostor[i]) expect(look).toMatch(/^oak-/);
      if (Math.floor(layer.id[i]! / 2 ** 22) !== OBSTACLE_SOURCES.edgeTree) continue;
      if (waters.nearest(layer.x[i]!, layer.z[i]!).bankDistance >= 30) continue;
      water.all++;
      if (/^(poplar|elm)/.test(look)) water.poplarElm++;
    }
    expect(water.all).toBeGreaterThan(500);
    expect(water.poplarElm / water.all).toBeGreaterThan(0.8);
  });
});

describe('obstacleId', () => {
  it('skládá zdroj, buňku a pořadí ve skupině', () => {
    expect(obstacleId('edgeTree', 0)).toBe(OBSTACLE_SOURCES.edgeTree * 2 ** 22);
    expect(obstacleId('stone', 10, 3)).toBe(OBSTACLE_SOURCES.stone * 2 ** 22 + 83);
  });

  it('nepřijme pořadí mimo 0–7 ani buňku, která se nevejde', () => {
    expect(() => obstacleId('pine', 1, 8)).toThrow(RangeError);
    expect(() => obstacleId('pine', 2 ** 20)).toThrow(RangeError);
    expect(() => obstacleId('pine', -1)).toThrow(RangeError);
  });
});

describe('deterministická matematika', () => {
  it('sinus, kosinus a arkustangens odpovídají Math na 1e-9', () => {
    for (let i = -400; i <= 400; i++) {
      const a = i * 0.037;
      expect(Math.abs(detSin(a) - Math.sin(a))).toBeLessThan(1e-9);
      expect(Math.abs(detCos(a) - Math.cos(a))).toBeLessThan(1e-9);
      const y = Math.sin(i * 0.71) * (1 + Math.abs(i % 7));
      const x = Math.cos(i * 1.13) * (1 + Math.abs(i % 5));
      expect(Math.abs(detAtan2(y, x) - Math.atan2(y, x))).toBeLessThan(1e-9);
    }
    expect(detAtan2(0, 0)).toBe(0);
  });

  it('úhel se převede do [−π, π]', () => {
    expect(Math.abs(wrapAngle(3 * Math.PI))).toBeCloseTo(Math.PI, 12);
    expect(wrapAngle(-0.5)).toBe(-0.5);
    expect(wrapAngle(2 * Math.PI + 0.25)).toBeCloseTo(0.25, 12);
  });
});
