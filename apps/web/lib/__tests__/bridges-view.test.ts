import { describe, expect, it } from 'vitest';
import {
  BRIDGE_TURN_MAX_DEG,
  dayIndexOf,
  foundVillage,
  generateAcceptedLandscape,
  standingBridges,
  watercourses,
  type Landscape,
  type PlacementVillage,
} from '@bohemia/game';
import { BUILD_ITEMS, buildItem, buildItemForKey } from '../build-items';
import { selectionDetails } from '../selection-details';
import { bridgesOf } from '../village-view-buildings';
import { sceneBridges, placementVillageFromScene } from '../village-view-scene';
import { type SceneVillage, type VillageView } from '../village-view';

// Most v nabídce staveb, v pohledu na ves, ve výběru a v datech scény (bridges.md).

const DAY = dayIndexOf({ year: 852, month: 8, day: 10 });
const ENDS: [[number, number], [number, number]] = [
  [10, 20],
  [30, 20],
];
const village = () =>
  foundVillage({ seed: 5, day: DAY, dwellingPosition: { x: 0, z: 0, rotation: 0 } });
const key = (code: string) => ({
  code,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
});

describe('most v nabídce staveb', () => {
  it('dřevěný a kamenný most: zkratky 8 a 9, ikony a název', () => {
    expect(buildItemForKey(key('Digit8'))).toMatchObject({
      kind: 'bridge',
      icon: 'most',
      hotkeyLabel: '8',
      placement: 'bridge',
      bridge: 'wood',
    });
    expect(buildItemForKey(key('Digit9'))).toMatchObject({
      kind: 'stone-bridge',
      icon: 'most-kamenny',
      hotkeyLabel: '9',
      bridge: 'stone',
    });
    expect(BUILD_ITEMS.filter((i) => i.placement === 'bridge')).toHaveLength(2);
  });

  it('zkratky nejsou obsazené jiným tlačítkem', () => {
    for (const code of ['Digit8', 'Digit9']) {
      expect(BUILD_ITEMS.filter((i) => i.hotkey === code)).toHaveLength(1);
    }
  });

  describe('kontrola u kurzoru na krajině s potokem', () => {
    const landscape: Landscape = generateAcceptedLandscape(42).landscape;
    const empty: PlacementVillage = { dwellings: [], constructions: [], parts: [] };
    const mid = (() => {
      const points = watercourses(landscape)[0]!.line.points;
      return points[Math.floor(points.length / 2)]!;
    })();

    it('klik na vodu: most s konci na březích a cenou; dřevěný stojí práci a klády', () => {
      const wood = buildItem('bridge');
      if (wood.placement !== 'bridge') throw new Error('Most se umisťuje klikem na vodu.');
      const check = wood.check(landscape, empty, mid.x, mid.z, 0, 0);
      expect(check.ok).toBe(true);
      expect(check.span?.ends).toHaveLength(2);
      expect(check.cost?.laborManDays).toBeGreaterThan(0);
      const stone = buildItem('stone-bridge');
      if (stone.placement !== 'bridge') throw new Error('Most se umisťuje klikem na vodu.');
      const heavy = stone.check(landscape, empty, mid.x, mid.z, 0, 0);
      expect(heavy.ok).toBe(true);
      expect(heavy.cost!.laborManDays).toBeGreaterThan(check.cost!.laborManDays);
      expect(heavy.cost!.trees).toBe(0);
    });

    it('mimo vodu neprojde s důvodem, natočení je omezené', () => {
      const wood = buildItem('bridge');
      if (wood.placement !== 'bridge') throw new Error('Most se umisťuje klikem na vodu.');
      const dry = wood.check(landscape, empty, 0, 0, 0, 0);
      expect(dry.ok).toBe(false);
      expect(dry.reason).toBe('Most jen přes vodní tok.');
      expect(dry.cost).toBeNull();
      const turned = wood.check(landscape, empty, mid.x, mid.z, 90, 0);
      const limit = wood.check(landscape, empty, mid.x, mid.z, BRIDGE_TURN_MAX_DEG, 0);
      expect(turned.span).toEqual(limit.span);
    });

    it('stojící most v pohledu brání další stavbě přes svůj pás', () => {
      const wood = buildItem('bridge');
      if (wood.placement !== 'bridge') throw new Error('Most se umisťuje klikem na vodu.');
      const free = wood.check(landscape, empty, mid.x, mid.z, 0, 0);
      const built: PlacementVillage = {
        ...empty,
        bridges: [{ ends: free.span!.ends }],
      };
      expect(wood.check(landscape, built, mid.x, mid.z, 0, 0).ok).toBe(false);
    });
  });
});

