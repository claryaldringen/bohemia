// Mor a dobytčí mor ve scéně (disasters.md – Mor, Dobytčí mor, Ve scéně): tábor lidí čekajících
// za zavřenou vsí (stany a oheň – jen s karanténou), žlutý prapor u nemocného domu, uhynulý skot
// v ohradě (leží na boku) a jeho zahrabané mohyly. Vlastní jednoduché meshe (válce, koule, kvádry –
// žádné cizí modely, takže bez licence), každý druh jako jeden sloučený mesh; kreslí se a překládá
// jen při změně (`update` / `setCarcasses` poznají stejný vstup a vrátí false). Nic se nehýbe –
// žádná animace v `animate()`, takže nic nenutí překreslovat. Lidi u ohně kreslí plán postav
// (villager-plan-plague.ts).
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { SceneVillage } from '../village-view';
import { applyGammaFog } from './gamma-fog';
import {
  campSite,
  campTents,
  carcassKey,
  carcassesOf,
  flagSite,
  plagueKey,
  type Carcass,
  type Point,
} from './plague-layout';

type HeightFn = (x: number, z: number) => number;
/** Druhy dílů – každý jedním sloučeným meshem s vlastní barvou. */
type Part = 'tent' | 'wood' | 'flag' | 'stone' | 'embers' | 'carcass' | 'mound';
const COLORS: Record<Part, { albedo: Color3; emissive?: Color3; roughness: number }> = {
  tent: { albedo: new Color3(0.62, 0.5, 0.32), roughness: 0.98 },
  wood: { albedo: new Color3(0.34, 0.23, 0.13), roughness: 0.95 },
  flag: {
    albedo: new Color3(0.95, 0.76, 0.05),
    emissive: new Color3(0.35, 0.26, 0),
    roughness: 0.9,
  },
  stone: { albedo: new Color3(0.42, 0.41, 0.38), roughness: 0.95 },
  embers: {
    albedo: new Color3(0.2, 0.08, 0.04),
    emissive: new Color3(0.95, 0.38, 0.08),
    roughness: 1,
  },
  carcass: { albedo: new Color3(0.27, 0.19, 0.14), roughness: 0.95 },
  mound: { albedo: new Color3(0.36, 0.26, 0.16), roughness: 1 },
};
const PARTS = Object.keys(COLORS) as Part[];

/** Ohrada s uhynulým skotem: místa pro zvířata a kolik kusů leží a je zahrabaných. */
export interface PenCarcasses {
  penId: number;
  spots: readonly Point[];
  lying: number;
  buried: number;
}

/** Jeden díl ve světě: primitivum a jeho poloha. */
type Piece = (scene: Scene, name: string) => Mesh;

export interface PlagueEnvironment {
  groundHeight: HeightFn;
  /** Je bod na souši? Tábor se staví jen na ní. Bez údaje všude. */
  walkable?: (x: number, z: number) => boolean;
  addShadowCaster(mesh: Mesh): void;
}

export class PlagueCampRenderer {
  private plagueSeen = '';
  private carcassSeen = '';
  private readonly camp: Mesh[] = [];
  private readonly carcasses: Mesh[] = [];
  private readonly materials = new Map<Part, PBRMaterial>();
  private disposed = false;

  constructor(
    private readonly scene: Scene,
    private readonly env: PlagueEnvironment,
  ) {}

  /** Tábor a prapory podle scény; vrátí true při změně. */
  update(village: Pick<SceneVillage, 'plague' | 'dwellings'>): boolean {
    if (this.disposed) return false;
    const plague = village.plague;
    const key = plague ? plagueKey(plague) : '';
    if (key === this.plagueSeen) return false;
    this.plagueSeen = key;
    this.clear(this.camp);
    if (!plague) return true;
    const pieces = new Map<Part, Piece[]>();
    const add = (part: Part, piece: Piece): void => {
      pieces.set(part, [...(pieces.get(part) ?? []), piece]);
    };
    for (const house of plague.sick) this.flag(flagSite(house), add);
    if (plague.camp) {
      const site = campSite(
        village.dwellings.map((d) => d.position),
        plague.camp.seed,
        this.env.walkable,
      );
      if (site) this.tents(site, plague.camp.people, add);
    }
    this.build('plague', pieces, this.camp);
    return true;
  }

  /** Uhynulý skot v ohradách; vrátí true při změně. */
  setCarcasses(pens: readonly PenCarcasses[]): boolean {
    if (this.disposed) return false;
    const key = carcassKey(pens);
    if (key === this.carcassSeen) return false;
    this.carcassSeen = key;
    this.clear(this.carcasses);
    const pieces = new Map<Part, Piece[]>();
    for (const pen of pens) {
      const spots = carcassesOf(pen.spots, pen.lying, pen.buried, pen.penId);
      for (const c of spots) {
        const part: Part = c.buried ? 'mound' : 'carcass';
        pieces.set(part, [...(pieces.get(part) ?? []), this.carcass(c)]);
      }
    }
    this.build('carcasses', pieces, this.carcasses);
    return true;
  }

  dispose(): void {
    this.disposed = true;
    this.clear(this.camp);
    this.clear(this.carcasses);
    for (const material of this.materials.values()) material.dispose();
    this.materials.clear();
  }

