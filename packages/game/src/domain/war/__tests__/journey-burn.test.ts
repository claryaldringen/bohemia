import { describe, expect, it } from 'vitest';
import type { NewVillageEvent } from '../../village/core/inbox';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import type { Dwelling, DwellingType, Person, VillageState } from '../../village/types';
import type { CampaignAttack, CampaignMap, CampaignWorld } from '../campaign-types';
import { journeyFinished, newJourney, stepJourney } from '../journey';
import { buildingBurnAt } from '../journey-burn';
import { journeyWrecks, seenWithWrecks } from '../journey-site';
import type { SeenCell } from '../seen';
import type {
  BuildingTarget,
  JourneyBurn,
  JourneyCommand,
  JourneyIntent,
  JourneyState,
} from '../journey-types';
import { MarchGridMemo } from '../march-grid';
import { msOfTick } from '../ticks';
import { flat, LAUNCH, SUMMER, world as clock } from './campaign-fixtures';

// Útok skupiny na dřevěnou stavbu (groups.md – Rozhodnutí Martina 31–35, Doplnění – Došky, Kdy se
// zapálí): všechna obydlí mají zatím došky – muž, který dojde ke stavbě, ji zapálí hned, nic nenosí;
// ves dostane `building-fire` (požár jako náhodný), válka prvním útokem. Pohled bere zapálení hned.

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 880, z: 0 } };
const CELL = { x: 1, y: 0 };
const TARGET_MAP: CampaignMap = { landscape: flat(), obstacles: null, villageIds: ['knezice'] };
const MEADOW: CampaignMap = { landscape: flat(), obstacles: null, villageIds: [] };
/** Vypleněný dům, ve kterém nic nezůstalo. */
const NOTHING = { grainKg: 0, legumesKg: 0, meatKg: 0, cheeseKg: 0, wineL: 0 };
const man = (id: number, age = 30): Person => kin({ id, age, sex: 'male' }, SUMMER);

const house = (type: DwellingType): Dwelling => ({
  id: 7,
  type,
  builtDay: SUMMER - 400,
  condition: 1,
  position: { x: -540, z: 60, rotation: 0 },
});

/**
 * Kněžice: muž a žena – přesile útočníků se v nájezdu hned vzdají (nájezd vyhraný). V domě 7 nikdo
 * nebydlí (bydlí v obydlí 1, které ves nemá) – dům je bez zásob: po nájezdu není co naložit, muž ho
 * hned zapálí a nic v něm nezůstalo (`left`; plenění – `journey-plunder.test.ts`).
 */
function knezice(type: DwellingType = 'polozemnice', hayKg = 0): VillageState {
  const wife = kin({ id: 2, age: 28, sex: 'female' }, SUMMER);
  const v = village([man(1), wife], [house(type)], { lastDay: SUMMER });
  if (hayKg > 0) v.hay = { kg: hayKg, mowing: null } as VillageState['hay'];
  return v;
}

function worldOf(target: VillageState): CampaignWorld {
  const villages: Record<string, VillageState> = {
    lhota: village([man(1, 40), man(2), man(3)], undefined, { lastDay: SUMMER }),
    knezice: target,
  };
  return {
    clock,
    landscapeOf: (cell) => (cell.x === 1 && cell.y === 0 ? TARGET_MAP : MEADOW),
    villageAt: (id) => villages[id] ?? null,
    villageGone: (id) => !(id in villages),
    grids: new MarchGridMemo(),
  };
}

const T: BuildingTarget = {
  kind: 'building',
  villageId: 'knezice',
  dwellingId: 7,
  houseId: 'h2',
  cell: CELL,
  pos: { x: -540, z: 60 },
};

