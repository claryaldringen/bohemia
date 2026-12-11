import { describe, expect, it } from 'vitest';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import type { Dwelling, Fortification, Person, VillageState } from '../../village/types';
import { rankSpot, type Fighter } from '../battle';
import type { CampaignMap, CampaignWorld } from '../campaign-types';
import { journeyFinished, newJourney, stepJourney } from '../journey';
import type { BuildingTarget, JourneyState } from '../journey-types';
import { MarchGridMemo } from '../march-grid';
import { msOfTick } from '../ticks';
import { withinWalls } from '../wall-defense';
import { field, forestSouth, fortOf, land } from './battle-fixtures';
import { LAUNCH, SUMMER, world as clock } from './campaign-fixtures';

// Útok na dům za palisádou (groups.md – řádek 58: útok na dům = nájezd na ves; war.md – Přechod
// hradby v boji, Prolomení v boji). Skupina jde k domu uvnitř opevnění bez průchodu a zastaví u
// hradby (nejbližší místo, kam dojde) – nájezd začne těsně u stěny. Útočník musí zůstat venku a jít
// přes hradbu (žebřík z lesa nebo prolomení), ne se v šiku na začátku boje ocitnout uvnitř obvodu
// (dřív `rankSpot` posunul prvního muže šiku o 4 m napříč – přes stěnu; v e2e stál vojvoda 0,2 m
// za čarou palisády a přes hradbu nešel).

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 880, z: 0 } };
const CELL = { x: 1, y: 0 };
const MEADOW: CampaignMap = { landscape: land(), obstacles: null, villageIds: [] };
/** Dům uprostřed opevnění – skupina od západu dojde k hradbě na východní straně (jako v e2e). */
const HOUSE: Dwelling = {
  id: 7,
  type: 'polozemnice',
  builtDay: SUMMER - 400,
  condition: 1,
  position: { x: 0, z: 0, rotation: 0 },
};
const T: BuildingTarget = {
  kind: 'building',
  villageId: 'knezice',
  dwellingId: 7,
  houseId: 'h2',
  name: 'Kněžice',
  cell: CELL,
  pos: { x: 0, z: 0 },
};

/** Kněžice s opevněním `fort`: vojvoda a muž rodu v domě 7 (obránci), žena. */
function knezice(fort: Fortification): VillageState {
  const people: Person[] = [
    ...[1, 3].map((id): Person => ({
      ...kin({ id, age: 30, sex: 'male', home: 7 }, SUMMER),
      line: true as const,
    })),
    kin({ id: 2, age: 28, sex: 'female', home: 7 }, SUMMER),
  ];
  return village(people, [structuredClone(HOUSE)], {
    lastDay: SUMMER,
    storesKg: 500,
    grainPits: [],
    dynasty: { lordId: 1, lords: [] },
    fortifications: [fort],
  });
}

function worldOf(target: VillageState, n: number): CampaignWorld {
  const people = Array.from({ length: n }, (_, i) =>
    kin({ id: i + 1, age: 30, sex: 'male' }, SUMMER),
  );
  const lhota = village(people, undefined, { lastDay: SUMMER });
  const map: CampaignMap = {
    landscape: land(forestSouth),
    obstacles: null,
    villageIds: ['knezice'],
  };
  return {
    clock,
    landscapeOf: (cell) => (cell.x === 1 && cell.y === 0 ? map : MEADOW),
    villageAt: (id) => (id === 'lhota' ? lhota : id === 'knezice' ? target : null),
    villageGone: (id) => id !== 'lhota' && id !== 'knezice',
    grids: new MarchGridMemo(),
  };
}

/** Výprava `j1` s `n` muži Lhoty (bez luků) ≈ 180 m západně od domu, skupina má Útok na dům. */
function journey(n: number): JourneyState {
  const s = newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'p1',
      houseId: 'h1',
      home: HOME,
      recruits: Array.from({ length: n }, (_, i) => ({
        ref: { villageId: 'lhota', personId: i + 1 },
        lord: i === 0,
        strength: 1,
        fight: 50,
        foodKg: 5,
        bornDay: SUMMER - 30 * 365,
      })),
      startMs: msOfTick(LAUNCH, clock),
    },
    clock,
  );
  for (const g of s.groups) {
    g.cell = { ...CELL };
    g.pos = { x: -180, z: 0 };
    g.goal = null;
    g.arrived = true;
  }
  s.parties[0]!.attack = structuredClone(T);
  return s;
}

