import { describe, expect, it } from 'vitest';
import { addTrailRoads } from '../roads-trails';
import { emptyRoads } from '../roads-form';
import { trailTerrain } from '../terrain';
import type { Road, RoadPoint, VillageState } from '../../types';
import { village } from '../../__tests__/abandonment-fixtures';
import { LANDSCAPE } from '../../__tests__/paths-fixtures';

// Majitelé bodů trasy stezky (`ownerRuns` v roads-trails.ts) se počítají jen z úseček u bodu
// a z mezipaměti podle os cest (village-roads.md – Zemská stezka v nabídce dvorce). Otisk drží
// výsledek výpočtu přes všechny úsečky všech cest bit po bitu: změna otisku = změna výsledku
// stezky, ne jen výkonu. Otisk `eb5dda98` (zrychlení i výpočet před ním) se změnil opravou
// dělení v konci cesty (`TRAIL_SPLIT_END_M` – dřív jednobodové cesty až do pojistky dělení).

const DAY = 200_000;

/** Body po ≈ 2 m mezi body `corners` (na cm jako uložené osy). */
function polyline(corners: [number, number][]): RoadPoint[] {
  const out: RoadPoint[] = [];
  for (let k = 1; k < corners.length; k++) {
    const [x0, z0] = corners[k - 1]!;
    const [x1, z1] = corners[k]!;
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 2));
    for (let i = k === 1 ? 0 : 1; i <= n; i++) {
      out.push({
        x: Math.round((x0 + ((x1 - x0) * i) / n) * 100) / 100,
        z: Math.round((z0 + ((z1 - z0) * i) / n) * 100) / 100,
      });
    }
  }
  return out;
}

function road(id: number, corners: [number, number][], extra: Partial<Road> = {}): Road {
  return {
    id,
    points: polyline(corners),
    bornDay: DAY - 1000 + id,
    grade: 'trodden',
    traffic: [3],
    spots: [],
    ground: { wet: [], fords: [] },
    ...extra,
  };
}

/** Pseudonáhoda testu (LCG) – síť cest je pokaždé stejná. */
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x1_0000_0000;
  };
}

/**
 * Síť kolem trasy: cesta kus po trase, souběžné cesty 1,5 a 3 m vedle (shoda vzdáleností a držení
 * dosavadního majitele), cesty napříč, opuštěná cesta, cesta končící u začátku trasy (dělení
 * v konci cesty) a náhodné krátké cesty.
 */
function network(seed: number): Road[] {
  const random = lcg(seed);
  const roads: Road[] = [
    road(1, [
      [-130, -110],
      [-60, -60],
    ]),
    road(2, [
      [-90, -78.5],
      [-20, -28.5],
    ]),
    road(3, [
      [-40, -40],
      [40, 10],
    ]),
    road(4, [
      [0, -60],
      [-10, 0],
      [5, 40],
    ]),
    road(
      5,
      [
        [10, -6],
        [70, 30],
      ],
      { abandoned: true },
    ),
    road(6, [
      [60, 20],
      [70, 28],
      [110, 40],
    ]),
    road(7, [
      [-150, -140],
      [-136.4, -115.2],
    ]),
  ];
  for (let k = 0; k < 14; k++) {
    const x = -130 + random() * 250;
    const z = -130 + random() * 190;
    const angle = random() * Math.PI * 2;
    const length = 15 + random() * 60;
    roads.push(
      road(10 + k, [
        [x, z],
        [x + Math.cos(angle) * length, z + Math.sin(angle) * length],
      ]),
    );
  }
  return roads;
}

const ROUTES: [number, number][][] = [
  [
    [-135, -112],
    [-60, -60],
    [-40, -40],
    [40, 10],
    [70, 28],
    [140, 45],
  ],
  [
    [-10, 0],
    [0, -60],
    [30, -100],
    [140, -120],
  ],
  [
    [5, 40],
    [-10, 0],
    [-60, -20],
    [-140, 10],
  ],
];

/** FNV-1a nad textem – krátký otisk výsledku. */
function fnv(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

describe('addTrailRoads – majitelé bodů trasy', () => {
  it('úseky stezky i síť po dělení jsou bit po bitu jako původní výpočet', () => {
    const out: unknown[] = [];
    for (const seed of [1, 2, 3]) {
      ROUTES.forEach((corners) => {
        const state: VillageState = village();
        state.roads = { ...emptyRoads(DAY), nextId: 100, roads: network(seed) };
        const ids = addTrailRoads(
          state,
          polyline(corners),
          DAY,
          LANDSCAPE,
          null,
          trailTerrain(LANDSCAPE, null),
        );
        expect(state.roads.roads.filter((r) => r.points.length < 2)).toEqual([]);
        out.push({ ids, roads: state.roads });
      });
    }
    // 5. 12. 2026 – nové cesty vsi mají příznaky převodů olemování a průseku (`emptyRoads` –
    // building-paths.md, cesta ke stavbě vzniká hned v nové vsi); dřív 7d7d34d6 – úseky beze změny
    expect(fnv(JSON.stringify(out))).toBe('621fbcd9');
  });
});
