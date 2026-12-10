// Vojsko a boj ve scéně (war.md – Ve scéně): postavy (`man.glb`, `woman.glb` – zapečené animace
// jako lidé vsi, VillagerPlugin), koně a odehnaný dobytek (klíčové pózy jako dobytek –
// LivestockPlugin), měkké stíny, šípy, hozené kameny a oštěpy, prach srážek, ikony rozkazů nad
// skupinami a závoj mlhy války; u hradeb žebříky a otepi (díly `siege.glb`), oheň u paty (sprity
// ohně pálení paseky – ClearingFireRenderer) a jáma podkopu. Vše thin instances – draw call na druh. Rozmístění počítají army.ts, battle-fx.ts,
// fog-of-war.ts a villager-plan.ts (útěk), tady se jen zapíše do instancí; pohyb jen v `animate`
// (takt WATER_FPS scény), při omezeném pohybu stojí na posledním snímku boje.
import '@babylonjs/core/Meshes/thinInstanceMesh';
import type { Camera } from '@babylonjs/core/Cameras/camera';
import { Constants } from '@babylonjs/core/Engines/constants';
import type { Material } from '@babylonjs/core/Materials/material';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import type { Scene } from '@babylonjs/core/scene';
import { FORTIFICATIONS, TICK_MS, type BattleSide, type GroupOrder, type Pos } from '@bohemia/game';
import {
  ORDER_ICON_LIFT_M,
  battleFigures,
  breachFagots,
  breachFires,
  glideMs,
  marchAt,
  marchFigures,
  minePits,
  orderIcons,
  type ArmyAnimal,
  type ArmyFigure,
  type FigureKind,
  type LadderModel,
  type LadderPose,
  type OrderIcon,
  type SceneBattle,
  type SceneMarch,
} from './army';
import {
  arrowAt,
  dustAt,
  fallenShown,
  pruneFx,
  strikesOf,
  DUST_S,
  type Clash,
  type MissileKind,
  type Shot,
} from './battle-fx';
import { heapFireShape, type HeapFire } from './clearing-fire';
import { ClearingFireRenderer, type FireKind } from './clearing-fire-renderer';
import { applyGammaFog } from './gamma-fog';
import {
  instanceMatrices,
  loadModelParts,
  setStaticInstances,
  type ModelInstance,
} from './instanced-model';
import { loadGeometry } from './fauna';
import {
  createFog,
  exploreTrail,
  fogCell,
  fogPixels,
  litCells,
  type LitBand,
  fogSees,
  revealFog,
  type FogGrid,
} from './fog-of-war';
import { createAnimalMesh, standOnGround, writeAnimalPose } from './livestock';
import { createBakedFigure, createBlobShadow, type BakedKind } from './plough-team-renderer';
import { villagerSeconds } from './villager-motion';
import { FIGURE_SCALE, drivenHerd, type FleeWalk } from './villager-plan';
import {
  alarmAt,
  alarmFigures,
  alarmMoving,
  CHILD_FIGURE_SCALE,
  fleeFigures,
  type SceneAlarm,
} from './refugee-march';
import {
  ExpeditionLeave,
  type ChoreoContext,
  type ChoreoPeople,
  type ExpeditionScenePhase,
  type ExpeditionYard,
} from './expedition-choreo';
import {
  JourneyGlide,
  journeyFigures,
  journeyHerdFigures,
  pickRider,
  selectedCaptive,
  selectedRider,
  type RiderPose,
  type SceneJourney,
} from './journey-riders';
import { travellerFigures, type SceneTraveller } from './travellers';
import { herdPieces, herdPiecesInView, pickHerdPiece, type HerdPiece } from './journey-herd';
import { strideOf } from './livestock-motion';
import { barrierInstances, barriersKey, patrolBarriers, PATROL_BARRIER } from './patrol-barrier';
import { PIER_WOOD } from './pier-layout';
import { applySeasonRelief } from './season-materials';
import { LONG_RING_LENGTH, RING_SIZE_M, SelectionRing } from './selection-ring';
import {
  fightersInRect,
  pickFighter,
  standingInRect,
  type FighterSpot,
  type ScreenRect,
} from './fight-pick';
import { journeyOfKey, type SceneFightSeats, type SceneFighterSeat } from '../journey-view';
import { FIGURE_HEIGHT_M, type Project } from './villager-pick';
import { loadBakedModel } from './villagers';

/** Válka ve scéně – co kreslit (vstup odvozený z jádra – army.ts, villager-plan.ts). */
export interface SceneWar {
  /** Poslední snímek boje (po taktu); null – boj není. */
  battle: SceneBattle | null;
  /** Pochod vojska – hloučky skupin; null – vojsko nepochoduje. */
  march: SceneMarch | null;
  /**
   * Útěk vsi k lesu (villager-plan.ts – `planFlight`), kdy začal (ms) a kolik dobytka žene poslední
   * z nich (`herd` kusů – `drivenHerd` za ním; chybí – bez dobytka).
   */
  flight: { walks: readonly FleeWalk[]; startMs: number; herd?: number } | null;
  /** Odehnané stádo za skupinou vojska (villager-plan.ts – `drivenHerd`). */
  herd: { lead: Pos; heading: Pos; count: number } | null;
  /**
   * Průvody uprchlíků a běžící poslové (refugee-march.ts; Ú14); null – žádné. Chybí – jako null
   * (starší snímky v testech).
   */
  alarm?: SceneAlarm | null;
  /** Mlha války z pohledu strany `side` (útočník na cizí mapě); null – bez mlhy. */
  fog: { side: BattleSide } | null;
  /** Konec herního dne (ms) – padlí leží do něj; null – leží, dokud je boj ve scéně. */
  dayEndMs: number | null;
}

/** Kroužek výběru jezdce je podél koně tolikrát delší než u pěšího (návrh Clauda). */
const RIDER_RING_LENGTH = LONG_RING_LENGTH;

/** Válka bez ničeho – jen výjezdy vojvody ve scéně (journey-riders.ts). */
const NO_WAR: SceneWar = {
  battle: null,
  march: null,
  flight: null,
  herd: null,
  fog: null,
  dayEndMs: null,
};

/** Co renderer potřebuje od scény. */
export interface ArmyEnvironment {
  groundHeight(x: number, z: number): number;
  /** Les v bodě (mlha – kratší dohled). */
  forestAt(x: number, z: number): boolean;
  /** Hrana mapy (m) se středem v počátku – mřížka mlhy. */
  extentM: number;
  /** Dočetly se modely – překreslit. */
  onLoaded(): void;
}

/** Snímků za sekundu zapečené animace (villagers.ts). */
const BAKE_FPS = 24;
/** „Stojí“ – tempo VAT tak malé, že snímek zůstane (nulové by dělilo nulou). */
const STILL_FPS = 1e-4;
/** Měřítko koně jezdce (riders.ts – RIDE_HORSE_SCALE). */
const HORSE_SCALE = 1.06;
/** Délka kroku zvířete (m) – klíčové pózy nohou. */
const STRIDE_M = {
  horse: 2.6,
  cow: 1.6,
  sheep: strideOf('sheep'),
  goat: strideOf('goat'),
  pig: strideOf('pig'),
} as const;
/** Stín pod postavou a zvířetem (průměr m). */
const SHADOW_M = { figure: 1.15, horse: 2.4, cow: 2.0, sheep: 1.2, goat: 1.2, pig: 1.1 } as const;
/** Druhy zvířat vojska a dobytka výpravy (modely z /models/fauna/). */
type AnimalSpecies = ArmyAnimal['species'];
/** Výška závoje mlhy nad terénem (m) a buněk sítě na hranu. */
const VEIL_LIFT_M = 2.0;
const VEIL_CELLS = 160;
/** Velikost ikony rozkazu (m) a textury (px). */
const ICON_M = 2.6;
const ICON_PX = 64;
const ORDERS: readonly GroupOrder[] = ['follow-leader', 'attack-all', 'hold-place'];
/** Pouta nad hlavou zajatce – velikost ikony (m) a odstup nad hlavou (m) (návrh Clauda). */
const CAPTIVE_ICON_M = 0.9;
const CAPTIVE_ICON_LIFT_M = 0.5;
/** Díly obléhání ze `siege.glb` (tools/blender/siege.py) – žebříky a otep. */
const SIEGE_PARTS = ['ladder-5', 'ladder-7', 'fagot'] as const;
type SiegePart = (typeof SIEGE_PARTS)[number];
/** Plamen zápalného šípu sedí na hrotu – tolik m před středem dříku ve směru letu. */
const FLAME_AHEAD_M = 0.45;
/** Ohňů u hradeb nejvýš (sprity předem) a sprity jednoho ohně (clearing-fire.ts). */
const MAX_BATTLE_FIRES = 6;
const BATTLE_FIRE_SPRITES = 16;
/** Semínko spritů ohně u hradby – odliší je od hromad paseky. */
const FIRE_SEED = 9_100_000;
/** Oheň u hradby hoří naplno, dokud je místo ve fázi `burn` (rozvrh je boj, ne herní den). */
const BATTLE_FIRE: FireKind = {
  name: 'battle-fire',
  capacity: MAX_BATTLE_FIRES * BATTLE_FIRE_SPRITES,
  shape: heapFireShape,
  state: () => ({ fire: 1, glow: 1, smoke: 0 }),
};

/** Materiál dílů obléhání – PBR z glb s oparem, matné dřevo. */
function prepareSiege(material: Material): void {
  if (!(material instanceof PBRMaterial)) return;
  applyGammaFog(material);
  material.roughness = 1;
  material.metallic = 0;
}

interface Animals {
  mesh: Mesh;
  matrices: Float32Array;
  states: Float32Array;
  dirty: boolean;
}

