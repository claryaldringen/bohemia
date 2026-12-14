// Kamenný dvorec a jeho staveniště ve scéně (manor.md – Druhy dvorce, Kamenný dvorec): zdivo se
// kreslí meshemi kostela (`churchMeshData`, `churchScaffoldData`) ze stejných `stoneManorParts`
// jádra, které dávají cenu – holý kámen, šindelová střecha, tmavá okna a vchod, při stavbě zdí
// lešení. Hotový i rozestavěný dvorec je tentýž model podle `progress`; vyhořelý stojí bez
// střechy s ohořelými zdmi jako vyhořelý kostel. Jeden PBR materiál s oparem `applyGammaFog`.
// Kreslí se jen při změně – `update` vrací, zda se něco změnilo.
import { DWELLING_FOOTPRINT_M, rectangleCorners, wallThickness } from '@bohemia/game';
import type { Material } from '@babylonjs/core/Materials/material';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { SceneStoneManor } from '../stone-manor-view';
import { churchMeshData, churchScaffoldData, type ChurchMeshArrays } from './church-mesh';
import { burnedChurchMesh } from './church-fire';
import { churchModelRotationY } from './church-renderer';
import { applyGammaFog } from './gamma-fog';
import { stoneManorWorldParts } from './stone-manor';
import type { HeightFn } from './village-meshes';

/** Co renderer potřebuje od scény vsi. */
export interface StoneManorContext {
  /** Přesná výška vykresleného terénu – pata dvorce. */
  decalHeight: HeightFn;
  addShadowCaster(mesh: Mesh): void;
}

interface StoneManorView {
  key: string;
  meshes: Mesh[];
}

/** Pata dvorce – nejvyšší místo obrysu srubového dvorce (na svahu zdi sahají pod terén). */
export function stoneManorBaseHeight(
  position: SceneStoneManor['position'],
  height: HeightFn,
): number {
  const { width, depth } = DWELLING_FOOTPRINT_M['dvorec-srub'];
  const corners = rectangleCorners(position.x, position.z, width, depth, position.rotation);
  return Math.max(height(position.x, position.z), ...corners.map(([x, z]) => height(x, z)));
}

export class StoneManorRenderer {
  private readonly views = new Map<number, StoneManorView>();
  private material: Material | null = null;
  private disposed = false;

  constructor(
    private readonly scene: Scene,
    private readonly context: StoneManorContext,
  ) {}

  /** Nastaví kamenné dvorce vsi; vrátí true, když se něco změnilo (kreslit znovu). */
  update(list: readonly SceneStoneManor[]): boolean {
    if (this.disposed) return false;
    let changed = false;
    const seen = new Set<number>();
    for (const manor of list) {
      seen.add(manor.id);
      // staveniště (pec, hromady) kreslí `ChurchSiteRenderer` – zdi kvůli němu nepřestavovat
      const key = JSON.stringify({ ...manor, site: undefined });
      if (this.views.get(manor.id)?.key === key) continue;
      this.drop(manor.id);
      this.views.set(manor.id, { key, meshes: this.build(manor) });
      changed = true;
    }
    for (const id of [...this.views.keys()]) {
      if (seen.has(id)) continue;
      this.drop(id);
      changed = true;
    }
    return changed;
  }

  /** Počet vykreslených kamenných dvorců (e2e, měření). */
  count(): number {
    return this.views.size;
  }

  dispose(): void {
    this.disposed = true;
    for (const id of [...this.views.keys()]) this.drop(id);
    this.material?.dispose();
    this.material = null;
  }

  private drop(id: number): void {
    const view = this.views.get(id);
    if (!view) return;
    for (const mesh of view.meshes) mesh.dispose();
    this.views.delete(id);
  }

  private build(manor: SceneStoneManor): Mesh[] {
    const world = stoneManorWorldParts(manor.position);
    const progress = { ...manor.progress, decor: 0 };
    const whole = churchMeshData(world.parts, progress, wallThickness);
    // vyhořelý – bez střechy, ohořelé zdi (jako kostel – church-fire.ts)
    const data = manor.roofBurned ? burnedChurchMesh(whole) : whole;
    const base = stoneManorBaseHeight(manor.position, this.context.decalHeight);
    const arrays: [string, ChurchMeshArrays][] = [
      ['walls', data.walls],
      ['roofs', data.roofs],
      ['openings', data.openings],
      ['scaffold', churchScaffoldData(world.parts, progress.walls, wallThickness)],
    ];
    const meshes: Mesh[] = [];
    for (const [name, a] of arrays) {
      const mesh = this.mesh(`stone-manor-${name}-${manor.id}`, a);
      if (!mesh) continue;
      mesh.position.set(world.position.x, base, world.position.z);
      mesh.rotation.y = churchModelRotationY(world.position.rotation);
      meshes.push(mesh);
    }
    return meshes;
  }

  private mesh(name: string, a: ChurchMeshArrays): Mesh | null {
    if (a.indices.length === 0) return null;
    const data = new VertexData();
    data.positions = a.positions;
    data.normals = a.normals;
    data.colors = a.colors;
    data.uvs = a.uvs;
    data.indices = a.indices;
    const mesh = new Mesh(name, this.scene);
    data.applyToMesh(mesh);
    mesh.material = this.getMaterial();
    mesh.isPickable = false;
    mesh.receiveShadows = true;
    // tmavé otvory těsně před zdí stín nevrhají
    if (!name.startsWith('stone-manor-openings')) this.context.addShadowCaster(mesh);
    return mesh;
  }

  /** Jeden materiál pro vše – barvy kamene, šindele a otvorů jsou ve vrcholech. */
  private getMaterial(): Material {
    if (this.material) return this.material;
    const m = new PBRMaterial('stone-manor-material', this.scene);
    m.albedoColor = new Color3(1, 1, 1);
    m.metallic = 0;
    m.roughness = 0.92;
    // střechy a štíty vidět z obou stran, na pořadí vrcholů nezáleží
    m.backFaceCulling = false;
    applyGammaFog(m);
    this.material = m;
    return m;
  }
}
