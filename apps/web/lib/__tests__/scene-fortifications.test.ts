import { describe, expect, it } from 'vitest';
import {
  dayIndexOf,
  FORT_GATE_LOW,
  NOTHING_TO_DISMANTLE,
  fortificationArea,
  areaOutline,
  fortSegments,
  fortificationOutline,
  FORT_LEAD_SECTION,
  foundVillage,
  generateLandscape,
  pathVillageOf,
  summarizeVillage,
  tileCenterWorld,
  type Construction,
  type Fortification,
  type TileCell,
  type VillageState,
} from '@bohemia/game';
import { fortBuilds, fortStakingLines, segmentBuild } from '../scene/fortification-layout';
import { fortificationViews, sceneFortifications } from '../fort-view';
import { fortTargetAt, pickVillageTarget } from '../scene/village-picking';
import { sceneVillage } from '../village-view-scene';

// Opevnění ve scéně (fortifications.md – Brány): náhled vozové cesty (`planWagonRoad` nad vsí
// scény) a trasy vozů prohlížeče musí vidět tytéž stěny a brány jako síť serveru – scéna je bere
// z téže funkce jádra (`pathFortificationsOf`), ne z vlastního výpočtu.

const DAY = dayIndexOf({ year: 600, month: 5, day: 5 });

describe('stěny opevnění ve scéně jako na serveru', () => {
  it('scéna nese tytéž stěny a brány jako ves pro pěšiny serveru', () => {
    const landscape = generateLandscape(42);
    const site = landscape.villageSite;
    const home = tileCenterWorld(landscape, site.x, site.y);
    const state = foundVillage({
      seed: 5,
      day: DAY - 10,
      dwellingPosition: { x: home.x, z: home.z, rotation: 0 },
    });
    const cells: TileCell[] = [];
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) cells.push({ x: site.x + i, y: site.y + j });
    }
    const area = fortificationArea(cells, null, landscape);
    if ('error' in area) throw new Error('plocha opevnění testu');
    const shapes = fortSegments(areaOutline(area, 'fence'));
    state.fortifications = [
      {
        id: 50,
        grid: null,
        cells,
        kind: 'fence',
        segments: shapes.map((s) => ({
          index: s.index,
          builtDay: s.index < 6 ? DAY - 5 : null,
          state: 1,
        })),
        gates: [],
      },
    ];
    const scene = sceneVillage(state, landscape, DAY, summarizeVillage(state, DAY));
    const server = pathVillageOf(state, DAY, landscape).fortifications;
    expect(server).toHaveLength(1);
    expect(server![0]!.walls.length).toBeGreaterThan(0);
    expect(scene.fortifications).toEqual(server);
  });
});