/** Vojsko, boj a mlha války ve scéně. */
export class ArmyRenderer {
  private war: SceneWar | null = null;
  private prev: SceneBattle | null = null;
  /** Kdy přišel poslední snímek boje (ms – výkonový čas, plynulost mezi takty). */
  private receivedAt = 0;
  /** Doba plynulého posunu k poslednímu snímku boje (ms) – takty mezi snímky × `TICK_MS`. */
  private battleSpanMs = TICK_MS;
  /** Pochod nakreslený, když přišel nový snímek – odtud jdou skupiny k němu (`marchAt`). */
  private marchFrom: SceneMarch | null = null;
  private marchReceivedAt = 0;
  private marchSpanMs = 0;
  /** Průvody a poslové nakreslení, když přišel nový snímek – odtud jdou k němu (`alarmAt`). */
  private alarmFrom: SceneAlarm | null = null;
  private alarmReceivedAt = 0;
  private alarmSpanMs = 0;
  private shots: Shot[] = [];
  private clashes: Clash[] = [];
  private readonly figures = new Map<FigureKind, BakedKind>();
  private readonly animals = new Map<AnimalSpecies, Animals>();
  private shadow: { mesh: Mesh; matrices: Float32Array } | null = null;
  private arrows: { mesh: Mesh; matrices: Float32Array } | null = null;
  /** Zápalné šípy na dům (plán 2026-12-09-house-plunder – Úloha 11): dřík a plamen na hrotu. */
  private fireArrows: { mesh: Mesh; matrices: Float32Array } | null = null;
  private flames: { mesh: Mesh; matrices: Float32Array } | null = null;
  /** Zápalné šípy v letu v posledním snímku (`JourneyGlide.at` – bez stavu, počítá je čas). */
  private fireShots: Shot[] = [];
  private stones: { mesh: Mesh; matrices: Float32Array } | null = null;
  private javelins: { mesh: Mesh; matrices: Float32Array } | null = null;
  private pits: { mesh: Mesh; matrices: Float32Array } | null = null;
  private readonly siege = new Map<SiegePart, Mesh>();
  private readonly fire: ClearingFireRenderer;
  private dust: { mesh: Mesh; matrices: Float32Array } | null = null;
  /** Ikony rozkazů skupin a pouta zajatců (`captive` – Úloha 6 plánu 2026-12-08-captives-forest-herds). */
  private readonly icons = new Map<
    GroupOrder | 'captive',
    { mesh: Mesh; matrices: Float32Array }
  >();
  private fog: FogGrid | null = null;
  private seen: Uint8Array | null = null;
  /**
   * Stopa rodu na cizí mapě (journey.md – Scéna cizí mapy; při tažení Úloha 12b) a body z ní už
   * odkryté v `fog`; null – bez stopy. S mlhou války platí obojí: stopa odkryje (šeré), dohled
   * dává vojsko.
   */
  private trailFog: { trail: readonly (readonly [number, number])[]; done: Set<string> } | null =
    null;
  /** Výjezdy na mapě z posledního `setJourneys` – dohled vlastních jezdců v mlze výjezdu. */
  private journeyList: readonly SceneJourney[] = [];
  /** Kdo jde mapou – karavany kupců, cesty mezi vsemi (travellers.ts) – a zda bylo co kreslit. */
  private travellers: readonly SceneTraveller[] = [];
  private travellersShown = false;
  /** Vybraná karavana (klíč – panel karavany) a kroužky pod jejími lidmi a zvířaty. */
  private selectedTraveller: string | null = null;
  private travellerRings: SelectionRing[] = [];
  /** Pásy cest, které závoj nekryje (pokračování stezky na mapě rodu a vazala; `setLitBands`). */
  private litBands: { bands: readonly LitBand[]; key: string } | null = null;
  private lit: Uint8Array | null = null;
  private veil: { mesh: Mesh; texture: RawTexture; pixels: Uint8Array } | null = null;
  private loading: Promise<void> | null = null;
  private disposed = false;
  /** Výjezdy vojvody na mapě (vlastní i návštěvníci) – jezdci stejnými instancemi jako vojsko. */
  private readonly journeys = new JourneyGlide();
  /** Sedlání, sesednutí, připojení a návrat výprav (expedition-choreo.ts) – upravuje stavy `journeys`. */
  private readonly leave = new ExpeditionLeave();
  /** Místa vsi a postavy vsi pro scénáře výprav (null – bez dvorce nic nezačne). */
  private yard: ExpeditionYard | null = null;
  private people: ChoreoPeople | null = null;
  /** Koně bez jezdce mezi ohradou a kůlem, jak jsou naposled nakreslení (e2e). */
  private led: ArmyAnimal[] = [];
  /** Muži výjezdů, jak jsou naposled nakreslení (výběr klikem, e2e). */
  private riders: RiderPose[] = [];
  /** Kusy dobytka výprav, jak jsou naposled nakreslené (výběr klikem, e2e – Úloha 15). */
  private herd: HerdPiece[] = [];
  /** Vybrané kusy dobytka vlastní výpravy (`journeyId` bez hloučku) – kroužek pod nimi. */
  private selectedHerd: { journeyId: string; ids: readonly number[] } | null = null;
  /** Vybraná osoba vsi – je-li mužem vlastního výjezdu, kroužek výběru jede s ním. */
  private selectedMen: readonly number[] = [];
  private selectedVillage: string | undefined = undefined;
  /** Vybraní zajatci vlastní výpravy (ves a číslo) – kroužek pod nimi jako u mužů. */
  private selectedCaptives: readonly { villageId: string; personId: number }[] = [];
  /** Kroužky výběru mužů výpravy (první – `journeyRing`). */
  private rings: SelectionRing[] = [];
  /** Kde kroužek výběru jezdce právě leží (e2e); null – schovaný. */
  private ringAt: { x: number; z: number } | null = null;
  /** Bojovníci boje, kteří stojí ve scéně (výběr a Útok – Úloha B6), a kdo je kdo. */
  private fighterSpots: FighterSpot[] = [];
  private seats: SceneFightSeats = {};
  /** Závory stojících hlídek (patrol-barrier.ts): klíč nakreslených a meshe kůlů a břeven. */
  private barrierKey = '';
  private barriers: { post: Mesh; beam: Mesh } | null = null;

  constructor(
    private readonly scene: Scene,
    private readonly env: ArmyEnvironment,
  ) {
    this.fire = new ClearingFireRenderer(scene, {
      groundHeight: (x, z) => env.groundHeight(x, z),
      kind: BATTLE_FIRE,
    });
  }

  /** Nový stav války (snímek boje po taktu). Vrátí true, když je co překreslit. */
  set(war: SceneWar | null, nowMs: number, frozen: boolean, camera: Camera | null): boolean {
    const had = this.war !== null;
    const cur = war?.battle ?? null;
    const last = this.war?.battle ?? null;
    if (cur && (!last || cur.ticks !== last.ticks)) {
      this.prev = last && cur.ticks > last.ticks ? last : null;
      const now = performance.now();
      // dotaz scény vynechá takty – muži jdou k novému snímku tak dlouho, kolik taktů uběhlo
      this.battleSpanMs = this.prev
        ? glideMs(cur.ticks - this.prev.ticks, now - this.receivedAt)
        : TICK_MS;
      this.receivedAt = now;
      if (!frozen) {
        const nowS = villagerSeconds(nowMs);
        const fresh = strikesOf(this.prev, cur, nowS, this.battleSpanMs / 1000);
        this.shots.push(...fresh.shots);
        this.clashes.push(...fresh.clashes);
      }
    }
    if (!cur) this.prev = null;
    const march = war?.march ?? null;
    const lastMarch = this.war?.march ?? null;
    if (march?.tick !== undefined && lastMarch?.tick !== march.tick) {
      const now = performance.now();
      const gap = lastMarch?.tick !== undefined ? march.tick - lastMarch.tick : 0;
      // odtud, kde je pochod nakreslený teď, k novému snímku za dobu taktů mezi nimi
      this.marchFrom = lastMarch && gap > 0 && !frozen ? this.marchShown(lastMarch, now) : null;
      this.marchSpanMs = gap > 0 ? glideMs(gap, now - this.marchReceivedAt) : 0;
      this.marchReceivedAt = now;
    }
    if (!march) this.marchFrom = null;
    const alarm = war?.alarm ?? null;
    const lastAlarm = this.war?.alarm ?? null;
    if (alarm && lastAlarm?.tick !== alarm.tick) {
      const now = performance.now();
      const gap = lastAlarm ? alarm.tick - lastAlarm.tick : 0;
      // jako pochod: od nakresleného k novému snímku za dobu taktů mezi nimi
      this.alarmFrom = lastAlarm && gap > 0 && !frozen ? this.alarmShown(lastAlarm, now) : null;
      this.alarmSpanMs = gap > 0 ? glideMs(gap, now - this.alarmReceivedAt) : 0;
      this.alarmReceivedAt = now;
    }
    if (!alarm) this.alarmFrom = null;
    this.war = war;
    if (!war) {
      this.shots = [];
      this.clashes = [];
      this.dropFog();
      this.fire.set([], 'none');
      this.fire.animate(nowMs, camera);
      if (!this.journeys.active() && !this.leave.active() && this.travellers.length === 0) {
        this.hideAll();
        return had;
      }
      this.updateFog();
      this.write(nowMs, frozen, camera);
      return had;
    }
    void this.load();
    this.updateFog();
    this.write(nowMs, frozen, camera);
    // oheň u hradby i při omezeném pohybu – jeden snímek plamenů
    this.fire.animate(nowMs, camera);
    return true;
  }

  /**
   * Výjezdy vojvody na mapě (journey-riders.ts): muži jdou mezi stavy plynule, jezdci na koních
   * jako muži rodu ve vojsku; u stojících hlídek závory. Vrátí true, když je co překreslit.
   */
  setJourneys(
    list: readonly SceneJourney[],
    nowMs: number,
    frozen: boolean,
    camera: Camera | null,
  ): boolean {
    const barriers = this.setBarriers(list);
    return this.writeJourneys(list, nowMs, frozen, camera) || barriers;
  }

