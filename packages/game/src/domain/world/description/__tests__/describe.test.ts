import { describe, expect, it } from 'vitest';
import type { MapSide } from '../../../landscape/skeleton/types';
import type { GridCell } from '../../../village/people/world-grid';
import {
  borderGates,
  createSkeletonCache,
  drainTarget,
  insideWorld,
  riverNameAt,
  riverNames,
  type SkeletonCache,
  trailPath,
  worldMask,
} from '../../skeleton';
import {
  type DescriptionItem,
  type DescriptionPath,
  type DescriptionSection,
  bearingOf,
  describeWorld,
  type WorldDescription,
} from '../describe';
import { cellFeatures } from '../features';
import type { CellGist, CellReport, ReportSource, ReportVillage } from '../report';
import { type Route, worldRiverRoutes, worldTrailRoutes } from '../routes';
import { WORLD_DESCRIPTION } from '../rules-description';
import { typicalTravelDays } from '../../travel-tempo';

// Popis světa po úsecích (world-description.md – Rozhodnutí plánu 6–11): pevné pořadí úseků,
// položky v pořadí cesty se dny, zdroj a stáří zprávy, každé políčko jednou, nezávislost na pořadí
// zpráv a jen to, co rod zjistil.

const SEEDS = [20270101, 1];
const SIDES: readonly MapSide[] = ['N', 'E', 'S', 'W'];
const STEP: Readonly<Record<MapSide, GridCell>> = {
  N: { x: 0, y: 1 },
  E: { x: 1, y: 0 },
  S: { x: 0, y: -1 },
  W: { x: -1, y: 0 },
};
const TODAY = 2000;
const GIST: CellGist = { forest: 'dense', relief: 'hills' };

const key = (c: GridCell): string => `${c.x},${c.y}`;
const add = (c: GridCell, side: MapSide): GridCell => ({
  x: c.x + STEP[side].x,
  y: c.y + STEP[side].y,
});
const days = typicalTravelDays;

function village(id: string, asleep = false): ReportVillage {
  return { id, name: `Ves ${id}`, asleep };
}

/** Zpráva o mapě – se vsí (rod `house-1`, pán `lordName`), nebo nikdo tu nebydlí. */
function report(
  cell: GridCell,
  day: number,
  source: ReportSource,
  villages: readonly ReportVillage[] | null = null,
  extra: { lordName?: string; gist?: CellGist } = {},
): CellReport {
  const settlement =
    villages === null ? null : { villages, houseId: 'house-1', lordName: extra.lordName ?? 'Pán' };
  return extra.gist === undefined
    ? { cell, day, source, settlement }
    : { cell, day, source, settlement, gist: extra.gist };
}

/** Prázdné zprávy (nikdo tu nebydlí) o čtverci 2·half + 1 kolem `center` uvnitř hranice. */
function squareReports(
  seed: number,
  center: GridCell,
  half: number,
  day = TODAY - 10,
): CellReport[] {
  const reports: CellReport[] = [];
  for (let x = center.x - half; x <= center.x + half; x++) {
    for (let y = center.y - half; y <= center.y + half; y++) {
      if (insideWorld(seed, { x, y })) reports.push(report({ x, y }, day, 'travel'));
    }
  }
  return reports;
}

function square(seed: number, center: GridCell, half: number): Set<string> {
  return new Set(squareReports(seed, center, half).map((r) => key(r.cell)));
}

/** Zprávy, v nichž `fresh` nahradí zprávy o týchž políčkách. */
function withReports(base: readonly CellReport[], fresh: readonly CellReport[]): CellReport[] {
  const replaced = new Set(fresh.map((r) => key(r.cell)));
  return [...base.filter((r) => !replaced.has(key(r.cell))), ...fresh];
}

/** První políčko okna (po prstencích od středu), které splní podmínku. */
function findCell(pred: (cell: GridCell) => boolean, half = 40): GridCell {
  for (let r = 0; r <= half; r++) {
    for (let x = -r; x <= r; x++) {
      for (let y = -r; y <= r; y++) {
        if (Math.max(Math.abs(x), Math.abs(y)) !== r) continue;
        if (pred({ x, y })) return { x, y };
      }
    }
  }
  throw new Error('Políčko v okně není.');
}

