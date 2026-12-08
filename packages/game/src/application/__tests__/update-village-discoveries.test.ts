import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../domain/calendar';
import { dwellingYearReason, type VillageState } from '../../domain/village';
import {
  discoveryDayOf,
  knowsDiscovery,
  NOT_YET_KNOWN,
} from '../../domain/village/core/discoveries';
import { makeLandscape } from '../../domain/village/__tests__/placement-fixtures';
import { discoveryYearsAt, type DiscoveryYears } from '../../domain/world/discoveries';
import { DISCOVERIES, DISCOVERY_YEARS } from '../../domain/world/rules-discoveries';
import { foundVillageForSettlement } from '../found-village';
import { updateVillage } from '../update-village';
import { InMemoryVillages } from './in-memory-villages';

// Novinky jen s lidmi (news.md – Objevy z ciziny; plán zpráv – Úloha 3): ves ve světě se při načtení
// jednou převede na zprávy – zná, co už prožila, a dál se učí od lidí; odříznutý nováček má roky
// ciziny, dokud nestojí ve světě; úložiště bez světa ves nechá být.

const DAY = dayIndexOf({ year: 790, month: 4, day: 1 });
const jan1 = (year: number): number => dayIndexOf({ year, month: 1, day: 1 });
const landscape = makeLandscape({ size: 48 });
const ABROAD = discoveryYearsAt(99, null);

/** Úložiště odpovídá `answer`; vrací sídla, na která se ves ptala. */
function answering(
  villages: InMemoryVillages,
  answer: DiscoveryYears | 'in-world' | null,
): string[] {
  const asked: string[] = [];
  villages.discoveriesOf = async (settlementId) => {
    await Promise.resolve();
    asked.push(settlementId);
    return answer;
  };
  return asked;
}

async function found(villages: InMemoryVillages, worldSeed?: number): Promise<string> {
  const founded = await foundVillageForSettlement(
    {
      villages,
      seeds: { nextSeed: () => 4242 },
      ...(worldSeed === undefined ? {} : { worldSeed }),
    },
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

describe('novinky vsi při načtení', () => {
  it('ves ve světě s roky mapy se převede na zprávy – zná, co prožila; pak se už neptá', async () => {
    const villages = new InMemoryVillages();
    const id = await found(villages);
    villages.edit(id, (s) => {
      s.discoveries = { wattleHouse: 760, vineyard: 870 };
    });
    const asked = answering(villages, 'in-world');
    const state = await load(villages, id, DAY + 30);
    expect(asked).toEqual(['settlement-1']);
    expect(state).not.toHaveProperty('discoveries');
    expect(discoveryDayOf(state, 'wattleHouse')).toBe(jan1(760));
    // rok mapy vinice ještě nepřišel – přinesou ji lidé
    expect(knowsDiscovery(state, 'vineyard', jan1(1499))).toBe(false);
    await load(villages, id, DAY + 60);
    expect(asked).toHaveLength(1);
  });

  it('ves bez roků i zpráv ve světě zná prostřední roky, které prožila', async () => {
    const villages = new InMemoryVillages();
    const id = await found(villages);
    expect(villages.records.get(id)!.state).not.toHaveProperty('discoveries');
    answering(villages, 'in-world');
    const state = await load(villages, id, DAY + 30);
    for (const d of DISCOVERIES) {
      expect(knowsDiscovery(state, d, jan1(1499))).toBe(DISCOVERY_YEARS[d] <= 790);
    }
    const day800 = dayIndexOf({ year: 800, month: 1, day: 1 });
    expect(dwellingYearReason('srub', day800, state)).toBe(NOT_YET_KNOWN);
    expect(dwellingYearReason('vypleteny', day800, state)).toBeNull();
  });

  it('ves se zprávami (nový rod ve světě) se úložiště při načtení neptá', async () => {
    const villages = new InMemoryVillages();
    const asked = answering(villages, 'in-world');
    const id = await found(villages, 4242);
    expect(asked).toEqual(['settlement-1']);
    await load(villages, id, DAY + 30);
    expect(asked).toHaveLength(1);
  });

  it('odříznutý nováček má roky ciziny; po umístění do světa převod na zprávy', async () => {
    const villages = new InMemoryVillages();
    const asked = answering(villages, ABROAD);
    const id = await found(villages, 4242);
    expect(villages.records.get(id)!.state.discoveries).toEqual(ABROAD);
    const cut = await load(villages, id, DAY + 30);
    expect(cut.discoveries).toEqual(ABROAD);
    expect(cut).not.toHaveProperty('tidings');
    // ptá se při každém načtení – pozná, že už stojí ve světě
    expect(asked).toHaveLength(2);
    answering(villages, 'in-world');
    const placed = await load(villages, id, DAY + 60);
    expect(placed).not.toHaveProperty('discoveries');
    for (const d of DISCOVERIES) {
      expect(knowsDiscovery(placed, d, jan1(1499))).toBe(ABROAD[d] <= 790);
    }
  });

  it('úložiště bez světa (null) – ves zůstane bez roků a zná novinky od prostředního roku', async () => {
    const villages = new InMemoryVillages();
    const id = await found(villages);
    answering(villages, null);
    const state = await load(villages, id, DAY + 30);
    expect(state).not.toHaveProperty('discoveries');
    expect(state).not.toHaveProperty('tidings');
    expect(dwellingYearReason('vypleteny', DAY, state)).toBeNull();
  });
});