  /**
   * Závory stojících hloučků hlídek (patrol-barrier.ts – `patrolBarriers`): nehybné instance kůlů
   * a břeven, přestaví se jen při změně (`barriersKey`). True – změna.
   */
  private setBarriers(list: readonly SceneJourney[]): boolean {
    const barriers = list.flatMap((j) => (j.patrol ? patrolBarriers(j, j.patrol) : []));
    const key = barriersKey(barriers);
    if (key === this.barrierKey) return false;
    this.barrierKey = key;
    // bez závor jen schovat – prázdný buffer instancí se nezapisuje
    if (barriers.length === 0) {
      this.barriers?.post.setEnabled(false);
      this.barriers?.beam.setEnabled(false);
      return this.barriers !== null;
    }
    const meshes = (this.barriers ??= this.createBarriers());
    const parts = barrierInstances(barriers, (x, z) => this.env.groundHeight(x, z));
    setStaticInstances(meshes.post, instanceMatrices(parts.posts));
    setStaticInstances(meshes.beam, instanceMatrices(parts.beams));
    meshes.post.setEnabled(true);
    meshes.beam.setEnabled(true);
    return true;
  }

  /** Kůl (pata v počátku, výška 1 m – `scaleY`) a břevno (podél místní X) – dřevo jako molo. */
  private createBarriers(): { post: Mesh; beam: Mesh } {
    const wood = (name: string, rgb: readonly number[]): StandardMaterial => {
      const m = new StandardMaterial(name, this.scene);
      m.diffuseColor = new Color3(rgb[0], rgb[1], rgb[2]);
      m.specularColor = Color3.Black();
      applySeasonRelief(m);
      return m;
    };
    const post = CreateCylinder(
      'patrol-barrier-post',
      { height: 1, diameter: PATROL_BARRIER.postDiameterM, tessellation: 7 },
      this.scene,
    );
    post.bakeTransformIntoVertices(Matrix.Translation(0, 0.5, 0));
    post.material = wood('patrol-barrier-post', PIER_WOOD.post);
    const beam = CreateCylinder(
      'patrol-barrier-beam',
      {
        height: PATROL_BARRIER.beamLengthM,
        diameter: PATROL_BARRIER.beamDiameterM,
        tessellation: 7,
      },
      this.scene,
    );
    beam.bakeTransformIntoVertices(Matrix.RotationZ(Math.PI / 2));
    beam.material = wood('patrol-barrier-beam', PIER_WOOD.beam);
    for (const mesh of [post, beam]) {
      mesh.isPickable = false;
      mesh.receiveShadows = true;
      // závory po mapě – obal instancí se nepřepočítává (jako ostatní meshe vojska)
      mesh.alwaysSelectAsActiveMesh = true;
    }
    return { post, beam };
  }

  private writeJourneys(
    list: readonly SceneJourney[],
    nowMs: number,
    frozen: boolean,
    camera: Camera | null,
  ): boolean {
    const had = this.journeys.active() || this.leave.active();
    const perf = performance.now();
    this.journeyList = list;
    // odjezd a příjezd se rozhodnou ze stavů ze serveru, než je převezme plynulý posun
    const left = this.leave.observe(list, perf, frozen);
    if (!this.journeys.set(list, perf, frozen) && !left) return false;
    // mlha cizí mapy výjezdu: dohled jde s jezdci (nový stav ze serveru)
    if (this.trailFog && !this.war?.fog) this.updateFog();
    if (
      !this.journeys.active() &&
      !this.leave.active() &&
      !this.war &&
      this.travellers.length === 0
    ) {
      this.riders = [];
      this.hideAll();
      return had || this.trailFog !== null;
    }
    void this.load();
    this.write(nowMs, frozen, camera);
    return true;
  }

  /**
   * Kdo jde mapou vsi (travellers.ts): kupci karavan a lidé cest mezi vsemi s dobytkem jdou po ose
   * podle času vjezdu a výjezdu, v `animate()` plynule. Vrátí true, když je co překreslit.
   */
  setTravellers(
    list: readonly SceneTraveller[],
    nowMs: number,
    frozen: boolean,
    camera: Camera | null,
  ): boolean {
    const had = this.travellersShown;
    this.travellers = list;
    if (list.length === 0 && !this.war && !this.journeys.active() && !this.leave.active()) {
      this.travellersShown = false;
      this.hideAll();
      return had;
    }
    void this.load();
    return this.write(nowMs, frozen, camera) || had;
  }

  /**
   * Mlha cizí mapy výjezdu (journey.md – Scéna cizí mapy): odkryté ze stopy rodu
   * (`SeenCell.trail`) je šeré, okolí vlastních jezdců jasné; null – bez mlhy výjezdu. Při tažení
   * (mlha války) stopa jen přidá odkryté, dohled zůstává vojsku. Vrátí true, když je co překreslit.
   */
  setJourneyFog(trail: readonly (readonly [number, number])[] | null): boolean {
    if (trail === null && this.trailFog === null) return false;
    this.trailFog = trail === null ? null : { trail, done: this.trailFog?.done ?? new Set() };
    this.updateFog();
    return true;
  }

  /** Mlha v bodě (e2e): neobjevené, objevené (šeré), v dohledu; bez závoje nebo mimo mapu null. */
  fogAt(x: number, z: number): 'hidden' | 'explored' | 'seen' | 'lit' | null {
    const fog = this.fog;
    const c = fog && this.veil?.mesh.isEnabled() ? fogCell(fog, x, z) : -1;
    if (!fog || c < 0) return null;
    if (this.seen?.[c] === 1) return 'seen';
    return this.lit?.[c] === 1 ? 'lit' : fog.explored[c] === 1 ? 'explored' : 'hidden';
  }

  /** Muži výjezdů, jak jsou nakreslení (e2e, měření). */
  journeyRiders(): readonly RiderPose[] {
    return this.riders;
  }

  /** Koně bez jezdce mezi ohradou a kůlem (e2e). */
  journeyLed(): readonly ArmyAnimal[] {
    return this.led;
  }

  /**
   * Místa vsi pro scénáře výprav (villager-plan-lord.ts – `expeditionYard`); null – bez scénářů
   * (lidé se ukážou, kde je ukáže server).
   */
  setExpeditionYard(yard: ExpeditionYard | null): void {
    this.yard = yard;
    this.leave.setContext(yard ? (nowMs) => this.choreoContext(yard, nowMs) : null);
  }

  /** Postavy vsi, ze kterých scénáře začínají (kde jsou nakreslené, kdo je dospělý doma). */
  setChoreoPeople(people: ChoreoPeople | null): void {
    this.people = people;
  }

  private choreoContext(yard: ExpeditionYard, nowMs: number): ChoreoContext {
    return {
      yard,
      nowMs,
      figureAt: (id) => this.people?.figureAt(id) ?? null,
      riderAt: (id) => this.leave.drawnPose(id),
      adultNear: (at, skip) => this.people?.adultNear(at, skip) ?? null,
    };
  }

  /**
   * Vybraní lidé vsi (prázdné – nikdo): kdo je mužem vlastní výpravy, má pod sebou žlutý kroužek,
   * který jede s ním (jako jednotka v 0 A.D. – expeditions.md, Výběr a skupina). True – změna.
   */
  selectJourneyMen(personIds: readonly number[], villageId?: string): boolean {
    if (
      this.selectedVillage === villageId &&
      this.selectedMen.length === personIds.length &&
      this.selectedMen.every((id, k) => id === personIds[k])
    ) {
      return false;
    }
    this.selectedMen = personIds;
    this.selectedVillage = villageId;
    const was = this.ringAt;
    const fighting = this.fighterSpots.length > 0;
    this.writeRing();
    return was !== null || this.ringAt !== null || fighting;
  }

  /**
   * Vybraní zajatci vlastní výpravy (Úloha 6 plánu 2026-12-08-captives-forest-herds): kroužek jede
   * s nimi jako u mužů. True – změna (překreslit).
   */
  selectJourneyCaptives(refs: readonly { villageId: string; personId: number }[]): boolean {
    const same =
      this.selectedCaptives.length === refs.length &&
      this.selectedCaptives.every(
        (r, k) => r.villageId === refs[k]!.villageId && r.personId === refs[k]!.personId,
      );
    if (same) return false;
    this.selectedCaptives = refs;
    this.writeRing();
    return true;
  }

  /**
   * Vybrané kusy dobytka vlastní výpravy `journeyId` (Úloha 15 plánu 2026-12-08-captives-forest-herds):
   * kroužek jede s nimi jako u lidí. True – změna (překreslit).
   */
  selectJourneyHerd(pick: { journeyId: string; ids: readonly number[] } | null): boolean {
    const was = this.selectedHerd;
    const same =
      (was === null && pick === null) ||
      (was !== null &&
        pick !== null &&
        was.journeyId === pick.journeyId &&
        was.ids.length === pick.ids.length &&
        was.ids.every((id, k) => id === pick.ids[k]));
    if (same) return false;
    this.selectedHerd = pick;
    this.writeRing();
    return true;
  }

  /** Vlastní kus dobytka výpravy pod kurzorem (CSS px – `pickHerdPiece`); žádný – null. */
  herdHit(
    x: number,
    y: number,
    project: Project,
  ): { piece: HerdPiece & { id: number }; distance: number } | null {
    return pickHerdPiece(this.herd, x, y, project, (wx, wz) => this.env.groundHeight(wx, wz));
  }

  /** Id vlastních kusů druhu `species` výpravy `journeyId` v záběru plátna `width` × `height` (dvojklik). */
  herdInView(
    species: HerdPiece['species'],
    journeyId: string,
    project: Project,
    width: number,
    height: number,
  ): number[] {
    return herdPiecesInView(
      this.herd,
      species,
      journeyId,
      project,
      (wx, wz) => this.env.groundHeight(wx, wz),
      width,
      height,
    );
  }

  /** Kusy dobytka výprav, jak jsou nakreslené (e2e – Úloha 15). */
  journeyHerd(): readonly HerdPiece[] {
    return this.herd;
  }

  /**
   * Kdo je který bojovník boje skupin (plán 2026-12-06-groups – Úloha B6): vlastní lidé v boji jdou
   * vybrat a mají kroužek výběru, cizí jdou napadnout; prázdné – boj tažení či žádný. True – změna.
   */
  setFightSeats(seats: SceneFightSeats): boolean {
    if (seats === this.seats) return false;
    this.seats = seats;
    this.writeRing();
    return true;
  }

