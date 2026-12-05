import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { SceneBridge } from '../village-view';
import type { HeightFn } from './ore-site-layout';
import { bridgeGeometry, bridgesKey } from './bridge-layout';
import { applySeasonRelief } from './season-materials';

// Mosty ve scéně (bridges.md): jedna síť s barvami vrcholů pro všechny mosty vsi
// (bridge-layout.ts). Přestaví se jen při změně, kterou je vidět (`bridgesKey`) – piloty, nosníky či klenby,
// mostovka podle průběhu stavby.

export class BridgeRenderer {
  private key = '';
  private mesh: Mesh | null = null;
  private material: StandardMaterial | null = null;

  constructor(
    private readonly scene: Scene,
    private readonly context: {
      groundHeight: HeightFn;
      /** Hladina vody u bodu (m ve scéně) – mostovka leží nad ní. */
      waterY(x: number, z: number): number;
    },
  ) {}

  /** Překreslí mosty, když se změnilo, co je vidět; vrátí true při změně. */
  update(bridges: readonly SceneBridge[]): boolean {
    const key = bridgesKey(bridges);
    if (key === this.key) return false;
    this.key = key;
    this.mesh?.dispose();
    this.mesh = null;
    const mesh = this.buildMesh('village-bridges', bridges);
    if (mesh) {
      if (!this.material) {
        const m = new StandardMaterial('village-bridges', this.scene);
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

  /**
   * Síť mostů bez materiálu a výběru – i duch u kurzoru při umisťování (`BridgePlacer`, volající
   * síť uklidí); bez mostu null.
   */
  buildMesh(name: string, bridges: readonly SceneBridge[]): Mesh | null {
    const geometry = bridgeGeometry(bridges, this.context.groundHeight, (x, z) =>
      this.context.waterY(x, z),
    );
    if (geometry.indices.length === 0) return null;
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
    const mesh = new Mesh(name, this.scene);
    data.applyToMesh(mesh);
    return mesh;
  }

  dispose(): void {
    this.mesh?.dispose();
    this.material?.dispose();
  }
}