  /** Prapor na vysoké tyči: sytě žlutá látka (se zvlněnou špičkou) na vrcholu, vidět i z dálky. */
  private flag(at: Point, add: (part: Part, piece: Piece) => void): void {
    const y = this.env.groundHeight(at.x, at.z);
    add('wood', (scene, name) => {
      const pole = CreateCylinder(name, { height: 7, diameter: 0.14, tessellation: 6 }, scene);
      pole.position.set(at.x, y + 3.5, at.z);
      return pole;
    });
    // látka ze dvou dílů, druhý lehce natočený – vlaje
    add('flag', (scene, name) => {
      const cloth = CreateBox(name, { width: 1.7, height: 1.3, depth: 0.05 }, scene);
      cloth.position.set(at.x + 0.9, y + 6.2, at.z);
      return cloth;
    });
    add('flag', (scene, name) => {
      const tip = CreateBox(name, { width: 0.9, height: 0.9, depth: 0.05 }, scene);
      tip.rotation.y = 0.35;
      tip.position.set(at.x + 2.1, y + 6.1, at.z + 0.15);
      return tip;
    });
  }

  /** Tábor: oheň (kameny, polena, žhavé uhlíky) a stany kolem něj. */
  private tents(
    site: Point & { rotation: number },
    people: number,
    add: (part: Part, piece: Piece) => void,
  ): void {
    const ground = (x: number, z: number): number => this.env.groundHeight(x, z);
    const y = ground(site.x, site.z);
    // kameny kolem ohně
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      add('stone', (scene, name) => {
        const stone = CreateSphere(name, { diameter: 0.55, segments: 5 }, scene);
        stone.scaling.y = 0.65;
        stone.position.set(site.x + Math.cos(a) * 0.85, y + 0.14, site.z + Math.sin(a) * 0.85);
        return stone;
      });
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI;
      add('wood', (scene, name) => {
        const log = CreateCylinder(name, { height: 1.2, diameter: 0.17, tessellation: 6 }, scene);
        log.rotation.z = Math.PI / 2;
        log.rotation.y = a;
        log.position.set(site.x, y + 0.2, site.z);
        return log;
      });
    }
    add('embers', (scene, name) => {
      const flame = CreateCylinder(
        name,
        { height: 0.9, diameterTop: 0.05, diameterBottom: 0.8, tessellation: 7 },
        scene,
      );
      flame.position.set(site.x, y + 0.5, site.z);
      return flame;
    });
    // stany: stříška ze dvou plátěných stěn nad hřebenovou tyčí, hřeben míří k ohni
    const half = 1.4;
    const rise = 1.9;
    const tilt = Math.atan2(half, rise);
    const slope = Math.hypot(half, rise);
    for (const tent of campTents(site, people)) {
      const ty = ground(tent.x, tent.z);
      const cos = Math.cos(tent.rotation);
      const sin = Math.sin(tent.rotation);
      for (const side of [-1, 1]) {
        add('tent', (scene, name) => {
          const panel = CreateBox(name, { width: 0.07, height: slope, depth: 3.4 }, scene);
          panel.rotation.set(0, tent.rotation, side * tilt);
          const ox = (side * half) / 2;
          panel.position.set(tent.x + ox * cos, ty + rise / 2, tent.z - ox * sin);
          return panel;
        });
      }
      add('wood', (scene, name) => {
        const ridge = CreateCylinder(name, { height: 3.8, diameter: 0.1, tessellation: 5 }, scene);
        ridge.rotation.x = Math.PI / 2;
        ridge.rotation.y = tent.rotation;
        ridge.position.set(tent.x, ty + rise, tent.z);
        return ridge;
      });
    }
  }

  /** Uhynulý kus: koule natažená do těla ležícího na boku; mohyla je nízká hromada hlíny. */
  private carcass(c: Carcass): Piece {
    const y = this.env.groundHeight(c.x, c.z);
    return (scene, name) => {
      const body = CreateSphere(name, { diameter: 1, segments: 8 }, scene);
      if (c.buried) {
        body.scaling.set(1.9, 0.34, 1.3);
        body.position.set(c.x, y + 0.02, c.z);
      } else {
        body.scaling.set(1.9, 0.55, 0.8);
        body.position.set(c.x, y + 0.22, c.z);
      }
      body.rotation.y = c.rotation;
      return body;
    };
  }

  /** Sloučí díly po druzích (jeden mesh na druh) a uloží je do `into`. */
  private build(prefix: string, pieces: Map<Part, Piece[]>, into: Mesh[]): void {
    for (const part of PARTS) {
      const list = pieces.get(part);
      if (!list || list.length === 0) continue;
      const parts = list.map((make, i) => {
        const mesh = make(this.scene, `${prefix}-${part}-${i}`);
        mesh.computeWorldMatrix(true);
        return mesh;
      });
      const merged = Mesh.MergeMeshes(parts, true, true);
      if (!merged) continue;
      merged.name = `village-${prefix}-${part}`;
      merged.material = this.material(part);
      merged.isPickable = false;
      // díly leží po celé vsi – ořez podle obalu merged meshe je v pořádku, ale stíny jen stanům a praporům
      if (part === 'tent' || part === 'flag' || part === 'wood') this.env.addShadowCaster(merged);
      into.push(merged);
    }
  }

  private material(part: Part): PBRMaterial {
    let material = this.materials.get(part);
    if (!material) {
      const look = COLORS[part];
      material = new PBRMaterial(`plague-${part}`, this.scene);
      material.albedoColor = look.albedo;
      if (look.emissive) material.emissiveColor = look.emissive;
      material.metallic = 0;
      material.roughness = look.roughness;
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