  /** Bojovník boje skupin pod kurzorem (CSS px) – vlastní i cizí; žádný – null. */
  fighterHit(
    x: number,
    y: number,
    project: Project,
    ownOnly = false,
  ): { seat: SceneFighterSeat; side: BattleSide; distance: number } | null {
    const hit = pickFighter(this.fighterSpots, x, y, project, this.env.groundHeight, (id) => {
      const seat = this.seats[id];
      return seat !== undefined && (!ownOnly || seat.own);
    });
    return hit
      ? { seat: this.seats[hit.spot.id]!, side: hit.spot.side, distance: hit.distance }
      : null;
  }

  /** Strany boje, na kterých stojí lidé hráče (cizí bojovník na jiné straně je nepřítel). */
  ownFightSides(): Set<BattleSide> {
    return new Set(this.fighterSpots.filter((f) => this.seats[f.id]?.own).map((f) => f.side));
  }

  /** Vlastní bojovníci v obdélníku tažení (CSS px) – seat každého. */
  fightersIn(rect: ScreenRect, project: Project): SceneFighterSeat[] {
    return fightersInRect(this.fighterSpots, rect, project, this.env.groundHeight, (id) =>
      Boolean(this.seats[id]?.own),
    ).map((f) => this.seats[f.id]!);
  }

  /**
   * Vlastní lidé výjezdů a zajatci vlastních výprav v obdélníku tažení (CSS px) – výběr rámečkem
   * jako v 0 A.D.; návštěvníci a cizí ne.
   */
  ridersIn(rect: ScreenRect, project: Project): RiderPose[] {
    return standingInRect(
      this.riders.filter((p) => p.own && p.personId !== null),
      rect,
      project,
      this.env.groundHeight,
    );
  }

  /** Jsou ve scéně vlastní lidé výjezdů nebo zajatci (rámeček výběru)? */
  hasOwnRiders(): boolean {
    return this.riders.some((p) => p.own && p.personId !== null);
  }

  /** Bojovníci boje skupin ve scéně (e2e): místo, vlastní, vybraný. */
  journeyFighters(): { id: string; x: number; z: number; own: boolean; selected: boolean }[] {
    const chosen = new Set(this.selectedFighters().map((f) => f.id));
    return this.fighterSpots
      .filter((f) => this.seats[f.id] !== undefined)
      .map((f) => ({
        id: f.id,
        x: f.x,
        z: f.z,
        own: this.seats[f.id]!.own,
        selected: chosen.has(f.id),
      }));
  }

  /** Vybraní vlastní bojovníci (osoba a ves výběru – `selectJourneyMen`). */
  private selectedFighters(): FighterSpot[] {
    if (this.selectedMen.length === 0) return [];
    const ids = new Set(this.selectedMen);
    return this.fighterSpots.filter((f) => {
      const seat = this.seats[f.id];
      return (
        seat?.own === true && ids.has(seat.personId) && seat.villageId === this.selectedVillage
      );
    });
  }

  /** Kde leží kroužek výběru jezdce (e2e); schovaný – null. */
  journeyRing(): { x: number; z: number } | null {
    return this.ringAt;
  }

  /**
   * Kde je teď muž vlastního výjezdu (osoba `personId` vsi `villageId`, chybí – ves scény) – pohled
   * na výběr z panelu (web-ui.md); není-li ve scéně, null.
   */
  journeyManAt(personId: number, villageId?: string): { x: number; z: number } | null {
    const pose = selectedRider(this.riders, personId, villageId);
    return pose ? { x: pose.x, z: pose.z } : null;
  }

  /** Fáze vlastního výjezdu ve scéně (odjíždí, jede, přijíždí); žádný – null. */
  journeyPhase(): ExpeditionScenePhase | null {
    return this.leave.ownPhase();
  }

  /** Vesničan, který právě vede koně ve scénáři výprav; žádný – null (e2e). */
  journeyGroom(): { x: number; z: number } | null {
    return this.leave.groom();
  }

  /** Koně a lidé vsi ve scénářích výprav – ohrada, den rodiny a postavy vsi je nekreslí. */
  journeyAway(): { horses: number[]; men: number[]; hidden: number[] } {
    const out = this.leave.menOut();
    return {
      horses: this.leave.horsesOut(performance.now()),
      men: out.arriving,
      hidden: out.hidden,
    };
  }

  /** Muž výjezdu pod kurzorem (CSS px) a vzdálenost průmětu – výběr klikem. */
  riderHit(x: number, y: number, project: Project): { pose: RiderPose; distance: number } | null {
    return pickRider(this.riders, x, y, project, (wx, wz) => this.env.groundHeight(wx, wz));
  }

  /** Posun v čase – true, když se něco hnulo (boj běží, letí šíp, lidé utíkají). */
  animate(nowMs: number, camera: Camera | null): boolean {
    if (
      !this.war &&
      !this.journeys.active() &&
      !this.leave.active() &&
      this.travellers.length === 0
    ) {
      return false;
    }
    const fire = this.fire.animate(nowMs, camera);
    return this.write(nowMs, false, camera) || fire;
  }

  /** Meshe vojska, které se kreslí (jméno a počet instancí) – e2e a měření. */
  stats(): { name: string; count: number }[] {
    return this.scene.meshes
      .filter((m) => (m.name.startsWith('army-') || m.name === 'fog-veil') && m.isEnabled())
      .map((m) => ({ name: m.name, count: m instanceof Mesh ? m.thinInstanceCount : 0 }));
  }

  dispose(): void {
    this.disposed = true;
    for (const ring of this.rings) ring.dispose();
    this.rings = [];
    for (const ring of this.travellerRings) ring.dispose();
    this.travellerRings = [];
    for (const k of this.figures.values()) {
      k.mesh.material?.dispose(true, true);
      k.manager.texture?.dispose();
      k.mesh.dispose();
    }
    for (const a of this.animals.values()) {
      a.mesh.material?.dispose(true, true);
      a.mesh.dispose();
    }
    for (const m of [
      this.shadow,
      this.arrows,
      this.stones,
      this.javelins,
      this.fireArrows,
      this.flames,
      this.pits,
      this.dust,
      ...this.icons.values(),
    ]) {
      m?.mesh.material?.dispose(true, true);
      m?.mesh.dispose();
    }
    for (const mesh of this.siege.values()) {
      mesh.material?.dispose(true, true);
      mesh.dispose();
    }
    for (const mesh of [this.barriers?.post, this.barriers?.beam]) {
      mesh?.material?.dispose();
      mesh?.dispose();
    }
    this.fire.dispose();
    this.veil?.texture.dispose();
    this.veil?.mesh.material?.dispose();
    this.veil?.mesh.dispose();
  }

  /**
   * Pásy cest, které závoj mlhy nekryje (Martin 16. 11. 2026: na mapě rodu nebo vazala je
   * pokračování stezky vidět celé jako vlastní cesta, na mapě nepřítele a neutrála zůstává
   * pod mlhou); null – žádné. Klíč pásů: beze změny se závoj nepřepisuje. Vrátí true, když je co
   * překreslit.
   */
  setLitBands(bands: readonly LitBand[] | null, key: string): boolean {
    // prázdné pásy jsou totéž co žádné – závoj se kvůli nim nepřepisuje
    const next = bands && bands.length > 0 ? { bands, key } : null;
    if ((this.litBands?.key ?? null) === (next?.key ?? null)) return false;
    this.litBands = next;
    this.lit = null;
    if (this.fog) this.updateFog();
    return this.fog !== null;
  }

  /**
   * Mlha jedné mapy na jednom místě: stopa rodu odkryje (šeré – výjezd, známá mapa i tažení), dohled
   * dá strana s mlhou války (muži v boji a hloučky pochodu), bez ní vlastní jezdci výjezdu. Závoj se
   * přepíše jen při změně.
   */
  private updateFog(): void {
    const war = this.war;
    const trail = this.trailFog;
    if (!war?.fog && !trail) {
      this.dropFog();
      this.seen = null;
      this.veil?.mesh.setEnabled(false);
      return;
    }
    this.fog ??= createFog(this.env.extentM);
    const forestAt = (x: number, z: number): boolean => this.env.forestAt(x, z);
    if (trail) exploreTrail(this.fog, trail.trail, trail.done, forestAt);
    let eyes: Pos[] = [];
    if (war?.fog) {
      const side = war.fog.side;
      eyes = [
        ...(war.battle?.fighters ?? [])
          .filter((f) => f.side === side && f.state !== 'down' && f.state !== 'fled')
          .map((f) => f.pos),
        ...(side === 'attack' ? (war.march?.groups ?? []).map((g) => g.pos) : []),
      ];
    } else if (trail) {
      eyes = this.journeyList.filter((j) => j.own).map((j) => j.pos);
    }
    const viewers = eyes.map((p) => ({ x: p.x, z: p.z, forest: forestAt(p.x, p.z) }));
    this.seen = revealFog(this.fog, viewers, forestAt);
    const veil = this.ensureVeil(this.fog);
    this.lit = this.litBands ? litCells(this.fog, this.litBands.bands) : null;
    fogPixels(this.fog, this.seen, veil.pixels, this.lit);
    veil.texture.update(veil.pixels);
    veil.mesh.setEnabled(true);
  }

  /** Zahodí mřížku mlhy – stopa výjezdu se do nové odkryje znovu. */
  private dropFog(): void {
    this.fog = null;
    this.trailFog?.done.clear();
  }

  /** Pochod `march` (poslední snímek) nakreslený v okamžiku `perfMs` (výkonový čas). */
  private marchShown(march: SceneMarch, perfMs: number): SceneMarch {
    const span = this.marchSpanMs;
    if (span <= 0) return march;
    return marchAt(this.marchFrom, march, (perfMs - this.marchReceivedAt) / span, span / 1000);
  }