/** Na stěně nebo za ní, aniž by přelezl či prošel průlomem: jen po žebříku a průlomem smí dovnitř. */
const crossing = (f: Fighter): boolean =>
  f.climb !== undefined && ['up', 'over', 'down'].includes(f.climb.phase);

interface Seen {
  /** Útočníci v prvním taktu boje. */
  first: Fighter[];
  /** Útočník uvnitř obvodu bez přechodu hradby či průlomu (id). */
  slipped: string[];
  /** Stavy útočníků po celou dobu boje (`climb` s fází, `breach` s místem). */
  states: Set<string>;
}

/** Nájezd taktu po taktu (nejvýš `max` taktů): co útočníci dělali a kde stáli. */
function watch(fort: Fortification, n: number, max: number): Seen {
  const world = worldOf(knezice(fort), n);
  const bf = field([fort], forestSouth).forts[0]!;
  let s = journey(n);
  const seen: Seen = { first: [], slipped: [], states: new Set() };
  for (let i = 0; i < max && !journeyFinished(s); i++) {
    s = stepJourney(s, s.tick + 1, [], world).state;
    const b = s.raids?.[0]?.battle;
    if (!b) continue;
    const attackers = b.fighters.filter((f) => f.side === 'attack');
    if (seen.first.length === 0) seen.first = structuredClone(attackers);
    const breached = b.breaches.some((br) => br.progress.breached);
    for (const f of attackers) {
      if (f.state === 'climb') seen.states.add(`climb:${f.climb?.phase ?? ''}`);
      else if (f.state === 'breach') seen.states.add(`breach:${f.breachAt ?? ''}`);
      else seen.states.add(f.state);
      const inside = withinWalls(bf, f.pos);
      if (inside && !breached && !crossing(f) && !seen.slipped.includes(f.id)) {
        // za hradbou bez přechodu – leda už přelezl (pak prošel fází `down`)
        if (!seen.states.has('climb:down')) seen.slipped.push(f.id);
      }
    }
  }
  return seen;
}

describe('rankSpot u hradby', () => {
  it('místo šiku za stěnou – muž stojí na místě skupiny; bez stěny šik jako dřív', () => {
    const f = field([fortOf('walkway')], forestSouth);
    const bf = f.forts[0]!;
    // skupina 3,75 m východně od hradby (x = 30): první muž šiku by stál o 4 m západněji – za ní
    const at = { x: 33.75, z: 1.25 };
    expect(withinWalls(bf, { x: at.x - 4, z: at.z })).toBe(true);
    expect(rankSpot(f.grid, at, 0)).toEqual(at);
    for (let k = 0; k < 10; k++) expect(withinWalls(bf, rankSpot(f.grid, at, k))).toBe(false);
    // daleko od hradby beze změny
    expect(rankSpot(f.grid, { x: 101.25, z: 1.25 }, 0)).toEqual({ x: 97.25, z: 1.25 });
  });
});

describe('Útok na dům za palisádou – útočník jde přes hradbu', () => {
  it('sám u palisády s ochozem: stojí venku a jde pro žebřík do lesa', () => {
    const seen = watch(fortOf('walkway'), 1, 600);
    expect(seen.first).toHaveLength(1);
    const bf = field([fortOf('walkway')], forestSouth).forts[0]!;
    expect(withinWalls(bf, seen.first[0]!.pos)).toBe(false);
    expect(seen.slipped).toEqual([]);
    expect(seen.states.has('climb:make')).toBe(true);
  });

  it('sám u palisády bez ochozu: žebřík', () => {
    const seen = watch(fortOf('palisade'), 1, 600);
    expect(seen.slipped).toEqual([]);
    expect(seen.states.has('climb:make')).toBe(true);
  });

  it('čtyři u palisády s ochozem: nikdo v šiku za hradbou, prolamují nebo lezou', () => {
    const seen = watch(fortOf('walkway'), 4, 600);
    const bf = field([fortOf('walkway')], forestSouth).forts[0]!;
    expect(seen.first).toHaveLength(4);
    for (const f of seen.first) expect(withinWalls(bf, f.pos)).toBe(false);
    expect(seen.slipped).toEqual([]);
    expect([...seen.states].some((x) => x.startsWith('breach:') || x === 'climb:make')).toBe(true);
  });
});
