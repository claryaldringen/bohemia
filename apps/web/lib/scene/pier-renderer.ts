import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { ScenePier } from '../village-view';
import type { HeightFn } from './ore-site-layout';
import { pierGeometry, piersKey } from './pier-layout';
import { applySeasonRelief } from './season-materials';

// Mola ve scéně (boats.md – Molo): jedna síť s barvami vrcholů pro všechna mola vsi
// (pier-layout.ts). Přestaví se jen při změně, kterou je vidět (`piersKey`) – kůly, nosníky,
// paluba podle průběhu stavby.

export class PierRenderer {
  private key = '';
  private mesh: Mesh | null = null;
  private material: StandardMaterial | null = null;

  constructor(
    private readonly scene: Scene,
    private readonly context: {
      groundHeight: HeightFn;
      /** Hladina vody u bodu (m ve scéně) – paluba leží nad ní. */
      waterY(x: number, z: number): number;
    },
  ) {}

  /** Překreslí mola, když se změnilo, co je vidět; vrátí true při změně. */
  update(piers: readonly ScenePier[]): boolean {
    const key = piersKey(piers);
    if (key === this.key) return false;
    this.key = key;
    this.mesh?.dispose();
    this.mesh = null;
    const geometry = pierGeometry(piers, this.context.groundHeight, (x, z) =>
      this.context.waterY(x, z),
    );
    if (geometry.indices.length > 0) {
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
      const mesh = new Mesh('village-piers', this.scene);
      data.applyToMesh(mesh);
      if (!this.material) {
        const m = new StandardMaterial('village-piers', this.scene);
        m.specularColor = Color3.Black();
        m.backFaceCulling = false;
        m.twoSidedLighting = true;
        applySeasonRelief(m);
        this.material = m;
      }
      mesh.material = this.material;
      mesh.isPickable = false;
      mesh.receiveShadows = true;
      this.mesh = mesh;
    }
    return true;
  }

  dispose(): void {
    this.mesh?.dispose();
    this.material?.dispose();
  }
}
