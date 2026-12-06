import { describe, expect, it } from 'vitest';
import type { SceneVillage } from '../../village-view';
import { targetFocusPoint, type FocusSources } from '../focus-point';

const CELL = 15;
const village: SceneVillage = {
  dwellings: [
    { id: 1, type: 'zemnice', position: { x: 4, z: -6, rotation: 0 }, built: true, progress: 1 },
  ],
  fields: [
    {
      id: 3,
      parts: [
        { cell: { x: 2, y: 0 }, x: 37.5, z: 7.5, size: CELL, stage: 'sown' },
        { cell: { x: 3, y: 0 }, x: 52.5, z: 7.5, size: CELL, stage: 'sown' },
      ],
    },
  ],
};

/** Zdroje poloh: člověk 5 na (10, 20), muž 9 výpravy vsi „v2“ na (-30, 40), spřežení 0 a vůz 4. */
const sources: FocusSources = {
  village,
  logPiles: [],
  personAt: (id, villageId) =>
    id === 5 && villageId === undefined
      ? { x: 10, z: 20 }
      : id === 9 && villageId === 'v2'
        ? { x: -30, z: 40 }
        : null,
  draftAt: (draft) =>
    draft.kind === 'team' && draft.team === 0
      ? { x: 70, z: 80 }
      : draft.kind === 'cart' && draft.cart === 4
        ? { x: -5, z: -5 }
        : null,
};

describe('targetFocusPoint – kam se podívat na cíl vybraný z panelu', () => {
  it('člověk: kde právě je jeho postava (i muž výpravy jiné vsi)', () => {
    expect(targetFocusPoint({ kind: 'person', id: 5 }, sources)).toEqual({ x: 10, z: 20 });
    expect(targetFocusPoint({ kind: 'person', id: 9, villageId: 'v2' }, sources)).toEqual({
      x: -30,
      z: 40,
    });
    expect(targetFocusPoint({ kind: 'person', id: 9 }, sources)).toBeNull();
  });

  it('skupina lidí: první člen, jehož postava je ve scéně', () => {
    expect(targetFocusPoint({ kind: 'people', ids: [7, 5, 6] }, sources)).toEqual({
      x: 10,
      z: 20,
    });
    expect(targetFocusPoint({ kind: 'people', ids: [7, 8] }, sources)).toBeNull();
  });

  it('spřežení a vůz: kde právě jedou', () => {
    expect(targetFocusPoint({ kind: 'plough-team', team: 0 }, sources)).toEqual({ x: 70, z: 80 });
    expect(targetFocusPoint({ kind: 'cart', id: 4 }, sources)).toEqual({ x: -5, z: -5 });
    expect(targetFocusPoint({ kind: 'cart', id: 1 }, sources)).toBeNull();
  });

  it('obydlí: střed stavby; zaniklé nic', () => {
    expect(targetFocusPoint({ kind: 'dwelling', id: 1 }, sources)).toEqual({ x: 4, z: -6 });
    expect(targetFocusPoint({ kind: 'dwelling', id: 2 }, sources)).toBeNull();
  });

  it('ostatní stavby: střed jejich obrysu (pole ze dvou čtverců)', () => {
    expect(targetFocusPoint({ kind: 'field', id: 3 }, sources)).toEqual({ x: 45, z: 7.5 });
    expect(targetFocusPoint({ kind: 'field', id: 99 }, sources)).toBeNull();
  });

  it('bez vsi ve scéně jen pohyblivé cíle', () => {
    const empty = { ...sources, village: null };
    expect(targetFocusPoint({ kind: 'person', id: 5 }, empty)).toEqual({ x: 10, z: 20 });
    expect(targetFocusPoint({ kind: 'field', id: 3 }, empty)).toBeNull();
  });
});