// Rozestavěné opevnění od 0 % (Martin 6. 11. 2026: „Ať je obvod nějak vyznačen, stejně jako u
// staveb – ať hráč může rozkliknout opevnění, které má zatím 0 %.“): vytyčení kolíky a provázkem
// po celém obvodu nehotových úseků a výběr kliknutím na pás.
describe('rozestavěné opevnění na 0 % ve scéně', () => {
  const landscape = generateLandscape(42);
  const site = landscape.villageSite;
  const home = tileCenterWorld(landscape, site.x, site.y);

  /** Ves s plotem 3 × 3 čtverce kolem vsi; `built` úseků hotových, `building` – stavba běží. */
  function fortState(built: number, building: boolean): VillageState {
    const state = foundVillage({
      seed: 5,
      day: DAY - 10,
      dwellingPosition: { x: home.x, z: home.z, rotation: 0 },
    });
    const cells: TileCell[] = [];
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) cells.push({ x: site.x + i, y: site.y + j });
    }
    const area = fortificationArea(cells, null, landscape);
    if ('error' in area) throw new Error('plocha opevnění testu');
    const shapes = fortSegments(areaOutline(area, 'fence'));
    const fort: Fortification = {
      id: 60,
      grid: null,
      cells,
      kind: 'fence',
      segments: shapes.map((s) => ({
        index: s.index,
        builtDay: s.index < built ? DAY - 5 : null,
        state: 1,
      })),
      gates: [],
    };
    state.fortifications = [fort];
    if (building) {
      const work: Construction = {
        id: 90,
        kind: 'fortification',
        startedDay: DAY - 6,
        cost: shapes.length * 10,
        done: built * 10,
        dwellingType: null,
        position: null,
        dwellingId: null,
        fieldId: null,
        fortificationId: fort.id,
        fortWork: 'build',
        fortSegments: shapes.map((s) => ({ index: s.index, cost: 10 })),
      };
      state.constructions.push(work);
    }
    return state;
  }

  const scene = (state: VillageState): ReturnType<typeof sceneVillage> =>
    sceneVillage(state, landscape, DAY, summarizeVillage(state, DAY));

  /** Délka čar vytyčení (m). */
  const stakedM = (lines: readonly (readonly [number, number])[][]): number =>
    lines.reduce(
      (sum, line) =>
        sum +
        line.reduce((m, p, k) => {
          const q = line[k - 1];
          return q ? m + Math.hypot(p[0] - q[0], p[1] - q[1]) : m;
        }, 0),
      0,
    );

  it('panel úseku: délka hradby mezi okraji bran a stav dílů úseku, brány se stavem dílu', () => {
    const state = fortState(100, false);
    const fort = state.fortifications![0]!;
    const shapes = fort.segments.length;
    fort.gates = [
      { segment: 0, offsetM: 3, x: 0, z: 0 },
      { segment: Math.floor(shapes / 2), offsetM: 2.5, x: 0, z: 0 },
    ];
    fort.segments[1]!.builtDay = DAY - 365 * 3;
    const [view] = fortificationViews(state, landscape, DAY, 0);
    expect(view!.sections).toHaveLength(2);
    // úseky a brány dohromady dají celý obvod
    const sum = view!.sections.reduce((m, x) => m + x.lengthM, 0);
    expect(sum + 2 * 4).toBeCloseTo(view!.lengthM, 6);
    const first = view!.sections[0]!;
    expect(first.gateSegment).toBe(0);
    expect(first.parts).toBe(first.builtParts);
    expect(first.ageYears).toBe(3);
    expect(view!.gateViews.map((g) => g.segment)).toEqual([0, Math.floor(shapes / 2)]);
    expect(view!.gateViews[0]).toMatchObject({ state: 1, old: false, ageYears: 0 });
  });

  it('panel úseku plotu: nabídka Vylepšit, val, postupy útočníka; brána – klešťová zašedlá', () => {
    const state = fortState(100, false);
    const fort = state.fortifications![0]!;
    fort.gates = [
      { segment: 0, offsetM: 3, x: 0, z: 0 },
      { segment: Math.floor(fort.segments.length / 2), offsetM: 2.5, x: 0, z: 0 },
    ];
    const [view] = fortificationViews(state, landscape, DAY, 0);
    const first = view!.sections[0]!;
    // plot úseku: vyšší stupně; ochoz jen vylepšením palisády – zašedlý s důvodem jádra
    const targets = first.upgrades.map((u) => u.target);
    expect(targets).toContain('palisade');
    expect(targets).not.toContain('fence');
    const walkway = first.upgrades.find((u) => u.target === 'walkway');
    expect(walkway?.option.blocked).not.toBeNull();
    // přes plot: přelézt hned, prosekat déle; oheň ani rýč u plotu nejdou
    expect(first.assault.map((a) => [a.icon, a.method])).toEqual([
      ['ladder', 'climb'],
      ['cut', 'cut'],
      ['burn', null],
      ['dig', null],
    ]);
    expect(first.assault[0]!.hours4).toBe(0);
    expect(first.assault[1]!.hours4).toBeGreaterThan(0);
    expect(first.moat).toBeNull();
    expect(view!.gateViews[0]!.pincer?.blocked).toBe(FORT_GATE_LOW);
    // brána plotu rozebraná nevrátí ani kládu: Rozebrat zašedlé, Opustit jde (Martin 12. 12. 2026)
    expect(view!.gateViews[0]!.demolish.blocked).toBe(NOTHING_TO_DISMANTLE);
    expect(view!.gateViews[0]!.abandonBlocked).toBeNull();
    expect(view!.upgrades.map((u) => u.target)).toEqual(targets);
    expect(view!.occupancy.lengthM).toBeCloseTo(view!.lengthM, 6);
  });

  it('brána palisády bez ochozu: klešťová i věž zašedlé s důvodem, s ochozem klešťová jde', () => {
    // Martin 9. 11. 2026: „Pokud budeme mít obyčejnou palisádu bez ochozu, nemůže tam stát
    // klešťová brána, ale jen obyč“
    const state = fortState(100, false);
    const fort = state.fortifications![0]!;
    fort.gates = [{ segment: 0, offsetM: 3, x: 0, z: 0 }];
    fort.kind = 'palisade';
    const gate = fortificationViews(state, landscape, DAY, 0)[0]!.gateViews[0]!;
    expect(gate.pincer?.blocked).toBe(FORT_GATE_LOW);
    expect(gate.tower?.blocked).toBe(FORT_GATE_LOW);
    fort.kind = 'walkway';
    const walkway = fortificationViews(state, landscape, DAY, 0)[0]!.gateViews[0]!;
    expect(walkway.pincer?.blocked).not.toBe(FORT_GATE_LOW);
    expect(walkway.pincer?.cost.laborManDays).toBeGreaterThan(0);
  });

  it('dvě stavby na jednom opevnění – úsek ukáže svou stavbu, scéna práci po dílech', () => {
    const state = fortState(100, false);
    const fort = state.fortifications![0]!;
    const n = fort.segments.length;
    const half = Math.floor(n / 2);
    fort.gates = [
      { segment: 0, offsetM: 3, x: 0, z: 0 },
      { segment: half, offsetM: 2.5, x: 0, z: 0 },
    ];
    const base = {
      kind: 'fortification' as const,
      startedDay: DAY - 2,
      dwellingType: null,
      position: null,
      dwellingId: null,
      fieldId: null,
      fortificationId: fort.id,
    };
    state.constructions.push(
      {
        ...base,
        id: 91,
        cost: 20,
        done: 5,
        fortWork: 'upgrade',
        fortTarget: 'palisade',
        fortSegments: [1, 2].map((index) => ({ index, cost: 10 })),
      },
      {
        ...base,
        id: 92,
        cost: 10,
        done: 5,
        fortWork: 'demolish',
        fortSegments: [{ index: half + 1, cost: 10 }],
      },
    );
    const [view] = fortificationViews(state, landscape, DAY, 0);
    const [first, second] = view!.sections;
    expect(first).toMatchObject({ constructionId: 91, work: 'upgrade', progress: 0.25 });
    expect(second).toMatchObject({ constructionId: 92, work: 'demolish', progress: 0.5 });
    const looks = scene(state).forts![0]!.looks;
    expect(looks[1]).toMatchObject({ work: 'upgrade', progress: 0.5 });
    expect(looks[half + 1]).toMatchObject({ work: 'demolish', progress: 0.5 });
    expect(looks[3]!.work).toBeUndefined();
  });

  it('kus dílu s branou s vlastní hradbou – scéna kreslí kus po okraj brány, brána stojí', () => {
    const state = fortState(100, false);
    const fort = state.fortifications![0]!;
    const half = Math.floor(fort.segments.length / 2);
    fort.gates = [
      { segment: 0, offsetM: 7, x: 0, z: 0 },
      { segment: half, offsetM: 7, x: 0, z: 0 },
    ];
    // kus před bránou na dílu `half` už je palisáda (vylepšený úsek), brána a kus za ní plot
    fort.segments[half]!.beforeGate = { kind: 'palisade', builtDay: DAY - 365, state: 1 };
    state.constructions.push({
      kind: 'fortification',
      id: 93,
      startedDay: DAY - 2,
      cost: 10,
      done: 5,
      dwellingType: null,
      position: null,
      dwellingId: null,
      fieldId: null,
      fortificationId: fort.id,
      fortWork: 'upgrade',
      fortTarget: 'palisade',
      fortSegments: [{ index: 0, part: 'after', cost: 10 }],
    });
    const sceneFort = scene(state).forts![0]!;
    expect(sceneFort.looks[half]!.before).toMatchObject({ age: 1 });
    expect(sceneFort.looks[0]!.after).toMatchObject({ progress: 0.5 });
    const start = sceneFort.shapes.slice(0, half).reduce((sum, x) => sum + x.lengthM, 0);
    const builds = fortBuilds(sceneFort);
    expect(builds.at(half, start + 2)?.ground?.layer).toBe('palisade');
    expect(builds.at(half, start + 7 + 3)?.ground?.layer).toBe('fence');
    expect(segmentBuild(sceneFort, half).ground?.layer).toBe('fence');
    // vylepšení kusu za bránou na dílu 0 – palisáda se staví vedle plotu jen na tom kusu
    expect(builds.at(0, 7 + 3)?.upgrade).not.toBeNull();
    expect(builds.at(0, 2)?.upgrade).toBeNull();
  });

  it('klik na pás vybere opevnění i na 0 %', () => {
    const village = scene(fortState(0, true));
    const fort = village.forts![0]!;
    expect(fort.building).toBe(true);
    const piece = fort.band[0]!;
    const x = piece.reduce((m, p) => m + p[0], 0) / piece.length;
    const z = piece.reduce((m, p) => m + p[1], 0) / piece.length;
    const target = pickVillageTarget(
      village,
      { origin: { x, y: 200, z }, direction: { x: 0, y: -1, z: 0 } },
      { ground: { x, z }, groundHeight: () => 0, cellOf: () => null },
    );
    expect(target).toMatchObject({ id: 60 });
    expect(target?.kind).toMatch(/^fortification-(section|gate)$/);
  });

  it('vytyčení po celém obvodu na 0 %, ustupuje hotovým úsekům, bez stavby nic', () => {
    const zero = scene(fortState(0, true)).forts![0]!;
    const full = stakedM(fortStakingLines(zero));
    const perimeter = zero.shapes.reduce((m, s) => m + s.lengthM, 0);
    // čára plotu leží půl metru uvnitř obvodu – kratší jen o zaoblení rohů
    expect(full).toBeGreaterThan(perimeter * 0.9);
    expect(full).toBeLessThan(perimeter * 1.01);
    const partial = stakedM(fortStakingLines(scene(fortState(6, true)).forts![0]!));
    expect(partial).toBeGreaterThan(0);
    expect(partial).toBeLessThan(full * 0.8);
    // hotové opevnění a nehotové úseky zrušené stavby se nevytyčují
    const all = zero.shapes.length;
    expect(fortStakingLines(scene(fortState(all, false)).forts![0]!)).toEqual([]);
    expect(fortStakingLines(scene(fortState(6, false)).forts![0]!)).toEqual([]);
  });
});

