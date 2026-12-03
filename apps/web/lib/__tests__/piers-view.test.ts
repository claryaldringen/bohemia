import { describe, expect, it } from 'vitest';
import { dayIndexOf, foundVillage } from '@bohemia/game';
import { piersOf } from '../village-view-buildings';
import { selectionDetails } from '../selection-details';
import { type SceneVillage, type VillageView } from '../village-view';

// Molo v pohledu na ves, ve výběru a při klikání do scény (boats.md – Molo).

const DAY = dayIndexOf({ year: 602, month: 8, day: 10 });
const AT = { x: 30, z: 5, rotation: 0 };

describe('mola v pohledu na ves', () => {
  it('ves bez mola – bez údaje; hotové molo nese stav a Opustit / Zbourat', () => {
    const s = foundVillage({ seed: 5, day: DAY, dwellingPosition: { x: 0, z: 0, rotation: 0 } });
    expect(piersOf(s, [])).toEqual({});
    s.piers = [{ id: 4, position: AT, builtDay: DAY - 5 }];
    const [pier] = piersOf(s, []).piers!;
    expect(pier).toEqual({
      id: 4,
      built: true,
      progress: 1,
      use: expect.objectContaining({ structure: 'pier', id: 4, state: 'in-use' }),
    });
  });

  it('rozestavěné molo je staveniště bez tlačítek stavby v provozu', () => {
    const s = foundVillage({ seed: 5, day: DAY, dwellingPosition: { x: 0, z: 0, rotation: 0 } });
    s.piers = [{ id: 4, position: AT, builtDay: null }];
    const [pier] = piersOf(s, []).piers!;
    expect(pier).toMatchObject({ id: 4, built: false, progress: 0 });
  });

  it('výběr mola – panel ho dostane jen když je i ve scéně', () => {
    const pier = { id: 4, built: false, progress: 0.4 };
    const view = { piers: [pier], steward: { on: false, built: [] } } as unknown as VillageView;
    const scene = {
      dwellings: [],
      fields: [],
      piers: [{ id: 4, position: AT, built: false, progress: 0.4 }],
    } as unknown as SceneVillage;
    expect(selectionDetails(view, scene, { kind: 'pier', id: 4 })).toEqual({
      kind: 'pier',
      ...pier,
    });
    expect(selectionDetails(view, scene, { kind: 'pier', id: 5 })).toBeNull();
  });
});
