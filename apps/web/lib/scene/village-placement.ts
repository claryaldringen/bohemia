import '@babylonjs/core/Rendering/outlineRenderer';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import {
  CRAFT_NAMES,
  HUMNO,
  PIER,
  STONE,
  SACRED_BUILDINGS,
  WORKSHOP_PORCH_M,
  dwellingFrame,
  dwellingShape,
  rotatedSquareCorners,
  yardRotation,
  workshopFootprints,
  type DwellingPlot,
  type PlacementCheck,
  type DwellingType,
  type PlannedBuilding,
  type PlotVariant,
  type Position,
  type RoadStretch,
  type SacredBuildingKind,
  type TileCell,
} from '@bohemia/game';
import { setE2EHook } from '../e2e-hooks';
import { withRoadCut } from './road-cut';
import { nextPlotVariant, plotHouse, type PlotSquare } from './homestead-layout';
import { manorPlotOnCell, turnYardSide, yardSideToward } from './manor-yard';
import { sacredStakeLines } from './sacred-layout';
import {
  decalGrid,
  footprintRect,
  localToWorld,
  polygonBounds,
  rectCorners,
  softCoverage,
  stripSegments,
  type Point,
} from './village-layout';
import {
  createDecalMaterial,
  createDecalMesh,
  createStripMesh,
  type HeightFn,
} from './village-meshes';
import type {
  PlacementCost,
  PlacementHandlers,
  PlacementMode,
  PlacementResult,
} from './village-types';
import {
  milirPlace,
  shedOrigin,
  workshopModelKeys,
  type ShedModel,
  type WorkshopModel,
} from './workshop-layout';
import { shapeGhost } from './shaped-model';

/** Krok otáčení obydlí klávesami [ a ] (jako otáčení budovy v 0 A.D.). */
const ROTATE_STEP = Math.PI / 12;
/** Kliknutí = stisk a puštění tlačítka bez tažení (px). */
const CLICK_SLOP_PX = 6;
const OK_COLOR = new Color3(0.3, 0.85, 0.35);
const BAD_COLOR = new Color3(0.92, 0.24, 0.18);
/** Žlutá zásahu do cest – stavbě nebrání, jen upozorní (paths.md – Stavba přes cestu). */
const WARN_COLOR = new Color3(0.98, 0.8, 0.16);
/** Šířka žlutého pásu po ose cesty, kterou by stavba přerušila (m). */
const ROAD_HINT_WIDTH_M = 1.4;
const GHOST_VISIBILITY = 0.6;
/** Polovina šířky značky brány dvora dvorce (m). */
const GATE_HALF_M = 1.5;
const FOOTPRINT_NAMES: Record<DwellingType | SacredBuildingKind, string> = {
  zemnice: 'Zemnice',
  polozemnice: 'Polozemnice',
  vypleteny: 'Vypletený dům',
  srub: 'Srub',
  dvorec: 'Dvorec',
  'dvorec-srub': 'Dvorec',
  idol: 'Modla',
  shrine: 'Svatyně',
};

/** Běžící umisťování ve scéně – obydlí (PlacementController) nebo malování pole (FieldPainter). */
export interface ActivePlacement {
  /** Bod terénu pod kurzorem (null mimo krajinu) a kurzor v px plátna – jednou za snímek. */
  setCursor(point: Point | null, screen: { x: number; y: number } | null): void;
  /** Volá scéna každý snímek. */
  tick(now: number): void;
  /** Potvrdí umístění jako Enter (jen když projde kontrolou). */
  confirm(): void;
  /** Zruší umisťování a ohlásí to (`onCancel`). */
  cancel(): void;
  /** Uklidí bez ohlášení. */
  dispose(): void;
}

/**
 * Stavba s půdorysem u kurzoru – obydlí (volně nebo na pozemku), řemeslná dílna (crafts.md),
 * modla či svatyně (happiness.md) a humno (production-chains.md – Humno).
 */
type FootprintMode = Extract<
  PlacementMode,
  {
    kind:
      'dwelling' | 'plot' | 'manor' | 'sacred' | 'workshop' | 'threshing-floor' | 'pier' | 'quarry';
  }
