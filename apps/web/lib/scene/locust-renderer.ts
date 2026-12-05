// Sarančata ve scéně (disasters.md – Sarančata, Líhně, Ve scéně): tmavý mrak nad mapou v den
// sednutí roje a při vybíjení líhní příkopy s ohni po okrajích dílů a slepice na polích u obydlí.
// Vlastní jednoduché meshe (kvádry, kužely – žádné cizí modely, takže bez licence), každý druh
// jeden sloučený mesh; přestavuje se jen při změně (`update` pozná stejný vstup a vrátí false).
// Roj je několik set drobných tmavých čtverečků (instance jednoho meshe), hustších uprostřed; každý
// krouží kolem středu vsi vlastní rychlostí a lehce se vlní, takže se roj přelévá a víří (`animate`,
// volá se v taktu ostatních animací vsi; bez roje vrátí false, takže nic nenutí překreslovat).
// Lidi s holemi kreslí plán postav (villager-plan-locusts.ts).
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import type { Scene } from '@babylonjs/core/scene';
import type { SceneVillage } from '../village-view';
import { applyGammaFog } from './gamma-fog';
import { CLOUD, cloudPieces, hatchKey, hatchParts, hensOf, trenchesOf } from './locust-layout';

type HeightFn = (x: number, z: number) => number;
type Part = 'cloud' | 'trench' | 'embers' | 'hen' | 'comb';
const COLORS: Record<Part, { albedo: Color3; emissive?: Color3; roughness: number }> = {
  cloud: { albedo: new Color3(0.1, 0.07, 0.04), roughness: 1 },
  trench: { albedo: new Color3(0.14, 0.09, 0.05), roughness: 1 },
  embers: {
    albedo: new Color3(0.2, 0.08, 0.04),
    emissive: new Color3(0.95, 0.4, 0.08),
    roughness: 1,
  },
  hen: { albedo: new Color3(0.55, 0.36, 0.2), roughness: 0.95 },
  comb: { albedo: new Color3(0.72, 0.12, 0.1), roughness: 0.9 },
};
/** Roj: průsvitnost kobylek, rychlost oběhu u středu (rad/s), vlnění (m) a rozměr čtverečku (m). */
const CLOUD_ALPHA = 0.72;
const CLOUD_SPEED = 0.07;
const CLOUD_WANDER_M = 5;
const CLOUD_DOT_M = 0.6;

/** Jedna kobylka roje: dráha kolem středu, výška a fáze vlnění. */
interface Locust {
  radius: number;
  angle: number;
  speed: number;
  y: number;
  phase: number;
  size: number;
}

export interface LocustEnvironment {
  groundHeight: HeightFn;
  addShadowCaster(mesh: Mesh): void;
}

type Piece = (scene: Scene, name: string) => Mesh;

export class LocustRenderer {
  private hatchSeen = '';
  private cloudSeen = -1;
  private cloud: Mesh | null = null;
  private cloudLocusts: Locust[] = [];
  private cloudBuffer: Float32Array = new Float32Array(0);
  private cloudCentre = { x: 0, y: 0, z: 0 };
  private readonly hatch: Mesh[] = [];
  private readonly materials = new Map<Part, PBRMaterial>();
  private disposed = false;

  constructor(
    private readonly scene: Scene,
    private readonly env: LocustEnvironment,
  ) {}

  /** Mrak a líhně podle scény; vrátí true při změně. */
  update(village: Pick<SceneVillage, 'locusts' | 'fields' | 'dwellings'>): boolean {
    if (this.disposed) return false;
    const a = this.updateCloud(village);
    const b = this.updateHatch(village);
    return a || b;
  }

  /** Rozvíří roj na okamžik `nowMs`; vrátí true, dokud roj existuje (je co překreslit). */
  animate(nowMs: number): boolean {
    const mesh = this.cloud;
    if (!mesh || this.disposed) return false;
    this.writeCloud(nowMs / 1000);
    mesh.thinInstanceBufferUpdated('matrix');
    return true;
  }

  dispose(): void {
    this.disposed = true;
    this.cloud?.dispose();
    this.cloud = null;
    this.clear(this.hatch);
    for (const material of this.materials.values()) material.dispose();
    this.materials.clear();
  }

  private updateCloud(village: Pick<SceneVillage, 'locusts' | 'dwellings'>): boolean {
    const seed = village.locusts?.swarm?.seed ?? -1;
    if (seed === this.cloudSeen) return false;
    this.cloudSeen = seed;
    this.cloud?.dispose();
    this.cloud = null;
    if (seed < 0) return true;
    const homes = village.dwellings.map((d) => d.position);
    const cx = homes.length ? homes.reduce((s, p) => s + p.x, 0) / homes.length : 0;
    const cz = homes.length ? homes.reduce((s, p) => s + p.z, 0) / homes.length : 0;
    const ground = this.env.groundHeight(cx, cz);
    const pieces = cloudPieces(seed);
    this.cloudLocusts = pieces.map((p) => ({
      radius: Math.hypot(p.x, p.z),
      angle: Math.atan2(p.z, p.x),
      // blíž ke středu se krouží rychleji, směr i rychlost se mírně liší
      speed:
        CLOUD_SPEED *
        (0.4 + 0.9 * (1 - Math.hypot(p.x, p.z) / CLOUD.radiusM)) *
        (p.rotation > 1.6 ? -0.5 : 1),
      y: p.y,
      phase: p.rotation * 4,
      size: p.size,
    }));
    this.cloudBuffer = new Float32Array(pieces.length * 16);
    this.cloudCentre = { x: cx, y: ground, z: cz };
    const dot = CreateBox('village-locust-cloud', { size: CLOUD_DOT_M }, this.scene);
    dot.material = this.material('cloud');
    dot.isPickable = false;
    dot.alwaysSelectAsActiveMesh = true;
    dot.thinInstanceSetBuffer('matrix', this.cloudBuffer, 16, false);
    this.cloud = dot;
    this.writeCloud(Date.now() / 1000);
    dot.thinInstanceBufferUpdated('matrix');
    return true;
  }

