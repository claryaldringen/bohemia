import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../domain/calendar';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import type { Person, Position, VillageState } from '../../domain/village';
import { knowsDiscovery } from '../../domain/village/core/discoveries';
import { makeLandscape } from '../../domain/village/__tests__/placement-fixtures';
import { withBuiltFirstDwelling } from '../../domain/village/__tests__/village-fixtures';
import { discoveryYearsAt } from '../../domain/world/discoveries';
import { DISCOVERIES } from '../../domain/world/rules-discoveries';
import { abroadDiscoveryYear, abroadTidings } from '../../domain/world/tidings-abroad';
import type { Tiding, TidingFact } from '../../domain/world/tidings';
import { foundVillageForSettlement, withFoundingKnowledge } from '../found-village';
import { leaveVillage, settleJourney } from '../leave-village';
import type { LandscapeSource, SeedSource } from '../settlements';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryVillages } from './in-memory-villages';

// Co ví nová ves (news.md – Objevy z ciziny, body 4 a 8; plán zpráv – Úloha 3): první ves nového
// rodu ve světě zná, co v roce založení zná cizina (Martin 8. 12. 2026: „Ano, souhlasím“); osadníci
// nesou zprávy staré vsi; odříznutý nováček dál roky ciziny.

const WORLD_SEED = 4242;
const TODAY = dayIndexOf({ year: 900, month: 4, day: 12 });
const YEAR = 365.25;
const PLAYER = 'hrac-1';
const landscape = makeLandscape({ size: 48 });
const landscapes: LandscapeSource = { landscapeOf: () => landscape };
const at = (x: number, z: number): Position => ({ x, z, rotation: 0 });
const jan1 = (year: number): number => dayIndexOf({ year, month: 1, day: 1 });

/** Úložiště vsí, které o každém sídle řekne `answer`. */
function villagesAnswering(answer: 'in-world' | 'cut-off' | null): InMemoryVillages {
  const villages = new InMemoryVillages();
  villages.discoveriesOf = async () => {
    await Promise.resolve();
    return answer === 'cut-off' ? discoveryYearsAt(WORLD_SEED, null) : answer;
  };
  return villages;
}

async function firstVillage(
  villages: InMemoryVillages,
  worldSeed: number | undefined,
): Promise<VillageState> {
  const founded = await foundVillageForSettlement(
    {
      villages,
      seeds: { nextSeed: () => 7 },
      ...(worldSeed === undefined ? {} : { worldSeed }),
    },
    { settlementId: 'sidlo-1', landscape, today: TODAY, name: 'Libice', dwelling: at(0, 0) },
  );
  if (!founded.ok) throw new Error(founded.reason);
  return founded.village.state;
}

const facts = (tidings: readonly Tiding[] | undefined): TidingFact[] =>
  (tidings ?? []).map((t) => t.fact);

describe('první ves nového rodu', () => {
  it('ve světě zná novinky ciziny do roku založení – od dne založení, bez kroniky', async () => {
    const state = await firstVillage(villagesAnswering('in-world'), WORLD_SEED);
    expect(state).not.toHaveProperty('discoveries');
    expect(new Set(facts(state.tidings))).toEqual(new Set(abroadTidings(WORLD_SEED, TODAY)));
    for (const t of state.tidings ?? []) expect(t.since).toBe(TODAY);
    for (const d of DISCOVERIES) {
      expect(knowsDiscovery(state, d, jan1(1499))).toBe(abroadDiscoveryYear(WORLD_SEED, d) <= 900);
    }
    expect(state.chronicle.filter((c) => c.kind === 'tiding')).toEqual([]);
  });

  it('odříznutý nováček – roky ciziny jako dosud (discoveries.md)', async () => {
    const state = await firstVillage(villagesAnswering('cut-off'), WORLD_SEED);
    expect(state.discoveries).toEqual(discoveryYearsAt(WORLD_SEED, null));
    expect(state).not.toHaveProperty('tidings');
  });

  it('bez světa (seed světa i úložiště chybí) – stav beze změny', async () => {
    const plain = await firstVillage(new InMemoryVillages(), undefined);
    expect(plain).not.toHaveProperty('tidings');
    expect(plain).not.toHaveProperty('discoveries');
    const state = await firstVillage(villagesAnswering('in-world'), undefined);
    expect(state).not.toHaveProperty('tidings');
    expect(state).not.toHaveProperty('discoveries');
  });

  it('osadníci, kteří nic nenesou – ves ve světě se jen převede, cizinu nedostane', async () => {
    const villages = villagesAnswering('in-world');
    const brought = { lastDay: TODAY, tidings: [] } as unknown as VillageState;
    const next = await withFoundingKnowledge(
      { villages, worldSeed: WORLD_SEED },
      'sidlo-1',
      brought,
      TODAY,
    );
    expect(next).toBe(brought);
  });
});

