import type { Material } from '@babylonjs/core/Materials/material';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { cartFieldsOf } from '../cart-routes';
import {
  computePathNetwork,
  isWoodTreeId,
  type ObstacleChanges,
  obstaclePosition,
  pathNetworkKey,
  pathTerrainOf,
  pathWindowFor,
  partWalkSpeed,
  roadsKey,
  withFloodedRoads,
  villagePathBounds,
  walkGroundOf,
  withFieldWalk,
  withFortWalk,
  withObstacles,
  type Landscape,
  type ObstacleLayer,
  type PathNetwork,
  type PathTerrain,
  type WalkGround,
} from '@bohemia/game';
import type { SceneRoad, SceneVillage } from '../village-view';
import type { DecorModel } from './decor-placement';
import { prepareDecorMaterial } from './decorations';
import { loadMergedModel, setStaticInstances, type ModelInstance } from './instanced-model';
import { hasStake } from './orchard-layout';
import { roadsWithContinuations } from './swath-bands';
import {
  TREE_STAKE,
  createTreeStakeMesh,
  prepareAppleMaterial,
  setInstances,
} from './orchard-renderer';
import { junctionsKey } from './junction-shape';
import { RoadWorks, roadRibbonMeshes } from './road-works';
import {
  earthworkEdges,
  earthworkSlopeGrid,
  earthworkSlopeKey,
  roadWorksKey,
} from './road-works-layout';
import { HEIGHT_SCALE } from './constants';
import { legWalker } from './path-router';
import { inSquare } from './villager-plan-geometry';
import {
  ROADSIDE_MODELS,
  isPathTreeModel,
  isRoadAppleModel,
  roadAppleInstance,
  roadApplesKey,
  roadTreesKey,
  roadsideInstance,
  roadsideModelUrl,
  type RoadsideInstance,
  type RoadsideModel,
} from './path-trees';
import { applyPitCut, type PitCuts } from './pit-cut';
import { applySeasonGround } from './season-materials';
import { prepareTreeMaterial } from './trees';
import { decalGrid } from './village-layout';
import { createDecalMaterial, createDecalMesh, type HeightFn } from './village-meshes';
import type { VillagerPaths } from './villager-plan';

// Pevné cesty ve scéně (docs/design/roads.md, building-paths.md). Cesty jsou herní data
// (`SceneVillage.roads`) – kreslí se jako plně vyšlapaný pás (upravená širší); cesta ke staveništi
// je slabá stopa, která s postupem stavby tmavne (`SceneRoad.fade`). Pěšiny dne nejsou
// (building-paths.md – Pravidlo 2). Stromy u cest (`SceneVillage.roadTrees`, path-trees.ts) se
// mění jen se změnou dat. Postavy chodí po trasách a cestách (`paths()` pro villager-plan.ts).
// Síť pěšin (`computePathNetwork`) se v prohlížeči počítá jen pro teplotní mapu provozu vývojové
// stránky – odloženě a nikdy za snímek.

/** Po změně vsi se síť přepočítá až po takové pauze (ms) – dotazy na ves chodí za sebou. */
const RECOMPUTE_DELAY_MS = 250;
/** Výška obtisků cest nad terénem (m) – nad obtisky polí (do 0,045) a vsi (0,03–0,045). */
const LIFT = { worn: 0.05, earth: 0.055, gravel: 0.06, slope: 0.045, heatmap: 0.12 };
/** Pořadí průhledných obtisků – po polích (1–2) a vsi (1–2), před postavami (5). */
const ALPHA_INDEX = { worn: 3, earth: 3.5, gravel: 3.7, slope: 2.8 };
/** Posun hloubky – vyhraje nad poli (−2 / −3) i v dálce. */
const Z_OFFSET = { worn: -3.5, earth: -4, gravel: -4.5, slope: -3.2 };
/** Sníh na obtiscích cest (podíl zasypání): pevná cesta pod sněhem zřetelně prosvítá. */
const SNOW_ROADS = 0.55;
/** Holá hlína svahů úvozu a náspu – o něco tmavší než udusaná cesta. */
const SLOPE_COLOR: [number, number, number] = [0.78, 0.64, 0.5];
/** Lem hrany úvozu (světlá odkrytá zemina) a paty náspu (tmavá nakypřená hlína) – Úloha 13. */
const EDGE_COLOR = { cut: [0.95, 0.86, 0.7], fill: [0.4, 0.3, 0.22] } as const;
/** Sníh na svazích výkopu leží tenčí – hlína prosvítá (roads.md). */
const SNOW_SLOPE = 0.3;

