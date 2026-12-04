import { setE2EHook } from '../e2e-hooks';
import { Constants } from '@babylonjs/core/Engines/constants';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import {
  GRID_TURNS,
  gridCellAt,
  rotationTurn,
  sameGrid,
  squareCenter,
  tileCenterWorld,
  tileOfWorldPoint,
  turnRotation,
  type Landscape,
  type PlannedBuilding,
  type RoadStretch,
  type SquareGrid,
  type TileCell,
} from '@bohemia/game';
import { withRoadCut } from './road-cut';
import {
  CellSelection,
  cellsBoundary,
  gridFrame,
  mergeDecalGrids,
  rectangleCells,
  type CellSquare,
  type StrokeMode,
} from './field-cells';
import { decalGrid, decalGridIn, smoothstep, stripSegments, type Point } from './village-layout';
import {
  createDecalMaterial,
  createDecalMesh,
  createStripMesh,
  type HeightFn,
} from './village-meshes';
import type {
  PlacementHandlers,
  PlacementMode,
  SquaresPreview,
  SquaresVariant,
} from './village-types';

/** Kliknutí = stisk a puštění tlačítka bez tažení (px); delší tah maluje obdélník. */
const CLICK_SLOP_PX = 6;
/** Jak často nejvýš přepočítat náhled pole během tažení (ms). */
const PREVIEW_INTERVAL_MS = 80;
/** Mřížka čtverců kolem kurzoru – poloměr ve čtvercích (dál slábne do ztracena). */
const GRID_RADIUS_CELLS = 7;
/** Bodů sítě obtisku na stranu čtverce – 4 sedí na síť terénu, obtisk leží přesně na něm. */
const DECAL_POINTS_PER_CELL = 4;
const GRID_TEXTURE_PX = 128;
const FILL_ALPHA = 0.4;
const ERASE_ALPHA = 0.3;
/**
 * Obrys výběru prosvítá přes stromy (pole jde i do lesa – fields.md): druhý obrys bez testu
 * hloubky, průsvitný – čtverce pod korunami jsou vidět.
 */
const XRAY_ALPHA = 0.55;
const COLORS = {
  ok: [0.3, 0.85, 0.35],
  bad: [0.92, 0.24, 0.18],
  draw: [0.98, 0.78, 0.3],
  erase: [0.95, 0.95, 0.92],
  warn: [1, 0.55, 0.12],
} as const satisfies Record<string, readonly [number, number, number]>;
type Look = keyof typeof COLORS;

/**
 * Výplň čtverce náhledu: zakázaný červeně; vinice (`sunCells` v náhledu) podle úrody – svah ke
 * slunci zeleně, ostatní žlutě, i když umístění jinak neprojde (důvod je u kurzoru) a před
 * oranžovou výstrahou záboru pole (wine.md – Co hráč vidí, Martin 3. 12. 2026); ostatní stavby:
 * neprošlé žlutě, varované oranžově, jinak zeleně.
 */
export function fillLook(input: {
  blocked: boolean;
  ok: boolean;
  warned: boolean;
  /** Vinice: čtverec je na svahu ke slunci; u ostatních staveb undefined. */
  sun?: boolean;
}): Look {
  if (input.blocked) return 'bad';
  if (input.sun !== undefined) return input.sun ? 'ok' : 'draw';
  return !input.ok ? 'draw' : input.warned ? 'warn' : 'ok';
}

export interface PaintContext {
  scene: Scene;
  canvas: HTMLCanvasElement;
  /** Krajina sídla – převod bodů světa na čtverce (políčka). */
  landscape: Landscape;
  /** Bod terénu pod pixelem plátna (CSS px), nebo null. */
  pickGround(x: number, y: number): Point | null;
  decalHeight: HeightFn;
  requestRender(): void;
  /**
   * Kusy cest vsi, které by ohrada či hřbitov po postavení opustily (paths.md – Stavba přes cestu,
   * Náhled u kurzoru) – jako u stavby pod kurzorem (`PlacementContext.roadsUnder`).
   */
  roadsUnder?(planned: PlannedBuilding): readonly RoadStretch[];
}