/** Rodina syna v druhé zemnici první vsi; otec zná vinici ze zprávy a přepadení karavany. */
async function playerWithSon(): Promise<{
  deps: {
    settlements: InMemorySettlements;
    villages: InMemoryVillages;
    seeds: SeedSource;
    worldSeed: number;
    landscapes: LandscapeSource;
  };
  villageId: string;
  sonHome: number;
  heard: Tiding[];
}> {
  const settlements = new InMemorySettlements();
  const villages = villagesAnswering('in-world');
  let next = 4242;
  const seeds: SeedSource = { nextSeed: () => next++ };
  const seat = (await settlements.createSeat({
    ownerId: PLAYER,
    landscapeSeed: 11,
    layerVersions: CURRENT_LAYER_VERSIONS,
    worldCell: { x: 0, y: 0 },
  }))!;
  const founded = await foundVillageForSettlement(
    { villages, seeds, worldSeed: WORLD_SEED },
    { settlementId: seat.id, landscape, today: TODAY, name: 'Libice', dwelling: at(-200, -200) },
  );
  if (!founded.ok) throw new Error(founded.reason);
  const heard: Tiding[] = [
    { fact: { kind: 'discovery', discovery: 'vineyard' }, since: TODAY },
    { fact: { kind: 'raid', cell: { x: 3, y: 1 }, day: TODAY - 10 }, since: TODAY },
  ];
  let sonHome = 0;
  villages.edit(founded.village.id, (state: VillageState) => {
    Object.assign(state, withBuiltFirstDwelling(state));
    state.tidings = heard;
    sonHome = state.nextId++;
    state.dwellings.push({
      id: sonHome,
      type: 'zemnice',
      builtDay: TODAY,
      condition: 1,
      position: at(-150, -200),
    });
    const father = state.people.find((p) => p.sex === 'male' && p.spouseId !== undefined)!;
    const son: Person = {
      id: state.nextId++,
      bornDay: TODAY - Math.ceil(22 * YEAR),
      dwellingId: sonHome,
      sex: 'male',
      fatherId: father.id,
      motherId: father.spouseId!,
    };
    const wife: Person = {
      id: state.nextId++,
      bornDay: TODAY - Math.ceil(21 * YEAR),
      dwellingId: sonHome,
      sex: 'female',
      spouseId: son.id,
    };
    son.spouseId = wife.id;
    state.people.push(son, wife);
    state.storesKg = 1500;
  });
  return {
    deps: { settlements, villages, seeds, worldSeed: WORLD_SEED, landscapes },
    villageId: founded.village.id,
    sonHome,
    heard,
  };
}

describe('osadníci nesou zprávy staré vsi (news.md – Objevy z ciziny, bod 4)', () => {
  it('syn nese zprávy otce na cestu i do založené vsi', async () => {
    const { deps, villageId, sonHome, heard } = await playerWithSon();
    const left = await leaveVillage(deps, {
      playerId: PLAYER,
      villageId,
      today: TODAY + 1,
      dwellingIds: [sonHome],
      destination: { kind: 'map', direction: 'N' },
    });
    if (!left.ok) throw new Error(left.reason);
    const travelling = left.to.state;
    expect(travelling).not.toHaveProperty('discoveries');
    const departed = travelling.journey!.departedDay;
    for (const t of heard) {
      expect(travelling.tidings).toContainEqual({ fact: t.fact, since: departed });
    }
    // cizinu osadníci nedostanou – jen co znala stará ves
    expect(facts(travelling.tidings)).toEqual(
      expect.arrayContaining(facts(left.from.state.tidings)),
    );
    expect(travelling.tidings).toHaveLength(left.from.state.tidings!.length);

    const settled = await settleJourney(deps, {
      playerId: PLAYER,
      villageId: left.to.id,
      today: travelling.journey!.arrivalDay,
      dwelling: at(0, 0),
    });
    if (!settled.ok) throw new Error(settled.reason);
    const state = settled.village.state;
    expect(knowsDiscovery(state, 'vineyard', state.lastDay)).toBe(true);
    expect(facts(state.tidings)).toContainEqual(heard[1]!.fact);
    expect(state.chronicle.filter((c) => c.kind === 'tiding')).toEqual([]);
  });
});
