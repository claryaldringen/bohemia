import '@babylonjs/core/Culling/ray';
import { Ray as PickingRay } from '@babylonjs/core/Culling/ray.core';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import { Matrix } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';
import { premiumFeaturesOf, surfaceAt, tileOfWorldPoint, type Landscape } from '@bohemia/game';
import { journeyOfKey } from '../journey-view';
import type { TileInfo } from '../tile-info';
import type { SceneVillage } from '../village-view';
import type { RtsCamera } from './camera';
import { isDrag, nextClick, type ClickRecord } from './camera-input';
import { ownCaravanKey } from '../caravan-panel';
import { expeditionOfFigure } from './caravan';
import { churchAim, type ChurchAim } from './church-aim';
import { draftHitTarget } from './draft-pick';
import { pickPremiumSite } from './premium-picking';
import type { ScenePerf } from './scene-perf';
import { screenProjector } from './scene-projection';
import type { ScreenRect } from './fight-pick';
import type { Project } from './villager-pick';
import type { TerrainMesh } from './terrain-mesh';
import { tileAt } from './tile-at';
import type { VillageVillagers } from './villagers';
import {
  pickVillageTarget,
  type CaptivesPick,
  type Ray,
  type VillageTarget,
} from './village-picking';
import type { ActivePlacement } from './village-placement';
import type { VillageRenderer } from './village-renderer';
import type { VillageWildlife } from './wildlife';

export type HoverListener = (tile: TileInfo | null) => void;
/**
 * Výběr kliknutím: co je pod kurzorem, jestli hráč držel Ctrl (Cmd) nebo Shift – přidá / ubere
 * obydlí z výběru (migration.md – Výběr víc obydlí) – a dvojklik (`double` – druhé kliknutí řady,
 * celé pole či sad – fields.md, Co hráč vidí).
 */
export type SelectListener = (
  target: VillageTarget | null,
  additive: boolean,
  double: boolean,
) => void;
/** Bod terénu pro bránu opevnění (null – zrušení). */
export type GatePick = (point: { x: number; z: number } | null) => void;

/**
 * Ovládání vybraných lidí (expeditions.md – Výběr a skupina): dokud je nastavené, pravé kliknutí do
 * krajiny ohlásí bod terénu (místo zrušení výběru) a pohyb kurzoru hlásí bod a pixel plátna;
 * `hover` vrátí tvar kurzoru (CSS), `order` dostane bod, nebo null mimo terén.
 */
export interface OrderMode {
  order: (
    point: { x: number; z: number } | null,
    screen: { x: number; y: number },
    mods: OrderMods,
  ) => void;
  /**
   * Levé kliknutí (zaměřování Útoku – plán 2026-12-06-groups, Úloha A4): true – kliknutí patří
   * režimu a nevybírá; false nebo chybí – běžný výběr.
   */
  primary?: (
    point: { x: number; z: number } | null,
    screen: { x: number; y: number },
    mods: OrderMods,
  ) => boolean;
  hover: (
    point: { x: number; z: number } | null,
    screen: { x: number; y: number } | null,
    mods: OrderMods,
  ) => string;
}

/**
 * Stisknuté klávesy při rozkazu (plán Dobývání budov – Úloha 10): `ctrl` – Ctrl nebo Cmd (na macOS je
 * Ctrl + klik pravé tlačítko), Útok pak rovnou zapálí.
 */
export interface OrderMods {
  ctrl: boolean;
}