type FieldMode = Extract<PlacementMode, { kind: 'squares' }>;

/** Rozběhnutý tah levým tlačítkem – obdélník čtverců od `start` po `end`. */
interface Stroke {
  pointerId: number;
  start: TileCell;
  end: TileCell;
  mode: StrokeMode;
  /** Kde tah začal (px plátna) – do CLICK_SLOP_PX je to kliknutí. */
  from: { x: number; y: number };
  dragged: boolean;
}

/**
 * Malování stavby po čtvercích – pole a další stavby malované jako pole (jako v realtime
 * strategiích); co smí kam, říká `mode.preview`. Stavby, které jde natáčet (pole, sad – fields.md,
 * Natočené stavby), malují ve vlastní mřížce: [ a ] před prvním čtvercem otáčejí mřížku po 15°
 * (natočená mřížka má čtverec pod kurzorem ve středu políčka krajiny), nad stavbou stejného
 * druhu se malování chytí její mřížky a drží ji (rozšíření pole jde jen v jeho mřížce); prvním
 * čtvercem se mřížka zamkne. Myš: levé kliknutí přepne čtverec,
 * levé tažení přidá obdélník čtverců, s Ctrl (na Macu i Cmd) ubere; pravé kliknutí malování
 * zruší (jako v 0 A.D.). Krajina se posouvá prostředním tlačítkem, mezerníkem + tahem, okrajem
 * okna a WASD (levé tažení tu maluje – posun s mezerníkem zařídí kamera, stisk sem nepustí).
 * Enter potvrdí, Esc zruší tah nebo celé malování, Backspace / Ctrl+Z vrátí poslední tah.
 * Kolem kurzoru je vidět mřížka čtverců, vybrané čtverce zelené (pole projde) / žluté
 * (ještě ne) a zakázané červené.
 */
export class FieldPainter {
  private readonly selection = new CellSelection();
  private stroke: Stroke | null = null;
  private rightDown: { x: number; y: number } | null = null;
  private cursorCell: TileCell | null = null;
  private screen: { x: number; y: number } | null = null;
  /** Ctrl / Cmd drží – tah ubírá. */
  private eraseHeld = false;
  private selectionDirty = true;
  private cursorDirty = true;
  private lastPreview = 0;
  private candidate: TileCell[] = [];
  private preview: SquaresPreview | null = null;
  /** Kolik kusů cest náhled teď vyznačuje žlutě (ohrada, hřbitov – e2e háček `roadHints`). */
  private roadCut = 0;
  private selectionMeshes: Mesh[] = [];
  private cursorMeshes: Mesh[] = [];
  private readonly fillMaterial: StandardMaterial;
  private readonly lineMaterials: Record<Look, StandardMaterial>;
  /** Obrys výběru přes stromy – bez testu hloubky (XRAY_ALPHA). */
  private readonly xrayMaterials: Record<Look, StandardMaterial>;
  private readonly gridMaterial: StandardMaterial;
  private readonly gridTexture: RawTexture;
  private done = false;
  /** Mřížka malování (fields.md – Natočené stavby); undefined = mřížka krajiny. */
  private grid: SquareGrid | undefined;
  /** Natočení volné mřížky v krocích po 15° (0–5) – klávesy [ a ]. */
  private freeTurn = 0;
  /** Malování se chytilo mřížky stavby pod kurzorem (nebo vybrané stavby) a drží ji. */
  private adopted = false;
  /** Poslední bod terénu pod kurzorem – volná mřížka se po otočení postaví k němu. */
  private lastPoint: Point | null = null;
  /** Druh stavby (index do `mode.variants`) – ohrada: druh zvířat vybraný v mřížce staveb. */
  private variantIndex = 0;