/** Výprava `j1` (lidé 1–3 Lhoty) stojí na mapě Kněžic ≈ 50 m od stavby (`at` – jinde). */
function journey(at: { x: number; z: number } = { x: -580, z: 30 }): JourneyState {
  const s = newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'p1',
      houseId: 'h1',
      home: HOME,
      recruits: [1, 2, 3].map((id) => ({
        ref: { villageId: 'lhota', personId: id },
        lord: id === 1,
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
    g.pos = { ...at };
    g.goal = null;
    g.arrived = true;
  }
  return s;
}

function command(tick: number, seq: number, body: JourneyCommand): JourneyIntent {
  return { tick, seq, byPlayer: 'p1', body };
}

const ATTACK = command(LAUNCH + 1, 1, { kind: 'attack', target: T });

interface Run {
  state: JourneyState;
  events: NewVillageEvent[];
  attacks: CampaignAttack[];
}

/** Po jednom taktu `n` taktů (nebo do konce výpravy) ze stavu `from`. */
function run(
  world: CampaignWorld,
  intents: readonly JourneyIntent[],
  n: number,
  from: JourneyState = journey(),
): Run {
  let state = from;
  const events: NewVillageEvent[] = [];
  const attacks: CampaignAttack[] = [];
  for (let i = 0; i < n && !journeyFinished(state); i++) {
    const step = stepJourney(state, state.tick + 1, intents, world);
    expect(step.waiting).toBeNull();
    events.push(...step.villageEvents);
    attacks.push(...(step.attacks ?? []));
    state = step.state;
  }
  return { state, events, attacks };
}

const fires = (r: Run): NewVillageEvent[] =>
  r.events.filter((e) => e.body.kind === 'building-fire');

describe('útok skupiny na dřevěnou stavbu', () => {
  it('napřed nájezd na ves domu, po vyhraném boji muž u stavby zapálí – válka jednou', () => {
    const r = run(worldOf(knezice('polozemnice')), [ATTACK], 200);
    const [fire] = fires(r);
    expect(fire).toBeDefined();
    // řádek 58: Útok na dům je nájezd – výsledek boje přijde dřív než požár
    const kinds = r.events.filter((e) => e.villageId === 'knezice').map((e) => e.body.kind);
    expect(kinds.indexOf('raid-result')).toBeGreaterThanOrEqual(0);
    expect(kinds.indexOf('raid-result')).toBeLessThan(kinds.indexOf('building-fire'));
    expect(fire!.villageId).toBe('knezice');
    expect(fire!.body).toEqual({
      kind: 'building-fire',
      journeyId: 'j1',
      dwellingId: 7,
      left: NOTHING,
    });
    // žádná rozdělaná práce – jen záznam, kdy stavba chytla
    expect(r.state.burns).toMatchObject([
      { villageId: 'knezice', dwellingId: 7, litDay: fire!.day - 1 },
    ]);
    expect(r.attacks).toEqual([
      { defenderHouseId: 'h2', defenderVillageId: expect.any(String), day: expect.any(Number) },
    ]);
    expect(fires(r)).toHaveLength(1);
    // útok skončil, skupina u stavby už nezapaluje
    expect(r.state.parties[0]!.attack).toBeUndefined();
    expect(buildingBurnAt(r.state, r.state.groups[0]!)).toBeNull();
  });

  /** Výprava po vyhraném nájezdu na ves domu (`raided`) stojí u stavby. */
  function held(): JourneyState {
    const s = journey({ x: -545, z: 58 });
    s.parties[0]!.attack = { ...T, raided: true };
    return s;
  }

  it.each(['zemnice', 'srub', 'dvorec-srub'] as const)(
    '%s: po nájezdu muž do 10 m od stavby ji zapálí v tomtéž taktu – bez stohu i lesa',
    (type) => {
      const r = run(worldOf(knezice(type)), [], 1, held());
      const [fire] = fires(r);
      expect(fire?.body).toEqual({
        kind: 'building-fire',
        journeyId: 'j1',
        dwellingId: 7,
        left: NOTHING,
      });
      expect(fire?.day).toBe(r.state.day + 1);
      expect(r.state.burns).toMatchObject([
        { villageId: 'knezice', dwellingId: 7, litDay: r.state.day },
      ]);
      // válku začal nájezd – zapálení útok nepočítá znovu
      expect(r.attacks).toEqual([]);
      expect(r.state.parties[0]!.attack).toBeUndefined();
    },
  );

  it('srub ve vsi se stohem: nic se nenosí – událost bez slámy a sena', () => {
    const r = run(worldOf(knezice('srub', 500)), [], 1, held());
    expect(fires(r).map((e) => e.body)).toEqual([
      { kind: 'building-fire', journeyId: 'j1', dwellingId: 7, left: NOTHING },
    ]);
  });

  it('starší rozdělaná práce zapálení: muž u stavby ji zapálí hned, válka se nepočítá znovu', () => {
    const s = journey({ x: -545, z: 58 });
    // bod z doby, kdy se zapalovalo po člověkohodinách a srub se obkládal slámou (do 9. 12. 2026)
    const legacy = { villageId: 'knezice', dwellingId: 7, need: 8, done: 2, stackKg: 100 };
    s.burns = [legacy as JourneyBurn];
    s.parties[0]!.attack = T;
    const r = run(worldOf(knezice('srub', 500)), [], 1, s);
    expect(fires(r).map((e) => e.body)).toEqual([
      { kind: 'building-fire', journeyId: 'j1', dwellingId: 7 },
    ]);
    expect(r.state.burns).toHaveLength(1);
    expect(r.state.burns![0]!.litDay).toBe(r.state.day);
    expect(r.attacks).toEqual([]);
  });

  it('útok na dům bez vyhraného nájezdu nezapaluje – muži u stavby jdou napřed do nájezdu', () => {
    const s = journey({ x: -545, z: 58 });
    s.parties[0]!.attack = T;
    const r = run(worldOf(knezice()), [], 1, s);
    expect(fires(r)).toEqual([]);
    expect(buildingBurnAt(r.state, r.state.groups[0]!)).toBeNull();
    expect(r.state.parties[0]!.attack).toEqual(T);
  });

  it('stavba, která už nestojí – útok skončí bez požáru', () => {
    const v = knezice();
    v.dwellings = [];
    const r = run(worldOf(v), [ATTACK], 50);
    expect(fires(r)).toEqual([]);
    expect(r.state.parties[0]!.attack).toBeUndefined();
  });

  it('pohled: zapálená stavba hoří hned – do dne po zapálení; přeseknutý most zmizí', () => {
    const r = run(worldOf(knezice('polozemnice')), [ATTACK], 200);
    const litDay = r.state.burns![0]!.litDay!;
    r.state.bridgeCuts = [{ villageId: 'knezice', bridgeId: 3, done: 50, fell: true }];
    expect(journeyWrecks(r.state, 'knezice')).toEqual({
      bridges: [3],
      burning: [{ id: 7, day: litDay }],
    });
    expect(journeyWrecks(r.state, 'lhota')).toEqual({ bridges: [], burning: [] });
    expect(journeyWrecks({ ...r.state, day: litDay + 2 }, 'knezice').burning).toEqual([]);
    const seen: SeenCell = {
      villageId: 'knezice',
      trail: [],
      parts: [
        {
          key: 'dwelling:7',
          pos: { x: -540, z: 60 },
          day: litDay,
          data: { kind: 'dwelling', ...house('polozemnice') },
        },
        {
          key: 'bridge:3',
          pos: { x: 0, z: 0 },
          day: litDay,
          data: {
            kind: 'bridge',
            id: 3,
            bridge: 'wood',
            ends: [
              [0, 0],
              [0, 20],
            ],
          },
        },
      ],
    } as SeenCell;
    const shown = seenWithWrecks(seen, journeyWrecks(r.state, 'knezice'));
    expect(shown.parts[0]!.data).toMatchObject({ kind: 'dwelling', burning: true });
    expect(shown.parts[1]!.data).toMatchObject({ kind: 'bridge', gone: 'cut' });
    expect(seenWithWrecks(seen, { bridges: [], burning: [] })).toBe(seen);
  });

  it('kostel se zapálenou střechou hoří ve znalosti hned (den záznamu = den zapálení)', () => {
    // útočník vidí hořící střechu dřív, než ves dostane `church-fire` (plán 2026-12-10-church-attack)
    const church = (extra: { roofBurnedDay?: number } = {}): SeenCell =>
      ({
        villageId: 'knezice',
        trail: [],
        parts: [
          {
            key: 'church:9',
            pos: { x: 0, z: 0 },
            day: 40,
            data: {
              kind: 'church',
              id: 9,
              type: 'rotunda',
              dims: { kind: 'round', diameter: 8, height: 6 },
              position: { x: 0, z: 0, rotation: 0 },
              built: true,
              decorated: false,
              progress: { foundation: 1, walls: 1, roof: 1, decor: 0 },
              ...extra,
            },
          },
        ],
      }) as SeenCell;
    const wrecks = { bridges: [], burning: [], churches: [{ id: 9, day: 42 }] };
    const shown = seenWithWrecks(church(), wrecks);
    expect(shown.parts[0]).toMatchObject({ day: 42, data: { kind: 'church', roofFire: 42 } });
    // vyhořelý (ves už ví) ani jiný kostel se nemění
    const burned = church({ roofBurnedDay: 43 });
    expect(seenWithWrecks(burned, wrecks)).toBe(burned);
    const other = church();
    expect(seenWithWrecks(other, { ...wrecks, churches: [{ id: 8, day: 42 }] })).toBe(other);
  });
});