function allPaths(paths: readonly DescriptionPath[]): DescriptionPath[] {
  return paths.flatMap((p) => [p, ...allPaths(p.branches)]);
}

function allItems(description: WorldDescription): DescriptionItem[] {
  return description.sections.flatMap((s) => allPaths(s.paths).flatMap((p) => [...p.items]));
}

function sideSection(description: WorldDescription, side: MapSide): DescriptionSection {
  const section = description.sections.find(
    (s) => s.heading.kind === 'side' && s.heading.side === side,
  );
  if (section === undefined) throw new Error(`Úsek ${side} chybí.`);
  return section;
}

const villageItems = (items: readonly DescriptionItem[], id: string): DescriptionItem[] =>
  items.filter((i) => i.place.kind === 'village' && i.place.village.id === id);

/** Všechny klíče objektu do hloubky. */
function keysDeep(value: unknown, into = new Set<string>()): Set<string> {
  if (Array.isArray(value)) {
    for (const v of value) keysDeep(v, into);
  } else if (typeof value === 'object' && value !== null) {
    for (const [k, v] of Object.entries(value)) {
      into.add(k);
      keysDeep(v, into);
    }
  }
  return into;
}

/** Mapa bez stezky a bez řeky – vše kolem ní se popíše krajem. */
function bareHome(seed: number, cache: SkeletonCache): GridCell {
  return findCell((c) => {
    const f = cellFeatures(seed, c, cache);
    return f.trailSides.length === 0 && f.river === null;
  });
}

/**
 * Ves na stezce, brod za ní a průsmyk na konci: mapa vsi na stezce vedoucí k bráně světa, první
 * mapa cesty bez kostry k pojmenování, brod uprostřed a průsmyk na konci cesty.
 */
function gateTrail(seed: number, cache: SkeletonCache): { home: GridCell; route: Route } {
  for (const gate of borderGates(seed)) {
    const path = trailPath(seed, gate.connection)!;
    const inner = insideWorld(seed, path[0]!) ? path : [...path].reverse();
    const at = inner.findIndex((c) => c.x === gate.cell.x && c.y === gate.cell.y);
    for (let m = 3; m <= 8 && at - m >= 0; m++) {
      const home = inner[at - m]!;
      const known = square(seed, gate.cell, 12);
      const route = worldTrailRoutes(seed, home, known, new Set(), cache).find(
        (r) =>
          r.end === 'gate' &&
          r.steps.length === m &&
          r.steps.slice(0, -1).every((s) => !s.features.junction && !s.features.confluence) &&
          !r.steps[0]!.features.ford &&
          r.steps.slice(1, -1).some((s) => s.features.ford),
      );
      if (route !== undefined) return { home, route };
    }
  }
  throw new Error('Stezka k průsmyku s brodem není.');
}