  constructor(
    private readonly context: PaintContext,
    readonly mode: FieldMode,
    private readonly handlers: PlacementHandlers,
  ) {
    if (mode.variants && mode.variant !== undefined) {
      this.variantIndex = Math.max(
        0,
        mode.variants.findIndex((v) => v.id === mode.variant),
      );
    }
    if (mode.rotatable && mode.grid) {
      this.grid = mode.grid;
      this.freeTurn = (rotationTurn(mode.grid.rotation) ?? 0) % GRID_TURNS;
      this.adopted = true;
    }
    const scene = context.scene;
    this.fillMaterial = createDecalMaterial(scene, 'field-paint-fill', {
      emissive: Color3.White(),
      zOffset: -5,
    });
    const line = (look: Look): StandardMaterial =>
      createDecalMaterial(scene, `field-paint-line-${look}`, {
        emissive: new Color3(...COLORS[look]),
        zOffset: -6,
      });
    this.lineMaterials = {
      ok: line('ok'),
      bad: line('bad'),
      draw: line('draw'),
      erase: line('erase'),
      warn: line('warn'),
    };
    const xray = (look: Look): StandardMaterial => {
      const material = createDecalMaterial(scene, `field-paint-xray-${look}`, {
        emissive: new Color3(...COLORS[look]),
      });
      material.alpha = XRAY_ALPHA;
      material.depthFunction = Constants.ALWAYS;
      material.disableDepthWrite = true;
      return material;
    };
    this.xrayMaterials = {
      ok: xray('ok'),
      bad: xray('bad'),
      draw: xray('draw'),
      erase: xray('erase'),
      warn: xray('warn'),
    };
    this.gridTexture = createGridTexture(scene);
    this.gridMaterial = createDecalMaterial(scene, 'field-paint-grid', {
      emissive: new Color3(0.96, 0.95, 0.88),
      zOffset: -7,
    });
    this.gridMaterial.diffuseTexture = this.gridTexture;
    this.gridMaterial.useAlphaFromDiffuseTexture = true;

    context.canvas.addEventListener('pointerdown', this.onPointerDown);
    context.canvas.addEventListener('pointerup', this.onPointerUp);
    context.canvas.addEventListener('pointercancel', this.onPointerCancel);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    context.canvas.style.cursor = 'crosshair';
  }

  /** Bod terénu pod kurzorem (null mimo krajinu) a kurzor v px plátna – jednou za snímek. */
  setCursor(point: Point | null, screen: { x: number; y: number } | null): void {
    if (this.done) return;
    if (point) {
      this.lastPoint = point;
      if (!this.gridLocked()) this.followGrid(point);
    }
    const cell = point ? this.cellOf(point) : null;
    if (!sameCell(cell, this.cursorCell)) {
      this.cursorCell = cell;
      this.cursorDirty = true;
    }
    this.screen = cell ? screen : null;
    const stroke = this.stroke;
    if (stroke && cell) {
      if (screen && distance(screen, stroke.from) > CLICK_SLOP_PX) stroke.dragged = true;
      if (!sameCell(cell, stroke.end)) {
        stroke.end = cell;
        this.selectionDirty = true;
      }
    }
    this.report();
  }

  /** Volá scéna každý snímek – náhled pole se přepočítá nejvýš po PREVIEW_INTERVAL_MS. */
  tick(now: number): void {
    if (this.done) return;
    if (this.selectionDirty && now - this.lastPreview >= PREVIEW_INTERVAL_MS) {
      this.lastPreview = now;
      this.refreshSelection();
    }
    if (this.cursorDirty) this.refreshCursor();
  }

  /** Potvrdí pole (Enter, tlačítko Potvrdit) – jen když prošlo kontrolou. */
  confirm(): void {
    if (this.done || this.stroke) return;
    if (this.selectionDirty) this.refreshSelection();
    if (this.candidate.length === 0 || !this.preview?.check.ok) return;
    const cells = this.candidate;
    const grid = this.grid;
    const variant = this.variant();
    this.dispose();
    this.handlers.onConfirm({
      kind: 'squares',
      cells,
      ...(grid ? { grid } : {}),
      ...(variant ? { variant: variant.id } : {}),
    });
  }

