// Umisťování mostu ve scéně (bridges.md – Umístění; web-ui.md – Katalog staveb): klik na vodní tok,
// osa kolmo k toku natočená klávesami [ a ] (nejvýš o `turnMaxDeg`), duch je hotový most na místě
// (`bridge-layout.ts`) a obrys jeho pásu zeleně či červeně. Konce na březích a kontrolu dopočítává
// jádro (`bridgeSpanAt`, `checkBridgePlacement` – `mode.check`), tady jen kurzor a klávesy. Důvod,
// proč most nejde, a cena jdou do náhledu (`onPreview`) – bublina u kurzoru.
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { bridgeFootprint, type PlacementCheck } from '@bohemia/game';
import type { SceneBridge } from '../village-view';
import { stripSegments, type Point } from './village-layout';
import { createDecalMaterial, createStripMesh, type HeightFn } from './village-meshes';
import type { ActivePlacement } from './village-placement';
import type {
  PlacementCost,
  PlacementHandlers,
  PlacementMode,
  PlacementResult,
} from './village-types';

/** Kliknutí = stisk a puštění tlačítka bez tažení (px). */
const CLICK_SLOP_PX = 6;
const OK_COLOR = new Color3(0.3, 0.85, 0.35);
const BAD_COLOR = new Color3(0.92, 0.24, 0.18);
/** Průhlednost ducha – jako duch obydlí (`village-placement.ts`). */
const GHOST_VISIBILITY = 0.6;

type BridgeMode = Extract<PlacementMode, { kind: 'bridge' }>;

export interface BridgePlaceContext {
  scene: Scene;
  canvas: HTMLCanvasElement;
  pickGround(x: number, y: number): Point | null;
  decalHeight: HeightFn;
  /** Duch hotového mostu `bridge` (`VillageRenderer.bridgeGhost`); volající ho uklidí. */
  ghostBridge(bridge: SceneBridge): Mesh | null;
  requestRender(): void;
}

export class BridgePlacer implements ActivePlacement {
  private turnDeg = 0;
  private cursor: Point | null = null;
  private screen: { x: number; y: number } | null = null;
  private check: ReturnType<BridgeMode['check']> | null = null;
  private shownKey = '';
  private ghost: Mesh | null = null;
  private strip: Mesh | null = null;
  private readonly lines: Record<'ok' | 'bad', StandardMaterial>;
  private downs = new Map<number, { x: number; y: number }>();
  private done = false;

  constructor(
    private readonly context: BridgePlaceContext,
    readonly mode: BridgeMode,
    private readonly handlers: PlacementHandlers,
  ) {
    const scene = context.scene;
    this.lines = {
      ok: createDecalMaterial(scene, 'bridge-ghost-ok', { emissive: OK_COLOR, zOffset: -6 }),
      bad: createDecalMaterial(scene, 'bridge-ghost-bad', { emissive: BAD_COLOR, zOffset: -6 }),
    };
    context.canvas.addEventListener('pointerdown', this.onPointerDown);
    context.canvas.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('keydown', this.onKeyDown);
    context.canvas.style.cursor = 'crosshair';
  }

  setCursor(point: Point | null, screen: { x: number; y: number } | null): void {
    if (this.done) return;
    this.cursor = point;
    this.screen = point ? screen : null;
    this.refresh();
  }

  tick(): void {
    // náhled se přepočítá při změně kurzoru nebo natočení – nic se nehýbe samo
  }

  confirm(): void {
    if (this.done || !this.cursor) return;
    const result = this.result(this.cursor);
    if (!result) return;
    this.dispose();
    this.handlers.onConfirm(result);
  }

  cancel(): void {
    if (this.done) return;
    this.dispose();
    this.handlers.onCancel();
  }

