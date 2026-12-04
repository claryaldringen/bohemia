import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../domain/calendar';
import { dwellingYearReason, type VillageState } from '../../domain/village';
import { NOT_YET_KNOWN } from '../../domain/village/core/discoveries';
import { makeLandscape } from '../../domain/village/__tests__/placement-fixtures';
import { discoveryYearsAt, type DiscoveryYears } from '../../domain/world/discoveries';
import { foundVillageForSettlement } from '../found-village';
import { updateVillage } from '../update-village';
import { InMemoryVillages } from './in-memory-villages';

// Novinky se šíří po mapách (discoveries.md – Kdo novinku zná): nová ves dostane roky své mapy při
// založení, ves bez nich (uložená dřív) při načtení – jednou; úložiště bez světa ji nechá být.

const DAY = dayIndexOf({ year: 790, month: 4, day: 1 });
const landscape = makeLandscape({ size: 48 });
const YEARS = discoveryYearsAt(99, { x: 3, y: -2 });

/** Úložiště odpovídá roky `answer`; vrací sídla, na která se ves ptala. */
function answering(villages: InMemoryVillages, answer: DiscoveryYears | null): string[] {
  const asked: string[] = [];
  villages.discoveriesOf = async (settlementId) => {
    await Promise.resolve();
    asked.push(settlementId);
    return answer;
  };
  return asked;
}

async function found(villages: InMemoryVillages): Promise<string> {
  const founded = await foundVillageForSettlement(
    { villages, seeds: { nextSeed: () => 4242 } },
    {
      settlementId: 'settlement-1',
      landscape,
      today: DAY,
      name: 'Libice',
      dwelling: { x: 0, z: 0, rotation: 0 },
    },
  );
  if (!founded.ok) throw new Error(founded.reason);
  return founded.village.id;
}

async function load(villages: InMemoryVillages, id: string, day: number): Promise<VillageState> {
  const result = await updateVillage(villages, id, day, landscape, (state) => ({
    ok: true,
    state,
  }));
  if (!result.ok) throw new Error(result.reason);
  return result.village.state;
}

describe('roky novinek vsi', () => {
  it('nová ves je dostane při založení a pak se už neptá', async () => {
    const villages = new InMemoryVillages();
    const asked = answering(villages, YEARS);
    const id = await found(villages);
    expect(villages.records.get(id)!.state.discoveries).toEqual(YEARS);
    await load(villages, id, DAY + 30);
    expect(asked).toEqual(['settlement-1']);
  });

  it('ves bez nich je dostane při načtení; stará ves si nechá, co už znala', async () => {
    const villages = new InMemoryVillages();
    const id = await found(villages);
    expect(villages.records.get(id)!.state).not.toHaveProperty('discoveries');
    const asked = answering(villages, { ...YEARS, wattleHouse: 790, logHouse: 840 });
    const state = await load(villages, id, DAY + 30);
    expect(asked).toEqual(['settlement-1']);
    // vypletený dům ves před převodem znala (rok 790 > 750) – ponechá si 750
    expect(state.discoveries?.wattleHouse).toBe(750);
    // srub ještě ne – rok mapy
    expect(state.discoveries?.logHouse).toBe(840);
    const day800 = dayIndexOf({ year: 800, month: 1, day: 1 });
    expect(dwellingYearReason('srub', day800, state)).toBe(NOT_YET_KNOWN);
    await load(villages, id, DAY + 60);
    expect(asked).toHaveLength(1);
  });

  it('úložiště bez světa (null) – ves zůstane bez roků a zná novinky od prostředního roku', async () => {
    const villages = new InMemoryVillages();
    const id = await found(villages);
    answering(villages, null);
    const state = await load(villages, id, DAY + 30);
    expect(state).not.toHaveProperty('discoveries');
    expect(dwellingYearReason('vypleteny', DAY, state)).toBeNull();
  });
});
