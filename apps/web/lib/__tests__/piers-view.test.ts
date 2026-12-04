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
      moored: 0,
      use: expect.objectContaining({ structure: 'pier', id: 4, state: 'in-use' }),
    });
  });

  it('čluny kotví střídavě u mol v provozu; člun na výpravě nekotví', () => {
    const s = foundVillage({ seed: 5, day: DAY, dwellingPosition: { x: 0, z: 0, rotation: 0 } });
    s.piers = [
      { id: 4, position: AT, builtDay: DAY - 5 },
      { id: 5, position: { ...AT, x: 60 }, builtDay: DAY - 5 },
      { id: 6, position: { ...AT, x: 90 }, builtDay: null },
    ];
    s.boats = [1, 2, 3].map((id) => ({ id, builtDay: DAY - 2 }));
    s.trade = {
      nextId: 2,
      expeditions: [
        {
          id: 1,
          kind: 'market',
          boats: [3],
          days: 2,
          startedDay: DAY,
          porters: 1,
          cost: 2,
          done: 0,
        },
      ] as never,
    };
    const moored = piersOf(s, []).piers!.map((p) => p.moored);
    expect(moored).toEqual([1, 1, 0]);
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
