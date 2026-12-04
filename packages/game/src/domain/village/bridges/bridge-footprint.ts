// Půdorys mostu (bridges.md; Rozhodnutí plánu 12) – pás mostovky mezi konci na březích. Počítá ho
// server (kontrola překryvu) i prohlížeč (náhled u kurzoru) – jen přesná aritmetika (det-math,
// hlídá ESLint).

import { length2 } from '../../landscape';
import type { Point } from '../placement/polygon';
import { WOODEN_BRIDGE } from '../rules/rules-bridges';

/**
 * Půdorys mostu ve světě – obdélník od konce ke konci, široký `WOODEN_BRIDGE.widthM` (vozová cesta
 * se zábradlím; kamenná mostovka stejně široká). Rohy po obvodu: levý a pravý okraj u prvního konce,
 * pak u druhého.
 */
export function bridgeFootprint(ends: readonly [Point, Point]): Point[] {
  const [a, b] = ends;
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const length = length2(dx, dz) || 1;
  const half = WOODEN_BRIDGE.widthM / 2;
  const nx = (-dz / length) * half;
  const nz = (dx / length) * half;
  return [
    [a[0] + nx, a[1] + nz],
    [b[0] + nx, b[1] + nz],
    [b[0] - nx, b[1] - nz],
    [a[0] - nx, a[1] - nz],
  ];
}

/**
 * Půdorysy mostů, které zabírají místo jiným stavbám: stojící mosty (bez `goneDay`) a mosty, které
 * se staví (`constructions[].bridge`).
 */
export function bridgeFootprintsOf(village: {
  readonly bridges?: readonly {
    readonly ends: readonly [Point, Point];
    readonly goneDay?: number;
  }[];
  readonly constructions: readonly {
    readonly bridge?: { readonly ends: readonly [Point, Point] };
  }[];
}): Point[][] {
  const shapes: Point[][] = [];
  for (const b of village.bridges ?? []) {
    if (b.goneDay === undefined) shapes.push(bridgeFootprint(b.ends));
  }
  for (const c of village.constructions) {
    if (c.bridge) shapes.push(bridgeFootprint(c.bridge.ends));
  }
  return shapes;
}