export interface PathsEnvironment {
  landscape: Landscape;
  layer: ObstacleLayer;
  /** Přesná výška vykresleného terénu (obtisky) a hladký terén (normály, paty stromů). */
  decalHeight: HeightFn;
  groundHeight: HeightFn;
  /**
   * Výška vykresleného terénu bez úprav vozových cest (roads.md – Vozová cesta) – krytí hlíny
   * na svazích úvozu a náspu podle rozdílu. Bez údaje bez svahů.
   */
  baseHeight?: HeightFn;
  pitCuts: PitCuts;
  addShadowCaster(mesh: Mesh): void;
  /** Nový chodec (nové trasy nebo cesty – postavy chodí po nich) – překreslit. */
  onChange(): void;
  /** Dočetla se textura nebo model – překreslit. */
  requestRender(): void;
  /** Stromy u cest se změnily (načtení, vidět / skrýt) – obnovit stíny a překreslit. */
  refreshShadows(): void;
}

/** Čísla posledního výpočtu (vývojová stránka, měření). */
export interface PathStats {
  /** Výpočet sítě pěšin (ms, jen s teplotní mapou) a terénu okna s překážkami (ms). */
  ms: number;
  terrainMs: number;
  cells: number;
  trips: number;
  lines: number;
  /** Pevné cesty a stromy u nich (z dat vsi). */
  roads: number;
  trees: number;
}

/**
 * Cesty vsi: pevné cesty a stromy u nich se přestaví hned, jen když se změní data vsi; nové trasy
 * nebo cesty dají postavám nového chodce. Síť pěšin jen s teplotní mapou (odloženě).
 */
export class VillagePaths {
  private village: SceneVillage | null = null;
  /** Náhled tras vozových cest (vytyčení) – vybraná cesta hráče; jinak prázdné. */
  private wagonPreview: { x: number; z: number }[][] = [];
  /** Klíč vsi pro síť pěšin (`pathNetworkKey`). */
  private key = '';
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** Terén okna s překážkami krajiny – přepočítá se jen s novým oknem nebo změnou překážek. */
  private obstacleTerrain: { key: string; terrain: PathTerrain } | null = null;
  /** Síť pěšin pro teplotní mapu (vývojová stránka); bez teplotní mapy null. */
  private network: PathNetwork | null = null;
  private router: VillagerPaths | null = null;
  /** Klíč sítě chůze, pevných cest a celků, ze kterých je `router`. */
  private walkKey: string | null = null;
  /** Půda chůze s poli vsi pro `router` a klíč dílů, ze kterých je (`walkGround`). */
  private fieldWalk: { key: string; ground: WalkGround } | null = null;
  /** Pevné cesty (obtisky z dat) a jejich klíč. */
  private roadMeshes: Mesh[] = [];
  private roadKey = '';
  /** Kameny, hať, lávky a vytyčení vylepšených cest (road-works.ts). */
  private readonly works: RoadWorks;
  private roads: readonly SceneRoad[] = [];
  private heatmapMesh: Mesh | null = null;
  private readonly materials = new Map<string, Material>();
  private readonly treeModels = new Map<RoadsideModel, Promise<Mesh | null>>();
  private trees: RoadsideInstance[] = [];
  private treeKey = '';
  /** Kůly u mladých jabloní podél cest (jako v sadu). */
  private stakes: ModelInstance[] = [];
  private stakeMesh: Mesh | null = null;
  private visible = true;
  private heatmap = false;
  private disposed = false;
  stats: PathStats | null = null;

  constructor(
    private readonly scene: Scene,
    private readonly env: PathsEnvironment,
  ) {
    this.works = new RoadWorks(scene, {
      groundHeight: env.groundHeight,
      addShadowCaster: (mesh) => env.addShadowCaster(mesh),
      requestRender: () => env.requestRender(),
      refreshShadows: () => env.refreshShadows(),
    });
  }