describe('describeWorld – úseky', () => {
  it.each(SEEDS)('pevné pořadí úseků, strana bez známé mapy unknown (seed %i)', (seed) => {
    const cache = createSkeletonCache(seed);
    const home = findCell((c) => {
      const f = cellFeatures(seed, c, cache);
      const sides = f.trailSides;
      if (f.river === null || sides.length === 0 || sides.length === 4) return false;
      return worldRiverRoutes(seed, c, new Set(), new Set(), cache).length === 2;
    });
    // rod zná jen mapy od řádku vsi na sever – na jihu nikdo nebyl
    const reports = squareReports(seed, home, 5).filter((r) => r.cell.y >= home.y);
    const description = describeWorld({ worldSeed: seed, home, today: TODAY, reports });
    const trailSides = cellFeatures(seed, home, cache).trailSides;
    const headings = description.sections.map((s) =>
      s.heading.kind === 'side' ? s.heading.side : `river-${s.heading.way}`,
    );
    expect(headings).toEqual([
      ...trailSides,
      'river-up',
      'river-down',
      ...SIDES.filter((s) => !trailSides.includes(s)),
    ]);
    for (const side of SIDES) {
      expect(sideSection(description, side).unknown).toBe(side === 'S');
    }
    // strana se stezkou: napřed cesta po stezce, pak místa krajem
    for (const side of trailSides) {
      const vias = sideSection(description, side).paths.map((p) => p.via);
      expect(vias[0]).toBe('trail');
      expect(vias.slice(1).every((v) => v === 'land')).toBe(true);
    }
    expect(description.today).toBe(TODAY);
    expect(Object.isFrozen(description.sections[0])).toBe(true);
  });

  it.each(SEEDS)('ves na stezce, brod za ní a průsmyk na konci (seed %i)', (seed) => {
    const cache = createSkeletonCache(seed);
    const { home, route } = gateTrail(seed, cache);
    const first = route.steps[0]!.cell;
    const reports = withReports(squareReports(seed, route.steps.at(-1)!.cell, 12), [
      report(first, TODAY - 30, 'travel', [village('hrusov')], { lordName: 'Bořivoj' }),
    ]);
    const description = describeWorld({ worldSeed: seed, home, today: TODAY, reports });
    const section = sideSection(description, route.leaves);
    const trail = section.paths[0]!;
    expect(trail.via).toBe('trail');
    expect(trail.end).toBe('gate');
    expect(trail.items[0]).toEqual({
      place: { kind: 'village', village: village('hrusov'), lordName: 'Bořivoj' },
      days: days(1),
      via: 'trail',
      source: 'travel',
      reportDay: TODAY - 30,
      stale: false,
    });
    const fords = route.steps.filter((s) => s.features.ford).map((s) => s.days);
    expect(trail.items.filter((i) => i.place.kind === 'ford').map((i) => i.days)).toEqual(fords);
    const last = trail.items.at(-1)!;
    expect(last.place.kind === 'gate' || last.place.kind === 'border').toBe(true);
    expect(trail.items.find((i) => i.place.kind === 'gate')!.days).toBe(days(route.steps.length));
    // položky v pořadí cesty
    const order = trail.items.map((i) => i.days);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(fords[0]).toBeGreaterThan(days(1));

    // políčko popsané po stezce se ve straně neopakuje
    expect(villageItems(allItems(description), 'hrusov')).toHaveLength(1);
    for (const path of section.paths.slice(1))
      expect(villageItems(path.items, 'hrusov')).toEqual([]);
  });

  it.each(SEEDS)('ves krajem do strany podle kvadrantu, zdroj a stáří zprávy (seed %i)', (seed) => {
    const cache = createSkeletonCache(seed);
    const home = bareHome(seed, cache);
    const at = (dx: number, dy: number): GridCell => ({ x: home.x + dx, y: home.y + dy });
    const reports = [
      // ves jen z vyprávění kupců
      report(at(3, 1), TODAY - 10, 'merchants', [village('kupci')]),
      // remíza |dx| = |dy| jde na sever, zpráva starší než rok
      report(at(-2, 2), TODAY - WORLD_DESCRIPTION.staleDays - 1, 'travel', [village('stara')]),
      // zpráva přesně rok stará ještě rok nenese
      report(at(1, -4), TODAY - WORLD_DESCRIPTION.staleDays, 'near', [village('rok')]),
    ];
    const description = describeWorld({ worldSeed: seed, home, today: TODAY, reports });
    expect(description.sections.map((s) => s.heading)).toEqual(
      SIDES.map((side) => ({ kind: 'side', side })),
    );
    const one = (side: MapSide, id: string): DescriptionItem => {
      const items = villageItems(sideSection(description, side).paths[0]!.items, id);
      expect(items).toHaveLength(1);
      return items[0]!;
    };
    expect(one('E', 'kupci')).toMatchObject({
      days: days(3),
      via: 'land',
      source: 'merchants',
      stale: false,
    });
    expect(one('N', 'stara')).toMatchObject({ days: days(2), source: 'travel', stale: true });
    expect(one('S', 'rok')).toMatchObject({ days: days(4), source: 'near', stale: false });
    expect(sideSection(description, 'W')).toEqual({
      heading: { kind: 'side', side: 'W' },
      paths: [],
      unknown: true,
    });
    for (const side of ['N', 'E', 'S'] as const) {
      const path = sideSection(description, side).paths[0]!;
      expect(path.end).toBe('land');
      expect(path.branches).toEqual([]);
    }
  });

  it.each(SEEDS)('snímek ze dne zprávy – nová ves chybí, zaniklá zůstane (seed %i)', (seed) => {
    const cache = createSkeletonCache(seed);
    const home = bareHome(seed, cache);
    const reports = [
      // ves tu dnes stojí, ale v den zprávy tu nikdo nebydlel
      report({ x: home.x + 2, y: home.y }, TODAY - 100, 'travel'),
      // ves mezitím opuštěná – ve zprávě je živá, pán ze dne zprávy
      report({ x: home.x - 2, y: home.y }, TODAY - 100, 'travel', [village('zanikla')], {
        lordName: 'Vratislav',
      }),
    ];
    const description = describeWorld({ worldSeed: seed, home, today: TODAY, reports });
    const villages = allItems(description).filter((i) => i.place.kind === 'village');
    expect(villages.map((i) => i.place)).toEqual([
      { kind: 'village', village: village('zanikla'), lordName: 'Vratislav' },
    ]);
  });

  it.each(SEEDS)('ráz krajiny jen u map okolí vsi (seed %i)', (seed) => {
    const cache = createSkeletonCache(seed);
    const home = bareHome(seed, cache);
    const reports = [
      report({ x: home.x + 1, y: home.y + 1 }, TODAY - 5, 'near', null, { gist: GIST }),
      report({ x: home.x + 2, y: home.y + 2 }, TODAY - 5, 'travel', null, { gist: GIST }),
    ];
    const description = describeWorld({ worldSeed: seed, home, today: TODAY, reports });
    const gists = allItems(description).filter((i) => i.place.kind === 'gist');
    expect(gists).toEqual([
      {
        place: { kind: 'gist', gist: GIST },
        days: days(1),
        via: 'land',
        source: 'near',
        reportDay: TODAY - 5,
        stale: false,
        bearing: 'NE',
      },
    ]);
  });
});

