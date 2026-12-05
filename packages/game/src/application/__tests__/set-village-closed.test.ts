import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../domain/calendar';
import { makeLandscape } from '../../domain/village/__tests__/placement-fixtures';
import { foundVillageForSettlement } from '../found-village';
import { ACTION_RIGHTS } from '../rights';
import { setVillageClosedInVillage } from '../set-village-closed';
import type { SeedSource } from '../settlements';
import { InMemoryVillages } from './in-memory-villages';

// Zavřená ves (disasters.md – Mor, Zavřená ves; plán 2026-12-04-plagues.md – Rozhodnutí plánu,
// bod 11; Martin 4. 12. 2026 – Otázka 2: „ok“): hráč ves zavře a otevře tlačítkem na dvorci.

const landscape = makeLandscape();
const seeds: SeedSource = { nextSeed: () => 4242 };
const FOUNDED = dayIndexOf({ year: 503, month: 4, day: 12 });

async function founded(villages: InMemoryVillages): Promise<string> {
  const result = await foundVillageForSettlement(
    { villages, seeds },
    {
      settlementId: 'settlement-1',
      landscape,
      today: FOUNDED,
      name: 'Libice',
      dwelling: { x: -50, z: -50, rotation: 0 },
      lordName: 'Bořivoj',
    },
  );
  if (!result.ok) throw new Error(result.reason);
  return result.village.id;
}

describe('setVillageClosedInVillage', () => {
  it('zavře ves s kronikou (vojvoda), podruhé nic; otevře s kronikou', async () => {
    const villages = new InMemoryVillages();
    const villageId = await founded(villages);
    const today = FOUNDED + 1;
    const close = (closed: boolean, day = today): ReturnType<typeof setVillageClosedInVillage> =>
      setVillageClosedInVillage({ villages }, { villageId, closed, today: day, landscape });

    expect((await close(true)).ok).toBe(true);
    let state = (await villages.find(villageId))!.state;
    expect(state.closed).toEqual({ since: today, by: 'lord' });
    expect(state.lastDay).toBe(today);
    expect(state.chronicle.at(-1)).toEqual({ day: today, kind: 'village-closed', by: 'lord' });

    expect((await close(true, today + 2)).ok).toBe(true);
    state = (await villages.find(villageId))!.state;
    expect(state.closed).toEqual({ since: today, by: 'lord' });
    expect(state.chronicle.filter((e) => e.kind === 'village-closed')).toHaveLength(1);

    expect((await close(false, today + 3)).ok).toBe(true);
    state = (await villages.find(villageId))!.state;
    expect(state).not.toHaveProperty('closed');
    expect(state.chronicle.at(-1)).toEqual({
      day: today + 3,
      kind: 'village-opened',
      by: 'lord',
    });
  });

  it('neznámá ves – odmítne; právo jako postoj vsi (jen držitel)', async () => {
    const villages = new InMemoryVillages();
    const result = await setVillageClosedInVillage(
      { villages },
      { villageId: 'cizi', closed: true, today: FOUNDED, landscape },
    );
    expect(result.ok).toBe(false);
    expect(ACTION_RIGHTS.setVillageClosed).toBe(ACTION_RIGHTS.setDefenseStance);
    expect(ACTION_RIGHTS.setVillageClosed).toBe('war');
  });
});
