import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { type RoadAnchor, type RoadAnchors } from '../road-anchors';
import { emptyRoads, formRoadsFromWear } from '../roads-form';
import { type SpotContext } from '../roads-trees';
import { trailTerrain } from '../terrain';
import { wearCellAt } from '../wear';
import type { Road, RoadPoint, VillageRoads } from '../../types';
import { LANDSCAPE } from '../../__tests__/paths-fixtures';

// Vznik cest z vyšlapanosti jako čistá funkce (`formRoadsFromWear`) – simulace cesty z chůze od
// 5. 12. 2026 nezakládá (building-paths.md – Pravidlo 2); testy měsíčního vzniku v simulaci
// (`roadsMonth`) zmizely, funkce zmizí s úklidem mrtvého kódu (plán cest ke stavbám – Úloha 7).

const DAY = dayIndexOf({ year: 601, month: 3, day: 1 });
const HOT = 120_000;
const WARM = 60_000;

function context(): SpotContext {
  return {
    terrain: trailTerrain(LANDSCAPE, null),
    blocked: () => false,
    layer: null,
    changes: { removed: [], stumps: [], saplings: [] },
    seed: 7,
    split: () => {},
  };
}

/** Body lomené čáry po ≈ 1 m. */
function dense(points: readonly RoadPoint[]): RoadPoint[] {
  const out: RoadPoint[] = [];
  points.slice(1).forEach((b, k) => {
    const a = points[k]!;
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z)));
    for (let i = 0; i < n; i++) {
      out.push({ x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n });
    }
  });
  out.push(points[points.length - 1]!);
  return out;
}

/** Vyšlapanost `value` na políčkách bodů čáry, kde platí `where` (nejvyšší vyhrává). */
function heat(
  wear: Map<number, number>,
  line: readonly RoadPoint[],
  value: number,
  where: (p: RoadPoint) => boolean = () => true,
): void {
  for (const p of dense(line)) {
    if (!where(p)) continue;
    const key = wearCellAt(p.x, p.z);
    wear.set(key, Math.max(wear.get(key) ?? 0, value));
  }
}

function anchorsAt(points: [RoadPoint, RoadAnchor['kind']][]): RoadAnchors {
  return {
    points: points.map(([p, kind]) => ({
      x: p.x,
      z: p.z,
      kind,
      reachM: kind === 'entrance' ? 3 : 7.5,
    })),
    halfM: 1000,
  };
}

const road = (id: number, points: RoadPoint[]): Road => ({
  id,
  points,
  bornDay: DAY - 3000,
  grade: 'trodden',
  traffic: [3],
  spots: [],
});

const endsOf = (roads: VillageRoads): string[] =>
  roads.roads.flatMap((r) => [r.points[0]!, r.points.at(-1)!]).map((p) => `${p.x},${p.z}`);

// čára od brány (3,75; 0) k cíli (3,75; 60) uprostřed políček vyšlapanosti
const LINE: RoadPoint[] = [
  { x: 3.75, z: 0 },
  { x: 3.75, z: 60 },
];