>;
/** Model ducha: obydlí, dílna nebo milíř uhlíře, modla či svatyně. */
export type GhostType = DwellingType | SacredBuildingKind | WorkshopModel | ShedModel | 'milir';

/**
 * Půdorys stavby u kurzoru v souřadnicích modelu (m): obydlí a dílna s variantou rozměrů podle
 * polohy (population.md – Varianty rozměrů; dílna i s přístřeškem vpředu), modla a svatyně.
 */
function footprintOf(
  mode: FootprintMode,
  position: Position,
  plot: DwellingPlot | null,
): { minX: number; maxX: number; minZ: number; maxZ: number } {
  if (mode.kind === 'sacred') {
    const half = SACRED_BUILDINGS[mode.type].footprintM / 2;
    return { minX: -half, maxX: half, minZ: -half, maxZ: half };
  }
  if (mode.kind === 'quarry') {
    // lom: plocha u skal (fortifications.md – Kámen, Lom jako plocha u skal)
    const half = STONE.quarryArea.sizeM / 2;
    return { minX: -half, maxX: half, minZ: -half, maxZ: half };
  }
  if (mode.kind === 'pier') {
    // molo: od pevného konce na břehu (místní z = 0) k vodě (boats.md – Molo)
    return { minX: -PIER.widthM / 2, maxX: PIER.widthM / 2, minZ: 0, maxZ: PIER.lengthM };
  }
  if (mode.kind === 'threshing-floor') {
    const x = HUMNO.sizeM.x / 2;
    const z = HUMNO.sizeM.z / 2;
    return { minX: -x, maxX: x, minZ: -z, maxZ: z };
  }
  // dvorec: dům dvorce stojí na místě zemnice (trade.md – Dvůr od prvního dne)
  if (mode.kind === 'manor') return footprintRect({ type: 'zemnice', position }, 0);
  const porch = mode.kind === 'workshop' ? WORKSHOP_PORCH_M[mode.craft] : 0;
  return footprintRect({ type: mode.type, position, ...(plot ? { plot } : {}) }, porch);
}
/** Česky pojmenované varianty pozemku pro bublinu u kurzoru. */
const VARIANT_NAMES: Record<PlotVariant, string> = {
  center: 'dům uprostřed',
  'back-left': 'dům vzadu vlevo',
  'back-right': 'dům vzadu vpravo',
  'front-right': 'dům vpředu vpravo',
  'front-left': 'dům vpředu vlevo',
};

export interface PlacementContext {
  scene: Scene;
  canvas: HTMLCanvasElement;
  /** Bod terénu pod pixelem plátna (CSS px), nebo null. */
  pickGround(x: number, y: number): Point | null;
  decalHeight: HeightFn;
  /** Natočení kamery (alpha) – obydlí se poprvé natočí vchodem ke kameře. */
  cameraAlpha(): number;
  /** Políčko krajiny pod bodem (pozemek) se středem a stranou, nebo null mimo krajinu. */
  cellAt(x: number, z: number): (PlotSquare & { cell: TileCell }) | null;
  /**
   * Pozemek natočený o `rotation` (násobek 15°) se středem pod bodem v ukládané podobě
   * (`rotatedPlot` – střed na cm i bez natočení, D96) a jeho čtverec ve světě; null mimo krajinu.
   */
  plotAt(
    x: number,
    z: number,
    rotation: number,
    variant: PlotVariant,
  ): { plot: DwellingPlot; square: PlotSquare } | null;
  ghostModel(type: GhostType): Mesh | null;
  /**
   * Kusy cest vsi, které by stavba po postavení opustila (paths.md – Stavba přes cestu, Náhled
   * u kurzoru) – `stretchesUnderBuilding` v ploše `plannedBlockedAt` z jádra. Bez cest nic.
   */
  roadsUnder?(planned: PlannedBuilding): readonly RoadStretch[];
  /** Pata modelu stavby na místě (obydlí, dílna, milíř, modla, svatyně). */
  baseHeight(type: GhostType, position: Position): number;
  requestRender(): void;
}