  /** Zapíše polohy kobylek v čase `t` (s) do bufferu matic. */
  private writeCloud(t: number): void {
    const buffer = this.cloudBuffer;
    const c = this.cloudCentre;
    this.cloudLocusts.forEach((l, i) => {
      const a = l.angle + t * l.speed;
      const x = c.x + Math.cos(a) * l.radius + Math.sin(t * 0.6 + l.phase) * CLOUD_WANDER_M;
      const z = c.z + Math.sin(a) * l.radius + Math.cos(t * 0.5 + l.phase * 1.3) * CLOUD_WANDER_M;
      const y = c.y + l.y + Math.sin(t * 0.8 + l.phase * 2) * 2.5;
      const o = i * 16;
      buffer.fill(0, o, o + 16);
      buffer[o] = l.size;
      buffer[o + 5] = l.size * 0.35;
      buffer[o + 10] = l.size;
      buffer[o + 12] = x;
      buffer[o + 13] = y;
      buffer[o + 14] = z;
      buffer[o + 15] = 1;
    });
  }

  private updateHatch(village: Pick<SceneVillage, 'locusts' | 'fields' | 'dwellings'>): boolean {
    const hatching = village.locusts?.hatching === true;
    const homes = village.dwellings
      .filter((d) => d.built && d.inhabited !== false)
      .map((d) => d.position);
    const parts = hatching ? hatchParts(village.fields, village.dwellings) : [];
    const key = hatching ? hatchKey(parts, homes) : '';
    if (key === this.hatchSeen) return false;
    this.hatchSeen = key;
    this.clear(this.hatch);
    if (!hatching || parts.length === 0) return true;
    const pieces = new Map<Part, Piece[]>();
    const add = (part: Part, piece: Piece): void => {
      pieces.set(part, [...(pieces.get(part) ?? []), piece]);
    };
    const ground = this.env.groundHeight;
    for (const trench of trenchesOf(parts)) {
      const y = ground(trench.x, trench.z);
      add('trench', (scene, name) => {
        const strip = CreateBox(name, { width: 0.9, height: 0.06, depth: trench.length }, scene);
        strip.rotation.y = trench.rotation;
        strip.position.set(trench.x, y + 0.04, trench.z);
        return strip;
      });
      for (const fire of trench.fires) {
        const fy = ground(fire.x, fire.z);
        add('embers', (scene, name) => {
          const heap = CreateCylinder(
            name,
            { height: 0.5, diameterTop: 0.08, diameterBottom: 0.6, tessellation: 7 },
            scene,
          );
          heap.position.set(fire.x, fy + 0.25, fire.z);
          return heap;
        });
      }
    }
    for (const hen of hensOf(parts, homes)) {
      const y = ground(hen.x, hen.z);
      add('hen', (scene, name) => {
        const body = CreateBox(name, { width: 0.2, height: 0.22, depth: 0.34 }, scene);
        body.rotation.y = hen.rotation;
        body.position.set(hen.x, y + 0.2, hen.z);
        return body;
      });
      add('comb', (scene, name) => {
        const head = CreateBox(name, { width: 0.06, height: 0.12, depth: 0.1 }, scene);
        head.rotation.y = hen.rotation;
        head.position.set(
          hen.x + Math.sin(hen.rotation) * 0.2,
          y + 0.38,
          hen.z + Math.cos(hen.rotation) * 0.2,
        );
        return head;
      });
    }
    for (const part of ['trench', 'embers', 'hen', 'comb'] as const) {
      const list = pieces.get(part);
      if (!list || list.length === 0) continue;
      const meshes = list.map((make, i) => {
        const mesh = make(this.scene, `locust-${part}-${i}`);
        mesh.computeWorldMatrix(true);
        return mesh;
      });
      const merged = Mesh.MergeMeshes(meshes, true, true);
      if (!merged) continue;
      merged.name = `village-locust-${part}`;
      merged.material = this.material(part);
      merged.isPickable = false;
      if (part === 'hen') this.env.addShadowCaster(merged);
      this.hatch.push(merged);
    }
    return true;
  }

  private material(part: Part): PBRMaterial {
    let material = this.materials.get(part);
    if (!material) {
      const look = COLORS[part];
      material = new PBRMaterial(`locust-${part}`, this.scene);
      material.albedoColor = look.albedo;
      if (look.emissive) material.emissiveColor = look.emissive;
      material.metallic = 0;
      material.roughness = look.roughness;
      if (part === 'cloud') {
        material.alpha = CLOUD_ALPHA;
        material.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
      }
      applyGammaFog(material);
      this.materials.set(part, material);
    }
    return material;
  }

  private clear(list: Mesh[]): void {
    for (const mesh of list) mesh.dispose();
    list.length = 0;
  }
}
