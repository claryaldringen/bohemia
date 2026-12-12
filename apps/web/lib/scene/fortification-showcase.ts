// Ukázka opevnění na /dev/buildings (fortifications.md – Ve scéně) bez Babylonu: polský plot,
// palisáda, val, val s palisádou, staveniště po úsecích, stáří a průlom; hradby (Hradby
// a obrana) – palisáda s ochozem, roštová a komorová hradba, ochoz na valu a jejich staveniště –
// skutečná opevnění z jádra (obvod, úseky a brány z plochy po čtvercích), jen stáří a stavba
// jsou dané ukázkou. Brány a příkop (plán hradeb Ú18): val vně hradby s vodou (v zimě led),
// klešťová brána a věž nad vraty.
import {
  FORT_DAYS_PER_YEAR,
  fortificationArea,
  areaOutline,
  fortSegments,
  type FortBuildWork,
  type FortKind,
  type FortTop,
  type Fortification,
  type GridGeometry,
} from '@bohemia/game';
import {
  sceneFortGates,
  sceneFortification,
  type SceneFortification,
  type SceneFortSegment,
} from '../fort-view';

/** Ukázka opevnění – tlačítko Opevnění. */
export const SHOWCASE_FORTS = {
  id: 'opevneni',
  label: 'Opevnění',
  focus: { x: -8, z: 133, radius: 58 },
} as const;

/** Ukázka hradeb – tlačítko Hradby (východně od opevnění). */
export const SHOWCASE_WALLS = {
  id: 'hradby',
  label: 'Hradby',
  focus: { x: 118, z: 140, radius: 62 },
} as const;

/** Ukázka bran a příkopu – tlačítko Brány (jižně od opevnění). */
export const SHOWCASE_GATES = {
  id: 'brany',
  label: 'Brány',
  focus: { x: -8, z: 55, radius: 120 },
} as const;

/** Den ukázky – stáří hotových bran a věží (2 roky). */
const DEMO_DAY = 2 * FORT_DAYS_PER_YEAR;

/** Mřížka louky ukázky (400 m – střed v počátku, čtverce 15 m jako ve hře). */
export const SHOWCASE_FORT_GEO: GridGeometry = { size: 26, cellSizeM: 15 };

/** Jedno opevnění ukázky. */
export interface DemoFort {
  id: number;
  kind: FortKind;
  top?: FortTop;
  /** Obdélník čtverců plochy: levý dolní čtverec a rozměry. */
  cells: { x: number; y: number; w: number; h: number };
  /**
   * Brány: úsek a poloha na jeho rovné části (m od začátku; chybí – uprostřed), klešťová brána
   * a věž nad vraty (hotové – 2 roky).
   */
  gates?: { segment: number; offsetM?: number; pincer?: boolean; tower?: boolean }[];
  /**
   * Val doplněný vně hradby na všech dílech (`rampartOutside`): napuštěný příkop na dílech `water`,
   * stáří hradby `wallAge` (chybí – rok); `age` je pak stáří valu (null – val se staví).
   */
  outside?: { water?: readonly number[]; wallAge?: number };
  /** Stáří úseků v letech (null – úsek nestojí). */
  age?: (segment: number) => number | null;
  /** Stav úseků 0–1 (chátrání za životností). */
  state?: number;
  /** Prolomené úseky. */
  breached?: readonly number[];
  /** Rozestavěné: co se staví a průběh úseků 0–1. */
  work?: { kind: FortBuildWork; progress: (segment: number) => number | undefined };
  rampartHeight?: number;
  gatesClosed?: boolean;
}