  /** Druh stavby, který se právě maluje (ohrada – druh zvířat); stavba bez druhů undefined. */
  variant(): SquaresVariant | undefined {
    return this.mode.variants?.[this.variantIndex];
  }

  /** Zruší malování a ohlásí to (`onCancel`). */
  cancel(): void {
    if (this.done) return;
    this.dispose();
    this.handlers.onCancel();
  }

  /** Uklidí meshe a posluchače bez ohlášení. */
  dispose(): void {
    if (this.done) return;
    this.done = true;
    setE2EHook('paintProblems', undefined);
    setE2EHook('roadHints', undefined);
    const canvas = this.context.canvas;
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('pointerup', this.onPointerUp);
    canvas.removeEventListener('pointercancel', this.onPointerCancel);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    canvas.style.cursor = '';
    disposeAll(this.selectionMeshes);
    disposeAll(this.cursorMeshes);
    for (const m of [
      this.fillMaterial,
      this.gridMaterial,
      ...Object.values(this.lineMaterials),
      ...Object.values(this.xrayMaterials),
    ]) {
      m.dispose();
    }
    this.gridTexture.dispose();
    this.handlers.onPreview?.(null);
    this.context.requestRender();
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (event.button === 2) {
      this.rightDown = { x: event.offsetX, y: event.offsetY };
      return;
    }
    if (event.button !== 0) return;
    const cell = this.cellAt(event.offsetX, event.offsetY);
    if (!cell) return;
    try {
      this.context.canvas.setPointerCapture(event.pointerId);
    } catch {
      // bez zachycení tah skončí na okraji plátna – nevadí
    }
    this.stroke = {
      pointerId: event.pointerId,
      start: cell,
      end: cell,
      mode: event.ctrlKey || event.metaKey ? 'remove' : 'add',
      from: { x: event.offsetX, y: event.offsetY },
      dragged: false,
    };
    this.markSelection();
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (event.button === 2) {
      const down = this.rightDown;
      this.rightDown = null;
      if (!down || distance(down, { x: event.offsetX, y: event.offsetY }) > CLICK_SLOP_PX) return;
      this.cancel();
      return;
    }
    const stroke = this.stroke;
    if (event.button !== 0 || !stroke) return;
    this.endStroke();
    const at = { x: event.offsetX, y: event.offsetY };
    const end = this.cellAt(at.x, at.y) ?? stroke.end;
    if (!stroke.dragged && distance(at, stroke.from) <= CLICK_SLOP_PX) {
      if (stroke.mode === 'remove') this.selection.apply([stroke.start], 'remove');
      else this.selection.toggle(stroke.start);
    } else {
      this.selection.apply(rectangleCells(stroke.start, end), stroke.mode);
    }
    this.markSelection();
  };