describe('describeWorld – řeka', () => {
  it.each(SEEDS)('mapa vsi je pramenem – proti proudu konec source (seed %i)', (seed) => {
    const cache = createSkeletonCache(seed);
    const source = findCell(
      (c) =>
        cellFeatures(seed, c, cache).river !== null &&
        worldRiverRoutes(seed, c, new Set(), new Set(), cache).length === 1,
    );
    const description = describeWorld({
      worldSeed: seed,
      home: source,
      today: TODAY,
      reports: squareReports(seed, source, 3),
    });
    const up = description.sections.find(
      (s) => s.heading.kind === 'river' && s.heading.way === 'up',
    );
    const name = riverNameAt(seed, source)!;
    expect(up).toEqual({
      heading: { kind: 'river', way: 'up', name },
      paths: [
        {
          via: 'river',
          items: [],
          branches: [],
          end: 'source',
          reach: 0,
          toward: null,
          river: name,
        },
      ],
      unknown: false,
    });
  });

  it.each(SEEDS)('řeka odtékající za hranici – místo border (seed %i)', (seed) => {
    const cache = createSkeletonCache(seed);
    // mapa u hor, z níž řeka odtéká k průlomu, a mapa nad ní, odkud do ní řeka teče
    const mask = worldMask(seed);
    let found: { home: GridCell; exit: GridCell } | null = null;
    for (let x = mask.bounds.minX; x <= mask.bounds.maxX && found === null; x++) {
      for (let y = mask.bounds.minY; y <= mask.bounds.maxY && found === null; y++) {
        const exit = { x, y };
        if (!mask.inside(exit)) continue;
        if (cellFeatures(seed, exit, cache).river?.downstream !== null) continue;
        const home = (['N', 'E', 'S', 'W'] as const)
          .map((s) => add(exit, s))
          .find((c) => {
            const down = mask.inside(c) ? cellFeatures(seed, c, cache).river?.downstream : null;
            return down !== null && down !== undefined && key(down) === key(exit);
          });
        if (home !== undefined) found = { home, exit };
      }
    }
    expect(found).not.toBeNull();
    const { home, exit } = found!;
    // rod zná jen mapu, odkud řeka odtéká ven
    const reports = [report(exit, TODAY - 5, 'travel')];
    const description = describeWorld({ worldSeed: seed, home, today: TODAY, reports });
    const down = description.sections.find(
      (s) => s.heading.kind === 'river' && s.heading.way === 'down',
    )!;
    expect(down.unknown).toBe(false);
    expect(down.paths[0]!.end).toBe('border');
    // mapa je popsaná jednou – po řece, nebo už po stezce, která do ní z mapy vsi vede
    const borders = allItems(description).filter((i) => i.place.kind === 'border');
    expect(borders.map((i) => i.days)).toEqual([days(1)]);
  });

  it.each(SEEDS)('řeka má jméno – nadpis, soutok s větším tokem, konec cesty (seed %i)', (seed) => {
    // ves na konci menšího toku, který se o mapu dál vlévá do většího (bez stezky – soutok
    // nepopíše cesta po stezce)
    const cache = createSkeletonCache(seed);
    const course = riverNames(seed).courses.find((c) => {
      const last = c.cells[c.cells.length - 1]!;
      const after = drainTarget(seed, last);
      return (
        after !== null &&
        insideWorld(seed, last) &&
        insideWorld(seed, after) &&
        riverNameAt(seed, after) !== null &&
        cellFeatures(seed, last, cache).trailSides.length === 0 &&
        cellFeatures(seed, after, cache).trailSides.length === 0
      );
    })!;
    const home = course.cells[course.cells.length - 1]!;
    const confluence = drainTarget(seed, home)!;
    const reports = squareReports(seed, home, 2);
    const description = describeWorld({ worldSeed: seed, home, today: TODAY, reports });
    const up = description.sections.find(
      (s) => s.heading.kind === 'river' && s.heading.way === 'up',
    );
    const down = description.sections.find(
      (s) => s.heading.kind === 'river' && s.heading.way === 'down',
    )!;
    expect(up?.heading).toEqual({ kind: 'river', way: 'up', name: course.name });
    expect(down.heading).toEqual({ kind: 'river', way: 'down', name: course.name });
    const path = down.paths[0]!;
    const meeting = path.items.find((i) => i.place.kind === 'confluence');
    expect(meeting?.place).toEqual({
      kind: 'confluence',
      river: riverNameAt(seed, confluence),
      tributaries: riverNames(seed).endingAt(confluence),
    });
    expect(riverNames(seed).endingAt(confluence)).toContain(course.name);
    // konec cesty po proudu nese jméno řeky na poslední známé mapě
    const known = new Set(reports.map((r) => key(r.cell)));
    let last = home;
    for (let next = drainTarget(seed, home); next !== null && known.has(key(next));) {
      if (!insideWorld(seed, next)) break;
      last = next;
      next = drainTarget(seed, next);
    }
    expect(path.river).toBe(riverNameAt(seed, last));
    expect(path.river).not.toBe(course.name);
    // brody a soutoky všude v popisu nesou jméno řeky
    const many = describeWorld({
      worldSeed: seed,
      home,
      today: TODAY,
      reports: squareReports(seed, home, 12),
    });
    const named = allItems(many).filter(
      (i) => i.place.kind === 'ford' || i.place.kind === 'confluence',
    );
    expect(named.length).toBeGreaterThan(0);
    for (const item of named) {
      if (item.place.kind !== 'ford' && item.place.kind !== 'confluence') continue;
      expect(typeof item.place.river).toBe('string');
      if (item.place.kind === 'confluence') {
        expect(item.place.tributaries?.length ?? 0).toBeGreaterThan(0);
      }
    }
  });

  it.each(SEEDS)('mapa bez řeky nemá úseky řeky (seed %i)', (seed) => {
    const cache = createSkeletonCache(seed);
    const home = findCell((c) => {
      const f = cellFeatures(seed, c, cache);
      return f.river === null && f.trailSides.length > 0;
    });
    const description = describeWorld({
      worldSeed: seed,
      home,
      today: TODAY,
      reports: squareReports(seed, home, 4),
    });
    expect(description.sections.every((s) => s.heading.kind === 'side')).toBe(true);
    expect(description.sections).toHaveLength(4);
  });
});