  /** Průvody a poslové `alarm` (poslední snímek) nakreslení v okamžiku `perfMs`. */
  private alarmShown(alarm: SceneAlarm, perfMs: number): SceneAlarm {
    const span = this.alarmSpanMs;
    if (span <= 0) return alarm;
    return alarmAt(this.alarmFrom, alarm, (perfMs - this.alarmReceivedAt) / span, span / 1000);
  }

  /** Zapíše postavy, zvířata, šípy, prach a ikony v okamžiku `nowMs`. True – něco se hýbe. */
  private write(nowMs: number, frozen: boolean, camera: Camera | null): boolean {
    if (
      !this.war &&
      !this.journeys.active() &&
      !this.leave.active() &&
      this.travellers.length === 0
    ) {
      return false;
    }
    const war = this.war ?? NO_WAR;
    const t = villagerSeconds(nowMs);
    const figures: ArmyFigure[] = [];
    const animals: ArmyAnimal[] = [];
    let ladders: LadderPose[] = [];
    let moving = false;
    const battle = war.battle;
    if (battle) {
      const f = frozen ? 1 : (performance.now() - this.receivedAt) / this.battleSpanMs;
      const fog = this.fog;
      const seen = this.seen;
      const side = war.fog?.side;
      const out = battleFigures(this.prev, battle, f, {
        showFallen: fallenShown(nowMs, war.dayEndMs),
        ...(fog && seen && side
          ? {
              visible: (s: BattleSide, x: number, z: number) =>
                s === side || fogSees(fog, seen, x, z),
            }
          : {}),
      });
      figures.push(...out.figures);
      animals.push(...out.animals);
      ladders = out.ladders;
      moving ||= battle.outcome === 'ongoing' && f < 1.5;
      // kdo v boji stojí – výběr klikem a tažením, Útok pravým tlačítkem (Úloha B6)
      const standing = new Map(
        battle.fighters
          .filter((m) => m.state !== 'down' && m.state !== 'fled')
          .map((m) => [m.id, m.side]),
      );
      this.fighterSpots = out.figures.flatMap((g) => {
        const side = standing.get(g.key);
        return side === undefined
          ? []
          : [{ id: g.key, x: g.x, z: g.z, hx: g.hx, hz: g.hz, mounted: g.lift > 0, side }];
      });
    } else {
      this.fighterSpots = [];
    }
    // pochod plynule mezi snímky; při omezeném pohybu stojí na posledním
    const march = war.march && !frozen ? this.marchShown(war.march, performance.now()) : war.march;
    if (march) {
      const out = marchFigures(march);
      figures.push(...out.figures);
      animals.push(...out.animals);
      moving ||= march.groups.some((g) => !g.arrived);
    }
    if (war.flight) {
      const out = fleeFigures(war.flight, (nowMs - war.flight.startMs) / 1000);
      figures.push(...out.figures);
      animals.push(...out.animals);
      moving ||= out.moving;
    }
    if (war.herd) {
      const h = war.herd;
      drivenHerd(h.lead, h.heading, h.count).forEach((p, i) => {
        animals.push({
          key: `c${i}`,
          species: 'cow',
          x: p.x,
          z: p.z,
          hx: h.heading.x,
          hz: h.heading.z,
          speed: 1.4,
        });
      });
    }
    // průvod uprchlíků a posel plynule mezi snímky; při omezeném pohybu stojí na posledním
    const alarm = war.alarm && !frozen ? this.alarmShown(war.alarm, performance.now()) : war.alarm;
    if (alarm) {
      const out = alarmFigures(alarm);
      figures.push(...out.figures);
      animals.push(...out.animals);
      moving ||= alarmMoving(alarm);
    }
    // výjezdy vojvody – každý muž plynule mezi stavy (journey-riders.ts)
    // – z dvorce a do dvorce odjezdem a příjezdem (expedition-choreo.ts)
    const perf = performance.now();
    const glide = this.journeys.at(perf, frozen);
    this.fireShots = glide.shots;
    // žebříky boje a žebříky na kostel (nesený, rozdělaný, opřený – church-attack.ts)
    this.writeSiege(battle, glide.ladders.length > 0 ? [...ladders, ...glide.ladders] : ladders);
    const journey = this.leave.at(glide.poses, perf, frozen);
    this.riders = journey.poses;
    this.led = journey.led;
    if (journey.poses.length > 0 || journey.led.length > 0) {
      const out = journeyFigures(journey.poses, journey.led);
      figures.push(...out.figures);
      animals.push(...out.animals);
      // stádo a odvedení nájezdu staršího bodu za hloučkem (Úloha B4c)
      const herd = journeyHerdFigures(journey.poses, this.journeyList);
      figures.push(...herd.figures);
      animals.push(...herd.animals);
      moving ||= glide.moving || journey.moving;
    }
    // kusy dobytka v šiku za hloučkem, stádo bez pasáka i bez lidí (Úloha 15)
    this.herd = herdPieces(journey.poses, this.journeyList);
    for (const p of this.herd) {
      animals.push({
        key: p.key,
        species: p.species,
        x: p.x,
        z: p.z,
        hx: p.hx,
        hz: p.hz,
        speed: p.speed,
      });
    }
    this.writeRing();
    // karavany kupců a cesty mezi vsemi po ose (travellers.ts); po posledním ještě jeden snímek
    if (this.travellers.length > 0 || this.travellersShown) {
      const out = travellerFigures(this.travellers, nowMs);
      figures.push(...out.figures);
      animals.push(...out.animals);
      const shown = out.figures.length + out.animals.length > 0;
      moving ||= (out.moving && !frozen) || shown !== this.travellersShown;
      this.travellersShown = shown;
      this.writeTravellerRings(out.figures, out.animals);
    }
    const icons = orderIcons(battle, march);
    this.writeCaptiveIcons(camera);
    this.writeFigures(figures, t, frozen);
    this.writeAnimals(animals, t, frozen);
    this.writeShadows(figures, animals);
    const fxMoving = frozen ? false : this.writeFx(t);
    this.writeIcons(icons, camera);
    // postavy hrají klipy (VAT) – dokud nějaké stojí ve scéně, kreslí se v taktu animací; stojící
    // kusy dobytka (stádo bez pasáka) klip nemají – kvůli nim se nepřekresluje
    const still = this.herd.filter((p) => p.speed === 0).length;
    return moving || fxMoving || figures.length + animals.length - still > 0;
  }

  private writeFigures(list: readonly ArmyFigure[], t: number, frozen: boolean): void {
    for (const [kind, k] of this.figures) {
      const mine = list.filter((x) => x.kind === kind);
      ensureFigures(k, mine.length);
      mine.forEach((fig, i) => writeFigure(k, i, fig, this.env.groundHeight(fig.x, fig.z), frozen));
      k.mesh.thinInstanceCount = mine.length;
      k.mesh.setEnabled(mine.length > 0);
      if (mine.length === 0) continue;
      k.mesh.thinInstanceBufferUpdated('matrix');
      k.mesh.thinInstanceBufferUpdated('bakedVertexAnimationSettingsInstanced');
      k.mesh.thinInstanceBufferUpdated('villagerLook');
      k.manager.time = frozen ? 0 : (t % 3600) + 3600;
    }
  }

  private writeAnimals(list: readonly ArmyAnimal[], t: number, frozen: boolean): void {
    for (const [species, a] of this.animals) {
      const mine = list.filter((x) => x.species === species);
      if (a.matrices.length < Math.max(1, mine.length) * 16) {
        a.matrices = new Float32Array(Math.max(1, mine.length) * 2 * 16);
        a.states = new Float32Array(Math.max(1, mine.length) * 2 * 2);
        a.mesh.thinInstanceSetBuffer('matrix', a.matrices, 16, false);
        a.mesh.thinInstanceSetBuffer('livestockState', a.states, 2, false);
      }
      mine.forEach((x, i) => {
        const stride =
          frozen || x.speed < 0.15
            ? 0
            : Math.sin((2 * Math.PI * t * x.speed) / STRIDE_M[species] + i);
        writeAnimalPose(
          a,
          i,
          { x: x.x, z: x.z, forwardX: x.hx, forwardZ: x.hz, stride, head: 0 },
          species === 'horse' ? HORSE_SCALE : 1,
          (px, pz) => this.env.groundHeight(px, pz),
        );
      });
      a.mesh.thinInstanceCount = mine.length;
      a.mesh.setEnabled(mine.length > 0);
      if (mine.length === 0) continue;
      a.mesh.thinInstanceBufferUpdated('matrix');
      a.mesh.thinInstanceBufferUpdated('livestockState');
    }
  }

  private writeShadows(figures: readonly ArmyFigure[], animals: readonly ArmyAnimal[]): void {
    const s = this.shadow;
    if (!s) return;
    const n = figures.length + animals.length;
    if (s.matrices.length < Math.max(1, n) * 16) {
      s.matrices = new Float32Array(Math.max(1, n) * 2 * 16);
      s.mesh.thinInstanceSetBuffer('matrix', s.matrices, 16, false);
    }
    let i = 0;
    for (const f of figures) {
      if (f.lift > 0) continue; // jezdec – stín má kůň
      const len = f.lying ? 2.0 : SHADOW_M.figure;
      flat(
        s.matrices,
        i++,
        f.x,
        this.env.groundHeight(f.x, f.z) + 0.04,
        f.z,
        f.hx,
        f.hz,
        len * FIGURE_SCALE,
        SHADOW_M.figure * FIGURE_SCALE,
      );
    }
    for (const a of animals) {
      const len = SHADOW_M[a.species];
      flat(
        s.matrices,
        i++,
        a.x,
        this.env.groundHeight(a.x, a.z) + 0.04,
        a.z,
        a.hx,
        a.hz,
        len,
        len * 0.45,
      );
    }
    s.mesh.thinInstanceCount = i;
    s.mesh.setEnabled(i > 0);
    if (i > 0) s.mesh.thinInstanceBufferUpdated('matrix');
  }

