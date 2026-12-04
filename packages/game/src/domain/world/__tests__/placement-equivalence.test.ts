import { describe, expect, it } from 'vitest';
import { placeCluster, type PlacementRequest } from '../placement';
import { placeClusterFarthestReference, placeClusterReference } from './placement-reference';
import { makeRng, randomCluster, randomWorld } from './placement-fixtures';

describe('placeCluster – shoda s referenční (lineární) verzí', () => {
  it('stejná poloha pro náhodné světy, shluky i žádosti', () => {
    const rng = makeRng(12345);
    for (let w = 0; w < 40; w++) {
      const count = [0, 1, 5, 30, 150, 400][w % 6] as number;
      const world = randomWorld(count, 1000 + w, 1 + (w % 4));
      for (let q = 0; q < 8; q++) {
        const cluster = randomCluster(rng, 1 + Math.floor(rng() * 7));
        const pick = (): { x: number; y: number } => ({
          x: Math.floor(rng() * 40) - 20,
          y: Math.floor(rng() * 40) - 20,
        });
        // svobodný hledá po prstencích jen v prázdném světě (jinak co nejdál – test níž)
        const requests: PlacementRequest[] = [
          ...(world.length === 0 ? [{ kind: 'independent' } as const] : []),
          { kind: 'invited', lordSeat: pick() },
        ];
        for (const request of requests) {
          expect(placeCluster(world, cluster, request)).toEqual(
            placeClusterReference(world, cluster, request),
          );
        }
      }
    }
  });
});

describe('placeCluster svobodného – shoda s hrubou silou (co nejdál od ostatních)', () => {
  it('stejná poloha pro náhodné světy (i vsi za hranicí), shluky a seedy', () => {
    const rng = makeRng(777);
    const radius = 15;
    for (let w = 0; w < 24; w++) {
      const count = [1, 3, 12, 40][w % 4] as number;
      // rozptyl i za hranici – vsi za čtvercem výpočtu vstoupí přes jeho okraj
      const world = randomWorld(count, 2000 + w, 2 + (w % 5) * 3);
      for (let q = 0; q < 4; q++) {
        const cluster = randomCluster(rng, 1 + Math.floor(rng() * 4));
        const seed = Math.floor(rng() * 2 ** 31);
        let expected: unknown;
        try {
          expected = placeClusterFarthestReference(world, cluster, radius, seed);
        } catch {
          expected = 'plný';
        }
        let actual: unknown;
        try {
          actual = placeCluster(world, cluster, { kind: 'independent', seed }, undefined, radius);
        } catch {
          actual = 'plný';
        }
        expect(actual).toEqual(expected);
      }
    }
  });
});
