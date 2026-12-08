import { describe, expect, it } from 'vitest';
import { withWrecks, wrecksKey, wrecksOf } from '../journey-wrecks';
import type { SceneVillage } from '../village-view-scene-types';

// Co výpravy ve vsi zničily dřív, než se to ves dozví (groups.md 31–35): most padl a obydlí hoří
// ve scéně hned – nikdo nevidí stát stavbu, která už padla nebo hoří.

const village = (): SceneVillage => ({
  dwellings: [
    {
      id: 1,
      type: 'polozemnice',
      position: { x: 10, z: 20, rotation: 0.5 },
      built: true,
      progress: 1,
    },
    { id: 2, type: 'srub', position: { x: 40, z: 20, rotation: 0 }, built: true, progress: 1 },
  ],
  fields: [],
  bridges: [
    {
      id: 7,
      kind: 'wood',
      ends: [
        [0, 0],
        [0, 30],
      ],
      built: true,
      progress: 1,
    },
  ],
});

describe('zničené od výprav ve scéně vsi', () => {
  it('sjednotí zničené všech návštěvníků; nic – null', () => {
    expect(wrecksOf([{}, {}])).toBeNull();
    const w = wrecksOf([
      { wrecks: { bridges: [7], burning: [] } },
      { wrecks: { bridges: [7], burning: [{ id: 1, day: 900 }] } },
    ]);
    expect(w).toEqual({ bridges: [7], burning: [{ id: 1, day: 900 }] });
    expect(wrecksKey(w)).toBe('7|1@900');
  });

  it('most má zbytky pilot, obydlí hoří ode dne zapálení; nic – týž objekt', () => {
    const v = village();
    expect(withWrecks(v, null)).toBe(v);
    const out = withWrecks(v, { bridges: [7], burning: [{ id: 1, day: 900 }] });
    expect(out.bridges?.[0]?.gone).toBe('cut');
    expect(out.fire).toEqual({
      day: 900,
      burning: [{ id: 1, x: 10, z: 20, type: 'polozemnice', rotation: 0.5, started: true }],
    });
  });

  it('požár vsi (kronika) má přednost; shořelé obydlí se přeskočí', () => {
    const v = village();
    v.fire = { day: 901, burning: [{ id: 2, x: 40, z: 20, type: 'srub', rotation: 0 }] };
    expect(withWrecks(v, { bridges: [], burning: [{ id: 1, day: 900 }] }).fire).toBe(v.fire);
    expect(withWrecks(v, { bridges: [], burning: [{ id: 9, day: 900 }] })).toBe(v);
  });
});