  /** Šípy v letu a prach srážek; true – ještě něco letí. */
  private writeFx(t: number): boolean {
    this.shots = pruneFx(this.shots, t, (x) => x.flightS);
    this.clashes = pruneFx(this.clashes, t, () => DUST_S);
    for (const [kind, holder] of [
      ['arrow', this.arrows],
      ['stone', this.stones],
      ['javelin', this.javelins],
    ] as const) {
      if (holder) this.writeMissiles(holder, kind, t);
    }
    // zápalné šípy (čas výkonový – jako `JourneyGlide`): dřík a plamen na hrotu
    const fireS = performance.now() / 1000;
    if (this.fireArrows) this.writeMissiles(this.fireArrows, 'fire-arrow', fireS, this.fireShots);
    if (this.flames) {
      this.writeMissiles(this.flames, 'fire-arrow', fireS, this.fireShots, FLAME_AHEAD_M);
    }
    const dust = this.dust;
    if (dust) {
      if (dust.matrices.length < Math.max(1, this.clashes.length) * 16) {
        dust.matrices = new Float32Array(Math.max(1, this.clashes.length) * 2 * 16);
        dust.mesh.thinInstanceSetBuffer('matrix', dust.matrices, 16, false);
      }
      let n = 0;
      for (const c of this.clashes) {
        const r = dustAt(c, t);
        if (r === null) continue;
        flat(
          dust.matrices,
          n++,
          c.at.x,
          this.env.groundHeight(c.at.x, c.at.z) + 0.08,
          c.at.z,
          1,
          0,
          r * 2,
          r * 2,
        );
      }
      dust.mesh.thinInstanceCount = n;
      dust.mesh.setEnabled(n > 0);
      if (n > 0) dust.mesh.thinInstanceBufferUpdated('matrix');
    }
    return this.shots.length > 0 || this.clashes.length > 0 || this.fireShots.length > 0;
  }

  /**
   * Šípy, kameny či oštěpy v letu (`kind`, ze seznamu `list` – výchozí střely boje) do jejich meshe;
   * `ahead` – posun ve směru letu (plamen na hrotu zápalného šípu).
   */
  private writeMissiles(
    holder: { mesh: Mesh; matrices: Float32Array },
    kind: MissileKind,
    t: number,
    list: readonly Shot[] = this.shots,
    ahead = 0,
  ): void {
    const mine = list.filter((x) => (x.kind ?? 'arrow') === kind);
    if (holder.matrices.length < Math.max(1, mine.length) * 16) {
      holder.matrices = new Float32Array(Math.max(1, mine.length) * 2 * 16);
      holder.mesh.thinInstanceSetBuffer('matrix', holder.matrices, 16, false);
    }
    let n = 0;
    for (const shot of mine) {
      const p = arrowAt(shot, t);
      if (!p) continue;
      // terén pod střelou mezi střelcem a cílem (oblouk je nad spojnicí ramen)
      const ground =
        this.env.groundHeight(shot.from.x, shot.from.z) * (1 - p.u) +
        this.env.groundHeight(shot.to.x, shot.to.z) * p.u;
      along(
        holder.matrices,
        n++,
        p.x + p.dx * ahead,
        ground + p.y + p.dy * ahead,
        p.z + p.dz * ahead,
        p.dx,
        p.dy,
        p.dz,
      );
    }
    holder.mesh.thinInstanceCount = n;
    holder.mesh.setEnabled(n > 0);
    if (n > 0) holder.mesh.thinInstanceBufferUpdated('matrix');
  }

  /**
   * Obléhání u hradeb: žebříky (opřené, ležící, nesené – díl podle délky), otepi u paty, oheň
   * ve fázi `burn` (sprity – ClearingFireRenderer, klíč podle hořících míst) a jámy podkopu.
   */
  private writeSiege(battle: SceneBattle | null, ladders: readonly LadderPose[]): void {
    const ground = (x: number, z: number): number => this.env.groundHeight(x, z);
    const byModel = new Map<LadderModel, ModelInstance[]>();
    for (const l of ladders) {
      const list = byModel.get(l.model) ?? [];
      // příčky napříč směrem žebříku (díl stojí podél Y, příčky podél X)
      list.push({
        x: l.x,
        y: ground(l.x, l.z) + l.lift,
        z: l.z,
        rotationY: Math.atan2(-l.up.x, -l.up.z),
        scale: 1,
        ...(l.stretch !== undefined ? { scaleY: l.stretch } : {}),
        up: l.up,
      });
      byModel.set(l.model, list);
    }
    const fagots = battle ? breachFagots(battle) : [];
    const parts: Record<SiegePart, ModelInstance[]> = {
      'ladder-5': byModel.get('ladder-5') ?? [],
      'ladder-7': byModel.get('ladder-7') ?? [],
      fagot: fagots.map((f) => ({
        x: f.x,
        y: ground(f.x, f.z) + f.lift,
        z: f.z,
        rotationY: f.yaw,
        scale: 1,
      })),
    };
    for (const name of SIEGE_PARTS) {
      const mesh = this.siege.get(name);
      if (!mesh) continue;
      const list = parts[name];
      if (list.length > 0) mesh.thinInstanceSetBuffer('matrix', instanceMatrices(list), 16, false);
      mesh.thinInstanceCount = list.length;
      mesh.setEnabled(list.length > 0);
    }
    const fires = battle ? breachFires(battle).slice(0, MAX_BATTLE_FIRES) : [];
    this.fire.set(
      fires.map((f, i): HeapFire => ({
        x: f.x,
        z: f.z,
        yaw: f.yaw,
        scale: f.scale,
        square: f.key,
        seed: FIRE_SEED + i * 7,
        order: 0,
        burn: {},
      })),
      fires.map((f) => f.key).join('|'),
    );
    const pits = this.pits;
    if (pits) {
      const list = battle ? minePits(battle, FORTIFICATIONS.assault.undergroundShare) : [];
      if (pits.matrices.length < Math.max(1, list.length) * 16) {
        pits.matrices = new Float32Array(Math.max(1, list.length) * 2 * 16);
        pits.mesh.thinInstanceSetBuffer('matrix', pits.matrices, 16, false);
      }
      list.forEach((p, i) =>
        flat(pits.matrices, i, p.x, ground(p.x, p.z) + 0.06, p.z, 1, 0, p.radius * 2, p.radius * 2),
      );
      pits.mesh.thinInstanceCount = list.length;
      pits.mesh.setEnabled(list.length > 0);
      if (list.length > 0) pits.mesh.thinInstanceBufferUpdated('matrix');
    }
  }

  /**
   * Pouta nad hlavou zajatců výprav (groups.md, řádky 39–40; Úloha 6 plánu
   * 2026-12-08-captives-forest-herds) – ikona `war/captive.png` natočená ke kameře jako ikony rozkazů.
   */
  private writeCaptiveIcons(camera: Camera | null): void {
    const icon = this.icons.get('captive');
    if (!icon) return;
    const list = this.riders.filter((p) => p.captive);
    const view = camera?.getViewMatrix().m;
    const [rx, ry, rz] = view ? [view[0]!, view[4]!, view[8]!] : [1, 0, 0];
    const [ux, uy, uz] = view ? [view[1]!, view[5]!, view[9]!] : [0, 1, 0];
    if (icon.matrices.length < Math.max(1, list.length) * 16) {
      icon.matrices = new Float32Array(Math.max(1, list.length) * 2 * 16);
      icon.mesh.thinInstanceSetBuffer('matrix', icon.matrices, 16, false);
    }
    const m = CAPTIVE_ICON_M;
    list.forEach((p, i) => {
      const o = i * 16;
      const tall = FIGURE_HEIGHT_M * (p.look === 'child' ? CHILD_FIGURE_SCALE : 1);
      const y = this.env.groundHeight(p.x, p.z) + tall + CAPTIVE_ICON_LIFT_M;
      icon.matrices.set([rx * m, ry * m, rz * m, 0, ux * m, uy * m, uz * m, 0], o);
      icon.matrices.set(
        [ry * uz - rz * uy, rz * ux - rx * uz, rx * uy - ry * ux, 0, p.x, y, p.z, 1],
        o + 8,
      );
    });
    icon.mesh.thinInstanceCount = list.length;
    icon.mesh.setEnabled(list.length > 0);
    if (list.length > 0) icon.mesh.thinInstanceBufferUpdated('matrix');
  }

  /** Ikony rozkazů – čtverce natočené ke kameře (bez kamery k jihu). */
  private writeIcons(icons: readonly OrderIcon[], camera: Camera | null): void {
    const view = camera?.getViewMatrix().m;
    const rx = view ? view[0]! : 1;
    const ry = view ? view[4]! : 0;
    const rz = view ? view[8]! : 0;
    const ux = view ? view[1]! : 0;
    const uy = view ? view[5]! : 1;
    const uz = view ? view[9]! : 0;
    for (const order of ORDERS) {
      const icon = this.icons.get(order);
      if (!icon) continue;
      const mine = icons.filter((x) => x.order === order);
      if (icon.matrices.length < Math.max(1, mine.length) * 16) {
        icon.matrices = new Float32Array(Math.max(1, mine.length) * 2 * 16);
        icon.mesh.thinInstanceSetBuffer('matrix', icon.matrices, 16, false);
      }
      mine.forEach((x, i) => {
        const m = icon.matrices;
        const o = i * 16;
        const y = this.env.groundHeight(x.x, x.z) + ORDER_ICON_LIFT_M;
        m.set(
          [rx * ICON_M, ry * ICON_M, rz * ICON_M, 0, ux * ICON_M, uy * ICON_M, uz * ICON_M, 0],
          o,
        );
        // normála ke kameře (vpravo × nahoru)
        m.set([ry * uz - rz * uy, rz * ux - rx * uz, rx * uy - ry * ux, 0, x.x, y, x.z, 1], o + 8);
      });
      icon.mesh.thinInstanceCount = mine.length;
      icon.mesh.setEnabled(mine.length > 0);
      if (mine.length > 0) icon.mesh.thinInstanceBufferUpdated('matrix');
    }
  }