/** Vstupy kurzoru – části scény vznikají postupně v `setLandscape`, proto přes getter. */
export interface PointerDeps {
  scene: Scene;
  canvas: HTMLCanvasElement;
  engine: AbstractEngine;
  camera: () => RtsCamera | null;
  landscape: () => Landscape | null;
  /** Terén s pickem po výškové síti (terrain-pick.ts). */
  terrain: () => TerrainMesh | null;
  /** Běžící umisťování – kurzor nad zemí, kliknutí nevybírá. */
  placement: () => ActivePlacement | null;
  perf: () => ScenePerf | null;
  groundHeight: () => ((x: number, z: number) => number) | null;
  /** Co jde vybrat kliknutím: stav vsi, spřežení a vozy, lidé a divoká zvěř. */
  village: () => SceneVillage | null;
  villageRenderer: () => VillageRenderer | null;
  villagers: () => VillageVillagers | null;
  wildlife: () => VillageWildlife | null;
  /** Půdorysy hromad klád ve scéně (výběr klikem – `LogPile.pickable`). */
  logPiles: () => readonly { id: number; corners: readonly (readonly [number, number])[] }[];
  /**
   * Odznak lesa s ukrytými lidmi pod kurzorem (forest-garrison.ts – `badgeHit`): výběr lidí uvnitř;
   * odznak je nad vším, má přednost.
   */
  forestHit: (
    x: number,
    y: number,
    project: Project,
  ) => { target: VillageTarget; distance: number } | null;
  /**
   * Kus dobytka pod kurzorem (Úloha 15 plánu 2026-12-08-captives-forest-herds): vlastní výpravy
   * (`animals`) nebo stáda vsi scény (`village-animals`); žádný – null.
   */
  herdHit: (
    x: number,
    y: number,
    project: Project,
  ) => { target: VillageTarget; distance: number } | null;
  /**
   * Dvojklik na kus – všechny vlastní kusy téhož druhu v záběru plátna `width` × `height` (CSS px;
   * groups.md, řádek 47 – jako 0 A.D.).
   */
  herdInView: (
    target: Extract<VillageTarget, { kind: 'animals' | 'village-animals' }>,
    project: Project,
    width: number,
    height: number,
  ) => VillageTarget;
  /** Karavana kupců nebo cesty mezi vsemi pod kurzorem (travellers.ts – `pickTraveller`). */
  travellerHit: (
    x: number,
    y: number,
    project: Project,
  ) => { key: string; distance: number } | null;
  /** Muž výjezdu vojvody pod kurzorem (journey-riders.ts – `pickRider`). */
  riderHit: (
    x: number,
    y: number,
    project: Project,
  ) => {
    pose: {
      journeyId: string;
      personId: number | null;
      villageId?: string;
      alone?: true;
      captive?: true;
    };
    distance: number;
  } | null;
  /**
   * Začíná levé stisknutí výběr obdélníkem (Shift / Ctrl + tažení přes vlastní bojovníky v boji –
   * Úloha B6)? Kamera pak neposouvá (`leftDragPans`).
   */
  boxSelects: (event: PointerEvent) => boolean;
  /** Vlastní bojovníci v obdélníku (CSS px) – id osob a jejich ves; nikdo – null. */
  fightersIn: (
    rect: ScreenRect,
    project: Project,
  ) => { ids: number[]; villageId?: string; captives?: CaptivesPick } | null;
}

/**
 * Kurzor a kliknutí do scény: políčko pod kurzorem (pick jednou za snímek – `pickHoveredTile`),
 * kurzor umisťování, výběr kliknutím a dvojklikem (jako v 0 A.D.), brána opevnění a pick terénu
 * po výškové síti (`pickGround`, nikdy `scene.pick` na terénu).
 */
export class ScenePointer {
  private readonly hoverListeners = new Set<HoverListener>();
  private readonly selectListeners = new Set<SelectListener>();
  /**
   * Brána opevnění (fortifications.md – Rozhraní): dokud je nastavená, levé kliknutí do krajiny
   * ohlásí bod terénu (místo výběru) a pravé zruší; null = běžný výběr.
   */
  private gatePick: GatePick | null = null;
  /** Vybraní lidé (expeditions.md): pravé kliknutí dává rozkaz místo zrušení výběru. */
  private orderMode: OrderMode | null = null;
  /** Stisknutá tlačítka myši nad plátnem: kde a jestli zrovna běželo umisťování. */
  private readonly downs = new Map<number, { x: number; y: number; placing: boolean }>();
  /** Poslední kliknutí levým tlačítkem mimo umisťování – dvojklik (`nextClick`). */
  private lastClick: ClickRecord | null = null;
  private hovered: TileInfo | null = null;
  private pointerMoved = false;
  private pointerInside = false;
  /** Je stisknutý Ctrl (nebo Cmd)? Kurzor se při změně znovu vybere i bez pohybu myši. */
  private ctrl = false;
  /** Obdélník výběru bojovníků tažením (Úloha B6): začátek a rámeček nad plátnem; jinak null. */
  private box: { x: number; y: number; el: HTMLDivElement | null } | null = null;
  /** Paprsek pro pick terénu pod kurzorem (bez alokace při každém pohybu myši). */
  private readonly pickRay = PickingRay.Zero();

