import { describe, expect, it } from 'vitest';
import {
  borderGates,
  cellTrailDetour,
  createSkeletonCache,
  insideWorld,
  isMountain,
  isRiverBend,
  seatSlot,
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
    expect(insideWorld(WORLD, cell)).toBe(true);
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
    const cell = path.find((c) => !insideWorld(WORLD, c))!;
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

describe('worldSeatSlot – průsmyk jen na bráně světa', () => {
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

  it('stezka uvnitř světa místo sídla nedá, jen brána; ostatní místa beze změny', () => {
    const gates = new Set(borderGates(WORLD).map((g) => `${g.cell.x},${g.cell.y}`));
    let inner = 0;
    for (const { cell, slice } of sites()) {
      const slot = seatSlot(slice);
      const onWorld = worldSeatSlot(WORLD, cell, slice);
      if (slot !== 'trail') {
        if (!isRiverBend(slice)) expect(onWorld).toBe(slot);
        continue;
      }
      expect(onWorld).toBe(gates.has(`${cell.x},${cell.y}`) ? 'trail' : null);
      if (!gates.has(`${cell.x},${cell.y}`)) inner++;
    }
    // v okně jsou místa stezky, která dřív průsmyk dostala (objížďka ≥ 100 map)
    expect(inner).toBeGreaterThan(0);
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

  it('brána světa je průsmyk, za hranicí místo sídla není', () => {
    const cache = createSkeletonCache(WORLD);
    let gates = 0;
    for (const gate of borderGates(WORLD)) {
      const slice = skeletonSlice(WORLD, gate.cell, cache);
      const onWorld = worldSeatSlot(WORLD, gate.cell, slice);
      if (seatSlot(slice) !== 'trail') {
        // brána bez průchodu (křižovatka u hranice, řeka až k uzlu) průsmyk nedá
        expect(onWorld).not.toBe('trail');
        continue;
      }
      expect(onWorld).toBe('trail');
      gates++;
      // za přechodem je spojení venku – tam místo sídla není, ani na stezce
      const path = trailPath(WORLD, gate.connection)!;
      for (const cell of path.filter((c) => !insideWorld(WORLD, c))) {
        expect(worldSeatSlot(WORLD, cell, skeletonSlice(WORLD, cell, cache))).toBeNull();
      }
    }
    expect(gates).toBeGreaterThan(0);
    // hraniční mapa východně od středu je místo, hora za ní ani mapa venku ne
    let x = 0;
    while (insideWorld(WORLD, { x: x + 1, y: 0 })) x++;
    expect(worldSeatSlot(WORLD, { x, y: 0 }, null)).toBe('dry');
    expect(isMountain(WORLD, { x: x + 1, y: 0 })).toBe(true);
    expect(worldSeatSlot(WORLD, { x: x + 1, y: 0 }, null)).toBeNull();
    expect(worldSeatSlot(WORLD, { x: 0, y: 300 }, null)).toBeNull();
  });

  it('políčko bez stezky průsmyk nedostane', () => {
    const dry = sites().find((s) => seatSlot(s.slice) === 'dry')!;
    expect(worldSeatSlot(WORLD, dry.cell, dry.slice)).toBe('dry');
  });
});
