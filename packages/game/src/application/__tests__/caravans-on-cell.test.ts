import { describe, expect, it } from 'vitest';
import { OFFICIAL_WORLD, dayIndexOf, milliDayAt, realTimeOfMilliDay } from '../../domain/calendar';
import type { GridCell } from '../../domain/village/people/world-grid';
import {
  CARAVAN_MAP_MILLI_DAYS,
  CARAVAN_STOP_MILLI_DAYS,
  TRAVEL,
  caravanCrossingMilliDays,
  caravanDepartures,
  caravanPlanCells,
  decideAtToll,
  planCaravanRoute,
} from '../../domain/world';
import { caravanView, tollTurnCase } from '../../domain/world/caravans/__tests__/fixtures';
import type { MerchantCaravan } from '../caravans';
import { caravanPlaceAt, caravansOnCell, type CaravansOnCellDeps } from '../caravans-on-cell';
import { caravanMapMilliDays, stepCaravans, type StepCaravansDeps } from '../step-caravans';
import { caravanOnMiddleMap } from './caravan-on-map';
import { CaravanInbox, InMemoryCaravans, caravanRow } from './in-memory-caravans';
import { InMemoryPatrols } from './in-memory-patrols';

// Karavany kupců ve scéně vsi (docs/code/scene-village.md – Karavany kupců ve scéně): kde je
// karavana v okamžiku – zpět po plánu od uloženého vjezdu, dopředu při zaostalém kroku, čekání
// u brodu, otočení, den ve vsi – a shoda s krokem světa po dnech. Časy map tempem výprav
// (markets.md – Dálkové karavany, Tempo výprav a Den ve vsi; Martin 5. 12. 2026): mapa bez vsi
// `CARAVAN_MAP_MILLI_DAYS` (≈ 5,2 dne), ves se zastávkou přejezd podle faktů + den ve vsi.

const SEED = 1;
const WORLD = OFFICIAL_WORLD;
/** Léto – mapy bez sněhu (sníh hlídá step-caravans.test.ts; travel.md – Pravidla 1, sníh). */
const START = dayIndexOf({ year: 600, month: 7, day: 1 });
const key = (c: GridCell): string => `${c.x},${c.y}`;
const at = (milliDay: number): number => realTimeOfMilliDay(milliDay, WORLD);

function deps(caravans: readonly MerchantCaravan[], rows = new InMemoryCaravans().rows) {
  const store = new InMemoryCaravans();
  for (const c of caravans) store.caravans.set(c.key, structuredClone(c));
  store.rows = rows;
  return { caravans: store, worldSeed: SEED, world: WORLD } satisfies CaravansOnCellDeps;
}