describe('formRoadsFromWear – cesta jen od kotvy ke kotvě', () => {
  it('horký kus uprostřed louky bez kotvy cestu nezaloží', () => {
    const roads = emptyRoads(DAY);
    const wear = new Map<number, number>();
    heat(wear, LINE, WARM, (p) => p.z > 15 && p.z < 45);
    heat(wear, LINE, HOT, (p) => p.z > 22 && p.z < 38);
    const anchors = anchorsAt([
      [LINE[0]!, 'entrance'],
      [LINE[1]!, 'goal'],
    ]);
    expect(formRoadsFromWear(roads, [LINE], wear, anchors, DAY, context())).toEqual([]);
    expect(roads.roads).toEqual([]);
  });

  it('prodloužení po vyšlapané čáře dojde do brány domu i k cíli', () => {
    const roads = emptyRoads(DAY);
    const wear = new Map<number, number>();
    heat(wear, LINE, WARM);
    heat(wear, LINE, HOT, (p) => p.z > 22 && p.z < 38);
    const anchors = anchorsAt([
      [LINE[0]!, 'entrance'],
      [LINE[1]!, 'goal'],
    ]);
    const formed = formRoadsFromWear(roads, [LINE], wear, anchors, DAY, context());
    expect(formed).toHaveLength(1);
    const r = formed[0]!;
    expect(r.points[0]).toEqual({ x: 3.75, z: 0 });
    expect(r.points.at(-1)).toEqual({ x: 3.75, z: 60 });
    expect(r.bornDay).toBe(DAY);
    expect(r.grade).toBe('trodden');
  });

  it('cíl bez vchodu stačí do 7,5 m, vchod jen do 3 m', () => {
    // vyšlapáno jen do z < 50 (buňka 13 do 50,6 m; čára čte i sousední buňku – do 54,4 m), k cíli
    // v z = 59 zbývá přes 4,6 m
    const line: RoadPoint[] = [LINE[0]!, { x: 3.75, z: 59 }];
    const wear = new Map<number, number>();
    heat(wear, line, WARM, (p) => p.z < 50);
    heat(wear, line, HOT, (p) => p.z > 22 && p.z < 38);
    const goal = emptyRoads(DAY);
    const toGoal = anchorsAt([
      [line[0]!, 'entrance'],
      [line[1]!, 'goal'],
    ]);
    const formed = formRoadsFromWear(goal, [line], wear, toGoal, DAY, context());
    expect(formed).toHaveLength(1);
    expect(59 - formed[0]!.points.at(-1)!.z).toBeLessThanOrEqual(7.5);
    const entrance = emptyRoads(DAY);
    const toGate = anchorsAt([
      [line[0]!, 'entrance'],
      [line[1]!, 'entrance'],
    ]);
    expect(formRoadsFromWear(entrance, [line], wear, toGate, DAY, context())).toEqual([]);
  });

  it('nová cesta navazuje na pevnou cestu rozdělením', () => {
    const roads = emptyRoads(DAY);
    roads.nextId = 10;
    roads.roads.push(
      road(1, [
        { x: -41.25, z: 33.75 },
        { x: 48.75, z: 33.75 },
      ]),
    );
    // od brány na sever k cestě a po ní na východ k cíli
    const line: RoadPoint[] = [
      { x: 3.75, z: 0 },
      { x: 3.75, z: 33.75 },
      { x: 33.75, z: 33.75 },
    ];
    const wear = new Map<number, number>();
    heat(wear, line, HOT);
    const anchors = anchorsAt([
      [line[0]!, 'entrance'],
      [line[2]!, 'goal'],
    ]);
    const formed = formRoadsFromWear(roads, [line], wear, anchors, DAY, context());
    expect(formed).toHaveLength(1);
    const r = formed[0]!;
    expect(r.points[0]).toEqual({ x: 3.75, z: 0 });
    // stará cesta se v rozcestí rozdělila – konec nové cesty je i koncem obou jejích úseků
    expect(roads.roads).toHaveLength(3);
    const join = r.points.at(-1)!;
    expect(join.z).toBeCloseTo(33.75, 1);
    expect(endsOf(roads).filter((e) => e === `${join.x},${join.z}`)).toHaveLength(3);
  });

  it('krátký kus od cesty ke kotvě (pod MIN_ROAD_M) cestu nevytvoří ani ji nerozdělí', () => {
    const roads = emptyRoads(DAY);
    roads.nextId = 10;
    roads.roads.push(
      road(1, [
        { x: 0, z: -20 },
        { x: 0, z: 110 },
      ]),
    );
    const before = structuredClone(roads.roads);
    // od cesty 12 m na východ k cíli – s připojením jen 12 m
    const line: RoadPoint[] = [
      { x: 0, z: 40 },
      { x: 12, z: 40 },
    ];
    const wear = new Map<number, number>();
    heat(wear, line, HOT);
    const anchors = anchorsAt([[line[1]!, 'goal']]);
    expect(formRoadsFromWear(roads, [line], wear, anchors, DAY, context())).toEqual([]);
    expect(roads.roads).toEqual(before);
    expect(roads.nextId).toBe(10);
  });

  it('stavba přes cestu: vyšlapaná objížďka se napojí na zbytky staré cesty po obou stranách', () => {
    // stará cesta k vodě vede rovně; pozemek (x −8…8, z 46…62) ji přehradil a trasa ho obchází
    const roads = emptyRoads(DAY);
    roads.nextId = 10;
    roads.roads.push(
      road(1, [
        { x: 0, z: -20 },
        { x: 0, z: 110 },
      ]),
    );
    const line: RoadPoint[] = [
      { x: 0, z: -20 },
      { x: 0, z: 38 },
      { x: 10, z: 46 },
      { x: 10, z: 62 },
      { x: 0, z: 70 },
      { x: 0, z: 110 },
    ];
    const wear = new Map<number, number>();
    heat(wear, line, HOT);
    const anchors = anchorsAt([
      [line[0]!, 'entrance'],
      [line[5]!, 'goal'],
    ]);
    const formed = formRoadsFromWear(roads, [line], wear, anchors, DAY, context());
    expect(formed).toHaveLength(1);
    const r = formed[0]!;
    expect(Math.max(...r.points.map((p) => p.x))).toBeGreaterThan(9);
    // dva rozcestí na zbytcích staré cesty – mimo pozemek, každé sdílí tři konce úseků
    expect(roads.roads).toHaveLength(4);
    for (const end of [r.points[0]!, r.points.at(-1)!]) {
      expect(end.x).toBeCloseTo(0, 1);
      expect(end.z < 46 || end.z > 62, `${end.z}`).toBe(true);
      expect(endsOf(roads).filter((e) => e === `${end.x},${end.z}`)).toHaveLength(3);
    }
  });

  it('nová cesta za koncem souběžné cesty se k ní připojí – díra nevznikne', () => {
    // trasa jde ≈ 4 m vedle upravené cesty (po ní), za jejím koncem vznikne nová cesta – začíná
    // v konci staré (Vlkov 766 – cesta ke hřbitovu)
    const roads = emptyRoads(DAY);
    roads.nextId = 10;
    roads.roads.push({
      ...road(1, [
        { x: 7.75, z: 12 },
        { x: 7.75, z: 40 },
      ]),
      grade: 'improved',
    });
    const line: RoadPoint[] = [
      { x: 3.75, z: 0 },
      { x: 3.75, z: 70 },
    ];
    const wear = new Map<number, number>();
    heat(wear, line, HOT);
    const anchors = anchorsAt([
      [line[0]!, 'entrance'],
      [line[1]!, 'goal'],
    ]);
    const formed = formRoadsFromWear(roads, [line], wear, anchors, DAY, context());
    const north = formed.find((r) => r.points.some((p) => p.z > 60));
    expect(north).toBeDefined();
    const south =
      north!.points[0]!.z < north!.points.at(-1)!.z ? north!.points[0]! : north!.points.at(-1)!;
    expect(south).toEqual({ x: 7.75, z: 40 });
  });
});