  constructor(private readonly deps: PointerDeps) {
    const canvas = deps.canvas;
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerleave', this.onPointerLeave);
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointerup', this.onPointerUp);
    // klávesy Ctrl a Cmd mění kurzor Útoku (zapálit) i bez pohybu myši
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKey);
    window.addEventListener('blur', this.onBlur);
  }

  onTileHover(listener: HoverListener): () => void {
    this.hoverListeners.add(listener);
    return () => this.hoverListeners.delete(listener);
  }

  onSelect(listener: SelectListener): () => void {
    this.selectListeners.add(listener);
    return () => this.selectListeners.delete(listener);
  }

  setGatePick(handler: GatePick | null): void {
    this.gatePick = handler;
    this.deps.canvas.style.cursor = handler ? 'crosshair' : '';
  }

  setOrderMode(mode: OrderMode | null): void {
    this.orderMode = mode;
    this.deps.canvas.style.cursor = '';
    this.repick();
  }

  /** Pod nehybným kurzorem je po pohybu kamery jiné políčko. */
  cameraMoved(): void {
    if (this.pointerInside) this.pointerMoved = true;
  }

  /** Nové umisťování (nebo jeho model naskočil) – kurzor nad plátnem se znovu napíchne. */
  repick(): void {
    this.pointerMoved = this.pointerInside;
  }

  /** Bod terénu pod pixelem plátna (CSS px) jako [x, z], nebo null mimo krajinu. */
  pickGround(x: number, y: number): [number, number] | null {
    const ground = this.deps.terrain();
    const camera = this.deps.camera()?.camera;
    const landscape = this.deps.landscape();
    if (!ground || !camera || !landscape) return null;
    const perf = this.deps.perf();
    const started = perf ? performance.now() : 0;
    // Stejný paprsek jako `scene.pick` a stejné trojúhelníky, jen po výškové síti – jen políčka
    // pod paprskem místo celé sítě terénu (terrain-pick.ts).
    this.deps.scene.createPickingRayToRef(x, y, Matrix.Identity(), this.pickRay, camera, false);
    const point = ground.pick(this.pickRay);
    perf?.pick(performance.now() - started);
    if (!point || !tileAt(landscape, point.x, point.z)) return null;
    return [point.x, point.z];
  }

  /** Pick jednou za snímek, ne při každém pohybu myši – políčko pod kurzorem i umisťování. */
  pickHoveredTile(): void {
    const l = this.deps.landscape();
    if (!this.pointerMoved || !l || !this.deps.terrain()) return;
    this.pointerMoved = false;
    const { pointerX, pointerY } = this.deps.scene;
    const point = this.pickGround(pointerX, pointerY);
    this.deps.placement()?.setCursor(point, point ? { x: pointerX, y: pointerY } : null);
    if (this.orderMode) {
      this.deps.canvas.style.cursor = this.orderMode.hover(
        point ? { x: point[0], z: point[1] } : null,
        point ? { x: pointerX, y: pointerY } : null,
        { ctrl: this.ctrl },
      );
    }
    const tile = point ? tileAt(l, point[0], point[1]) : null;
    if (!tile) {
      this.emit(null);
      return;
    }
    const i = tile.y * l.size + tile.x;
    this.emit({
      x: tile.x,
      y: tile.y,
      surface: surfaceAt(l, tile.x, tile.y),
      fertility: l.fertility[i]!,
      heightM: l.heights[i]!,
    });
  }

  dispose(): void {
    this.hoverListeners.clear();
    this.selectListeners.clear();
    const canvas = this.deps.canvas;
    canvas.removeEventListener('pointermove', this.onPointerMove);
    canvas.removeEventListener('pointerleave', this.onPointerLeave);
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKey);
    window.removeEventListener('blur', this.onBlur);
    this.endBox();
  }

  /** Ctrl či Cmd se stiskl nebo pustil – kurzor Útoku se překreslí (zapálení), i když myš stojí. */
  private readonly onKey = (event: KeyboardEvent): void => {
    this.setCtrl(event.ctrlKey || event.metaKey);
  };

  private readonly onBlur = (): void => this.setCtrl(false);

  private setCtrl(ctrl: boolean): void {
    if (ctrl === this.ctrl) return;
    this.ctrl = ctrl;
    if (this.orderMode) this.repick();
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    this.setCtrl(event.ctrlKey || event.metaKey);
    this.pointerInside = true;
    this.pointerMoved = true;
    if (this.box) this.drawBox(event.offsetX, event.offsetY);
  };

  /** Rámeček obdélníku výběru od začátku tažení po kurzor (CSS px plátna) – jen DOM, scéna ne. */
  private drawBox(x: number, y: number): void {
    const box = this.box!;
    const canvas = this.deps.canvas;
    const parent = canvas.parentElement;
    if (!parent) return;
    if (!box.el) {
      box.el = document.createElement('div');
      box.el.dataset.testid = 'fight-select-box';
      box.el.style.cssText =
        'position:absolute;pointer-events:none;border:1px solid rgba(255,255,255,0.9);' +
        'background:rgba(255,255,255,0.12);z-index:5';
      parent.appendChild(box.el);
    }
    const style = box.el.style;
    style.left = `${canvas.offsetLeft + Math.min(box.x, x)}px`;
    style.top = `${canvas.offsetTop + Math.min(box.y, y)}px`;
    style.width = `${Math.abs(x - box.x)}px`;
    style.height = `${Math.abs(y - box.y)}px`;
  }

  private endBox(): void {
    this.box?.el?.remove();
    this.box = null;
  }

  private readonly onPointerLeave = (): void => {
    this.pointerInside = false;
    this.pointerMoved = false;
    this.deps.placement()?.setCursor(null, null);
    this.orderMode?.hover(null, null, { ctrl: this.ctrl });
    this.emit(null);
  };

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (event.button === 0) {
      this.endBox();
      if (this.deps.placement() === null && !this.gatePick && this.deps.boxSelects(event)) {
        this.box = { x: event.offsetX, y: event.offsetY, el: null };
      }
    }
    this.downs.set(event.button, {
      x: event.offsetX,
      y: event.offsetY,
      placing: this.deps.placement() !== null,
    });
  };

  /** Kliknutí mimo umisťování vybírá (levé) a ruší výběr (pravé); tah krajinou nevybírá. */
  private readonly onPointerUp = (event: PointerEvent): void => {
    const down = this.downs.get(event.button);
    this.downs.delete(event.button);
    const at = { x: event.offsetX, y: event.offsetY };
    const box = event.button === 0 ? this.box : null;
    if (box) this.endBox();
    if (box && down !== undefined && isDrag(down, at)) {
      // obdélník tažením vybere vlastní bojovníky a přidá je k vybraným (Shift / Ctrl)
      this.lastClick = null;
      this.emitSelect(this.fightersAt({ x0: box.x, y0: box.y, x1: at.x, y1: at.y }), true, false);
      return;
    }
    const clicked =
      down !== undefined &&
      !down.placing &&
      this.deps.placement() === null &&
      !isDrag(down, at) &&
      !(event.button === 0 && this.deps.camera()?.leftPressPanned());
    // dvojklik jen ze dvou levých kliknutí po sobě – tah, pravé tlačítko i umisťování řadu přeruší
    if (!clicked || event.button !== 0) this.lastClick = null;
    if (!clicked) return;
    if (this.gatePick) {
      if (event.button === 0) {
        const ground = this.pickGround(at.x, at.y);
        this.gatePick(ground ? { x: ground[0], z: ground[1] } : null);
      } else if (event.button === 2) this.gatePick(null);
      return;
    }
    if (this.orderMode && event.button === 2) {
      const ground = this.pickGround(at.x, at.y);
      this.orderMode.order(ground ? { x: ground[0], z: ground[1] } : null, at, {
        ctrl: event.ctrlKey || event.metaKey,
      });
      return;
    }
    if (event.button === 0 && this.orderMode?.primary) {
      const ground = this.pickGround(at.x, at.y);
      const mods = { ctrl: event.ctrlKey || event.metaKey };
      if (this.orderMode.primary(ground ? { x: ground[0], z: ground[1] } : null, at, mods)) return;
    }
    if (event.button === 0) {
      this.lastClick = nextClick(this.lastClick, { ...at, at: event.timeStamp });
      const additive = event.ctrlKey || event.metaKey || event.shiftKey;
      const double = this.lastClick.count >= 2;
      this.emitSelect(this.herdOfDouble(this.pickTarget(at.x, at.y), double), additive, double);
    } else if (event.button === 2) this.emitSelect(null, false, false);
  };

  /**
   * Vlastní bojovníci, lidé výjezdů a zajatci v obdélníku jako výběr lidí (i se zajatci – bez lidí
   * `ids` prázdné, `nextSelection` z nich udělá výběr zajatců); nikdo – null.
   */
  private fightersAt(rect: ScreenRect): VillageTarget | null {
    const camera = this.deps.camera()?.camera;
    if (!camera) return null;
    const found = this.deps.fightersIn(
      rect,
      screenProjector(this.deps.engine, this.deps.canvas, camera),
    );
    if (!found || (found.ids.length === 0 && !found.captives)) return null;
    return {
      kind: 'people',
      ids: found.ids,
      ...(found.villageId === undefined ? {} : { villageId: found.villageId }),
      ...(found.captives ? { captives: found.captives } : {}),
    };
  }

  /** Dvojklik na kus dobytka – všechny vlastní kusy téhož druhu v záběru (Úloha 15); jinak beze změny. */
  private herdOfDouble(target: VillageTarget | null, double: boolean): VillageTarget | null {
    const camera = this.deps.camera()?.camera;
    if (!double || !camera || (target?.kind !== 'animals' && target?.kind !== 'village-animals')) {
      return target;
    }
    const project = screenProjector(this.deps.engine, this.deps.canvas, camera);
    const { clientWidth, clientHeight } = this.deps.canvas;
    return this.deps.herdInView(target, project, clientWidth, clientHeight);
  }

  private emitSelect(target: VillageTarget | null, additive: boolean, double: boolean): void {
    for (const listener of this.selectListeners) listener(target, additive, double);
  }

  /**
   * Co by vybral levý klik na pixel plátna (CSS px) – cíl Útoku na ves (plán 2026-12-06-groups –
   * Úloha B4b: stavba, člověk nebo dobytek vsi scény).
   */
  targetAt(x: number, y: number): VillageTarget | null {
    return this.pickTarget(x, y);
  }

  /**
   * Dostavěný kostel vsi scény pod pixelem plátna (CSS px) a kudy – střecha, nebo zeď a dveře
   * (`churchAim`; Útok na kostel a Vejít – plán 2026-12-10-church-attack, Úloha 11); jinak null.
   */
  churchAt(x: number, y: number): ChurchAim | null {
    const camera = this.deps.camera()?.camera;
    const groundHeight = this.deps.groundHeight();
    const churches = this.deps.village()?.churches;
    if (!camera || !groundHeight || !churches?.length) return null;
    const pick = this.deps.scene.createPickingRay(x, y, Matrix.Identity(), camera, false);
    return churchAim(
      churches,
      {
        origin: { x: pick.origin.x, y: pick.origin.y, z: pick.origin.z },
        direction: { x: pick.direction.x, y: pick.direction.y, z: pick.direction.z },
      },
      groundHeight,
    );
  }

  /**
   * Postava, obydlí, pole nebo hřbitov pod pixelem plátna (CSS px) – postavy mají přednost před
   * stavbami pod nimi (villagers.md – Výběr postavy).
   */
  private pickTarget(x: number, y: number): VillageTarget | null {
    const camera = this.deps.camera()?.camera;
    const landscape = this.deps.landscape();
    const groundHeight = this.deps.groundHeight();
    const villageState = this.deps.village();
    if (!camera) return null;
    const project = screenProjector(this.deps.engine, this.deps.canvas, camera);
    // odznak lesa s ukrytými lidmi (Úloha 11 plánu 2026-12-08-captives-forest-herds) – nad vším
    const badge = this.deps.forestHit(x, y, project);
    if (badge) return badge.target;
    if (!landscape || !groundHeight || !villageState) return null;
    const villagers = this.deps.villagers();
    // postava, nebo spřežení a vůz (i oráč, honák a vozka u nich) – bližší průmět vyhraje
    const person = villagers?.pickHit(x, y, project) ?? null;
    const draft = this.deps.villageRenderer()?.pickDraft(x, y, project) ?? null;
    // divoké zvíře – klik vybere druh (panel druhu); bližší průmět než postava a spřežení vyhraje
    const wild = this.deps.wildlife()?.pickHit(x, y, project) ?? null;
    if (
      wild &&
      (!person || wild.distance < person.distance) &&
      (!draft || wild.distance < draft.distance)
    ) {
      return { kind: 'wildlife', species: wild.species };
    }
    // kus dobytka výpravy či stáda vsi (Úloha 15 plánu 2026-12-08-captives-forest-herds)
    const herd = this.deps.herdHit(x, y, project);
    // muž výjezdu vojvody – vlastní vybere člověka vsi, cizí ukáže jméno vojvody a rod
    const rider = this.deps.riderHit(x, y, project);
    if (
      herd &&
      (!person || herd.distance < person.distance) &&
      (!draft || herd.distance < draft.distance) &&
      (!rider || herd.distance < rider.distance)
    ) {
      return herd.target;
    }
    if (
      rider &&
      (!person || rider.distance < person.distance) &&
      (!draft || rider.distance < draft.distance)
    ) {
      const id = rider.pose.personId;
      const village = rider.pose.villageId;
      if (id === null) return { kind: 'visitor', journeyId: rider.pose.journeyId };
      // zajatec vlastní výpravy – ves a číslo (Úloha 6 plánu 2026-12-08-captives-forest-herds)
      if (rider.pose.captive && village !== undefined) {
        return {
          kind: 'captives',
          journeyId: journeyOfKey(rider.pose.journeyId),
          refs: [{ villageId: village, personId: id }],
        };
      }
      return {
        kind: 'person',
        id,
        ...(village === undefined ? {} : { villageId: village }),
        ...(rider.pose.alone ? { alone: true as const } : {}),
      };
    }
    // karavana (markets.md – Dálkové karavany, Panel karavany): vůz, člověk nebo zvíře kupců či
    // cesty mezi vsemi, postava nebo vůz výpravy vsi – vybere celou karavanu
    const caravan = this.caravanTarget(x, y, project, person?.distance, draft);
    if (caravan) return caravan;
    if (person && (!draft || person.distance <= draft.distance)) {
      return { kind: 'person', id: person.person };
    }
    if (draft) return draftHitTarget(draft, villagers);
    const pick = this.deps.scene.createPickingRay(x, y, Matrix.Identity(), camera, false);
    const ray: Ray = {
      origin: { x: pick.origin.x, y: pick.origin.y, z: pick.origin.z },
      direction: { x: pick.direction.x, y: pick.direction.y, z: pick.direction.z },
    };
    const ground = this.pickGround(x, y);
    const at = ground ? { x: ground[0], z: ground[1] } : null;
    return (
      pickVillageTarget(villageState, ray, {
        ground: at,
        groundHeight,
        cellOf: (wx, wz) => tileOfWorldPoint(landscape, wx, wz),
        logPiles: this.deps.logPiles(),
      }) ??
      // prvek prémiové krajiny – jen když tu není nic ze vsi (premium-picking.ts)
      pickPremiumSite(landscape, premiumFeaturesOf(landscape), at)
    );
  }

  /**
   * Karavana pod kurzorem, je-li blíž než člověk vsi (`personD`) a spřežení či vůz (`draft`):
   * kupci a cesty mezi vsemi (`travellerHit`), postava karavany výpravy vsi, nebo vůz výpravy vsi.
   */
  private caravanTarget(
    x: number,
    y: number,
    project: Project,
    personD: number | undefined,
    draft: ReturnType<VillageRenderer['pickDraft']>,
  ): VillageTarget | null {
    const expeditions = this.deps.village()?.expeditions ?? [];
    const closer = (d: number): boolean =>
      (personD === undefined || d <= personD) && (!draft || d <= draft.distance);
    const passing = this.deps.travellerHit(x, y, project);
    if (passing && closer(passing.distance)) return { kind: 'caravan', key: passing.key };
    const figure = this.deps.villagers()?.pickCaravanFigure(x, y, project) ?? null;
    const own =
      figure && closer(figure.distance) ? expeditionOfFigure(expeditions, figure.key) : null;
    if (own) return { kind: 'caravan', key: ownCaravanKey(own.id) };
    const cart = draft && (personD === undefined || draft.distance < personD) ? draft : null;
    const id = cart?.kind === 'cart' ? cart.cart : null;
    const owner = id === null ? undefined : expeditions.find((e) => e.carts.includes(id));
    return owner ? { kind: 'caravan', key: ownCaravanKey(owner.id) } : null;
  }

  private emit(tile: TileInfo | null): void {
    const same =
      tile === this.hovered ||
      (tile !== null &&
        this.hovered !== null &&
        tile.x === this.hovered.x &&
        tile.y === this.hovered.y);
    if (same) return;
    this.hovered = tile;
    for (const listener of this.hoverListeners) listener(tile);
  }
}
