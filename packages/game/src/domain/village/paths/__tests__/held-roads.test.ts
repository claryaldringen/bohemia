import { describe, expect, it } from 'vitest';
import { heldRoadIds, type HeldContext } from '../held-roads';
import type { Road, VillageRoads } from '../../types';

// Držené cesty (building-paths.md – Pravidlo 3; Martin 5. 12. 2026: „ano“ – cesta zůstává, dokud
// stojí stavba, ke které vede; se zánikem stavby zarůstá jen kus, který vedl jen k ní).

function road(id: number, points: [number, number][], extra: Partial<Road> = {}): Road {
  return {
    id,
    points: points.map(([x, z]) => ({ x, z })),
    bornDay: 1000,
    grade: 'trodden',
    traffic: [],
    spots: [],
    ...extra,
  };
}

function roadsOf(list: Road[]): VillageRoads {
  return {
    nextId: 100,
    roads: list,
    trees: [],
    labor: { from: 0, days: 0, shares: [] },
  };
}

// síť: kmen A (dvorec → uzel U), odbočky B (U → obydlí 7), C (U → ohrada 3), D (U → volný konec)
const A = road(
  1,
  [
    [0, -5],
    [0, -30],
  ],
  { to: 'dwelling:1' },
);
const B = road(
  2,
  [
    [0, -30],
    [30, -30],
  ],
  { to: 'dwelling:7' },
);
const C = road(
  3,
  [
    [0, -30],
    [-30, -30],
  ],
  { to: 'pen:3' },
);
const D = road(4, [
  [0, -30],
  [0, -60],
]);

const ctx = (extra: Partial<HeldContext> = {}): HeldContext => ({
  standing: new Set(['dwelling:1', 'dwelling:7', 'pen:3']),
  sites: new Set(),
  entrances: [],
  fixed: new Set(),
  ...extra,
});

describe('heldRoadIds', () => {
  it('drží kmen a odbočky ke stojícím stavbám, volnou odbočku ne', () => {
    expect(heldRoadIds(roadsOf([A, B, C, D]), ctx())).toEqual(new Set([A.id, B.id, C.id]));
  });

  it('zbořené obydlí – zarůstá jen jeho odbočka', () => {
    expect(
      heldRoadIds(roadsOf([A, B, C, D]), ctx({ standing: new Set(['dwelling:1', 'pen:3']) })),
    ).toEqual(new Set([A.id, C.id]));
  });

  it('rozestavěná stavba drží svou stopu', () => {
    const site = road(
      2,
      [
        [0, -30],
        [30, -30],
      ],
      { siteId: 9 },
    );
    expect(
      heldRoadIds(
        roadsOf([A, site, C, D]),
        ctx({ standing: new Set(['dwelling:1', 'pen:3']), sites: new Set([9]) }),
      ),
    ).toEqual(new Set([A.id, site.id, C.id]));
    // zrušená stavba (ve stavu už není) stopu nedrží
    expect(
      heldRoadIds(roadsOf([A, site, C, D]), ctx({ standing: new Set(['dwelling:1', 'pen:3']) })),
    ).toEqual(new Set([A.id, C.id]));
  });

  it('vylepšovaný úsek a zemská stezka drží, i když nikam nevedou', () => {
    expect(heldRoadIds(roadsOf([A, B, C, D]), ctx({ fixed: new Set([D.id]) }))).toEqual(
      new Set([A.id, B.id, C.id, D.id]),
    );
  });

  it('okleštění jde řetězem – volná cesta za volnou cestou', () => {
    const E = road(5, [
      [0, -60],
      [0, -90],
    ]);
    expect(heldRoadIds(roadsOf([A, B, C, D, E]), ctx())).toEqual(new Set([A.id, B.id, C.id]));
  });

  it('starší cesta bez to drží, končí-li u vchodu hotové stavby', () => {
    expect(heldRoadIds(roadsOf([A, B, C, D]), ctx({ entrances: [{ x: 2, z: -60 }] }))).toEqual(
      new Set([A.id, B.id, C.id, D.id]),
    );
    // vchod dál než ROAD_ANCHORS.entranceM (3 m) cestu nedrží
    expect(heldRoadIds(roadsOf([A, B, C, D]), ctx({ entrances: [{ x: 4, z: -60 }] }))).toEqual(
      new Set([A.id, B.id, C.id]),
    );
  });

  it('cesta s to nedrží jen proto, že končí u vchodu jiné stavby', () => {
    expect(
      heldRoadIds(
        roadsOf([A, B, C, D]),
        ctx({ standing: new Set(['dwelling:1', 'pen:3']), entrances: [{ x: 30, z: -30 }] }),
      ),
    ).toEqual(new Set([A.id, C.id]));
  });

  it('okruh mezi uzly zůstává, opuštěná cesta konec nesdílí a sama drženou není', () => {
    // okruh U → (20, -45) → U přes dva úseky bez stavby nemá volný konec
    const L1 = road(6, [
      [0, -30],
      [20, -45],
    ]);
    const L2 = road(7, [
      [20, -45],
      [0, -30],
    ]);
    // opuštěný kus na volném konci D – konec mu nepomůže a drženým není
    const gone = road(
      8,
      [
        [0, -60],
        [0, -80],
      ],
      { abandoned: true, to: 'dwelling:7' },
    );
    expect(heldRoadIds(roadsOf([A, B, C, D, L1, L2, gone]), ctx())).toEqual(
      new Set([A.id, B.id, C.id, L1.id, L2.id]),
    );
  });

  it('spojka křižovatek je cesta jako ostatní', () => {
    // spojka U → V (link) a za ní odbočka k obydlí 7 – drží; bez obydlí 7 se oklestí i spojka
    const link = road(
      9,
      [
        [0, -30],
        [5, -32],
      ],
      { link: true },
    );
    const branch = road(
      10,
      [
        [5, -32],
        [30, -40],
      ],
      { to: 'dwelling:7' },
    );
    expect(heldRoadIds(roadsOf([A, C, link, branch]), ctx())).toEqual(
      new Set([A.id, C.id, link.id, branch.id]),
    );
    expect(
      heldRoadIds(
        roadsOf([A, C, link, branch]),
        ctx({ standing: new Set(['dwelling:1', 'pen:3']) }),
      ),
    ).toEqual(new Set([A.id, C.id]));
  });
});