describe('zavřené brány ve scéně (fortifications.md – Kdo zavírá bránu)', () => {
  it('scéna nese úseky bran zavřených ve stavu vsi – zbořená brána ne', () => {
    const landscape = generateLandscape(42);
    const site = landscape.villageSite;
    const cells: TileCell[] = [];
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) cells.push({ x: site.x + i, y: site.y + j });
    }
    const area = fortificationArea(cells, null, landscape);
    if ('error' in area) throw new Error('plocha opevnění testu');
    const shapes = fortSegments(areaOutline(area, 'palisade'));
    const gate = (segment: number): Fortification['gates'][number] => ({
      segment,
      offsetM: 3,
      x: 0,
      z: 0,
    });
    const state: Pick<VillageState, 'fortifications' | 'constructions'> = {
      constructions: [],
      fortifications: [
        {
          id: 51,
          grid: null,
          cells,
          kind: 'palisade',
          segments: shapes.map((s) => ({ index: s.index, builtDay: DAY - 5, state: 1 })),
          gates: [
            { ...gate(1), closed: 'player' },
            gate(3),
            { ...gate(5), closed: 'steward', demolishedDay: DAY - 1 },
          ],
        },
      ],
    };
    expect(sceneFortifications(state, landscape, DAY)[0]?.closedGates).toEqual([1]);
    delete state.fortifications![0]!.gates[0]!.closed;
    expect(sceneFortifications(state, landscape, DAY)[0]?.closedGates).toBeUndefined();
  });
});

