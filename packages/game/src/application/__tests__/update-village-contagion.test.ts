import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../domain/calendar';
import type { ContagionMap, VillageState } from '../../domain/village';
import { makeLandscape } from '../../domain/village/__tests__/placement-fixtures';
import { foundVillageForSettlement } from '../found-village';
import { updateVillage } from '../update-village';
import { InMemoryVillages } from './in-memory-villages';

// Seed nákaz vsi (plán 2026-12-04-plagues.md – Rozhodnutí plánu, bod 2): nová ves ho dostane při
// založení, uložená ves při načtení (port `contagionOf` – jednou za načtení); ves bez portu (testy
// jádra, kalibrace) a odříznutý nováček nákazy nemají.

const DAY = dayIndexOf({ year: 790, month: 4, day: 1 });
const landscape = makeLandscape({ size: 48 });
const MAP: ContagionMap = { seed: 987_654, x: 3, y: -2 };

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

describe('seed nákaz vsi', () => {
  it('nová ves ho dostane při založení', async () => {
    const villages = new InMemoryVillages().withContagion({ 'settlement-1': MAP });
    const id = await found(villages);
    expect(villages.records.get(id)!.state.contagion).toEqual(MAP);
  });

  it('uložená ves ho dostane při načtení – jednou za načtení; jiné políčko ho přepíše', async () => {
    const villages = new InMemoryVillages();
    const id = await found(villages);
    expect(villages.records.get(id)!.state).not.toHaveProperty('contagion');
    villages.withContagion({ 'settlement-1': MAP });
    expect((await load(villages, id, DAY + 30)).contagion).toEqual(MAP);
    expect(villages.contagionQueries).toBe(1);
    expect(villages.records.get(id)!.state.contagion).toEqual(MAP);
    // sídlo dostalo jiné políčko (nováček připojený do světa) – ves se řídí mapou
    villages.withContagion({ 'settlement-1': { ...MAP, x: 7 } });
    expect((await load(villages, id, DAY + 60)).contagion).toEqual({ ...MAP, x: 7 });
    expect(villages.contagionQueries).toBe(2);
  });

  it('odříznutý nováček (null) a úložiště bez portu – ves bez nákaz', async () => {
    const villages = new InMemoryVillages().withContagion({});
    const id = await found(villages);
    expect(villages.records.get(id)!.state).not.toHaveProperty('contagion');
    expect(await load(villages, id, DAY + 30)).not.toHaveProperty('contagion');
    const plain = new InMemoryVillages();
    const other = await found(plain);
    expect(await load(plain, other, DAY + 30)).not.toHaveProperty('contagion');
  });
});
