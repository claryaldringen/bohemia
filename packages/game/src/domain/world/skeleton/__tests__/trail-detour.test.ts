import { describe, expect, it } from 'vitest';
import {
  borderGates,
  cellTrailDetour,
  createSkeletonCache,
  insideWorld,
  isPassSite,
  isRiverBend,
  seatSlot,
  SKELETON,
  skeletonSlice,
  TRAIL_DETOUR_NONE,
  trailDetour,
  trailEdgeExists,
  trailPath,
  trailStops,
  withTrailDetour,
  worldSeatSlot,
} from '..';
import { skeletonKey, type SkeletonSlice } from '../../../landscape/skeleton/types';
import { cellCaravanFlow } from '../../caravans/flow';

// Objížďka úseku stezky (premium-landscapes.md – Kalibrace, Obchod): o kolik map je cesta sítí
// stezek delší bez zavřeného spojení – čistá funkce seedu světa a spojení.

const WORLD = 500_001;

/** Spojení, která existují, v okně bloků kolem (0, 0). */
function connections(): { block: { x: number; y: number }; dir: 'E' | 'N' }[] {
  const out: { block: { x: number; y: number }; dir: 'E' | 'N' }[] = [];
  for (let x = -3; x <= 3; x++) {
    for (let y = -3; y <= 3; y++) {
      for (const dir of ['E', 'N'] as const) {
        if (trailEdgeExists(WORLD, { x, y }, dir)) out.push({ block: { x, y }, dir });
      }
    }
  }
  return out;
}

describe('trailDetour', () => {
  it('objížďka je nezáporná, deterministická a spojení, které není, nemá objížďku', () => {
    const list = connections();
    expect(list.length).toBeGreaterThan(10);
    for (const c of list) {
      const d = trailDetour(WORLD, c);
      if (d !== null) expect(d).toBeGreaterThanOrEqual(0);
      expect(trailDetour(WORLD, { block: { ...c.block }, dir: c.dir })).toBe(d);
    }
    // aspoň většina spojení objížďku v okně má (T1: ≈ 93 %)
    const found = list.filter((c) => trailDetour(WORLD, c) !== null).length;
    expect(found / list.length).toBeGreaterThan(0.7);
  });

  it('spojení bez cesty (neexistuje) vrátí null', () => {
    for (let x = -5; x <= 5; x++) {
      if (!trailEdgeExists(WORLD, { x, y: 0 }, 'E')) {
        expect(trailDetour(WORLD, { block: { x, y: 0 }, dir: 'E' })).toBeNull();
        return;
      }
    }
  });
});

describe('cellTrailDetour a withTrailDetour', () => {
  it('místo na stezce dostane nejkratší objížďku spojení, které jím vedou', () => {
    const c = connections()[0]!;
    const path = trailPath(WORLD, c)!;
    const cell = path[Math.floor(path.length / 2)]!;
    const expected = Math.min(
      ...trailStops(WORLD, cell).map((s) => {
        const [x, y, dir] = s.key.split(',') as [string, string, 'E' | 'N'];
        return (
          trailDetour(WORLD, { block: { x: Number(x), y: Number(y) }, dir }) ?? TRAIL_DETOUR_NONE
        );
      }),
    );
    expect(cellTrailDetour(WORLD, cell)).toBe(expected);
    // uvnitř hranice nese výřez i tok dálkových karavan mapy (plán mostů – Rozhodnutí plánu 22)
    expect(insideWorld(cell)).toBe(true);
    const flow = cellCaravanFlow(WORLD, cell)!;
    expect(flow).not.toBeNull();
    const slice: SkeletonSlice = { world: 1, rivers: [], trails: [{ side: 'N', at: 60 }] };
    const withDetour = withTrailDetour(slice, WORLD, cell);
    expect(withDetour).toEqual({
      ...slice,
      trailDetourMaps: expected,
      caravansPerYear: flow.caravansPerYear,
      caravanDetourMaps: flow.detourMaps,
    });
    // klíč výřezu tok karavan nese, výřez bez něj má klíč jako dřív
    expect(skeletonKey(withDetour)).toBe(
      `${skeletonKey(slice)};d${expected};c${flow.caravansPerYear},${flow.detourMaps}`,
    );
    expect(skeletonKey({ ...slice, trailDetourMaps: expected })).toBe(
      `${skeletonKey(slice)};d${expected}`,
    );
  });

  it('za hranicí světa výřez nese jen objížďku – tok karavan tam není', () => {
    const outside = borderGates(WORLD)[0]!;
    const path = trailPath(WORLD, outside.connection)!;
    const cell = path.find((c) => !insideWorld(c))!;
    expect(cellCaravanFlow(WORLD, cell)).toBeNull();
    const slice: SkeletonSlice = { world: 1, rivers: [], trails: [{ side: 'N', at: 60 }] };
    expect(withTrailDetour(slice, WORLD, cell)).toEqual({
      ...slice,
      trailDetourMaps: cellTrailDetour(WORLD, cell),
    });
  });

  it('výřez bez stezky a suchá mapa zůstanou beze změny', () => {
    const river: SkeletonSlice = {
      world: 1,
      rivers: [{ side: 'N', at: 60, widthM: 12, flow: 'in' }],
      trails: [],
    };
    expect(withTrailDetour(river, WORLD, { x: 0, y: 0 })).toBe(river);
    expect(withTrailDetour(null, WORLD, { x: 0, y: 0 })).toBeNull();
  });
});