// Hradba přes šíji (fortifications.md – Opevnění opřené o terén): pohled otevřené čáry – úsek před
// první branou, útočiště z uzávěry a cesta ven u hradby, kterou jde obejít.
describe('otevřená hradba v pohledu vsi', () => {
  const landscape = generateLandscape(42);
  const site = landscape.villageSite;
  const home = tileCenterWorld(landscape, site.x, site.y);
  // čára 80 m severně od dvorce od západu k východu – vnitřek (vpravo ve směru bodů) je na jihu
  const points: [number, number][] = [
    [home.x - 40, home.z + 30],
    [home.x, home.z + 34],
    [home.x + 40, home.z + 30],
  ];
  const outline = fortificationOutline(points, 'palisade', true)!;
  const shapes = fortSegments(outline);
  const first = shapes[0]!.line;
  const state: VillageState = {
    ...foundVillage({
      seed: 5,
      day: DAY - 10,
      dwellingPosition: { x: home.x, z: home.z, rotation: 0 },
    }),
    fortifications: [
      {
        id: 60,
        points,
        open: true,
        kind: 'palisade',
        segments: shapes.map((s) => ({ index: s.index, builtDay: DAY - 5, state: 1 })),
        gates: [
          {
            segment: 0,
            offsetM: first.length / 2,
            x: first.x + (first.dx * first.length) / 2,
            z: first.z + (first.dz * first.length) / 2,
          },
        ],
      },
    ],
  };

  it('čára na louce neuzavírá: bez útočiště, s varováním v pohledu a cestou ven ve scéně', () => {
    const [view] = fortificationViews(state, landscape, DAY, 0);
    expect(view!.open).toBe(true);
    expect(view!.enclosed).toBe(false);
    expect(view!.refugePeople).toBe(0);
    expect(view!.refugeCattle).toBe(0);
    expect(view!.lengthM).toBeCloseTo(outline.lengthM, 6);
    const [fort] = sceneFortifications(state, landscape, DAY);
    expect(fort!.open).toBe(true);
    expect(fort!.outline[0]).not.toEqual(fort!.outline[fort!.outline.length - 1]);
    expect(fort!.leak!.length).toBeGreaterThan(1);
  });

  it('úsek před první branou v dílu 0 nemá vlastní díl – klíč −1; další úsek díl brány', () => {
    const [view] = fortificationViews(state, landscape, DAY, 0);
    expect(view!.sections.map((x) => [x.key, x.gateSegment, x.segments.length > 0])).toEqual([
      [FORT_LEAD_SECTION, null, false],
      [0, 0, true],
    ]);
    const [lead, rest] = view!.sections;
    expect(lead!.lengthM).toBeGreaterThan(1);
    expect(lead!.lengthM + rest!.lengthM).toBeLessThan(outline.lengthM);
    expect(lead!.parts).toBeGreaterThan(0);
  });

  it('klik na kus před branou vybere úsek −1, za branou úsek brány', () => {
    const scene = sceneVillage(state, landscape, DAY, summarizeVillage(state, DAY));
    const fort = scene.forts![0]!;
    const before = fortTargetAt(fort, { x: points[0]![0] + 1, z: points[0]![1] - 0.3 });
    const after = fortTargetAt(fort, { x: points[2]![0] - 1, z: points[2]![1] - 0.3 });
    expect(before).toEqual({ kind: 'fortification-section', id: 60, segment: FORT_LEAD_SECTION });
    expect(after).toEqual({ kind: 'fortification-section', id: 60, segment: 0 });
  });
});