/** Opevnění pro scénu z popisu ukázky (tvar z jádra – `fortificationOutline`). */
export function demoFortification(demo: DemoFort, geo: GridGeometry): SceneFortification {
  const cells = [];
  for (let x = 0; x < demo.cells.w; x++)
    for (let y = 0; y < demo.cells.h; y++) cells.push({ x: demo.cells.x + x, y: demo.cells.y + y });
  const area = fortificationArea(cells, null, geo);
  if ('error' in area) throw new Error(`Plocha ukázky opevnění ${demo.id}: ${area.error}`);
  const outline = areaOutline(area, demo.kind);
  const shapes = fortSegments(outline);
  const age = demo.age ?? ((): number => 1);
  const fort: Fortification = {
    id: demo.id,
    grid: null,
    cells,
    kind: demo.kind,
    ...(demo.top ? { top: demo.top } : {}),
    segments: shapes.map((s) => {
      const a = age(s.index);
      if (demo.outside)
        return {
          index: s.index,
          kind: 'rampart' as const,
          top: demo.kind as Exclude<FortKind, 'rampart'>,
          builtDay: a === null ? null : 0,
          topBuiltDay: 0,
          rampartOutside: true as const,
          ...(a !== null && demo.outside.water?.includes(s.index) ? { moatDay: 0 } : {}),
          state: demo.state ?? 1,
        };
      return {
        index: s.index,
        builtDay: a === null ? null : 0,
        ...(demo.top ? { topBuiltDay: a === null ? null : 0 } : {}),
        state: demo.state ?? 1,
        ...(demo.breached?.includes(s.index) ? { breachedDay: 0 } : {}),
      };
    }),
    gates: (demo.gates ?? []).map((g) => {
      const line = shapes[g.segment]!.line;
      const offsetM = g.offsetM ?? line.length / 2;
      return {
        segment: g.segment,
        offsetM,
        x: line.x + line.dx * offsetM,
        z: line.z + line.dz * offsetM,
        ...(g.pincer ? { pincerDay: 0 } : {}),
        ...(g.tower ? { towerDay: 0 } : {}),
      };
    }),
    ...(demo.rampartHeight !== undefined ? { rampartHeight: demo.rampartHeight } : {}),
  };
  const looks = shapes.map((s): SceneFortSegment => {
    const a = age(s.index);
    const p = demo.work?.progress(s.index);
    return {
      age: a,
      ...(demo.top ? { topAge: a } : {}),
      ...(demo.outside ? { topAge: demo.outside.wallAge ?? 1 } : {}),
      ...(p !== undefined ? { progress: p } : {}),
    };
  });
  const gateLooks = sceneFortGates(fort, outline, DEMO_DAY);
  return sceneFortification(fort, outline, looks, {
    building: demo.work !== undefined,
    ...(demo.work ? { work: demo.work.kind } : {}),
    ...(demo.gatesClosed && fort.gates.length > 0
      ? { closedGates: fort.gates.map((g) => g.segment) }
      : {}),
    ...(gateLooks ? { gateLooks } : {}),
  });
}

/**
 * Opevnění ukázky v řadách na severu louky: plot, palisáda, val (zarostlý), val s palisádou
 * (brána otevřená); staveniště palisády (hotové úseky od brány, rozdělaný úsek se žlabem), stará
 * palisáda za životností (šedá, nakřivo, mezery), průlom (vyvrácené kůly, rozsekaná zavřená
 * brána) a rozestavěný val (příkop se prohlubuje, val roste).
 */