  dispose(): void {
    if (this.done) return;
    this.done = true;
    const canvas = this.context.canvas;
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('keydown', this.onKeyDown);
    canvas.style.cursor = '';
    this.clear();
    this.lines.ok.dispose();
    this.lines.bad.dispose();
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
    } else if (event.code === 'BracketLeft' || event.code === 'BracketRight') {
      // natočení po `turnStepDeg`, nejvýš `turnMaxDeg` na obě strany (šikmý most je delší)
      event.preventDefault();
      const step = (event.code === 'BracketRight' ? 1 : -1) * this.mode.turnStepDeg;
      const max = this.mode.turnMaxDeg;
      this.turnDeg = Math.min(max, Math.max(-max, this.turnDeg + step));
      this.refresh();
    } else if (event.code === 'Enter' || event.code === 'NumpadEnter') {
      event.preventDefault();
      this.confirm();
    }
  };

  /** Prošlé umístění na bodě terénu, nebo null (neprošlo / bez mostu). */
  private result(point: Point): BridgeResult | null {
    const check = this.mode.check(point[0], point[1], this.turnDeg);
    if (!check.ok || !check.span) return null;
    return {
      kind: 'bridge',
      bridge: this.mode.bridge,
      x: point[0],
      z: point[1],
      turnDeg: this.turnDeg,
      ends: check.span.ends,
    };
  }

  private place(point: Point, keepPlacing: boolean): void {
    const result = this.result(point);
    if (!result) {
      this.refresh();
      return;
    }
    if (keepPlacing) {
      this.handlers.onConfirm(result, true);
      this.shownKey = '';
      this.refresh();
      return;
    }
    this.dispose();
    this.handlers.onConfirm(result);
  }

  /** Kontrola, náhled u kurzoru a duch – duch se staví znovu jen při jiné poloze či natočení. */
  private refresh(): void {
    const point = this.cursor;
    if (!point) {
      this.clear();
      this.shownKey = '';
      this.check = null;
      this.handlers.onPreview?.(null);
      this.context.requestRender();
      return;
    }
    const key = `${point[0].toFixed(2)},${point[1].toFixed(2)},${this.turnDeg}`;
    if (key !== this.shownKey) {
      this.check = this.mode.check(point[0], point[1], this.turnDeg);
      this.draw(this.check);
      this.shownKey = key;
    }
    const check: PlacementCheck & { cost?: PlacementCost | null } = this.check ?? {
      ok: false,
      reason: null,
    };
    this.handlers.onPreview?.({
      check,
      label: '',
      screen: this.screen,
      cost: check.ok ? (check.cost ?? null) : null,
    });
  }

  private draw(check: ReturnType<BridgeMode['check']>): void {
    this.clear();
    const span = check.span;
    if (!span) {
      this.context.requestRender();
      return;
    }
    const { scene, decalHeight } = this.context;
    const ghost = this.context.ghostBridge({
      id: -1,
      kind: this.mode.bridge,
      ends: span.ends,
      built: true,
      progress: 1,
    });
    if (ghost) {
      ghost.isPickable = false;
      ghost.visibility = GHOST_VISIBILITY;
      ghost.renderOverlay = true;
      ghost.overlayColor = check.ok ? OK_COLOR : BAD_COLOR;
      ghost.overlayAlpha = 0.35;
      const material = new StandardMaterial('bridge-ghost', scene);
      material.specularColor = Color3.Black();
      material.backFaceCulling = false;
      ghost.material = material;
      this.ghost = ghost;
    }
    // obrys pásu mostu – to, co zabírá, a co se vyklízí na březích
    const outline = bridgeFootprint(span.ends).map(([x, z]): Point => [x, z]);
    const strip = createStripMesh(
      scene,
      'bridge-ghost-footprint',
      stripSegments(outline, true, 0.25, 1),
      decalHeight,
      0.12,
    );
    strip.material = this.lines[check.ok ? 'ok' : 'bad'];
    strip.receiveShadows = false;
    strip.isPickable = false;
    this.strip = strip;
    this.context.requestRender();
  }

  private clear(): void {
    this.ghost?.material?.dispose();
    this.ghost?.dispose();
    this.strip?.dispose();
    this.ghost = null;
    this.strip = null;
  }
}

type BridgeResult = Extract<PlacementResult, { kind: 'bridge' }>;