  /**
   * Ves se změnila – pevné cesty a stromy u nich se přestaví hned (jen při změně dat), chodec
   * s novými trasami nebo cestami; síť pěšin pro teplotní mapu odloženě, když se změnilo, na čem
   * závisí.
   */
  update(village: SceneVillage): void {
    if (this.disposed) return;
    this.village = village;
    this.updateRoads(village);
    this.updateWalker(village);
    const key = pathNetworkKey(village);
    if (key !== this.key) {
      this.key = key;
      // síť staré vsi neplatí – bez teplotní mapy se nepočítá vůbec
      this.network = null;
      if (this.heatmap) this.scheduleRecompute();
    }
    if (!this.network) this.stats = this.plainStats();
  }

  private scheduleRecompute(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.recompute();
    }, RECOMPUTE_DELAY_MS);
  }

  /** Čísla bez sítě pěšin – čáry tras, pevné cesty a stromy u nich. */
  private plainStats(): PathStats {
    return {
      ms: 0,
      terrainMs: 0,
      cells: 0,
      trips: 0,
      lines: 0,
      roads: this.roads.length,
      trees: this.trees.length,
    };
  }

  /**
   * Chodec pro postavy (path-router.ts – `legWalker`, building-paths.md – pravidlo 7): po síti cest
   * a posledním kusem ze sítě chůze pohledu (`SceneVillage.walkNet`); nový jen se změnou otisku sítě,
   * pevných cest nebo celků (pole, sady, vinice – vstup přes celek). Bez sítě chůze po cestách
   * a rovně.
   */
  private updateWalker(village: SceneVillage): void {
    const net = village.walkNet && village.walkNet.field !== null ? village.walkNet : null;
    const roads = village.roads ?? [];
    const units = sceneUnits(village);
    const walkKey = `${net?.key ?? ''}|${roadsKey(roads)}|${village.fordsClosed ? 1 : 0}|${units.key}`;
    if (walkKey === this.walkKey) return;
    this.walkKey = walkKey;
    this.router = legWalker(
      net,
      village.fordsClosed ? withFloodedRoads(roads, true) : roads,
      // půda chůze rovně jako v simulaci (krajina a pole vsi) – až při prvním dotazu
      () => this.walkGround(village),
      units.at,
    );
    this.env.onChange();
  }

  /**
   * Půda chůze rovně pro postavy (path-router.ts): terén krajiny, stěny opevnění (`withFortWalk` –
   * jen branou, jako v simulaci) a pole vsi (`withFieldWalk` –
   * stálá cena polí jako v simulaci). Pole se přepočítají jen při změně dílů nebo jejich ceny
   * chůze – nový chodec po měsíční vyšlapanosti je znovu nepočítá.
   */
  private walkGround(village: SceneVillage): WalkGround {
    const fields = cartFieldsOf(village);
    const key = fields
      .map((f) =>
        f.parts
          .map((p) => `${p.x},${p.z},${p.size},${p.rotation ?? 0},${partWalkSpeed(p)}`)
          .join(';'),
      )
      .join('|');
    const forts = village.fortifications;
    const fullKey = forts && forts.length > 0 ? `${key}#${JSON.stringify(forts)}` : key;
    if (this.fieldWalk?.key !== fullKey) {
      this.fieldWalk = {
        key: fullKey,
        ground: withFortWalk(withFieldWalk(walkGroundOf(this.env.landscape), fields), forts),
      };
    }
    return this.fieldWalk.ground;
  }

  /** Chůze postav po síti cest (bez vsi null). */
  paths(): VillagerPaths | null {
    return this.router;
  }

  /**
   * Terén se změnil (úvoz a násep vozové cesty): obtisky pevných cest, kolíky a díly se přestaví
   * na novém terénu (stromy u cest taky) – při další aktualizaci vsi.
   */
  terrainChanged(bounds: { minX: number; minZ: number; maxX: number; maxZ: number }): void {
    const near = (points: readonly { x: number; z: number }[], pad: number): boolean =>
      points.some(
        (p) =>
          p.x >= bounds.minX - pad &&
          p.x <= bounds.maxX + pad &&
          p.z >= bounds.minZ - pad &&
          p.z <= bounds.maxZ + pad,
      );
    // obtisky cest a svahy, kolíky a díly, stromy u cest – jen kde se terén pod nimi změnil
    const roads = this.village?.roads ?? [];
    const earthworks = this.village?.earthworks ?? [];
    if (roads.some((r) => near(r.points, 8)) || earthworks.some((e) => near(e.profile, 12))) {
      this.roadKey = '';
      this.treeKey = '';
    }
    this.works.invalidate();
    if (this.village) this.updateRoads(this.village);
  }

  /**
   * Náhled vozové cesty (roads.md – Vozová cesta): osa trasy se vytyčí kolíky a provázkem jako
   * stavba; null náhled zruší.
   */
  setWagonPreview(lines: readonly (readonly { x: number; z: number }[])[]): void {
    this.wagonPreview = lines
      .filter((line) => line.length >= 2)
      .map((line) => line.map((p) => ({ x: p.x, z: p.z })));
    if (this.village) this.updateRoads(this.village);
  }

  /** Vývojová volba: pevné cesty (obtisky i stromy) vidět / skrýt. */
  setVisible(visible: boolean): void {
    this.visible = visible;
    for (const mesh of this.roadMeshes) mesh.setEnabled(visible);
    this.works.setVisible(visible);
    if (this.stakeMesh) setInstances(this.stakeMesh, visible ? this.stakes : []);
    void Promise.all(
      [...this.treeModels.values()].map((model) =>
        model.then((mesh) => mesh?.setEnabled(visible && this.hasTrees(mesh))),
      ),
    ).then(() => this.env.refreshShadows());
    this.env.requestRender();
  }

  /** Vývojová volba: teplotní mapa provozu (cest za den) přes okno pěšin. */
  setHeatmap(enabled: boolean): void {
    this.heatmap = enabled;
    // provoz zná jen síť pěšin – bez teplotní mapy se nepočítá
    if (enabled && !this.network) {
      if (this.timer !== null) clearTimeout(this.timer);
      this.timer = null;
      this.recompute();
      return;
    }
    this.rebuildHeatmap();
    this.env.requestRender();
  }

  dispose(): void {
    this.disposed = true;
    if (this.timer !== null) clearTimeout(this.timer);
    for (const mesh of this.roadMeshes) mesh.dispose();
    this.roadMeshes = [];
    this.heatmapMesh?.dispose();
    this.heatmapMesh = null;
    this.works.dispose();
    this.stakeMesh?.dispose();
    for (const model of this.treeModels.values()) void model.then((mesh) => mesh?.dispose());
    this.treeModels.clear();
  }

  /** Pevné cesty a stromy u nich z dat vsi – přestaví se jen při změně. */
  private updateRoads(village: SceneVillage): void {
    // pokračování zemských stezek sousedních vsí je hotová upravená cesta jako ostatní
    const roads = roadsWithContinuations(village);
    const roadKey = `${roadsKey(roads)}|${roadWorksKey(roads)}|${junctionsKey(village.junctions)}|${earthworkSlopeKey(village.earthworks ?? [])}`;
    if (roadKey !== this.roadKey) {
      this.roadKey = roadKey;
      this.roads = roads;
      for (const mesh of this.roadMeshes) mesh.dispose();
      this.roadMeshes = [];
      // pevná cesta má stále plnou šířku – kreslí se jen z dat cest (ne podle polí dne);
      // upravená je jen širší (rozestavěná úprava od začátku úseku)
      this.roadMeshes = roadRibbonMeshes(
        this.scene,
        roads,
        {
          height: this.env.decalHeight,
          smoothHeight: this.env.groundHeight,
          material: (kind) => this.decalMaterial(kind),
          lift: { worn: LIFT.worn, earth: LIFT.earth, gravel: LIFT.gravel },
          alphaIndex: ALPHA_INDEX,
        },
        village.junctions ?? [],
      );
      // svahy úvozu a náspu vozových cest – holá hlína, zarůstá trávou podle stáří (roads.md)
      const slopes = earthworkSlopeGrid(
        village.earthworks ?? [],
        this.env.decalHeight,
        this.env.baseHeight ?? this.env.decalHeight,
        HEIGHT_SCALE,
      );
      if (slopes) {
        const mesh = createDecalMesh(this.scene, 'roads-slopes', slopes, {
          height: this.env.decalHeight,
          smoothHeight: this.env.groundHeight,
          lift: LIFT.slope,
          color: SLOPE_COLOR,
          uv: 9,
        });
        mesh.material = this.decalMaterial('slope');
        mesh.alphaIndex = ALPHA_INDEX.slope;
        this.roadMeshes.push(mesh);
        // lem hrany úvozu a paty náspu (obtisk ≈ 0,6 m) – svah je poznat i z dálky
        const edges = earthworkEdges(
          village.earthworks ?? [],
          this.env.decalHeight,
          this.env.baseHeight ?? this.env.decalHeight,
          HEIGHT_SCALE,
        );
        for (const kind of ['cut', 'fill'] as const) {
          const grid = edges[kind];
          if (!grid) continue;
          const edgeMesh = createDecalMesh(this.scene, `roads-edge-${kind}`, grid, {
            height: this.env.decalHeight,
            smoothHeight: this.env.groundHeight,
            lift: LIFT.slope + 0.003,
            color: [...EDGE_COLOR[kind]],
            uv: 9,
          });
          edgeMesh.material = this.decalMaterial('slope');
          edgeMesh.alphaIndex = ALPHA_INDEX.slope + 0.1;
          this.roadMeshes.push(edgeMesh);
        }
      }
      for (const mesh of this.roadMeshes) mesh.setEnabled(this.visible);
      this.env.requestRender();
    }
    // kameny, hať, lávky a vytyčení (i jabloní, které čekají na výsadbu) – při změně dat
    this.works.update(
      roads,
      village.roadApples ?? [],
      {
        earthworks: village.earthworks ?? [],
        preview: this.wagonPreview,
      },
      village.junctions ?? [],
    );
    const treeKey = `${roadTreesKey(village.roadTrees)}|${roadApplesKey(village.roadApples)}`;
    if (treeKey !== this.treeKey) {
      this.treeKey = treeKey;
      const apples = village.roadApples ?? [];
      this.trees = [
        ...(village.roadTrees ?? []).map(roadsideInstance),
        ...apples.flatMap((a) => {
          const tree = roadAppleInstance(a);
          return tree ? [tree] : [];
        }),
      ];
      // mladá jabloň první roky u kůlu jako v sadu
      const h = this.env.groundHeight;
      this.stakes = apples
        .filter((a) => a.stage === 'tree' && hasStake(a.growth))
        .map((a) => {
          const x = a.x - TREE_STAKE.offsetM;
          return { x, y: h(x, a.z) - TREE_STAKE.sinkM, z: a.z, rotationY: 0, scale: 1 };
        });
      if (this.stakes.length > 0) {
        this.stakeMesh ??= createTreeStakeMesh(this.scene, 'pathside-stakes', (mesh) =>
          this.env.addShadowCaster(mesh),
        );
      }
      if (this.stakeMesh) setInstances(this.stakeMesh, this.visible ? this.stakes : []);
      this.updateTrees();
    }
  }

  /** Síť pěšin pro teplotní mapu provozu (vývojová stránka) – jen se zapnutou mapou. */
  private recompute(): void {
    const village = this.village;
    if (!village || this.disposed || !this.heatmap) return;
    // okno i s nejbližší vodou (paths.md – Pochůzky pro vodu)
    const bounds = villagePathBounds(village, this.env.landscape);
    if (!bounds) {
      this.network = null;
      this.stats = this.plainStats();
      this.rebuildHeatmap();
      this.env.requestRender();
      return;
    }
    const landscape = this.env.landscape;
    const window = pathWindowFor(landscape, bounds);
    const layer = this.env.layer;
    const changes = village.obstacles ?? EMPTY_CHANGES;
    const obstacleKey = [
      window.i0,
      window.j0,
      window.i1,
      window.j1,
      changes.removed.length,
      changes.stumps.length,
      changes.saplings.length,
      // stromy lesa vsi – pěšiny je obcházejí jako stromy krajiny (fields.md – Les vsi)
      (changes.added ?? []).filter((o) => isWoodTreeId(o.id)).length,
    ].join('|');
    let terrainMs = 0;
    if (this.obstacleTerrain?.key !== obstacleKey) {
      // terén z herního jádra (stejně jako na serveru) a k němu překážky krajiny
      const t0 = performance.now();
      const terrain = withObstacles(pathTerrainOf(landscape, window), layer, changes);
      this.obstacleTerrain = { key: obstacleKey, terrain };
      terrainMs = performance.now() - t0;
    }
    const terrain = this.obstacleTerrain.terrain;
    const t0 = performance.now();
    const network = computePathNetwork({
      village,
      terrain,
      tree: (id) => obstaclePosition(layer, id),
    });
    this.network = network;
    this.stats = {
      ms: performance.now() - t0,
      terrainMs,
      cells: terrain.width * terrain.height,
      trips: network.trips,
      lines: network.lines.length,
      roads: this.roads.length,
      trees: this.trees.length,
    };
    this.rebuildHeatmap();
    this.env.requestRender();
  }

  /** Materiál obtisku pevných cest a svahů úvozu a náspu (`roads-*`). */
  private decalMaterial(kind: 'worn' | 'earth' | 'gravel' | 'slope'): Material {
    const name = `roads-${kind}`;
    let material = this.materials.get(name);
    if (!material) {
      // štěrk zpevněných kolejí vozové cesty a holá hlína svahů úvozu a náspu (roads.md –
      // Vozová cesta) – textury terénu z 0 A.D.
      const file = kind === 'worn' ? 'grass-dirt' : kind === 'gravel' ? 'gravel' : 'mud';
      const decal = createDecalMaterial(this.scene, name, {
        texture: file,
        zOffset: Z_OFFSET[kind],
      });
      applyPitCut(decal, this.env.pitCuts);
      // tráva usychá jako terén, v zimě cestu zasype sníh – ušlapaná stopa prosvítá
      // za deště kaluže na cestách (disasters.md – Ve scéně, Deštivé léto)
      applySeasonGround(decal, kind === 'slope' ? SNOW_SLOPE : SNOW_ROADS, true);
      const texture = decal.diffuseTexture;
      if (texture instanceof Texture && !texture.isReady()) {
        texture.onLoadObservable.addOnce(() => this.env.requestRender());
      }
      material = decal;
      this.materials.set(name, material);
    }
    return material;
  }

  /** Stromy u pevných cest – modely se načtou s prvním stromem daného modelu. */
  private updateTrees(): void {
    for (const model of ROADSIDE_MODELS) {
      const trees = this.trees.filter((t) => t.model === model);
      const loaded = this.treeModels.get(model);
      if (trees.length === 0 && !loaded) continue;
      const mesh = loaded ?? this.loadTree(model);
      void mesh.then((m) => {
        if (!m || this.disposed) return;
        const current = this.trees.filter((t) => t.model === model);
        if (current.length === 0) {
          m.setEnabled(false);
          this.env.refreshShadows();
          return;
        }
        const matrices = new Float32Array(current.length * 16);
        const matrix = new Matrix();
        current.forEach((t, i) => {
          Matrix.ComposeToRef(
            new Vector3(t.scale, t.scale, t.scale),
            Quaternion.RotationAxis(Vector3.Up(), t.rotationY),
            new Vector3(t.x, this.env.groundHeight(t.x, t.z) - 0.05, t.z),
            matrix,
          );
          matrix.copyToArray(matrices, i * 16);
        });
        // nehybné instance – ořez podle záběru (scenery-culling.ts) je kreslí jen v záběru
        setStaticInstances(m, matrices);
        m.setEnabled(this.visible);
        this.env.refreshShadows();
      });
    }
  }

  private loadTree(model: RoadsideModel): Promise<Mesh | null> {
    const promise = loadMergedModel(
      this.scene,
      roadsideModelUrl(model),
      `pathside-${model}`,
      (material) =>
        isPathTreeModel(model)
          ? prepareTreeMaterial(model, material)
          : isRoadAppleModel(model)
            ? prepareAppleMaterial(material, model)
            : prepareDecorMaterial(model satisfies DecorModel, material),
    ).then(
      (mesh) => {
        if (!mesh) return null;
        mesh.isPickable = false;
        mesh.setEnabled(false);
        this.env.addShadowCaster(mesh);
        return mesh;
      },
      (error: unknown) => {
        console.warn(`Strom u cesty (${model}) se nepodařilo načíst.`, error);
        return null;
      },
    );
    this.treeModels.set(model, promise);
    return promise;
  }

  private hasTrees(mesh: Mesh | null): boolean {
    return mesh !== null && this.trees.some((t) => `pathside-${t.model}` === mesh.name);
  }

  /** Teplotní mapa provozu: modrá málo, zelená, žlutá, červená hodně (log). */
  private rebuildHeatmap(): void {
    this.heatmapMesh?.dispose();
    this.heatmapMesh = null;
    const traffic = this.network?.traffic;
    if (!this.heatmap || !traffic) return;
    const { originX, originZ, cellM, width, height, values } = traffic;
    const at = (x: number, z: number): number => {
      const i = Math.round((x - originX) / cellM);
      const j = Math.round((z - originZ) / cellM);
      return i < 0 || j < 0 || i >= width || j >= height ? 0 : values[j * width + i]!;
    };
    const grid = decalGrid(
      {
        minX: originX,
        minZ: originZ,
        maxX: originX + (width - 1) * cellM,
        maxZ: originZ + (height - 1) * cellM,
      },
      cellM,
      (x, z) => (at(x, z) > 0.05 ? 0.8 : 0),
    );
    const mesh = createDecalMesh(this.scene, 'paths-heatmap', grid, {
      height: this.env.decalHeight,
      lift: LIFT.heatmap,
      color: (x, z) => heatColor(at(x, z)),
    });
    let material = this.materials.get('heatmap');
    if (!material) {
      const standard = new StandardMaterial('paths-heatmap', this.scene);
      // bez světla: barva = emisní bílá × barva vrcholu
      standard.disableLighting = true;
      standard.diffuseColor = Color3.Black();
      standard.emissiveColor = Color3.White();
      standard.specularColor = Color3.Black();
      standard.backFaceCulling = false;
      standard.zOffset = -8;
      material = standard;
      this.materials.set('heatmap', material);
    }
    mesh.material = material;
    mesh.alphaIndex = 9;
    this.heatmapMesh = mesh;
  }
}