/**
 * Umisťování obydlí (a modly či svatyně) jako v 0 A.D.: duch u kurzoru, levé kliknutí postaví, se
 * Shiftem postaví a umisťuje dál další kus; pravé kliknutí nebo Esc zruší. Klávesy [ a ] otáčejí
 * stavbou po 15° – u obydlí na pozemku (polozemnice) celým pozemkem (Martin 18. 10. 2026, varianta
 * a): pozemek má střed pod kurzorem i bez natočení (D96 – Martin 18. 11. 2026), dřív se bez
 * natočení a po 90° přichytil na políčko; Tab (se Shiftem zpět) přepíná variantu, kde na pozemku
 * dům stojí. Enter postaví pod kurzorem. Kurzor nad terénem dodává scéna jednou za snímek
 * (`setCursor`).
 */
export class PlacementController implements ActivePlacement {
  private readonly ghost: Mesh[] = [];
  private readonly materials: Record<'ok' | 'bad' | 'warn', StandardMaterial>;
  private readonly fillMaterials: Record<'ok' | 'bad', StandardMaterial>;
  private cursor: Point | null = null;
  private screen: { x: number; y: number } | null = null;
  private rotation: number;
  private variant: PlotVariant = 'center';
  /** Strana dvora dvorce – index do `YARD_SIDES`, napřed ke kameře. */
  private yardSide = 0;
  /** Natočení pozemku (polozemnice) – začíná v osách krajiny jako dřív. */
  private plotRotation = 0;
  private downs = new Map<number, { x: number; y: number }>();
  private model: Mesh | null = null;
  /** Druhý duch – milíř uhlíře kus od zemnice. */
  private milir: Mesh | null = null;
  /** Duch přístřešku nadzemní dílny. */
  private shed: Mesh | null = null;
  private done = false;
  /** Kolik kusů cest náhled teď vyznačuje žlutě (e2e háček `roadHints`). */
  private roadHints = 0;

  constructor(
    private readonly context: PlacementContext,
    readonly mode: FootprintMode,
    private readonly handlers: PlacementHandlers,
  ) {
    const scene = context.scene;
    const material = (name: string, color: Color3, zOffset: number): StandardMaterial =>
      createDecalMaterial(scene, `village-ghost-${name}`, { emissive: color, zOffset });
    this.materials = {
      ok: material('ok', OK_COLOR, -6),
      bad: material('bad', BAD_COLOR, -6),
      warn: material('warn', WARN_COLOR, -7),
    };
    this.fillMaterials = {
      ok: material('fill-ok', OK_COLOR, -5),
      bad: material('fill-bad', BAD_COLOR, -5),
    };
    // Vchod ke kameře: kamera stojí ve směru (cos α, sin α) od cíle, vchod míří (sin r, cos r).
    this.rotation = Math.PI / 2 - context.cameraAlpha();
    this.yardSide = yardSideToward(context.cameraAlpha());
    context.canvas.addEventListener('pointerdown', this.onPointerDown);
    context.canvas.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('keydown', this.onKeyDown);
    context.canvas.style.cursor = 'crosshair';
    setE2EHook('roadHints', () => this.roadHints);
  }

  /** Bod terénu pod kurzorem (null mimo krajinu) a kurzor v px plátna. */
  setCursor(point: Point | null, screen: { x: number; y: number } | null): void {
    if (this.done) return;
    this.cursor = point;
    this.screen = point ? screen : null;
    this.refresh();
  }

  /** Obydlí se překresluje hned při pohybu kurzoru. */
  tick(): void {}

  /** Postaví obydlí pod kurzorem jako kliknutí (Enter). */
  confirm(): void {
    if (this.cursor) this.place(this.cursor, false);
  }

  /** Zruší umisťování a ohlásí to (`onCancel`). */
  cancel(): void {
    if (this.done) return;
    this.dispose();
    this.handlers.onCancel();
  }

