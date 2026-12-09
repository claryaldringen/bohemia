import { describe, expect, it } from 'vitest';
import { cellDistance, placeCluster, placeNewPlayer, type OccupiedCell } from '../placement';
import { WORLD } from '../rules-world';
import { circleShape } from '../skeleton/world-mask';

const at = (x: number, y: number, ownerId = 'a'): OccupiedCell => ({ cell: { x, y }, ownerId });
const occ = [at(0, 0), at(5, 1, 'b')];
/** Kruhový svět o poloměru 100 map. */
const CIRCLE = circleShape(100);

describe('placeCluster', () => {
  it('jedna buňka = placeNewPlayer (nezávislý i pozvaný)', () => {
    for (const req of [
      { kind: 'independent' } as const,
      { kind: 'invited', lordSeat: { x: 5, y: 1 } } as const,
    ]) {
      const r = placeCluster(occ, [{ x: 3, y: 3 }], req, undefined, CIRCLE);
      expect(r.offset).toEqual(placeNewPlayer(occ, req, CIRCLE));
      expect(r.cells).toEqual([r.offset]);
    }
  });

  it('shluk vedle pána drží odstup 2 u obou buněk a vzájemnou polohu', () => {
    const r = placeCluster(
      [at(0, 0)],
      [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
      ],
      { kind: 'invited', lordSeat: { x: 0, y: 0 } },
      undefined,
      CIRCLE,
    );
    expect(r.cells).toHaveLength(2);
    expect(r.cells[1]!.x - r.cells[0]!.x).toBe(1);
    expect(r.cells[1]!.y - r.cells[0]!.y).toBe(0);
    for (const cell of r.cells)
      expect(cellDistance(cell, { x: 0, y: 0 })).toBeGreaterThanOrEqual(WORLD.invitedGap);
  });

  it('svobodný shluk co nejdál od ostatních, celý uvnitř hranice, se zachovanou polohou', () => {
    const cluster = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    ];
    const occupied = [at(0, 0), at(5, 1, 'b')];
    const r = placeCluster(occupied, cluster, { kind: 'independent' }, undefined, circleShape(12));
    expect(r.cells[1]!.x - r.cells[0]!.x).toBe(1);
    // čtverec skutečné vzdálenosti k nejbližší vsi
    const nearest = (c: { x: number; y: number }): number =>
      Math.min(...occupied.map((o) => (o.cell.x - c.x) ** 2 + (o.cell.y - c.y) ** 2));
    const score = Math.min(...r.cells.map(nearest));
    // nejvzdálenější posun s oběma buňkami uvnitř kruhu o poloměru 12
    let best = 0;
    for (let y = -12; y <= 12; y++)
      for (let x = -12; x <= 12; x++) {
        const cells = [
          { x, y },
          { x: x + 1, y },
        ];
        if (cells.some((c) => c.x * c.x + c.y * c.y > 144)) continue;
        best = Math.max(best, Math.min(...cells.map(nearest)));
      }
    expect(score).toBe(best);
  });

  it('svobodný: podmínka políčka vyřadí nejvzdálenější, vezme se další v pořadí', () => {
    const occupied = [at(0, 0)];
    const first = placeNewPlayer(occupied, { kind: 'independent' }, circleShape(10));
    const r = placeCluster(
      occupied,
      [{ x: 0, y: 0 }],
      { kind: 'independent' },
      (c) => c.x !== first.x || c.y !== first.y,
      circleShape(10),
    );
    expect(r.offset).not.toEqual(first);
    expect(r.offset.x ** 2 + r.offset.y ** 2).toBe(100);
  });
});