  /** Vybrané kusy dobytka vlastní výpravy, jak jsou nakreslené (kroužek jako pod člověkem). */
  private selectedPieces(): { x: number; z: number; hx: number; hz: number; mounted: boolean }[] {
    const pick = this.selectedHerd;
    if (!pick || pick.ids.length === 0) return [];
    const ids = new Set(pick.ids);
    return this.herd
      .filter(
        (p) =>
          p.own && p.id !== null && ids.has(p.id) && journeyOfKey(p.journeyId) === pick.journeyId,
      )
      .map((p) => ({ x: p.x, z: p.z, hx: p.hx, hz: p.hz, mounted: p.species === 'cow' }));
  }

  /** Kroužky výběru pod vybranými muži výpravy, jak jsou nakreslení; nikdo – schované. */
  private writeRing(): void {
    const poses = [
      ...this.selectedMen.map((id) => selectedRider(this.riders, id, this.selectedVillage)),
      ...this.selectedCaptives.map((ref) => selectedCaptive(this.riders, ref)),
    ].filter((pose): pose is RiderPose => pose !== null);
    this.ringAt = poses[0] ? { x: poses[0].x, z: poses[0].z } : null;
    const ground = this.env.groundHeight;
    const size = RING_SIZE_M * FIGURE_SCALE;
    // vybraní bojovníci boje skupin mají kroužek jako jezdci (Úloha B6), kusy dobytka také
    const marked = [...poses, ...this.selectedFighters(), ...this.selectedPieces()];
    marked.forEach((pose, k) => {
      const ring = (this.rings[k] ??= new SelectionRing(this.scene, `journey-ring-${k}`));
      // jezdec – elipsa podél koně
      const length = pose.mounted ? size * RIDER_RING_LENGTH : size;
      ring.show(ground, pose.x, ground(pose.x, pose.z), pose.z, length, size, pose.hx, pose.hz);
    });
    for (let k = marked.length; k < this.rings.length; k++) this.rings[k]!.hide();
  }

  /**
   * Vybraná karavana (markets.md – Dálkové karavany, Panel karavany): žluté kroužky pod jejími
   * lidmi a zvířaty jedou s nimi; null – žádná. True, když se výběr změnil.
   */
  selectTraveller(key: string | null): boolean {
    if (key === this.selectedTraveller) return false;
    this.selectedTraveller = key;
    this.writeTravellerRings(travellerFigures(this.travellers, Date.now()).figures, []);
    return true;
  }

  private writeTravellerRings(
    figures: readonly { key: string; x: number; z: number; hx: number; hz: number }[],
    animals: readonly { key: string; x: number; z: number; hx: number; hz: number }[],
  ): void {
    const prefix = this.selectedTraveller === null ? null : `mc:${this.selectedTraveller}:`;
    const mine =
      prefix === null ? [] : [...figures, ...animals].filter((f) => f.key.startsWith(prefix));
    const ground = this.env.groundHeight;
    const size = RING_SIZE_M * FIGURE_SCALE;
    mine.forEach((f, k) => {
      const ring = (this.travellerRings[k] ??= new SelectionRing(
        this.scene,
        `traveller-ring-${k}`,
      ));
      ring.show(ground, f.x, ground(f.x, f.z), f.z, size, size, f.hx, f.hz);
    });
    for (let k = mine.length; k < this.travellerRings.length; k++) this.travellerRings[k]!.hide();
  }

  private hideAll(): void {
    for (const ring of this.travellerRings) ring.hide();
    for (const ring of this.rings) ring.hide();
    this.ringAt = null;
    for (const k of this.figures.values()) k.mesh.setEnabled(false);
    for (const a of this.animals.values()) a.mesh.setEnabled(false);
    for (const m of [
      this.shadow,
      this.arrows,
      this.stones,
      this.javelins,
      this.fireArrows,
      this.flames,
      this.pits,
      this.dust,
      ...this.icons.values(),
    ])
      m?.mesh.setEnabled(false);
    for (const mesh of this.siege.values()) mesh.setEnabled(false);
    // mlha cizí mapy výjezdu zůstává i bez jezdců
    if (!this.trailFog) this.veil?.mesh.setEnabled(false);
  }

  private ensureVeil(fog: FogGrid): { mesh: Mesh; texture: RawTexture; pixels: Uint8Array } {
    if (this.veil) return this.veil;
    const mesh = new Mesh('fog-veil', this.scene);
    const n = VEIL_CELLS;
    const ext = fog.size * fog.cellM;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (let j = 0; j <= n; j++) {
      for (let i = 0; i <= n; i++) {
        const x = fog.minX + (i / n) * ext;
        const z = fog.minZ + (j / n) * ext;
        positions.push(x, this.env.groundHeight(x, z) + VEIL_LIFT_M, z);
        uvs.push(i / n, j / n);
      }
    }
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const a = j * (n + 1) + i;
        indices.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
      }
    }
    const data = new VertexData();
    data.positions = positions;
    data.uvs = uvs;
    data.indices = indices;
    data.applyToMesh(mesh);
    mesh.isPickable = false;
    mesh.alphaIndex = 8;
    const pixels = new Uint8Array(fog.size * fog.size * 4);
    const texture = RawTexture.CreateRGBATexture(
      pixels,
      fog.size,
      fog.size,
      this.scene,
      false,
      false,
      Texture.BILINEAR_SAMPLINGMODE,
    );
    texture.name = 'fog-veil';
    texture.hasAlpha = true;
    texture.wrapU = Texture.CLAMP_ADDRESSMODE;
    texture.wrapV = Texture.CLAMP_ADDRESSMODE;
    const material = new StandardMaterial('fog-veil-material', this.scene);
    material.diffuseTexture = texture;
    material.useAlphaFromDiffuseTexture = true;
    material.disableLighting = true;
    material.emissiveColor = new Color3(0.18, 0.19, 0.21);
    material.specularColor = Color3.Black();
    material.disableDepthWrite = true;
    material.backFaceCulling = false;
    mesh.material = material;
    this.veil = { mesh, texture, pixels };
    return this.veil;
  }

  private load(): Promise<void> {
    this.loading ??= (async (): Promise<void> => {
      const [man, woman, horse, cow, siege, sheep, goat, pig] = await Promise.allSettled([
        loadBakedModel(this.scene, '/models/people/man.glb'),
        loadBakedModel(this.scene, '/models/people/woman.glb'),
        loadGeometry(this.scene, '/models/fauna/horse.glb'),
        loadGeometry(this.scene, '/models/fauna/cow.glb'),
        loadModelParts(this.scene, '/models/siege/siege.glb', 'army-', prepareSiege),
        // kusy dobytka výprav (Úloha 15 plánu 2026-12-08-captives-forest-herds)
        loadGeometry(this.scene, '/models/fauna/sheep.glb'),
        loadGeometry(this.scene, '/models/fauna/goat.glb'),
        loadGeometry(this.scene, '/models/fauna/pig.glb'),
      ]);
      if (this.disposed || this.scene.isDisposed) {
        if (siege.status === 'fulfilled') for (const m of siege.value?.values() ?? []) m.dispose();
        return;
      }
      if (siege.status === 'fulfilled' && siege.value) {
        for (const [name, mesh] of siege.value) {
          if (!(SIEGE_PARTS as readonly string[]).includes(name)) {
            mesh.dispose();
            continue;
          }
          mesh.alwaysSelectAsActiveMesh = true;
          mesh.thinInstanceSetBuffer('matrix', new Float32Array(16), 16, false);
          mesh.thinInstanceCount = 0;
          mesh.setEnabled(false);
          this.siege.set(name as SiegePart, mesh);
        }
      } else console.warn('Model obléhání (žebříky, otepi) se nepodařilo načíst.');
      if (man.status === 'fulfilled' && man.value) {
        const k = createBakedFigure(this.scene, 'army-man', man.value);
        ensureFigures(k, 8, true);
        this.figures.set('man', k);
      } else console.warn('Model muže vojska se nepodařilo načíst.');
      if (woman.status === 'fulfilled' && woman.value) {
        const k = createBakedFigure(this.scene, 'army-woman', woman.value);
        ensureFigures(k, 4, true);
        this.figures.set('woman', k);
      }
      for (const [species, r] of [
        ['horse', horse],
        ['cow', cow],
        ['sheep', sheep],
        ['goat', goat],
        ['pig', pig],
      ] as const) {
        if (r.status !== 'fulfilled' || !r.value) continue;
        const mesh = createAnimalMesh(this.scene, `army-${species}`, standOnGround(r.value));
        mesh.alwaysSelectAsActiveMesh = true;
        const a: Animals = {
          mesh,
          matrices: new Float32Array(16),
          states: new Float32Array(2),
          dirty: false,
        };
        mesh.thinInstanceSetBuffer('matrix', a.matrices, 16, false);
        mesh.thinInstanceSetBuffer('livestockState', a.states, 2, false);
        this.animals.set(species, a);
      }
      this.shadow = createBlobShadow(this.scene, 'army-shadow', 0.5);
      const dust = createBlobShadow(this.scene, 'army-dust', 0.55);
      if (dust.mesh.material instanceof StandardMaterial) {
        dust.mesh.material.emissiveColor = new Color3(0.52, 0.44, 0.32);
      }
      this.dust = dust;
      const arrow = CreateBox(
        'army-arrow',
        { width: 0.035, height: 0.035, depth: 0.9 },
        this.scene,
      );
      arrow.isPickable = false;
      arrow.alwaysSelectAsActiveMesh = true;
      const wood = new StandardMaterial('army-arrow-material', this.scene);
      wood.diffuseColor = new Color3(0.42, 0.3, 0.18);
      wood.specularColor = Color3.Black();
      arrow.material = wood;
      this.arrows = { mesh: arrow, matrices: new Float32Array(16) };
      const javelin = CreateBox(
        'army-javelin',
        { width: 0.045, height: 0.045, depth: 1.8 },
        this.scene,
      );
      javelin.material = wood;
      const stone = CreateBox('army-stone', { size: 0.24 }, this.scene);
      const grey = new StandardMaterial('army-stone-material', this.scene);
      grey.diffuseColor = new Color3(0.5, 0.48, 0.44);
      grey.specularColor = Color3.Black();
      stone.material = grey;
      for (const mesh of [javelin, stone]) {
        mesh.isPickable = false;
        mesh.alwaysSelectAsActiveMesh = true;
      }
      this.javelins = { mesh: javelin, matrices: new Float32Array(16) };
      this.stones = { mesh: stone, matrices: new Float32Array(16) };
      // zápalný šíp: dřík jako šíp, na hrotu svítící plamen (bez světla scény – hoří i v noci)
      const fireArrow = CreateBox(
        'army-fire-arrow',
        { width: 0.035, height: 0.035, depth: 0.9 },
        this.scene,
      );
      fireArrow.material = wood;
      const flame = CreateBox(
        'army-fire-arrow-flame',
        { width: 0.2, height: 0.2, depth: 0.32 },
        this.scene,
      );
      const glow = new StandardMaterial('army-fire-arrow-flame-material', this.scene);
      glow.diffuseColor = Color3.Black();
      glow.specularColor = Color3.Black();
      glow.emissiveColor = new Color3(1, 0.55, 0.12);
      glow.disableLighting = true;
      flame.material = glow;
      for (const mesh of [fireArrow, flame]) {
        mesh.isPickable = false;
        mesh.alwaysSelectAsActiveMesh = true;
      }
      this.fireArrows = { mesh: fireArrow, matrices: new Float32Array(16) };
      this.flames = { mesh: flame, matrices: new Float32Array(16) };
      const pit = createBlobShadow(this.scene, 'army-pit', 0.92);
      if (pit.mesh.material instanceof StandardMaterial) {
        pit.mesh.material.emissiveColor = new Color3(0.1, 0.07, 0.04);
      }
      this.pits = pit;
      for (const order of ORDERS) this.icons.set(order, this.createIcon(order));
      this.icons.set('captive', this.createCaptiveIcon());
      for (const m of [
        this.shadow,
        this.dust,
        this.arrows,
        this.javelins,
        this.stones,
        this.fireArrows,
        this.flames,
        this.pits,
        ...this.icons.values(),
      ]) {
        m.mesh.thinInstanceSetBuffer('matrix', m.matrices, 16, false);
        m.mesh.thinInstanceCount = 0;
        m.mesh.setEnabled(false);
      }
      for (const k of this.figures.values()) k.mesh.setEnabled(false);
      for (const a of this.animals.values()) a.mesh.setEnabled(false);
      // i výjezdy – stojící hlouček (hlídka) by jinak zůstal neviditelný do dalšího stavu ze serveru
      if (this.war || this.travellers.length > 0 || this.journeys.active() || this.leave.active()) {
        this.write(Date.now(), false, null);
      }
      this.env.onLoaded();
    })();
    return this.loading;
  }

  /** Pouta zajatce – čtverec s ikonou `war/captive.png` (jako ikona rozkazu). */
  private createCaptiveIcon(): { mesh: Mesh; matrices: Float32Array } {
    const texture = new Texture('/icons/war/captive.png', this.scene, false, true);
    return this.iconMesh('army-captive', texture);
  }

  /** Ikona rozkazu – čtverec s texturou (kreslí se přes vše, bez světla). */
  private createIcon(order: GroupOrder): { mesh: Mesh; matrices: Float32Array } {
    const texture = RawTexture.CreateRGBATexture(
      orderIconPixels(order, ICON_PX),
      ICON_PX,
      ICON_PX,
      this.scene,
      true,
      false,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    return this.iconMesh(`army-order-${order}`, texture);
  }

  /** Čtverec s texturou `texture` natočený ke kameře maticí instance (přes vše, bez světla). */
  private iconMesh(name: string, texture: Texture): { mesh: Mesh; matrices: Float32Array } {
    const mesh = new Mesh(name, this.scene);
    const data = new VertexData();
    data.positions = [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0];
    data.uvs = [0, 0, 1, 0, 1, 1, 0, 1];
    data.indices = [0, 1, 2, 0, 2, 3];
    data.applyToMesh(mesh);
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.alphaIndex = 9;
    texture.hasAlpha = true;
    texture.name = name;
    const material = new StandardMaterial(`${name}-material`, this.scene);
    material.diffuseTexture = texture;
    material.useAlphaFromDiffuseTexture = true;
    material.disableLighting = true;
    material.emissiveColor = Color3.White();
    material.backFaceCulling = false;
    material.depthFunction = Constants.ALWAYS;
    mesh.material = material;
    return { mesh, matrices: new Float32Array(16) };
  }
}

