import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../domain/calendar';
import { squarePoints } from '../../domain/village';
import { withBuiltFirstDwelling } from '../../domain/village/__tests__/village-fixtures';
import { block, makeLandscape } from '../../domain/village/__tests__/placement-fixtures';
import { setFortificationGateClosed } from '../fortification-gate-use';
import { foundVillageForSettlement } from '../found-village';
import { placeFortification } from '../place-fortification';
import { ACTION_RIGHTS } from '../rights';
import { InMemoryVillages } from './in-memory-villages';

// Kdo zavírá bránu (fortifications.md, Martin 12. 12. 2026): hráč bránu zavře a otevře tlačítkem
// v panelu brány – use-case nad uloženou vsí pod zámkem vsi; obrana je válka (právo `war` jako
// volby při varování).

const TODAY = dayIndexOf({ year: 600, month: 4, day: 12 });
const landscape = makeLandscape();

/** Ves s hotovou palisádou a branou; vrátí repozitář, id vsi, opevnění a díl brány. */
async function walledVillage(): Promise<{
  villages: InMemoryVillages;
  villageId: string;
  fortificationId: number;
  segment: number;
}> {
  const villages = new InMemoryVillages();
  const founded = await foundVillageForSettlement(
    { villages, seeds: { nextSeed: () => 4242 } },
    {
      settlementId: 'settlement-1',
      landscape,
      today: TODAY,
      name: 'Libice',
      dwelling: { x: -50, z: -50, rotation: 0 },
    },
  );
  if (!founded.ok) throw new Error(founded.reason);
  const villageId = founded.village.id;
  villages.edit(villageId, (state) => {
    Object.assign(state, withBuiltFirstDwelling(state));
    state.woodLogs = 20000;
  });
  const placed = await placeFortification(
    { villages },
    {
      villageId,
      landscape,
      today: TODAY + 1,
      points: squarePoints(block(8, 8, 4, 4), null, landscape, 'palisade')!,
      kind: 'palisade',
    },
  );
  if (!placed.ok) throw new Error(placed.reason);
  villages.edit(villageId, (state) => {
    state.constructions = state.constructions.filter((c) => c.kind !== 'fortification');
    for (const seg of state.fortifications![0]!.segments) {
      seg.builtDay = TODAY;
      seg.state = 1;
    }
  });
  const fort = placed.village.state.fortifications![0]!;
  return { villages, villageId, fortificationId: fort.id, segment: fort.gates[0]!.segment };
}

describe('Zavřít a Otevřít bránu – use-case', () => {
  it('zavře a otevře bránu uložené vsi, dvojklik – důvod', async () => {
    const { villages, villageId, fortificationId, segment } = await walledVillage();
    const base = { villageId, landscape, today: TODAY + 1, fortificationId, segment };
    const shut = await setFortificationGateClosed({ villages }, { ...base, closed: true });
    if (!shut.ok) throw new Error(shut.reason);
    expect((await villages.find(villageId))!.state.fortifications![0]!.gates[0]!.closed).toBe(
      'player',
    );
    expect(await setFortificationGateClosed({ villages }, { ...base, closed: true })).toEqual({
      ok: false,
      reason: 'Brána už je zavřená.',
    });
    const open = await setFortificationGateClosed({ villages }, { ...base, closed: false });
    if (!open.ok) throw new Error(open.reason);
    const gate = (await villages.find(villageId))!.state.fortifications![0]!.gates[0]!;
    expect(gate.closed).toBeUndefined();
  });

  it('jiná ves – brána se hledá jen ve vsi akce', async () => {
    const { villages, fortificationId, segment } = await walledVillage();
    const result = await setFortificationGateClosed(
      { villages },
      {
        villageId: 'cizi-ves',
        landscape,
        today: TODAY + 1,
        fortificationId,
        segment,
        closed: true,
      },
    );
    expect(result.ok).toBe(false);
  });

  it('právo jako volby při varování – obrana je válka', () => {
    expect(ACTION_RIGHTS.setFortificationGateClosed).toBe('war');
    expect(ACTION_RIGHTS.setFortificationGateClosed).toBe(ACTION_RIGHTS.commandAlarm);
  });
});