describe('describeWorld – čistá funkce a soukromí', () => {
  it.each(SEEDS)('stejné zprávy v jiném pořadí dají týž popis (seed %i)', (seed) => {
    const cache = createSkeletonCache(seed);
    const home = findCell((c) => {
      const f = cellFeatures(seed, c, cache);
      return f.river !== null && f.trailSides.length >= 2;
    });
    const base = squareReports(seed, home, 20);
    const villages = base
      .filter((_, i) => i % 37 === 0)
      .map((r, i) =>
        report(r.cell, TODAY - 50 - i, i % 3 === 0 ? 'merchants' : 'travel', [village(`v${i}`)], {
          gist: GIST,
        }),
      );
    // starší zprávy o týchž mapách – novější vyhraje, ať přijdou kdykoli
    const older = villages.map((r) => report(r.cell, r.day - 400, 'near', [village('stara')]));
    const reports = withReports(base, villages);
    const expected = describeWorld({ worldSeed: seed, home, today: TODAY, reports });
    const rotated = [...older, ...reports.slice(500), ...reports.slice(0, 500)].reverse();
    const again = describeWorld({ worldSeed: seed, home, today: TODAY, reports: rotated });
    expect(again).toEqual(expected);
    expect(villageItems(allItems(again), 'stara')).toEqual([]);
    expect(allItems(again).filter((i) => i.place.kind === 'village')).toHaveLength(villages.length);
  });

  it.each(SEEDS)(
    'popis nese jen to, co rod zjistil – bez seedu, id rodu a souřadnic (seed %i)',
    (seed) => {
      const cache = createSkeletonCache(seed);
      const { home, route } = gateTrail(seed, cache);
      const reports = withReports(squareReports(seed, home, 15), [
        report(route.steps[0]!.cell, TODAY - 30, 'merchants', [village('a')], { gist: GIST }),
      ]);
      const description = describeWorld({ worldSeed: seed, home, today: TODAY, reports });
      const keys = keysDeep(description);
      for (const banned of [
        'seed',
        'worldSeed',
        'weather',
        'stores',
        'people',
        'toll',
        'houseId',
      ]) {
        expect(keys.has(banned)).toBe(false);
      }
      expect(keys.has('cell')).toBe(false);
      expect(keys.has('x')).toBe(false);
      expect(JSON.stringify(description)).not.toContain('house-1');
    },
  );

  it('každé políčko se popíše jednou – stezka, řeka a kraj se nepřekrývají', () => {
    const [seed] = SEEDS as [number];
    const cache = createSkeletonCache(seed);
    const home = findCell((c) => {
      const f = cellFeatures(seed, c, cache);
      return f.river !== null && f.trailSides.length >= 2;
    });
    // ves na každé známé mapě – počet vsí v popisu = počet známých map kromě mapy vsi
    const reports = squareReports(seed, home, 8).map((r, i) =>
      report(r.cell, r.day, 'travel', [village(`v${i}`)]),
    );
    const description = describeWorld({ worldSeed: seed, home, today: TODAY, reports });
    const ids = allItems(description)
      .filter((i) => i.place.kind === 'village')
      .map((i) => (i.place.kind === 'village' ? i.place.village.id : ''));
    expect(new Set(ids).size).toBe(ids.length);
    const homeIndex = reports.findIndex((r) => key(r.cell) === key(home));
    expect(ids).not.toContain(`v${homeIndex}`);
    expect(ids).toHaveLength(reports.length - 1);
  });
});

describe('bearingOf', () => {
  it('osm stran – přímo do odchylky 2 : 5, jinak úhlopříčně', () => {
    const home = { x: 10, y: 10 };
    const at = (dx: number, dy: number): string => bearingOf(home, { x: 10 + dx, y: 10 + dy });
    expect([at(0, 1), at(1, 1), at(1, 0), at(1, -1), at(0, -1), at(-1, -1), at(-1, 0)]).toEqual([
      'N',
      'NE',
      'E',
      'SE',
      'S',
      'SW',
      'W',
    ]);
    expect(at(-1, 1)).toBe('NW');
    expect(at(1, 3)).toBe('N');
    expect(at(1, 2)).toBe('NE');
    expect(at(-5, 2)).toBe('W');
  });
});