/** Buffery instancí postav aspoň pro `n` (rostou po dvojnásobku). */
export function ensureFigures(k: BakedKind, n: number, force = false): void {
  if (!force && k.matrices.length >= Math.max(1, n) * 16) return;
  const cap = Math.max(1, n) * 2;
  k.matrices = new Float32Array(cap * 16);
  k.settings = new Float32Array(cap * 4);
  k.looks = new Float32Array(cap * 4);
  k.mesh.thinInstanceSetBuffer('matrix', k.matrices, 16, false);
  k.mesh.thinInstanceSetBuffer('bakedVertexAnimationSettingsInstanced', k.settings, 4, false);
  k.mesh.thinInstanceSetBuffer('villagerLook', k.looks, 4, false);
}

/** Matice a klip postavy: stojí ve směru pohledu, padlý leží na zemi tváří dolů. */
export function writeFigure(
  k: BakedKind,
  slot: number,
  fig: ArmyFigure,
  ground: number,
  frozen: boolean,
): void {
  const m = k.matrices;
  const o = slot * 16;
  const s = FIGURE_SCALE * (fig.scale ?? 1);
  if (fig.lying) {
    // osa postavy (nahoru) leží ve směru pohledu, dopředu míří do země
    m.set(
      [
        fig.hz * s,
        0,
        -fig.hx * s,
        0,
        fig.hx * s,
        0,
        fig.hz * s,
        0,
        0,
        -s,
        0,
        0,
        fig.x,
        ground + 0.14,
        fig.z,
        1,
      ],
      o,
    );
  } else {
    m.set(
      [
        fig.hz * s,
        0,
        -fig.hx * s,
        0,
        0,
        s,
        0,
        0,
        fig.hx * s,
        0,
        fig.hz * s,
        0,
        fig.x,
        ground + fig.lift,
        fig.z,
        1,
      ],
      o,
    );
  }
  const clip = k.clips.get(fig.clip) ?? k.clips.get('idle') ?? { start: 0, end: 0 };
  const length = clip.end - clip.start + 1;
  const still = frozen || fig.pace <= 0;
  k.settings.set(
    [
      clip.start,
      clip.end,
      still ? 0 : ((hash(fig.key) % 997) / 997) * length,
      still ? STILL_FPS : BAKE_FPS * fig.pace,
    ],
    slot * 4,
  );
  k.looks.set(fig.look, slot * 4);
}

/** Vodorovná elipsa (stín, prach) – délka ve směru `hx/hz`, šířka napříč. */
function flat(
  m: Float32Array,
  slot: number,
  x: number,
  y: number,
  z: number,
  hx: number,
  hz: number,
  length: number,
  width: number,
): void {
  m.set(
    [hz * width, 0, -hx * width, 0, 0, 1, 0, 0, hx * length, 0, hz * length, 0, x, y, z, 1],
    slot * 16,
  );
}

/** Matice podél směru (šíp – osa Z modelu). */
function along(
  m: Float32Array,
  slot: number,
  x: number,
  y: number,
  z: number,
  dx: number,
  dy: number,
  dz: number,
): void {
  // vpravo = nahoru × směr, nahoru = směr × vpravo
  let rx = dz;
  let rz = -dx;
  const rl = Math.hypot(rx, rz) || 1;
  rx /= rl;
  rz /= rl;
  const ux = dy * rz;
  const uy = dz * rx - dx * rz;
  const uz = -dy * rx;
  m.set([rx, 0, rz, 0, ux, uy, uz, 0, dx, dy, dz, 0, x, y, z, 1], slot * 16);
}

function hash(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Ikona rozkazu (RGBA `px × px`): tmavý kruh se světlým znakem – následovat velitele šipka
 * vzhůru, útočit na vše dvě zkřížené čepele, držet místo praporec na žerdi.
 */
export function orderIconPixels(order: GroupOrder, px: number): Uint8Array {
  const out = new Uint8Array(px * px * 4);
  const seg = (x: number, y: number, ax: number, ay: number, bx: number, by: number): number => {
    const vx = bx - ax;
    const vy = by - ay;
    const u = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy)));
    return Math.hypot(x - ax - vx * u, y - ay - vy * u);
  };
  for (let j = 0; j < px; j++) {
    for (let i = 0; i < px; i++) {
      const x = (i + 0.5) / px - 0.5;
      const y = (j + 0.5) / px - 0.5;
      const r = Math.hypot(x, y);
      let d: number;
      if (order === 'follow-leader') {
        d = Math.min(
          seg(x, y, 0, -0.28, 0, 0.26),
          seg(x, y, -0.2, 0.06, 0, 0.27),
          seg(x, y, 0.2, 0.06, 0, 0.27),
        );
      } else if (order === 'attack-all') {
        d = Math.min(seg(x, y, -0.24, -0.24, 0.24, 0.24), seg(x, y, -0.24, 0.24, 0.24, -0.24));
      } else {
        const inFlag = x > -0.14 && x < 0.22 && y > 0.02 && y < 0.26 ? 0 : 1;
        d = Math.min(seg(x, y, -0.16, -0.28, -0.16, 0.28), inFlag ? 1 : 0);
      }
      const o = (j * px + i) * 4;
      const sign = d < 0.045;
      const badge = r < 0.48;
      const c = sign ? (order === 'attack-all' ? [236, 92, 70] : [240, 230, 205]) : [40, 34, 30];
      out[o] = c[0]!;
      out[o + 1] = c[1]!;
      out[o + 2] = c[2]!;
      out[o + 3] = badge ? (sign ? 255 : 200) : 0;
    }
  }
  return out;
}