export function showcaseFortifications(): SceneFortification[] {
  const demos: DemoFort[] = [
    { id: 1, kind: 'fence', cells: { x: 1, y: 20, w: 2, h: 2 }, gates: [{ segment: 4 }] },
    { id: 2, kind: 'palisade', cells: { x: 4, y: 20, w: 2, h: 2 }, gates: [{ segment: 4 }] },
    {
      id: 3,
      kind: 'rampart',
      cells: { x: 7, y: 20, w: 3, h: 3 },
      gates: [{ segment: 7 }],
      age: () => 3,
    },
    {
      id: 4,
      kind: 'rampart',
      top: 'palisade',
      cells: { x: 11, y: 20, w: 3, h: 3 },
      gates: [{ segment: 7 }],
      age: () => 1.2,
    },
    {
      id: 5,
      kind: 'palisade',
      cells: { x: 1, y: 24, w: 3, h: 2 },
      gates: [{ segment: 7 }],
      age: (s) => (s >= 7 ? 0 : null),
      work: { kind: 'build', progress: (s) => (s >= 7 ? 1 : s === 0 ? 0.7 : s === 1 ? 0.15 : 0) },
    },
    {
      id: 6,
      kind: 'palisade',
      cells: { x: 5, y: 24, w: 2, h: 2 },
      gates: [{ segment: 4 }],
      age: () => 22,
      state: 0.55,
    },
    {
      id: 7,
      kind: 'palisade',
      cells: { x: 8, y: 24, w: 2, h: 2 },
      gates: [{ segment: 4 }],
      breached: [1, 4],
      gatesClosed: true,
    },
    {
      id: 8,
      kind: 'rampart',
      cells: { x: 11, y: 24, w: 3, h: 2 },
      gates: [{ segment: 7 }],
      age: () => null,
      work: { kind: 'build', progress: (s) => [1, 1, 0.8, 0.45, 0.15][s] ?? 0 },
    },
    // hradby: ochoz, roštová, komorová; na jihu ochoz na valu a staveniště roštové a komorové
    { id: 9, kind: 'walkway', cells: { x: 16, y: 20, w: 2, h: 2 }, gates: [{ segment: 4 }] },
    { id: 10, kind: 'crib', cells: { x: 19, y: 20, w: 3, h: 3 }, gates: [{ segment: 7 }] },
    {
      id: 11,
      kind: 'chamber',
      cells: { x: 23, y: 20, w: 3, h: 3 },
      gates: [{ segment: 7 }],
      age: () => 12,
    },
    {
      id: 12,
      kind: 'rampart',
      top: 'walkway',
      cells: { x: 16, y: 24, w: 3, h: 2 },
      gates: [{ segment: 7 }],
      age: () => 4,
    },
    {
      id: 13,
      kind: 'crib',
      cells: { x: 20, y: 24, w: 2, h: 2 },
      gates: [{ segment: 4 }],
      age: (s) => (s >= 6 ? 0 : null),
      work: { kind: 'build', progress: (s) => (s >= 6 ? 1 : ([0.75, 0.5, 0.25][s] ?? 0)) },
    },
    {
      id: 14,
      kind: 'chamber',
      cells: { x: 23, y: 24, w: 2, h: 2 },
      gates: [{ segment: 4 }],
      age: (s) => (s >= 6 ? 0 : null),
      work: { kind: 'build', progress: (s) => (s >= 6 ? 1 : ([0.85, 0.6, 0.3][s] ?? 0)) },
    },
  ];
  return [...demos, ...GATE_DEMOS].map((d) => demoFortification(d, SHOWCASE_FORT_GEO));
}

/**
 * Brány a příkop (plán hradeb Ú18): palisáda s valem vně a vodou v polovině příkopu (v zimě led),
 * palisáda s ochozem s valem vně, klešťovou bránou a věží, palisáda s klešťovou bránou (vrata
 * zavřená; od 9. 11. 2026 jen stojící brána starší vsi – nová klešťová chce ochoz), roštová hradba s klešťovou bránou a věží a palisáda, ke které se val vně teprve
 * dosypává.
 */
const GATE_DEMOS: DemoFort[] = [
  {
    id: 15,
    kind: 'palisade',
    cells: { x: 1, y: 16, w: 3, h: 2 },
    gates: [{ segment: 7 }],
    age: () => 3,
    outside: { water: [0, 1, 2, 3, 4, 5] },
  },
  {
    id: 16,
    kind: 'walkway',
    cells: { x: 6, y: 15, w: 3, h: 3 },
    gates: [{ segment: 1, pincer: true, tower: true }],
    age: () => 2,
    outside: { wallAge: 3 },
  },
  {
    id: 17,
    kind: 'palisade',
    cells: { x: 11, y: 15, w: 3, h: 3 },
    gates: [{ segment: 1, pincer: true }],
    gatesClosed: true,
  },
  {
    id: 18,
    kind: 'crib',
    cells: { x: 16, y: 15, w: 3, h: 3 },
    gates: [{ segment: 1, pincer: true, tower: true }],
  },
  {
    id: 19,
    kind: 'palisade',
    cells: { x: 21, y: 16, w: 3, h: 2 },
    gates: [{ segment: 7 }],
    age: () => null,
    outside: { wallAge: 4 },
    work: { kind: 'rampart', progress: (s) => [1, 1, 0.7, 0.35, 0.1][s] ?? 0 },
  },
];