  /** Uklidí ducha a posluchače bez ohlášení. */
  dispose(): void {
    if (this.done) return;
    this.done = true;
    this.context.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.context.canvas.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('keydown', this.onKeyDown);
    this.context.canvas.style.cursor = '';
    setE2EHook('roadHints', undefined);
    this.clearGhost();
    this.model?.setEnabled(false);
    this.milir?.setEnabled(false);
    this.shed?.setEnabled(false);
    for (const m of [...Object.values(this.materials), ...Object.values(this.fillMaterials)])
      m.dispose();
    this.handlers.onPreview?.(null);
    this.context.requestRender();
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    this.downs.set(event.button, { x: event.offsetX, y: event.offsetY });
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    const down = this.downs.get(event.button);
    this.downs.delete(event.button);
    if (!down || Math.hypot(event.offsetX - down.x, event.offsetY - down.y) > CLICK_SLOP_PX) return;
    if (event.button === 0) {
      const point = this.context.pickGround(event.offsetX, event.offsetY);
      if (point) this.place(point, event.shiftKey);
    } else if (event.button === 2) {
      this.cancel();
    }
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    const target = event.target instanceof Element ? event.target : null;
    if (event.ctrlKey || event.metaKey || target?.closest('input, textarea, select')) return;
    if (event.code === 'Escape') {
      event.preventDefault();
      this.cancel();
      return;
    }
    if (event.code === 'BracketLeft' || event.code === 'BracketRight') {
      event.preventDefault();
      const step = event.code === 'BracketRight' ? 1 : -1;
      if (this.mode.kind === 'manor') this.yardSide = turnYardSide(this.yardSide, step);
      else if (this.mode.kind === 'plot') this.plotRotation += step * ROTATE_STEP;
      else this.rotation += step * ROTATE_STEP;
      this.refresh();
    } else if (event.code === 'Tab' && this.mode.kind === 'plot') {
      event.preventDefault();
      this.variant = nextPlotVariant(this.variant, event.shiftKey ? -1 : 1);
      this.refresh();
    } else if (event.code === 'Enter' || event.code === 'NumpadEnter') {
      event.preventDefault();
      this.confirm();
    }
  };

  /**
   * Postaví obydlí na bodě terénu, když projde kontrolou. `keepPlacing` (Shift) – umisťování
   * běží dál a duch se hned ověří znovu (rozhraní už zná právě postavené obydlí).
   */
  private place(point: Point, keepPlacing: boolean): void {
    const result = this.result(point);
    if (!result) {
      this.refresh();
      return;
    }
    if (keepPlacing) {
      this.handlers.onConfirm(result, true);
      this.refresh();
      return;
    }
    this.dispose();
    this.handlers.onConfirm(result);
  }

  /** Prošlé umístění na bodě terénu, nebo null (neprošlo / mimo krajinu). */
  private result(point: Point): PlacementResult | null {
    const mode = this.mode;
    if (mode.kind === 'plot') {
      const plot = this.plot(point);
      if (!plot) return null;
      const check = mode.check(plot);
      if (!check.ok || !check.position) return null;
      return { kind: 'dwelling', type: mode.type, position: check.position, plot };
    }
    if (mode.kind === 'manor') {
      const plot = this.manorPlot(point);
      if (!plot) return null;
      const check = mode.check(plot);
      if (!check.ok || !check.position) return null;
      return { kind: 'manor', position: check.position, plot };
    }
    const position = this.position(point);
    if (mode.kind === 'pier') {
      // natočení k vodě dopočítá kontrola (boats.md – Molo)
      const check = mode.check(position);
      return check.ok ? { kind: 'pier', position: check.position ?? position } : null;
    }
    if (!mode.check(position).ok) return null;
    if (mode.kind === 'workshop') {
      return { kind: 'workshop', craft: mode.craft, type: mode.type, position };
    }
    if (mode.kind === 'threshing-floor') return { kind: 'threshing-floor', position };
    if (mode.kind === 'quarry') return { kind: 'quarry', position };
    return mode.kind === 'sacred'
      ? { kind: 'sacred', type: mode.type, position }
      : { kind: 'dwelling', type: mode.type, position };
  }

  /** Pozemek pod bodem: natočený čtverec (nebo políčko) a vybraná varianta (null mimo krajinu). */
  private plot(point: Point): DwellingPlot | null {
    return this.plotAt(point)?.plot ?? null;
  }