const EMPTY_CHANGES: ObstacleChanges = { removed: [], stumps: [], saplings: [] };

/** Barva teplotní mapy pro provoz (cest za den). */
export function heatColor(trips: number): [number, number, number] {
  const t = Math.min(1, Math.log1p(trips) / Math.log1p(25));
  const stops: [number, number, number][] = [
    [0.1, 0.25, 1],
    [0.1, 0.85, 0.35],
    [1, 0.9, 0.1],
    [1, 0.15, 0.05],
  ];
  const f = t * (stops.length - 1);
  const k = Math.min(stops.length - 2, Math.floor(f));
  const u = f - k;
  const a = stops[k]!;
  const b = stops[k + 1]!;
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
}

/**
 * Celky vsi pro vstup přes celek (pole, sady, vinice – klíče jako `WalkNetField.entries`): celek,
 * ve kterém bod leží (čtverce i natočené), a klíč čtverců pro nového chodce.
 */
function sceneUnits(village: SceneVillage): {
  key: string;
  at: (p: { x: number; z: number }) => string | null;
} {
  type Unit = { key: string; squares: readonly SquareLike[] };
  const units: Unit[] = [
    ...village.fields.map((f) => ({ key: `field:${f.id}`, squares: f.parts })),
    ...(village.orchards ?? []).map((o) => ({ key: `orchard:${o.id}`, squares: o.squares })),
    ...(village.vineyards ?? []).map((v) => ({ key: `vineyard:${v.id}`, squares: v.squares })),
  ];
  const key = units
    .map((u) => `${u.key}:${u.squares.map((q) => `${q.x},${q.z},${q.size}`).join(';')}`)
    .join('|');
  return {
    key,
    at(p) {
      for (const u of units) {
        if (u.squares.some((q) => inSquare(q, p.x, p.z, UNIT_MARGIN_M))) return u.key;
      }
      return null;
    },
  };
}

/** Čtverec celku (díl pole, čtverec sadu a vinice). */
type SquareLike = { x: number; z: number; size: number; rotation?: number };

/** Bod na kraji celku (cíl práce u okraje dílu) do celku ještě patří (m). */
const UNIT_MARGIN_M = 0.5;