describe('isPassSite a worldSeatSlot – průsmyk jen na stezce s dlouhou objížďkou', () => {
  /** Místa kostry v okně 60 × 60 map kolem (0, 0) – výřez, místo sídla a políčko. */
  function sites(): { cell: { x: number; y: number }; slice: SkeletonSlice | null }[] {
    const cache = createSkeletonCache(WORLD);
    const out: { cell: { x: number; y: number }; slice: SkeletonSlice | null }[] = [];
    for (let x = -30; x < 30; x++) {
      for (let y = -30; y < 30; y++)
        out.push({ cell: { x, y }, slice: skeletonSlice(WORLD, { x, y }, cache) });
    }
    return out;
  }

  it('stezka s objížďkou pod mezí místo sídla nedá, ostatní místa beze změny', () => {
    let long = 0;
    let short = 0;
    for (const { cell, slice } of sites()) {
      const slot = seatSlot(slice);
      const onWorld = worldSeatSlot(WORLD, cell, slice);
      if (slot !== 'trail') {
        if (!isRiverBend(slice)) expect(onWorld).toBe(slot);
        continue;
      }
      // spojení bez objížďky v okně je nekonečně dlouhé – průsmyk smí
      const detour = cellTrailDetour(WORLD, cell, Infinity)!;
      const pass = detour >= SKELETON.seat.passDetourMaps;
      expect(isPassSite(WORLD, cell)).toBe(pass);
      expect(onWorld).toBe(pass ? 'trail' : null);
      if (pass) long++;
      else short++;
    }
    // v okně jsou obě (měření 2. 12. 2026: ≈ 25 % míst stezky má objížďku ≥ mez)
    expect(long).toBeGreaterThan(0);
    expect(short).toBeGreaterThan(long);
  });

  it('bez objížďky v okně: hodnota mapy počítá `TRAIL_DETOUR_NONE`, průsmyk nekonečno', () => {
    const none = connections().find((c) => trailDetour(WORLD, c) === null);
    if (!none) return;
    const path = trailPath(WORLD, none)!;
    const cell = path[Math.floor(path.length / 2)]!;
    if (trailStops(WORLD, cell).length !== 1) return;
    expect(cellTrailDetour(WORLD, cell)).toBe(TRAIL_DETOUR_NONE);
    expect(cellTrailDetour(WORLD, cell, Infinity)).toBe(Infinity);
    expect(isPassSite(WORLD, cell)).toBe(true);
  });

  it('řeka v ohybu je ohyb (jen soutok), brod v ohybu sídlo nedá; rovná řeka a brod beze změny', () => {
    const seen = { bend: 0, fordBend: 0, river: 0, ford: 0 };
    for (const { cell, slice } of sites()) {
      const slot = seatSlot(slice);
      if (slot !== 'river' && slot !== 'ford') continue;
      const onWorld = worldSeatSlot(WORLD, cell, slice);
      if (!isRiverBend(slice)) {
        expect(onWorld).toBe(slot);
        seen[slot]++;
      } else if (slot === 'river') {
        expect(onWorld).toBe('bend');
        seen.bend++;
      } else {
        expect(onWorld).toBeNull();
        seen.fordBend++;
      }
    }
    // v okně jsou všechny čtyři
    expect(Object.values(seen).every((n) => n > 0)).toBe(true);
  });

  it('brána světa je průsmyk bez meze objížďky, za hranicí místo sídla není', () => {
    const cache = createSkeletonCache(WORLD);
    let short = 0;
    for (const gate of borderGates(WORLD)) {
      const slice = skeletonSlice(WORLD, gate.cell, cache);
      const onWorld = worldSeatSlot(WORLD, gate.cell, slice);
      if (seatSlot(slice) !== 'trail') {
        // brána bez průchodu (křižovatka u hranice, řeka až k uzlu) průsmyk nedá
        expect(onWorld).not.toBe('trail');
        continue;
      }
      expect(onWorld).toBe('trail');
      if (!isPassSite(WORLD, gate.cell)) short++;
      // za přechodem je spojení venku – tam místo sídla není, ani na stezce
      const path = trailPath(WORLD, gate.connection)!;
      for (const cell of path.filter((c) => !insideWorld(c))) {
        expect(worldSeatSlot(WORLD, cell, skeletonSlice(WORLD, cell, cache))).toBeNull();
      }
    }
    // i brány s krátkou objížďkou (měření 4. 12. 2026: 13 z 22 průchodů na bráně)
    expect(short).toBeGreaterThan(0);
    expect(worldSeatSlot(WORLD, { x: 100, y: 0 }, null)).toBe('dry');
    expect(worldSeatSlot(WORLD, { x: 101, y: 0 }, null)).toBeNull();
    expect(worldSeatSlot(WORLD, { x: -71, y: -71 }, null)).toBeNull();
  });

  it('políčko bez stezky průsmyk nedostane', () => {
    const dry = sites().find((s) => seatSlot(s.slice) === 'dry')!;
    expect(isPassSite(WORLD, dry.cell)).toBe(false);
  });
});
