// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import type { Scene } from '@babylonjs/core/scene';
import { SceneLoop } from '../scene-loop';

// Pozastavení smyčky (web-ui.md – Kniha): kniha přes celé okno scénu nekreslí a po zavření ji
// jednou překreslí.

let frames: FrameRequestCallback[];

beforeEach(() => {
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback): number => {
    frames.push(cb);
    return frames.length;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number): void => {
    frames[id - 1] = () => undefined;
  });
});

afterEach(() => vi.unstubAllGlobals());

function create(): { loop: SceneLoop; render: ReturnType<typeof vi.fn> } {
  const render = vi.fn();
  const engine = {
    onContextLostObservable: { add: () => undefined },
    onContextRestoredObservable: { add: () => undefined },
    isDisposed: false,
    beginFrame: () => undefined,
    endFrame: () => undefined,
  } as unknown as AbstractEngine;
  const scene = { render } as unknown as Scene;
  return { loop: new SceneLoop(engine, scene, () => null), render };
}

function runFrame(): void {
  const next = frames.pop();
  frames = [];
  next?.(0);
}

describe('SceneLoop.setPaused', () => {
  it('pozastavená smyčka nevolá snímek a po obnovení překreslí scénu jednou', () => {
    const { loop, render } = create();
    const frame = vi.fn(() => loop.draw(0));
    loop.start(frame);
    runFrame();
    expect(frame).toHaveBeenCalledTimes(1);
    expect(render).toHaveBeenCalledTimes(1);
    loop.setPaused(true);
    expect(loop.isPaused).toBe(true);
    runFrame();
    expect(frame).toHaveBeenCalledTimes(1);
    loop.setPaused(false);
    runFrame();
    expect(frame).toHaveBeenCalledTimes(2);
    expect(render).toHaveBeenCalledTimes(2);
    runFrame();
    expect(render).toHaveBeenCalledTimes(2);
    loop.dispose();
  });
});