  private readonly onPointerCancel = (): void => {
    if (!this.stroke) return;
    this.endStroke();
    this.markSelection();
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('input, textarea, select')) return;
    if (event.key === 'Control' || event.key === 'Meta') {
      this.setErase(true);
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.code === 'KeyZ') {
      event.preventDefault();
      this.undo();
      return;
    }
    if (event.ctrlKey || event.metaKey) return;
    switch (event.code) {
      case 'BracketLeft':
      case 'BracketRight':
        event.preventDefault();
        this.turn(event.code === 'BracketRight' ? 1 : -1);
        return;
      case 'Escape':
        event.preventDefault();
        if (this.stroke) {
          this.endStroke();
          this.markSelection();
        } else {
          this.cancel();
        }
        return;
      case 'Enter':
      case 'NumpadEnter':
        event.preventDefault();
        this.confirm();
        return;
      case 'Backspace':
        event.preventDefault();
        this.undo();
        return;
    }
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    if (event.key === 'Control' || event.key === 'Meta') this.setErase(false);
  };

  private readonly onBlur = (): void => {
    this.setErase(false);
  };

  private setErase(held: boolean): void {
    if (this.eraseHeld === held) return;
    this.eraseHeld = held;
    this.cursorDirty = true;
  }

  private endStroke(): void {
    const stroke = this.stroke;
    this.stroke = null;
    if (!stroke) return;
    try {
      this.context.canvas.releasePointerCapture(stroke.pointerId);
    } catch {
      // zachycení už skončilo samo
    }
  }

  private undo(): void {
    if (this.stroke || !this.selection.undo()) return;
    this.markSelection();
  }

  private markSelection(): void {
    this.selectionDirty = true;
    this.cursorDirty = true;
    this.lastPreview = 0;
  }

  private cellAt(x: number, y: number): TileCell | null {
    const point = this.context.pickGround(x, y);
    return point ? this.cellOf(point) : null;
  }

  /** Čtverec mřížky malování pod bodem terénu; mimo krajinu null. */
  private cellOf(point: Point): TileCell | null {
    const l = this.context.landscape;
    if (!this.grid) return tileOfWorldPoint(l, point[0], point[1]);
    const cell = gridCellAt(l, this.grid, point[0], point[1]);
    const center = squareCenter(l, this.grid, cell);
    return tileOfWorldPoint(l, center.x, center.z) ? cell : null;
  }

  private square(cell: TileCell): CellSquare {
    const l = this.context.landscape;
    const center = squareCenter(l, this.grid, cell);
    return {
      cell,
      x: center.x,
      z: center.z,
      size: l.cellSizeM,
      ...(this.grid ? { rotation: this.grid.rotation } : {}),
    };
  }

  /** Mřížka se zamkne prvním čtvercem (výběr nebo rozběhnutý tah). */
  private gridLocked(): boolean {
    return this.stroke !== null || this.selection.count > 0;
  }

  /**
   * Mřížka podle kurzoru (jen nezamčená, jen stavba, kterou jde natáčet): nad stavbou stejného
   * druhu její mřížka (drží se i mimo ni – rozšíření), jinak volná mřížka s natočením `freeTurn`
   * a čtvercem pod kurzorem ve středu políčka krajiny.
   */
  private followGrid(point: Point): void {
    if (!this.mode.rotatable) return;
    const found = this.mode.gridAt?.(point[0], point[1], this.variant()?.id);
    if (found !== null && found !== undefined) {
      this.adopted = true;
      this.freeTurn = (rotationTurn(found.rotation) ?? 0) % GRID_TURNS;
      this.setGrid(found);
      return;
    }
    if (found === undefined && this.mode.gridAt) {
      // stavba v mřížce krajiny
      this.adopted = true;
      this.freeTurn = 0;
      this.setGrid(undefined);
      return;
    }
    if (this.adopted) return;
    this.setGrid(this.freeGrid(point));
  }

  /** Volná mřížka u bodu: natočení `freeTurn`, čtverec (0, 0) ve středu políčka pod bodem. */
  private freeGrid(point: Point): SquareGrid | undefined {
    if (this.freeTurn === 0) return undefined;
    const l = this.context.landscape;
    const tile = tileOfWorldPoint(l, point[0], point[1]);
    if (!tile) return this.grid;
    const center = tileCenterWorld(l, tile.x, tile.y);
    return { x: center.x, z: center.z, rotation: turnRotation(this.freeTurn) };
  }

  /** [ a ]: natočí mřížku po 15° – jen než se namaluje první čtverec. */
  private turn(step: number): void {
    if (!this.mode.rotatable || this.gridLocked()) return;
    this.freeTurn = (((this.freeTurn + step) % GRID_TURNS) + GRID_TURNS) % GRID_TURNS;
    this.adopted = false;
    if (this.lastPoint) this.setGrid(this.freeGrid(this.lastPoint));
    const cell = this.lastPoint ? this.cellOf(this.lastPoint) : null;
    this.cursorCell = cell;
    this.cursorDirty = true;
  }

  private setGrid(grid: SquareGrid | undefined): void {
    if (sameGrid(grid, this.grid)) return;
    this.grid = grid;
    this.cursorCell = null;
    this.cursorDirty = true;
  }

  /** Výběr po rozběhnutém tahu, jeho kontrola a obtisky. */
  private refreshSelection(): void {
    this.selectionDirty = false;
    const stroke = this.stroke;
    const strokeCells = stroke ? rectangleCells(stroke.start, stroke.end) : [];
    this.candidate = stroke
      ? this.selection.preview(strokeCells, stroke.mode)
      : this.selection.cells();
    this.preview =
      this.candidate.length > 0
        ? this.mode.preview(this.candidate, this.grid, this.variant()?.id)
        : null;

    disposeAll(this.selectionMeshes);
    this.roadCut = 0;
    setE2EHook('roadHints', () => this.roadCut);
    const ok = this.preview?.check.ok ?? false;
    const blocked = new Set((this.preview?.blockedCells ?? []).map((c) => cellKey(c)));
    const warned = new Set((this.preview?.warningCells ?? []).map((c) => cellKey(c)));
    const sunny = this.preview?.sunCells
      ? new Set(this.preview.sunCells.map((c) => cellKey(c)))
      : null;
    const squares = this.candidate.map((cell) => this.square(cell));
    const fills = squares.map((s): { square: CellSquare; look: Look; alpha: number } => {
      const key = cellKey(s.cell);
      const look = fillLook({
        blocked: blocked.has(key),
        ok,
        warned: warned.has(key),
        ...(sunny ? { sun: sunny.has(key) } : {}),
      });
      return { square: s, look, alpha: FILL_ALPHA };
    });
    if (stroke?.mode === 'remove') {
      for (const cell of strokeCells) {
        if (this.selection.has(cell)) {
          fills.push({ square: this.square(cell), look: 'erase', alpha: ERASE_ALPHA });
        }
      }
    }
    if (fills.length > 0) this.selectionMeshes.push(this.fillMesh(fills));
    if (squares.length > 0) {
      const look: Look = ok ? 'ok' : blocked.size > 0 ? 'bad' : 'draw';
      const boundary = cellsBoundary(squares);
      this.selectionMeshes.push(this.lineMesh('field-paint-outline', boundary, look, 0.35));
      const xray = this.lineMesh('field-paint-xray', boundary, look, 0.35);
      xray.material = this.xrayMaterials[look];
      xray.alphaIndex = 12;
      this.selectionMeshes.push(xray);
      // opevnění (fortifications.md – Rozhraní): obrys se zakulacenými rohy a pás, brány na cestách
      const fort = this.preview?.outline;
      if (fort && fort.length > 0) {
        const lines = fort.map((line) => line.map(([x, z]): Point => [x, z]));
        this.selectionMeshes.push(this.lineMesh('field-paint-fort', lines, look, 0.5));
        const gates = (this.preview?.gates ?? []).map((line) =>
          line.map(([x, z]): Point => [x, z]),
        );
        if (gates.length > 0) {
          this.selectionMeshes.push(this.lineMesh('field-paint-gates', gates, 'erase', 1.6));
        }
      }
      // místo problému (zatarasená branka, stavba, voda) – červeně, i skrz terén
      const problem = (this.preview?.problem ?? []).map((line) =>
        line.map(([x, z]): Point => [x, z]),
      );
      setE2EHook('paintProblems', () => problem.length);
      // zásah do cest (ohrada, hřbitov): kusy, které by stavba opustila, žlutě – jen varování
      const blocks = this.mode.blocks;
      const cut = blocks ? (this.context.roadsUnder?.({ kind: blocks, squares }) ?? []) : [];
      this.roadCut = cut.length;
      if (cut.length > 0) {
        const axes = cut.map((stretch) => stretch.points.map((p): Point => [p.x, p.z]));
        this.selectionMeshes.push(this.lineMesh('field-paint-road-cut', axes, 'warn', 1.4));
      }
      if (problem.length > 0) {
        this.selectionMeshes.push(this.lineMesh('field-paint-problem', problem, 'bad', 0.7));
        const xray = this.lineMesh('field-paint-problem-xray', problem, 'bad', 0.7);
        xray.material = this.xrayMaterials.bad;
        xray.alphaIndex = 12;
        this.selectionMeshes.push(xray);
      }
    }
    if (stroke && (stroke.dragged || !sameCell(stroke.start, stroke.end))) {
      const look: Look = stroke.mode === 'remove' ? 'bad' : 'erase';
      const rect = cellsBoundary(strokeCells.map((c) => this.square(c)));
      this.selectionMeshes.push(this.lineMesh('field-paint-stroke', rect, look, 0.25));
    }
    this.report();
    this.context.requestRender();
  }

  /** Mřížka kolem kurzoru a obrys čtverce pod ním. */
  private refreshCursor(): void {
    this.cursorDirty = false;
    disposeAll(this.cursorMeshes);
    const cell = this.cursorCell;
    if (cell) {
      this.cursorMeshes.push(this.gridMesh(cell));
      if (!this.stroke) {
        const look: Look = this.eraseHeld || this.selection.has(cell) ? 'bad' : 'erase';
        const hover = cellsBoundary([this.square(cell)]);
        this.cursorMeshes.push(this.lineMesh('field-paint-hover', hover, look, 0.3));
      }
    }
    this.context.requestRender();
  }

  /** Ohlásí rozhraní kontrolu, popisek a kurzor pro bublinu. */
  private report(): void {
    if (this.done) return;
    const preview = this.preview;
    // Prázdný výběr není chyba – bez důvodu (rozhraní pak u kurzoru nic neukáže).
    const variant = this.variant();
    // ohrada či hřbitov přes cestu: varování u kurzoru (stavbě nebrání)
    const check = withRoadCut(preview?.check ?? { ok: false, reason: null }, this.roadCut);
    this.handlers.onPreview?.({
      check,
      label: preview?.label ?? '',
      screen: this.screen,
      cost: preview?.check.ok ? (preview.cost ?? null) : null,
      ...(variant ? { variant } : {}),
    });
  }

  private fillMesh(fills: { square: CellSquare; look: Look; alpha: number }[]): Mesh {
    const { grid, colors } = mergeDecalGrids(
      fills.map(({ square, look, alpha }) => {
        const half = square.size / 2;
        // natočený čtverec: síť v rovném prostoru jeho mřížky (field-cells.ts – GridFrame)
        const frame = gridFrame(square);
        return {
          grid: decalGridIn(
            frame.rotated ? frame.toWorld : null,
            {
              minX: square.x - half,
              maxX: square.x + half,
              minZ: square.z - half,
              maxZ: square.z + half,
            },
            square.size / DECAL_POINTS_PER_CELL,
            () => 1,
          ),
          color: COLORS[look],
          alpha,
        };
      }),
    );
    const mesh = createDecalMesh(this.context.scene, 'field-paint-fill', grid, {
      height: this.context.decalHeight,
      lift: 0.09,
      color: (_x, _z, v) => [colors[v * 3]!, colors[v * 3 + 1]!, colors[v * 3 + 2]!],
    });
    mesh.material = this.fillMaterial;
    mesh.alphaIndex = 10;
    mesh.receiveShadows = false;
    return mesh;
  }

  private lineMesh(name: string, lines: Point[][], look: Look, width: number): Mesh {
    const mesh = createStripMesh(
      this.context.scene,
      name,
      lines.flatMap((line) => stripSegments(line, false, width, 1.5)),
      this.context.decalHeight,
      0.13,
    );
    mesh.material = this.lineMaterials[look];
    mesh.receiveShadows = false;
    return mesh;
  }

  /** Mřížka čtverců kolem kurzoru – čáry z textury, ke kraji slábne. */
  private gridMesh(center: TileCell): Mesh {
    if (this.grid) return this.turnedGridMesh(center);
    const l = this.context.landscape;
    const size = l.cellSizeM;
    const half = (l.size * size) / 2;
    const from = (v: number): number => Math.max(0, v - GRID_RADIUS_CELLS);
    const to = (v: number): number => Math.min(l.size, v + GRID_RADIUS_CELLS + 1);
    const c = tileCenterWorld(l, center.x, center.y);
    const reach = GRID_RADIUS_CELLS * size;
    const grid = decalGrid(
      {
        minX: -half + from(center.x) * size,
        maxX: -half + to(center.x) * size,
        minZ: -half + from(center.y) * size,
        maxZ: -half + to(center.y) * size,
      },
      size / DECAL_POINTS_PER_CELL,
      (x, z) => 1 - smoothstep(reach * 0.35, reach, Math.hypot(x - c.x, z - c.z)),
    );
    const mesh = createDecalMesh(this.context.scene, 'field-paint-grid', grid, {
      height: this.context.decalHeight,
      lift: 0.1,
      color: [1, 1, 1],
      alpha: 0.7,
      uv: (x, z) => [(x + half) / size, (z + half) / size],
    });
    mesh.material = this.gridMaterial;
    mesh.alphaIndex = 11;
    mesh.receiveShadows = false;
    return mesh;
  }

  /** Mřížka natočené stavby kolem kurzoru – v rovném prostoru mřížky, čáry z textury. */
  private turnedGridMesh(center: TileCell): Mesh {
    const square = this.square(center);
    const frame = gridFrame(square);
    const size = square.size;
    const reach = GRID_RADIUS_CELLS * size;
    const span = (GRID_RADIUS_CELLS + 0.5) * size;
    const grid = decalGridIn(
      frame.toWorld,
      {
        minX: square.x - span,
        maxX: square.x + span,
        minZ: square.z - span,
        maxZ: square.z + span,
      },
      size / DECAL_POINTS_PER_CELL,
      (u, v) => 1 - smoothstep(reach * 0.35, reach, Math.hypot(u - square.x, v - square.z)),
    );
    const mesh = createDecalMesh(this.context.scene, 'field-paint-grid', grid, {
      height: this.context.decalHeight,
      lift: 0.1,
      color: [1, 1, 1],
      alpha: 0.7,
      uv: (x, z) => {
        const [u, v] = frame.toSpace(x, z);
        return [(u - square.x) / size + 0.5, (v - square.z) / size + 0.5];
      },
    });
    mesh.material = this.gridMaterial;
    mesh.alphaIndex = 11;
    mesh.receiveShadows = false;
    return mesh;
  }
}

