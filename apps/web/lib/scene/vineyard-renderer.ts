import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { SceneVillage } from '../village-view';
import { cellsBounds, cellsContain } from './field-cells';
import { applyGammaFog } from './gamma-fog';
import { instanceMatrices, setStaticInstances, type ModelInstance } from './instanced-model';
import type { HideShape } from './village-layout';
import type { HeightFn } from './village-meshes';
import { rowAngle, vineSpots, vineyardProgress } from './vineyard-layout';

type SceneVineyard = NonNullable<SceneVillage['vineyards']>[number];

/** Předpona jmen meshů – ořez po čtvercích (`CULLED_MESHES` v scenery-culling.ts). */
const MESH_PREFIX = 'decor-vineyard';
/** Kolik kolem čtverců se skryjí ozdoby krajiny (m). */
const HIDE_MARGIN_M = 1;
/** Krok, kterým se z výšky terénu čte spád čtverce (m). */
const GRADIENT_STEP_M = 3.75;
/** Velikost mladého keře a sazenice (násobek dospělého). */
const YOUNG_SCALE = 0.45;
const SAPLING_SCALE = 0.35;
/** Kůl bez sazenice (výsadba – první fáze) je jen nízký. */
const STAKE_ONLY_SCALE = 0.5;

const POST_COLOR: Rgb = [0.5, 0.4, 0.28];
const LEAF_COLOR: Rgb = [0.3, 0.45, 0.16];
const LEAF_DARK: Rgb = [0.22, 0.36, 0.12];
const GRAPE_COLOR: Rgb = [0.24, 0.1, 0.3];

type Rgb = readonly [number, number, number];

/** Rozpracovaná geometrie meshe s barvami vrcholů. */
interface Parts {
  positions: number[];
  indices: number[];
  colors: number[];
}

/** Kůl: tenký zúžený hranol, pata v počátku. */
function addPost(parts: Parts, height: number, color: Rgb): void {
  const h = 0.05;
  const corners: [number, number][] = [
    [-h, -h],
    [h, -h],
    [h, h],
    [-h, h],
  ];
  for (let k = 0; k < 4; k++) {
    const [ax, az] = corners[k]!;
    const [bx, bz] = corners[(k + 1) % 4]!;
    const i = parts.positions.length / 3;
    parts.positions.push(
      ax,
      0,
      az,
      bx,
      0,
      bz,
      bx * 0.8,
      height,
      bz * 0.8,
      ax * 0.8,
      height,
      az * 0.8,
    );
    parts.indices.push(i, i + 2, i + 1, i, i + 3, i + 2);
    for (let v = 0; v < 4; v++) parts.colors.push(color[0], color[1], color[2], 1);
  }
}

/** Zploštělý elipsoid (listí, hrozen) se středem (cx, cy, cz) a poloosami (rx, ry, rz). */
function addBlob(
  parts: Parts,
  center: readonly [number, number, number],
  radii: readonly [number, number, number],
  color: Rgb,
  darkColor: Rgb = color,
): void {
  const rings = 4;
  const sides = 6;
  const base = parts.positions.length / 3;
  for (let r = 0; r <= rings; r++) {
    const phi = (r / rings) * Math.PI;
    for (let s = 0; s < sides; s++) {
      const theta = (s / sides) * Math.PI * 2;
      const nx = Math.sin(phi) * Math.cos(theta);
      const ny = Math.cos(phi);
      const nz = Math.sin(phi) * Math.sin(theta);
      parts.positions.push(
        center[0] + nx * radii[0],
        center[1] + ny * radii[1],
        center[2] + nz * radii[2],
      );
      // spodek tmavší – stín v listí
      const t = (ny + 1) / 2;
      parts.colors.push(
        darkColor[0] + (color[0] - darkColor[0]) * t,
        darkColor[1] + (color[1] - darkColor[1]) * t,
        darkColor[2] + (color[2] - darkColor[2]) * t,
        1,
      );
    }
  }
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < sides; s++) {
      const a = base + r * sides + s;
      const b = base + r * sides + ((s + 1) % sides);
      const c = base + (r + 1) * sides + s;
      const d = base + (r + 1) * sides + ((s + 1) % sides);
      parts.indices.push(a, c, b, b, c, d);
    }
  }
}

function newParts(): Parts {
  return { positions: [], indices: [], colors: [] };
}

/** Keř révy na kůlu: kůl 1,6 m, koruna listí podél řady (osa x) po kůlu. */
function bushParts(grapes: boolean): Parts {
  const parts = newParts();
  addPost(parts, 1.6, POST_COLOR);
  addBlob(parts, [0, 1.05, 0], [1.0, 0.5, 0.38], LEAF_COLOR, LEAF_DARK);
  if (grapes) {
    for (const x of [-0.6, -0.2, 0.25, 0.65]) {
      for (const z of [-0.3, 0.3]) addBlob(parts, [x, 0.62, z], [0.1, 0.16, 0.1], GRAPE_COLOR);
    }
  }
  return parts;
}

function stakeParts(): Parts {
  const parts = newParts();
  addPost(parts, 1.6, POST_COLOR);
  return parts;
}

function createMesh(scene: Scene, name: string, parts: Parts, material: PBRMaterial): Mesh {
  const normals = new Float32Array(parts.positions.length);
  VertexData.ComputeNormals(parts.positions, parts.indices, normals);
  const data = new VertexData();
  data.positions = parts.positions;
  data.indices = parts.indices;
  data.normals = normals;
  data.colors = parts.colors;
  const mesh = new Mesh(name, scene);
  data.applyToMesh(mesh);
  mesh.material = material;
  mesh.isPickable = false;
  mesh.receiveShadows = true;
  mesh.setEnabled(false);
  return mesh;
}

