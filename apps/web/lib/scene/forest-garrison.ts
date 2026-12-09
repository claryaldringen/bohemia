import { Constants } from '@babylonjs/core/Engines/constants';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import type { Scene } from '@babylonjs/core/scene';
import { sameCell, type ExpeditionView, type GridCell, type Pos } from '@bohemia/game';
import type { VillageTarget } from './village-picking';
import { peopleTarget } from './village-selection';
import type { Project } from './villager-pick';

// Hustý les s ukrytými lidmi ve scéně (groups.md, řádky 44–46 – garrison v 0 A.D.; Úloha 11 plánu
// 2026-12-08-captives-forest-herds): lidé v lese ve scéně nejsou (`sceneJourneysOf`), u dveří lesa
// stojí odznak – ikona lesa s počtem lidí uvnitř (`ExpeditionView.forests`), bez popisku. Klik na
// odznak vybere vlastní lidi uvnitř (Vyjít je pak v tlačítkách výpravy). Odznak se kreslí nad vším
// (vlastní skupina kreslení s čistou hloubkou – stromy u okraje lesa ho nezakryjí).

/** Odznak lesa: klíč (výprava a les), dveře, počet lidí uvnitř a výběr lidí po kliknutí. */
export interface ForestBadge {
  key: string;
  door: Pos;
  people: number;
  target: VillageTarget;
}

/**
 * Odznaky lesů s ukrytými lidmi vlastních výprav `views` na mapě scény `cell`: jeden na les výpravy
 * (`ExpeditionView.forests` – počet lidí i se zajatci), výběr jsou vlastní lidé hloučků v tom lese
 * (`PartyView.groups[].forest`) – lidé jiné vsi hráče s její vsí (`villageId` vsi scény chybí).
 * Les bez vlastních lidí (jen zajatci) odznak nemá – nebylo by koho vybrat.
 */
export function forestBadgesOf(
  views: readonly ExpeditionView[],
  cell: GridCell | null,
  sceneVillageId: string | null,
): ForestBadge[] {
  if (cell === null) return [];
  const out: ForestBadge[] = [];
  for (const view of views) {
    for (const forest of view.forests ?? []) {
      if (!sameCell(forest.cell, cell)) continue;
      const ids = view.parties.flatMap((party) => {
        const groups = new Set(
          party.groups
            .filter((g) => g.forest === forest.forestId && sameCell(g.cell, cell))
            .map((g) => g.id),
        );
        return party.people.filter((m) => groups.has(m.group)).map((m) => m.personId);
      });
      const village = view.villageId === sceneVillageId ? undefined : view.villageId;
      const target = peopleTarget(ids, village);
      if (target === null) continue;
      out.push({
        key: `${view.journeyId}:${forest.forestId}`,
        door: { x: forest.door.x, z: forest.door.z },
        people: forest.people,
        target,
      });
    }
  }
  return out;
}

/** Výška středu odznaku nad zemí u dveří (m). */
const LIFT_M = 6;
/** Rozměr odznaku (m) – ikona vlevo, číslo vpravo. */
const WIDTH_M = 8;
const HEIGHT_M = 4;
/** Nejmenší poloměr zásahu kliknutím (CSS px) – i při velkém oddálení. */
const MIN_HIT_PX = 16;
/** Skupina kreslení odznaků – hloubka se před ní čistí, takže je nic nezakryje. */
const BADGE_RENDERING_GROUP = 2;
/** Ikona lesa (vlastní render smrků 0 A.D. – `public/icons/LICENSES.md`). */
const ICON_URL = '/icons/war/forest.png';
const TEXTURE_W = 256;
const TEXTURE_H = 128;

/**
 * Odznak pod pixelem (`x`, `y` – CSS px plátna): střed odznaku nad dveřmi v průmětu `project`,
 * poloměr zásahu podle výšky odznaku na obrazovce (šířka je dvojnásobná), nejméně `MIN_HIT_PX`;
 * víc odznaků – bližší střed. Nic – null.
 */
export function badgeHit(
  badges: readonly ForestBadge[],
  x: number,
  y: number,
  project: Project,
  groundHeight: (x: number, z: number) => number,
): { target: VillageTarget; distance: number } | null {
  let best: { target: VillageTarget; distance: number } | null = null;
  for (const b of badges) {
    const h = groundHeight(b.door.x, b.door.z) + LIFT_M;
    const center = project(b.door.x, h, b.door.z);
    const top = project(b.door.x, h + HEIGHT_M / 2, b.door.z);
    if (!center || !top) continue;
    const half = Math.abs(top.y - center.y);
    const radius = Math.max(MIN_HIT_PX, half * (WIDTH_M / HEIGHT_M));
    const distance = Math.hypot(x - center.x, y - center.y);
    if (distance > radius || (best !== null && distance >= best.distance)) continue;
    best = { target: b.target, distance };
  }
  return best;
}

/** Odznak pro testovací háček: klíč, počet, dveře a střed odznaku na obrazovce (null – mimo záběr). */
export interface ForestBadgeStat {
  key: string;
  people: number;
  x: number;
  z: number;
  screen: { x: number; y: number } | null;
}

interface BadgeMesh {
  mesh: Mesh;
  texture: DynamicTexture;
  material: StandardMaterial;
  people: number;
}