  private plotAt(point: Point): { plot: DwellingPlot; square: PlotSquare } | null {
    return this.context.plotAt(point[0], point[1], normalizeAngle(this.plotRotation), this.variant);
  }

  /** Pozemek dvorce: políčko pod bodem a dvůr na vybrané straně (null mimo krajinu). */
  private manorPlot(point: Point): DwellingPlot | null {
    const at = this.context.cellAt(point[0], point[1]);
    return at ? manorPlotOnCell(at.cell, this.yardSide) : null;
  }

  private position(point: Point): Position {
    return { x: point[0], z: point[1], rotation: normalizeAngle(this.rotation) };
  }

  /** Překreslí ducha podle kurzoru a ohlásí stav rozhraní. */
  private refresh(): void {
    if (this.done) return;
    this.clearGhost();
    this.refreshDwelling(this.mode);
    this.context.requestRender();
  }

  private refreshDwelling(mode: FootprintMode): void {
    // humno zatím nemá model – duch je jen obrys půdorysu (model přinese scéna humna)
    const keys = mode.kind === 'workshop' ? workshopModelKeys(mode.craft, mode.type) : null;
    // dvorec: duch je zemnice na místě domu (první dům dvorce)
    const ghostType: GhostType | null = keys
      ? keys.house
      : mode.kind === 'threshing-floor' || mode.kind === 'quarry' || mode.kind === 'pier'
        ? null
        : mode.kind === 'manor'
          ? 'zemnice'
          : mode.type;
    if (ghostType !== null) this.model ??= this.context.ghostModel(ghostType);
    if (mode.kind === 'workshop' && mode.craft === 'burner') {
      this.milir ??= this.context.ghostModel('milir');
    }
    // nadzemní dílna: vedle domu přístřešek u boční stěny (workshops.md – Ve scéně)
    if (keys?.side) this.shed ??= this.context.ghostModel(keys.side);
    if (!this.cursor) {
      this.model?.setEnabled(false);
      this.milir?.setEnabled(false);
      this.shed?.setEnabled(false);
      this.handlers.onPreview?.(null);
      return;
    }
    let position: Position;
    let plot: DwellingPlot | null = null;
    let check: PlacementCheck & { cost?: PlacementCost | null };
    let label =
      mode.kind === 'workshop'
        ? CRAFT_NAMES[mode.craft]
        : mode.kind === 'threshing-floor'
          ? 'Humno'
          : mode.kind === 'pier'
            ? 'Molo'
            : mode.kind === 'quarry'
              ? 'Lom'
              : mode.kind === 'manor'
                ? 'Dvorec vojvody'
                : FOOTPRINT_NAMES[mode.type];
    if (mode.kind === 'manor') {
      const at = this.context.cellAt(this.cursor[0], this.cursor[1]);
      if (!at) {
        this.model?.setEnabled(false);
        this.handlers.onPreview?.(null);
        return;
      }
      plot = manorPlotOnCell(at.cell, this.yardSide);
      const manorCheck = mode.check(plot);
      check = manorCheck;
      position = manorCheck.position ?? {
        x: at.x,
        z: at.z,
        rotation: yardRotation(plot.cell, plot.yard!),
      };
      // obě políčka (dům a dvůr) – světlejší plocha s obrysem každého
      const [dx, dy] = [plot.yard!.x - plot.cell.x, plot.yard!.y - plot.cell.y];
      const look = check.ok ? 'ok' : 'bad';
      for (const [cx, cz] of [
        [at.x, at.z],
        [at.x + dx * at.size, at.z + dy * at.size],
      ] as const) {
        const half = at.size / 2;
        const corners: Point[] = [
          [cx - half, cz - half],
          [cx + half, cz - half],
          [cx + half, cz + half],
          [cx - half, cz + half],
        ];
        this.addFill(corners, look, 0.18);
        this.addStrip(stripSegments(corners, true, 0.2, 1), look);
      }
      // brána dvora: úsek přes dalekou hranu dvora v ose vchodu domu
      const gate = (offset: number): Point => localToWorld(position, offset, at.size * 1.5);
      this.addStrip(stripSegments([gate(-GATE_HALF_M), gate(GATE_HALF_M)], false, 0.5, 1), look);
    } else if (mode.kind === 'plot') {
      const at = this.plotAt(this.cursor);
      if (!at) {
        this.model?.setEnabled(false);
        this.handlers.onPreview?.(null);
        return;
      }
      const { square } = at;
      plot = at.plot;
      const plotCheck = mode.check(plot);
      check = plotCheck;
      position = plotCheck.position ?? plotHouse(square, this.variant);
      label = `${label} – ${VARIANT_NAMES[this.variant]}`;
      // celý pozemek (políčko, natočený čtverec) – světlejší plocha s obrysem
      const corners: Point[] = rotatedSquareCorners(
        square.x,
        square.z,
        square.size,
        square.rotation ?? 0,
      ).map(([x, z]): Point => [x, z]);
      const look = check.ok ? 'ok' : 'bad';
      this.addFill(corners, look, 0.18);
      this.addStrip(stripSegments(corners, true, 0.2, 1), look);
    } else {
      position = this.position(this.cursor);
      if (mode.kind === 'pier') {
        // molo se natočí k vodě podle kontroly – obrys a ověření stojí na tomto natočení
        const pierCheck = mode.check(position);
        check = pierCheck;
        position = pierCheck.position ?? position;
      } else {
        check = mode.check(position);
      }
    }
    // zásah do cest (paths.md – Stavba přes cestu, Náhled u kurzoru): kusy, které by stavba po
    // postavení opustila, žlutě – stavbě to nebrání, u kurzoru je jen varování
    const planned = plannedOf(mode, position, plot);
    const cut = planned ? (this.context.roadsUnder?.(planned) ?? []) : [];
    for (const stretch of cut) {
      const axis = stretch.points.map((p): Point => [p.x, p.z]);
      this.addStrip(stripSegments(axis, false, ROAD_HINT_WIDTH_M, 1), 'warn');
    }
    this.roadHints = cut.length;
    check = withRoadCut(check, cut.length);
    const look = check.ok ? 'ok' : 'bad';
    const rect = footprintOf(mode, position, plot);
    // dílna: půdorys s přístřeškem vpředu (herní jádro – i s variantou rozměrů)
    const outlines =
      mode.kind === 'workshop'
        ? workshopFootprints(
            mode.craft,
            position,
            dwellingShape({ type: mode.type, position }),
            mode.type,
          ).map((polygon) => polygon.map(([x, z]): Point => [x, z]))
        : [rectCorners(position, rect)];
    for (const corners of outlines) {
      this.addFill(corners, look, 0.35);
      this.addStrip(stripSegments(corners, true, 0.2, 1), look);
    }
    // Šipka před vchodem – kam bude obydlí otevřené (dílna: před přístřeškem); molo ji nemá.
    if (mode.kind !== 'pier') {
      const front = rect.maxZ;
      const tip = localToWorld(position, 0, front + 1.6);
      const left = localToWorld(position, -0.7, front + 0.5);
      const right = localToWorld(position, 0.7, front + 0.5);
      this.addFill([left, tip, right], look, 0.85, 0.1);
    }
    // modla a svatyně: obrys vytyčení (kruh, u svatyně i okvětí příkopu)
    if (mode.kind === 'sacred') {
      for (const line of sacredStakeLines(mode.type)) {
        const world = line.map(([x, z]) => localToWorld(position, x, z));
        this.addStrip(stripSegments(world, false, 0.12, 1), look);
      }
    }
    if (
      this.model &&
      ghostType !== null &&
      mode.kind !== 'threshing-floor' &&
      mode.kind !== 'pier' &&
      mode.kind !== 'quarry'
    ) {
      // duch má tvar varianty u kurzoru (population.md – Varianty rozměrů)
      if (mode.kind === 'manor') {
        shapeGhost(this.model, dwellingFrame({ type: 'zemnice', position }));
      } else if (mode.kind !== 'sacred') {
        shapeGhost(
          this.model,
          dwellingFrame({ type: mode.type, position, ...(plot ? { plot } : {}) }),
        );
      }
      this.model.position.set(position.x, this.context.baseHeight(ghostType, position), position.z);
      this.model.rotation.set(0, position.rotation, 0);
      showGhost(this.model, check.ok);
    }
    if (this.shed && mode.kind === 'workshop') {
      const o = shedOrigin(mode.type, dwellingFrame({ type: mode.type, position }));
      const [sx, sz] = localToWorld(position, o.x, o.z);
      this.shed.position.set(sx, this.context.baseHeight(mode.type, position), sz);
      this.shed.rotation.set(0, position.rotation, 0);
      showGhost(this.shed, check.ok);
    }
    if (this.milir) {
      const milir = milirPlace(position);
      this.milir.position.set(milir.x, this.context.baseHeight('milir', position), milir.z);
      this.milir.rotation.set(0, milir.rotation, 0);
      showGhost(this.milir, check.ok);
    }
    this.handlers.onPreview?.({
      check,
      label,
      screen: this.screen,
      cost: check.ok ? (check.cost ?? null) : null,
    });
  }