/**
 * Vinice ve scéně (wine.md – Co hráč vidí): řady keřů révy na kůlech po vrstevnicích čtverce
 * (vineyard-layout.ts) – při výsadbě nejdřív kůly, pak sazenice, v 1. a 2. roce mladé keře,
 * od 3. roku dospělé a od 1. 9. do vinobraní s hrozny. Tři nízkopolygonové meshe (kůl, keř,
 * keř s hrozny) v instancích; kreslí se jen při změně (`update` vrací true jen tehdy).
 * Geometrie je generovaná v kódu, bez vnějších modelů.
 */
export class VineyardRenderer {
  private key = '';
  private shapes: HideShape[] = [];
  private material: PBRMaterial | null = null;
  private meshes: { stake: Mesh; bush: Mesh; grapes: Mesh } | null = null;

  constructor(
    private readonly scene: Scene,
    private readonly context: {
      /** Hladký terén (s převýšením) – paty kůlů a spád čtverce. */
      groundHeight: HeightFn;
      addShadowCaster(mesh: Mesh): void;
    },
  ) {}

  /** Překreslí vinice, když se změnily; vrátí true, když se něco změnilo. */
  update(vineyards: readonly SceneVineyard[]): boolean {
    const key = vineyardsKey(vineyards);
    if (key === this.key) return false;
    this.key = key;
    this.shapes = vineyards
      .filter((v) => v.squares.length > 0)
      .map((v) => ({
        bounds: cellsBounds(v.squares, HIDE_MARGIN_M),
        contains: cellsContain(v.squares, HIDE_MARGIN_M),
      }));
    this.updateInstances(vineyards);
    return true;
  }

  /** Oblasti, kde se mají skrýt ozdoby krajiny (čtverce vinic s okrajem). */
  hideShapes(): HideShape[] {
    return this.shapes;
  }

  dispose(): void {
    if (this.meshes) {
      this.meshes.stake.dispose();
      this.meshes.bush.dispose();
      this.meshes.grapes.dispose();
    }
    this.material?.dispose();
  }

  private ensureMeshes(): { stake: Mesh; bush: Mesh; grapes: Mesh } {
    if (this.meshes) return this.meshes;
    const material = new PBRMaterial('vineyard-material', this.scene);
    material.albedoColor = new Color3(1, 1, 1);
    material.roughness = 1;
    material.metallic = 0;
    material.metallicF0Factor = 0;
    material.ambientColor = new Color3(0.36, 0.38, 0.34);
    material.directIntensity = 0.7;
    material.backFaceCulling = false;
    material.twoSidedLighting = true;
    applyGammaFog(material);
    this.material = material;
    const make = (name: string, parts: Parts): Mesh => {
      const mesh = createMesh(this.scene, `${MESH_PREFIX}-${name}`, parts, material);
      this.context.addShadowCaster(mesh);
      return mesh;
    };
    this.meshes = {
      stake: make('stake', stakeParts()),
      bush: make('bush', bushParts(false)),
      grapes: make('grapes', bushParts(true)),
    };
    return this.meshes;
  }

  /** Spád výšky terénu (m/m) ve středu čtverce; na rovině null. */
  private gradientAt(x: number, z: number): [number, number] {
    const h = this.context.groundHeight;
    const d = GRADIENT_STEP_M;
    return [(h(x + d, z) - h(x - d, z)) / (2 * d), (h(x, z + d) - h(x, z - d)) / (2 * d)];
  }

  private updateInstances(vineyards: readonly SceneVineyard[]): void {
    const stakes: ModelInstance[] = [];
    const bushes: ModelInstance[] = [];
    const grapes: ModelInstance[] = [];
    const height = this.context.groundHeight;
    for (const vineyard of vineyards) {
      for (const square of vineyard.squares) {
        const angle = rowAngle(square, this.gradientAt(square.x, square.z));
        const spots = vineSpots(square, angle);
        const { stakes: staked, plants } = vineyardProgress(square.planting, spots.length);
        const planted = square.planting >= 1;
        spots.forEach((spot, i) => {
          const y = height(spot.x, spot.z);
          if (i < plants) {
            const young = !planted || square.stage === 'young';
            const instance = {
              x: spot.x,
              y,
              z: spot.z,
              rotationY: spot.rotationY,
              scale: spot.scale * (!planted ? SAPLING_SCALE : young ? YOUNG_SCALE : 1),
            };
            (planted && square.stage === 'grapes' ? grapes : bushes).push(instance);
          } else if (i < staked) {
            stakes.push({
              x: spot.x,
              y,
              z: spot.z,
              rotationY: spot.rotationY,
              scale: STAKE_ONLY_SCALE,
            });
          }
        });
      }
    }
    if (stakes.length + bushes.length + grapes.length === 0 && !this.meshes) return;
    const meshes = this.ensureMeshes();
    for (const [mesh, instances] of [
      [meshes.stake, stakes],
      [meshes.bush, bushes],
      [meshes.grapes, grapes],
    ] as const) {
      if (instances.length === 0) {
        // vypnutý mesh vypne i klon ořezu (jinak by se vykreslil samotný v počátku)
        mesh.setEnabled(false);
        continue;
      }
      setStaticInstances(mesh, instanceMatrices(instances));
      mesh.setEnabled(true);
    }
  }
}

/** Co z vinic rozhoduje o vzhledu – čtverce, výsadba a vzhled keřů. */
function vineyardsKey(vineyards: readonly SceneVineyard[]): string {
  return vineyards
    .map(
      (v) =>
        `${v.id}:` +
        v.squares
          .map(
            (s) =>
              `${s.cell.x},${s.cell.y},${s.rotation ?? 0},${Math.round(s.planting * 50)},${s.stage}`,
          )
          .join(';'),
    )
    .join('|');
}