describe('caravansOnCell', () => {
  const { cells, k, caravan } = caravanOnMiddleMap(SEED);
  const M = (START + 10) * 1000;

  it('krok je napřed – karavana je ještě na předchozí mapě plánu', async () => {
    const d = deps([caravan(M)]);
    const now = at(M - 500);
    expect(await caravansOnCell(d, cells[k]!, now)).toEqual([]);
    const [on] = await caravansOnCell(d, cells[k - 1]!, now);
    expect(on).toEqual({
      key: caravan(M).key,
      prev: cells[k - 2],
      next: cells[k],
      enterMs: at(M - CARAVAN_MAP_MILLI_DAYS),
      exitMs: at(M),
      waiting: false,
    });
  });

  it('co veze – náklad v ruce karavany (panel karavany, Úloha 3b), měšec ne', async () => {
    const loaded = { ...caravan(M), purse: 2_000, cargo: { honey: 120, wax: 0, furs: 3 } };
    const [on] = await caravansOnCell(deps([loaded]), cells[k - 1]!, at(M - 500));
    expect(on?.cargo).toEqual({ honey: 120, furs: 3 });
    expect(on).not.toHaveProperty('purse');
    const [empty] = await caravansOnCell(
      deps([{ ...loaded, cargo: {} }]),
      cells[k - 1]!,
      at(M - 500),
    );
    expect(empty).not.toHaveProperty('cargo');
  });

  it('rychlá mapa se sídlem – zpět o dvě mapy podle faktů a dne ve vsi', async () => {
    const d = deps([caravan(M)], [caravanRow(cells[k - 1]!, { milliDays: 300 })]);
    // mapa vsi: přejezd stezkou typické délky s poměrem 300 a den ve vsi
    const fast = caravanCrossingMilliDays(TRAVEL.mapCrossM, 300) + CARAVAN_STOP_MILLI_DAYS;
    const [on] = await caravansOnCell(d, cells[k - 2]!, at(M - fast - 500));
    expect(on?.enterMs).toBe(at(M - fast - CARAVAN_MAP_MILLI_DAYS));
    expect(on?.exitMs).toBe(at(M - fast));
    expect(on?.next).toEqual(cells[k - 1]);
    expect(on?.stayMs).toBeUndefined();
    // kam jede (panel karavany): ves se zastávkou na další mapě, ve vsi pořád ta ves
    expect(on?.toVillageId).toBe(`v:${key(cells[k - 1]!)}`);
    const [inVillage] = await caravansOnCell(d, cells[k - 1]!, at(M - 500));
    expect(inVillage?.enterMs).toBe(at(M - fast));
    expect(inVillage?.stayMs).toBe(at(M) - at(M - CARAVAN_STOP_MILLI_DAYS));
    expect(inVillage?.toVillageId).toBe(`v:${key(cells[k - 1]!)}`);
  });

  it('ves s morem, o kterém karavana ví – projede bez dne ve vsi (každá karavana jen sama)', async () => {
    const village = `v:${key(cells[k - 1]!)}`;
    const fact = {
      kind: 'plague' as const,
      villageId: village,
      name: 'X',
      cell: cells[k - 1]!,
      seen: START,
      sick: true,
    };
    const knowing = { ...caravan(M), tidings: [{ fact, since: START }] };
    const d = deps([knowing], [caravanRow(cells[k - 1]!, { milliDays: 300 })]);
    const fast = caravanCrossingMilliDays(TRAVEL.mapCrossM, 300);
    const [inVillage] = await caravansOnCell(d, cells[k - 1]!, at(M - 500));
    expect(inVillage?.enterMs).toBe(at(M - fast));
    expect(inVillage?.stayMs).toBeUndefined();
    // dál už žádná ves se zastávkou – ven ze světa
    expect(inVillage?.toVillageId).toBeUndefined();
  });

  it('krok zaostává – dopředu po plánu', async () => {
    const [on] = await caravansOnCell(
      deps([caravan(M)]),
      cells[k + 1]!,
      at(M + CARAVAN_MAP_MILLI_DAYS + 200),
    );
    expect(on?.prev).toEqual(cells[k]);
    expect(on?.enterMs).toBe(at(M + CARAVAN_MAP_MILLI_DAYS));
  });

  it('čeká u brodu – stojí na kraji mapy brodu do opadnutí vody', async () => {
    const waiting = { ...caravan(M), waitUntil: M / 1000 };
    const d = deps([waiting]);
    expect(await caravansOnCell(d, cells[k - 1]!, at(M - 3000))).toEqual([]);
    const [on] = await caravansOnCell(d, cells[k]!, at(M - 3000));
    expect(on).toMatchObject({ waiting: true, enterMs: at(M), prev: cells[k - 1] });
  });

  it('po otočení jela před vjezdem po téže mapě k mapě, kde se otočila', () => {
    const view = caravanView(SEED);
    const turn = tollTurnCase(view, caravanDepartures(SEED, 600));
    const choice = decideAtToll(view, turn.at, turn.d.toGate, 1_000_000);
    if (choice.pay) throw new Error('čekám otočení');
    const first = choice.plan.legs[0]!;
    if (first.kind !== 'trail') throw new Error('čekám spojení');
    const forward = first.to > first.from;
    const turned: MerchantCaravan = {
      key: turn.d.key,
      fromGate: turn.d.fromGate,
      toGate: choice.toGate,
      plan: choice.plan,
      leg: 0,
      at: {
        kind: 'trail',
        block: first.block,
        dir: first.dir,
        index: first.from + (forward ? 1 : -1),
        forward,
      },
      milliDay: M,
      reentry: true,
    };
    const back = caravanPlanCells(SEED, choice.plan)[0]!;
    const place = caravanPlaceAt(turned, M - 400, SEED, () => 1000);
    expect(place?.cell).toEqual(back);
    expect(place?.next).toEqual(turn.cell);
    expect(place?.enter).toBe(M - 1000);
    // po vjezdu zpět jede od mapy, kde se otočila
    expect(caravanPlaceAt(turned, M + 400, SEED, () => 1000)?.prev).toEqual(turn.cell);
  });

  it('svět neběží – nic', async () => {
    expect(await caravansOnCell(deps([caravan(M)]), cells[k]!, WORLD.startMs - 1)).toEqual([]);
  });
});