  private addFill(polygon: readonly Point[], look: 'ok' | 'bad', alpha: number, soft = 0.3): void {
    const b = polygonBounds(polygon);
    const span = Math.max(b.maxX - b.minX, b.maxZ - b.minZ);
    // Síť nejvýš ≈ 150 × 150 bodů – i obrys přes půl krajiny se překreslí rychle.
    const step = Math.max(0.4, span / 150);
    const grid = decalGrid(
      { minX: b.minX - soft, maxX: b.maxX + soft, minZ: b.minZ - soft, maxZ: b.maxZ + soft },
      step,
      softCoverage(polygon, soft),
    );
    if (grid.indices.length === 0) return;
    const mesh = createDecalMesh(this.context.scene, 'village-ghost-fill', grid, {
      height: this.context.decalHeight,
      lift: 0.08,
      color: [1, 1, 1],
      alpha,
    });
    mesh.material = this.fillMaterials[look];
    mesh.alphaIndex = 10;
    mesh.receiveShadows = false;
    this.ghost.push(mesh);
  }

  private addStrip(segments: Point[][], look: 'ok' | 'bad' | 'warn'): void {
    if (segments.length === 0) return;
    const mesh = createStripMesh(
      this.context.scene,
      'village-ghost-line',
      segments,
      this.context.decalHeight,
      0.12,
    );
    mesh.material = this.materials[look];
    mesh.receiveShadows = false;
    this.ghost.push(mesh);
  }