describe('mosty v pohledu na ves', () => {
  it('ves bez mostu – bez údaje; hotový nese délku, stav dřeva a jen Zbourat (use)', () => {
    const s = village();
    expect(bridgesOf(s, { constructions: [] })).toEqual({});
    s.bridges = [{ id: 4, kind: 'wood', ends: ENDS, builtDay: DAY - 30 }];
    const [bridge] = bridgesOf(s, { constructions: [] }, DAY).bridges!;
    expect(bridge).toMatchObject({
      id: 4,
      bridgeKind: 'wood',
      lengthM: 20,
      built: true,
      progress: 1,
      use: expect.objectContaining({ structure: 'bridge', id: 4 }),
    });
    expect(standingBridges(s)).toHaveLength(1);
  });

  it('zaniklý most v panelu není; rozestavěný je staveniště', () => {
    const s = village();
    s.bridges = [
      { id: 4, kind: 'wood', ends: ENDS, builtDay: DAY - 30, goneDay: DAY - 1, gone: 'flood' },
    ];
    expect(bridgesOf(s, { constructions: [] })).toEqual({});
    s.constructions.push({
      id: 7,
      kind: 'bridge',
      bridge: { kind: 'stone', ends: ENDS },
    } as never);
    const [site] = bridgesOf(s, { constructions: [] }).bridges!;
    expect(site).toMatchObject({
      id: 7,
      bridgeKind: 'stone',
      built: false,
      progress: 0,
      lengthM: 20,
    });
  });
});

describe('mosty ve scéně a kontrola umístění', () => {
  it('scéna nese stojící, zaniklý i rozestavěný most s konci', () => {
    const s = village();
    s.bridges = [
      { id: 4, kind: 'wood', ends: ENDS, builtDay: DAY - 30 },
      {
        id: 5,
        kind: 'stone',
        ends: [
          [50, 20],
          [70, 20],
        ],
        builtDay: DAY - 30,
        goneDay: DAY - 2,
        gone: 'flood',
      },
    ];
    s.constructions.push({
      id: 7,
      kind: 'bridge',
      bridge: {
        kind: 'wood',
        ends: [
          [90, 20],
          [110, 20],
        ],
      },
    } as never);
    const bridges = sceneBridges(s, []);
    expect(bridges.map((b) => [b.id, b.kind, b.built, b.gone])).toEqual([
      [4, 'wood', true, undefined],
      [5, 'stone', true, 'flood'],
      [7, 'wood', false, undefined],
    ]);
    expect(bridges[0]!.ends).toEqual(ENDS);
  });

  it('kontrola umístění v prohlížeči zná mosty: hotové v seznamu, rozestavěné jako stavba', () => {
    const scene = {
      dwellings: [],
      fields: [],
      bridges: [
        { id: 4, kind: 'wood', ends: ENDS, built: true, progress: 1 },
        { id: 5, kind: 'wood', ends: ENDS, built: false, progress: 0.2 },
        { id: 6, kind: 'wood', ends: ENDS, built: true, progress: 1, gone: 'torn' },
      ],
    } as unknown as SceneVillage;
    const placement = placementVillageFromScene(scene);
    expect(placement.bridges).toEqual([{ ends: ENDS }, { ends: ENDS, goneDay: 0 }]);
    expect(placement.constructions?.filter((c) => c.bridge)).toHaveLength(1);
  });

  it('výběr mostu – panel ho dostane jen když je i ve scéně', () => {
    const bridge = { id: 4, bridgeKind: 'wood', lengthM: 20, built: true, progress: 1 };
    const view = { bridges: [bridge], steward: { on: false, built: [] } } as unknown as VillageView;
    const scene = {
      dwellings: [],
      fields: [],
      bridges: [{ id: 4, kind: 'wood', ends: ENDS, built: true, progress: 1 }],
    } as unknown as SceneVillage;
    expect(selectionDetails(view, scene, { kind: 'bridge', id: 4 })).toEqual({
      kind: 'bridge',
      ...bridge,
    });
    expect(selectionDetails(view, scene, { kind: 'bridge', id: 5 })).toBeNull();
  });
});