describe('caravanPlaceAt – shoda s krokem světa po dnech', () => {
  it('poloha ze stavu před dnem (dopředu) = ze stavu po něm (zpět)', async () => {
    const store = new InMemoryCaravans();
    const view = caravanView(SEED);
    const route = new Map<string, GridCell>();
    for (const d of caravanDepartures(SEED, 600)) {
      const plan = planCaravanRoute(view, { kind: 'gate', gate: d.fromGate }, d.toGate);
      for (const c of plan ? caravanPlanCells(SEED, plan) : []) route.set(key(c), c);
    }
    // různé časy přejezdu – vjezdy padnou doprostřed dne
    store.rows = [...route.values()].map((c, i) =>
      caravanRow(c, { milliDays: [400, 700, 1000, 1300][i % 4] }),
    );
    store.worldRow = { day: START - 1, startedDay: START - 1 };
    const stepDeps: StepCaravansDeps = {
      caravans: store,
      inbox: new CaravanInbox(),
      patrols: new InMemoryPatrols(),
      worldSeed: SEED,
      cellLandscape: () => Promise.resolve(null),
      streamFords: new Map(),
    };
    // časy jako krok – přejezd podle faktů a den ve vsi (každá mapa cesty má ves se zastávkou)
    const speeds = new Map(store.rows.map((r) => [key(r.cell), caravanMapMilliDays(r)]));
    const milliDays = (c: GridCell): number => speeds.get(key(c)) ?? CARAVAN_MAP_MILLI_DAYS;
    const stay = (c: GridCell): number => (speeds.has(key(c)) ? CARAVAN_STOP_MILLI_DAYS : 0);
    await stepCaravans(stepDeps, START + 40);
    let compared = 0;
    for (let day = START + 41; day <= START + 60; day++) {
      const before = new Map((await store.active()).map((c) => [c.key, c]));
      await stepCaravans(stepDeps, day);
      for (const after of await store.active()) {
        const prior = before.get(after.key);
        if (!prior || JSON.stringify(prior.plan) !== JSON.stringify(after.plan)) continue;
        if (prior.waitUntil !== undefined || after.waitUntil !== undefined) continue;
        for (const f of [0, 250, 500, 999]) {
          const t = day * 1000 + f;
          const a = caravanPlaceAt(prior, t, SEED, milliDays, stay);
          const b = caravanPlaceAt(after, t, SEED, milliDays, stay);
          expect(b).toEqual(a);
          if (b !== null) {
            expect(b.enter).toBeLessThanOrEqual(t);
            expect(b.exit).toBeGreaterThan(t);
            compared++;
          }
        }
      }
    }
    expect(compared).toBeGreaterThan(20);
  });

  it('převod času: tisíciny dne tam a zpět', () => {
    const t = START * 1000 + 437;
    expect(milliDayAt(realTimeOfMilliDay(t, WORLD), WORLD)).toBe(t);
  });
});