  private clearGhost(): void {
    for (const mesh of this.ghost) mesh.dispose();
    this.ghost.length = 0;
    this.roadHints = 0;
  }
}

/**
 * Stavba u kurzoru, jak ji zná plocha staveb vsi (`plannedBlockedAt`): obydlí na pozemku i volné,
 * dílna, modla či svatyně, humno. Lom plochu staveb nemá – null.
 */
function plannedOf(
  mode: FootprintMode,
  position: Position,
  plot: DwellingPlot | null,
): PlannedBuilding | null {
  switch (mode.kind) {
    case 'manor':
      return plot ? { kind: 'dwelling', type: 'dvorec', position, plot } : null;
    case 'plot':
      return plot ? { kind: 'dwelling', type: mode.type, position, plot } : null;
    case 'dwelling':
      return { kind: 'dwelling', type: mode.type, position };
    case 'workshop':
      return { kind: 'dwelling', type: mode.type, position, craft: mode.craft };
    case 'sacred':
      return { kind: 'sacred', type: mode.type, position };
    case 'threshing-floor':
      return { kind: 'threshing-floor', position };
    case 'pier':
    case 'quarry':
      return null;
  }
}

/** Průhledný duch modelu zbarvený podle kontroly (zeleně prošlo, červeně ne). */
function showGhost(mesh: Mesh, ok: boolean): void {
  mesh.visibility = GHOST_VISIBILITY;
  mesh.renderOverlay = true;
  mesh.overlayColor = ok ? OK_COLOR : BAD_COLOR;
  mesh.overlayAlpha = 0.35;
  mesh.setEnabled(true);
}

function normalizeAngle(angle: number): number {
  const full = Math.PI * 2;
  return ((angle % full) + full) % full;
}