/** Textura jednoho čtverce mřížky: tenká čára po okraji (opakuje se přes celou mřížku). */
function createGridTexture(scene: Scene): RawTexture {
  const n = GRID_TEXTURE_PX;
  const data = new Uint8Array(n * n * 4);
  const edge = (i: number): number =>
    i === 0 || i === n - 1 ? 255 : i === 1 || i === n - 2 ? 90 : 0;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      data.set([255, 255, 255, Math.max(edge(x), edge(y))], (y * n + x) * 4);
    }
  }
  const texture = RawTexture.CreateRGBATexture(
    data,
    n,
    n,
    scene,
    true,
    false,
    Texture.TRILINEAR_SAMPLINGMODE,
  );
  texture.name = 'field-paint-grid-texture';
  texture.wrapU = Texture.WRAP_ADDRESSMODE;
  texture.wrapV = Texture.WRAP_ADDRESSMODE;
  texture.hasAlpha = true;
  texture.anisotropicFilteringLevel = 8;
  return texture;
}

function cellKey(cell: TileCell): string {
  return `${cell.x},${cell.y}`;
}

function sameCell(a: TileCell | null, b: TileCell | null): boolean {
  return a === b || (a !== null && b !== null && a.x === b.x && a.y === b.y);
}

function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function disposeAll(meshes: Mesh[]): void {
  for (const mesh of meshes) mesh.dispose();
  meshes.length = 0;
}