/**
 * Odznaky lesů ve scéně (Babylon): obdélník natočený ke kameře u dveří lesa s ikonou a počtem,
 * kreslený bez světla a mlhy nad vším. Změna počtu překreslí texturu, nový či zmizelý les mesh
 * přidá či odebere; každá změna si vyžádá snímek (`requestRender` – kreslí se jen při změně).
 */
export class ForestGarrison {
  private readonly meshes = new Map<string, BadgeMesh>();
  private badges: ForestBadge[] = [];
  private icon: HTMLImageElement | null = null;
  private iconReady = false;

  constructor(
    private readonly scene: Scene,
    private readonly groundHeight: (x: number, z: number) => number,
    private readonly requestRender: () => void,
  ) {
    scene.setRenderingAutoClearDepthStencil(BADGE_RENDERING_GROUP, true, true, true);
  }

  /** Odznaky na mapě scény (`forestBadgesOf`). */
  set(badges: readonly ForestBadge[]): void {
    this.badges = [...badges];
    const keep = new Set(badges.map((b) => b.key));
    let changed = false;
    for (const [key, m] of this.meshes) {
      if (keep.has(key)) continue;
      this.disposeMesh(m);
      this.meshes.delete(key);
      changed = true;
    }
    for (const b of badges) {
      const known = this.meshes.get(b.key);
      const m = known ?? this.createMesh(b.key);
      if (!known) this.meshes.set(b.key, m);
      const y = this.groundHeight(b.door.x, b.door.z) + LIFT_M;
      if (!known || m.mesh.position.x !== b.door.x || m.mesh.position.z !== b.door.z) {
        m.mesh.position.set(b.door.x, y, b.door.z);
        changed = true;
      }
      if (!known || m.people !== b.people) {
        m.people = b.people;
        this.draw(m);
        changed = true;
      }
    }
    if (changed) this.requestRender();
  }

  /** Odznak pod pixelem plátna – výběr lidí uvnitř a vzdálenost od středu (`badgeHit`). */
  hit(x: number, y: number, project: Project): { target: VillageTarget; distance: number } | null {
    return badgeHit(this.badges, x, y, project, this.groundHeight);
  }

  /** Odznaky, jejich počty, dveře a střed na obrazovce v průmětu `project` (testovací háček). */
  stats(project: Project | null): ForestBadgeStat[] {
    return this.badges.map((b) => {
      const y = this.groundHeight(b.door.x, b.door.z) + LIFT_M;
      return {
        key: b.key,
        people: b.people,
        x: b.door.x,
        z: b.door.z,
        screen: project?.(b.door.x, y, b.door.z) ?? null,
      };
    });
  }

  dispose(): void {
    for (const m of this.meshes.values()) this.disposeMesh(m);
    this.meshes.clear();
    this.badges = [];
  }

  private createMesh(key: string): BadgeMesh {
    const mesh = CreatePlane(
      `forest-badge-${key}`,
      { width: WIDTH_M, height: HEIGHT_M, sideOrientation: Mesh.DOUBLESIDE },
      this.scene,
    );
    mesh.billboardMode = Mesh.BILLBOARDMODE_ALL;
    mesh.isPickable = false;
    mesh.applyFog = false;
    mesh.renderingGroupId = BADGE_RENDERING_GROUP;
    const texture = new DynamicTexture(
      `forest-badge-${key}`,
      { width: TEXTURE_W, height: TEXTURE_H },
      this.scene,
      true,
    );
    texture.hasAlpha = true;
    const material = new StandardMaterial(`forest-badge-${key}`, this.scene);
    material.disableLighting = true;
    material.emissiveTexture = texture;
    material.opacityTexture = texture;
    material.diffuseColor = Color3.Black();
    material.specularColor = Color3.Black();
    material.backFaceCulling = false;
    material.alphaMode = Constants.ALPHA_COMBINE;
    mesh.material = material;
    return { mesh, texture, material, people: -1 };
  }

  /** Ikona lesa a počet na tmavém štítku (jako čísla rozhraní); ikona se načte jednou. */
  private draw(m: BadgeMesh): void {
    const ctx = m.texture.getContext() as unknown as CanvasRenderingContext2D;
    ctx.clearRect(0, 0, TEXTURE_W, TEXTURE_H);
    ctx.fillStyle = 'rgba(20, 16, 10, 0.78)';
    ctx.beginPath();
    ctx.roundRect(4, 4, TEXTURE_W - 8, TEXTURE_H - 8, 24);
    ctx.fill();
    ctx.strokeStyle = 'rgba(214, 186, 120, 0.9)';
    ctx.lineWidth = 4;
    ctx.stroke();
    const icon = this.loadIcon();
    if (icon && this.iconReady) ctx.drawImage(icon, 12, 12, TEXTURE_H - 24, TEXTURE_H - 24);
    ctx.fillStyle = '#f3e6c4';
    ctx.font = 'bold 72px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(m.people), TEXTURE_H + (TEXTURE_W - TEXTURE_H) / 2 - 4, TEXTURE_H / 2 + 4);
    m.texture.update();
  }

  private loadIcon(): HTMLImageElement | null {
    if (this.icon || typeof Image === 'undefined') return this.icon;
    const icon = new Image();
    icon.onload = (): void => {
      this.iconReady = true;
      for (const m of this.meshes.values()) this.draw(m);
      this.requestRender();
    };
    icon.src = ICON_URL;
    this.icon = icon;
    return icon;
  }

  private disposeMesh(m: BadgeMesh): void {
    m.mesh.dispose();
    m.material.dispose();
    m.texture.dispose();
  }
}
