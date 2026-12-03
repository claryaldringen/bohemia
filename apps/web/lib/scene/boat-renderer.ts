import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { SceneBoat } from '../village-view';
import { boatAt, boatsKey, boatsMove } from './boat-layout';
import { addDugout } from './dugout-geometry';
import type { ColoredGeometry } from './ore-site-layout';
import { applySeasonRelief } from './season-materials';

// Čluny ve scéně (boats.md – Monoxyly): jedna síť člunu z `addDugout` sdílená všemi čluny vsi
// (kopie sítě jen se sdílenou geometrií), každý člun jen posune a natočí. Kotvící stojí u mola,
// plující se hýbou v `animate` ve skutečném čase; překresluje se, jen dokud se některý hýbe.

/** Hloubka ponoru – člun leží ve vodě (m pod hladinou). */
const DRAFT_M = 0.12;
/** Posun, od kterého se člun překreslí (m) – menší pohyb oko nevidí. */
const MOVE_EPSILON_M = 0.02;

interface Placed {
  boat: SceneBoat;
  mesh: Mesh;
  x: number;
  z: number;
  rotation: number;
  shown: boolean;
}

export class BoatRenderer {
  private key = '';
  private template: Mesh | null = null;
  private material: StandardMaterial | null = null;
  private placed: Placed[] = [];
  private moving = false;

  constructor(
    private readonly scene: Scene,
    private readonly context: {
      /** Hladina vody u bodu (m ve scéně). */
      waterY(x: number, z: number): number;
    },
  ) {}

  /** Překreslí čluny, když se změnilo, co je vidět; vrátí true při změně. */
  update(boats: readonly SceneBoat[]): boolean {
    const key = boatsKey(boats);
    if (key === this.key) return false;
    this.key = key;
    this.clear();
    this.moving = boatsMove(boats);
    for (const boat of boats) {
      const mesh = this.meshFor(boat);
      this.placed.push({ boat, mesh, x: NaN, z: NaN, rotation: NaN, shown: false });
    }
    this.animate(Date.now(), true);
    return true;
  }

  /**
   * Posune plující čluny na okamžik `nowMs`; vrátí true, když je co překreslit (`force` – i bez
   * pohybu, po změně čluny; `frozen` – omezený pohyb, čluny stojí u mola).
   */
  animate(nowMs: number, force = false, frozen = false): boolean {
    if (!force && (!this.moving || frozen)) return false;
    let changed = false;
    for (const p of this.placed) {
      const pose = frozen ? boatAt({ ...p.boat, job: null }, 0) : boatAt(p.boat, nowMs / 1000);
      if (!pose) {
        if (p.shown) {
          p.mesh.setEnabled(false);
          p.shown = false;
          changed = true;
        }
        continue;
      }
      const moved =
        !p.shown ||
        Math.hypot(pose.x - p.x, pose.z - p.z) > MOVE_EPSILON_M ||
        Math.abs(pose.rotation - p.rotation) > 1e-3;
      if (!moved) continue;
      p.x = pose.x;
      p.z = pose.z;
      p.rotation = pose.rotation;
      p.mesh.position.set(pose.x, this.context.waterY(pose.x, pose.z) - DRAFT_M, pose.z);
      p.mesh.rotation.y = pose.rotation;
      if (!p.shown) {
        p.mesh.setEnabled(true);
        p.shown = true;
      }
      changed = true;
    }
    return changed;
  }

  private meshFor(boat: SceneBoat): Mesh {
    if (!this.template) this.template = this.buildTemplate();
    const mesh = this.template.clone(`village-boat-${boat.id}`);
    mesh.setEnabled(false);
    mesh.isPickable = false;
    return mesh;
  }

  private buildTemplate(): Mesh {
    const geometry: ColoredGeometry = { positions: [], colors: [], indices: [] };
    addDugout(geometry, 0, 0, 0, 0);
    const data = new VertexData();
    data.positions = geometry.positions;
    data.indices = geometry.indices;
    const colors: number[] = [];
    for (let i = 0; i < geometry.colors.length; i += 3) {
      colors.push(geometry.colors[i]!, geometry.colors[i + 1]!, geometry.colors[i + 2]!, 1);
    }
    data.colors = colors;
    const normals: number[] = [];
    VertexData.ComputeNormals(geometry.positions, geometry.indices, normals);
    data.normals = normals;
    const mesh = new Mesh('village-boat-template', this.scene);
    data.applyToMesh(mesh);
    const m = new StandardMaterial('village-boats', this.scene);
    m.specularColor = Color3.Black();
    m.backFaceCulling = false;
    m.twoSidedLighting = true;
    applySeasonRelief(m);
    this.material = m;
    mesh.material = m;
    mesh.receiveShadows = true;
    mesh.setEnabled(false);
    return mesh;
  }

  private clear(): void {
    for (const p of this.placed) p.mesh.dispose();
    this.placed = [];
  }

  dispose(): void {
    this.clear();
    this.template?.dispose();
    this.material?.dispose();
  }
}
