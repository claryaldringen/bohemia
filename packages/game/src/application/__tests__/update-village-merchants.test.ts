import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../domain/calendar';
import { nextMerchantVisit, type MerchantStop, type VillageState } from '../../domain/village';
import { makeLandscape } from '../../domain/village/__tests__/placement-fixtures';
import { foundVillageForSettlement } from '../found-village';
import { updateVillage } from '../update-village';
import { InMemoryVillages } from './in-memory-villages';

// Zastávky dálkových stezek (markets.md – Rozhodnutí plánu 4, bod 5): ves je dostane při načtení
// z úložiště – jednou, i prázdné (mapa bez stezky); neznámé sídlo (null) a úložiště bez zastávek ji
// nechá bez nich a nic kvůli nim neukládá.

const STOP: MerchantStop = { key: '0,0,E', seed: 7, index: 0, length: 1 };
/** První příjezd kupců po 12. 4. 503 – ves vznikne den před ním. */
const VISIT = nextMerchantVisit([STOP], dayIndexOf({ year: 503, month: 4, day: 12 }))!;
const DAY = VISIT.day - 1;
const landscape = makeLandscape({ size: 48 });

/** Ves sídla `settlement-1` den před příjezdem kupců, ostatní převody už má za sebou. */
async function village(): Promise<{ villages: InMemoryVillages; id: string }> {
  const villages = new InMemoryVillages();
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
  const { id } = founded.village;
  await load(villages, id, DAY);
  expect(stored(villages, id)).not.toHaveProperty('merchantStops');
  return { villages, id };
}

/** Úložiště odpovídá na zastávky vždy `answer`; vrací sídla, na která se ves ptala. */
function answering(
  villages: InMemoryVillages,
  answer: readonly MerchantStop[] | null,
): { asked: string[] } {
  const asked: string[] = [];
  villages.merchantStopsOf = async (settlementId) => {
    await Promise.resolve();
    asked.push(settlementId);
    return answer;
  };
  return { asked };
}

/** Načtení vsi bez změny hráče. */
async function load(villages: InMemoryVillages, id: string, day: number): Promise<VillageState> {
  const result = await updateVillage(villages, id, day, landscape, (state) => ({
    ok: true,
    state,
  }));
  if (!result.ok) throw new Error(result.reason);
  return result.village.state;
}

const stored = (villages: InMemoryVillages, id: string): VillageState =>
  structuredClone(villages.records.get(id)!.state);

const arrivals = (state: VillageState): number[] =>
  state.chronicle.filter((e) => e.kind === 'merchants-arrived').map((e) => e.day);

describe('zastávky kupců při načtení vsi', () => {
  it('ves je dostane před dopočtem a uloží – kupci přijedou už v něm, podruhé se neptá', async () => {
    const { villages, id } = await village();
    const { asked } = answering(villages, [STOP]);
    const first = await load(villages, id, VISIT.day);
    expect(first.merchantStops).toEqual([STOP]);
    expect(arrivals(first)).toEqual([VISIT.day]);
    expect(stored(villages, id).merchantStops).toEqual([STOP]);
    expect(asked).toEqual(['settlement-1']);
    const { saves } = villages;
    // druhé načtení téhož dne nic nemění a úložiště se neptá
    expect((await load(villages, id, VISIT.day)).merchantStops).toEqual([STOP]);
    expect(villages.saves).toBe(saves);
    await load(villages, id, VISIT.day + 1);
    expect(asked).toHaveLength(1);
  });

  it('mapu bez stezky si ves uloží taky ([]) – podruhé se neptá a žije bit po bitu stejně', async () => {
    const { villages, id } = await village();
    const { villages: plain, id: plainId } = await village();
    const { asked } = answering(villages, []);
    const dry = await load(villages, id, DAY);
    expect(dry.merchantStops).toEqual([]);
    expect(stored(villages, id).merchantStops).toEqual([]);
    const { saves } = villages;
    await load(villages, id, DAY);
    expect(villages.saves).toBe(saves);
    expect(asked).toHaveLength(1);
    expect(await load(villages, id, VISIT.day + 5)).toStrictEqual({
      ...(await load(plain, plainId, VISIT.day + 5)),
      merchantStops: [],
    });
    expect(asked).toHaveLength(1);
  });

  it('neznámé sídlo (null) ji nechá bez zastávek a neuloží – ptá se při každém načtení znovu', async () => {
    const { villages, id } = await village();
    const before = stored(villages, id);
    const { saves } = villages;
    const { asked } = answering(villages, null);
    expect(await load(villages, id, DAY)).not.toHaveProperty('merchantStops');
    expect(await load(villages, id, DAY)).not.toHaveProperty('merchantStops');
    expect(asked).toHaveLength(2);
    expect(villages.saves).toBe(saves);
    expect(stored(villages, id)).toStrictEqual(before);
  });

  it('úložiště bez portu ji nechá beze změny', async () => {
    const { villages, id } = await village();
    const before = stored(villages, id);
    const { saves } = villages;
    expect(villages.merchantStopsOf).toBeUndefined();
    expect(await load(villages, id, DAY)).toStrictEqual(before);
    expect(villages.saves).toBe(saves);
    expect(await load(villages, id, VISIT.day)).not.toHaveProperty('merchantStops');
  });

  it('ves, která zastávky má, se neptá a nepřepíše je', async () => {
    const { villages, id } = await village();
    const own: MerchantStop = { key: '3,-1,N', seed: 99, index: 4, length: 20 };
    for (const stops of [[own], []]) {
      villages.edit(id, (s) => {
        s.merchantStops = structuredClone(stops);
      });
      const { saves } = villages;
      const { asked } = answering(villages, [STOP]);
      expect((await load(villages, id, DAY)).merchantStops).toEqual(stops);
      expect(asked).toEqual([]);
      expect(villages.saves).toBe(saves);
    }
  });

  it.each([
    ['zastávka', [STOP]],
    ['neznámé sídlo', null],
  ])('při konfliktu verze se ptá jen jednou (%s)', async (_name, answer) => {
    const { villages, id } = await village();
    const { asked } = answering(villages, answer);
    let conflicts = 2;
    villages.beforeSave = (villageId): void => {
      if (conflicts-- > 0) villages.edit(villageId, () => undefined);
    };
    const { finds } = villages;
    const state = await load(villages, id, VISIT.day);
    // dva konflikty – ves se načetla třikrát
    expect(villages.finds - finds).toBe(3);
    expect(asked).toEqual(['settlement-1']);
    expect(state.merchantStops).toEqual(answer ?? undefined);
    expect(arrivals(state)).toEqual(answer ? [VISIT.day] : []);
  });

  it('stav nesdílí zastávky s úložištěm', async () => {
    const { villages, id } = await village();
    const shared: MerchantStop[] = [{ ...STOP }];
    answering(villages, shared);
    const first = await load(villages, id, DAY);
    expect(first.merchantStops).toEqual(shared);
    expect(first.merchantStops).not.toBe(shared);
    expect(first.merchantStops![0]).not.toBe(shared[0]);
  });

  it('spící ves se uloží jednou, kupci do ní nepřijedou', async () => {
    const { villages, id } = await village();
    villages.edit(id, (s) => {
      s.abandonedDay = DAY;
    });
    // ostatní převody spící vsi doběhnou před zastávkami
    await load(villages, id, VISIT.day);
    const before = stored(villages, id);
    const { saves } = villages;
    const { asked } = answering(villages, [STOP]);
    await load(villages, id, VISIT.day);
    await load(villages, id, VISIT.day + 10);
    expect(villages.saves).toBe(saves + 1);
    expect(asked).toHaveLength(1);
    expect(stored(villages, id)).toStrictEqual({ ...before, merchantStops: [STOP] });
  });
});

/** Úložiště zná den prvního kroku světa karavan `start`; vrací, kolikrát se ptalo. */
function caravansFrom(villages: InMemoryVillages, start: number | null): { asked: number } {
  const counter = { asked: 0 };
  villages.caravanStartDay = async () => {
    await Promise.resolve();
    counter.asked++;
    return start;
  };
  return counter;
}

/** Zápis světa karavan do schránky vsi – kupci karavany `key` vjeli na mapu v den `day`. */
async function caravanArrives(
  villages: InMemoryVillages,
  id: string,
  day: number,
  key: string,
): Promise<void> {
  await villages.inbox.post({
    villageId: id,
    day,
    ref: `${key}:0,0:${id}:arrive`,
    body: { kind: 'merchants-arrive', key, foodDays: 2 },
  });
}

const merchantKeys = (state: VillageState): string[] =>
  (state.market?.visitors ?? []).filter((v) => v.merchant).map((v) => v.key);

describe('kupci jen z karavan – převod merchant-caravans při načtení vsi', () => {
  it('ves pozadu: jízdní řád do dne prvního kroku světa, od něj jen ze schránky – každý kupec jednou', async () => {
    const { villages, id } = await village();
    answering(villages, [STOP]);
    const start = VISIT.day + 1;
    const counter = caravansFrom(villages, start);
    // karavana vjela v den prvního kroku a o tři dny později; ves je pořád den před kupci
    await caravanArrives(villages, id, start, 'caravan:503:1');
    await caravanArrives(villages, id, start + 3, 'caravan:503:2');
    const state = await load(villages, id, start + 5);
    expect(state.merchantsFromInbox).toBe(start);
    // kupec jízdního řádu (den před převodem) a dva z karavan, žádný dvakrát
    expect(arrivals(state)).toEqual([VISIT.day]);
    expect(state.market?.arrivals.filter((a) => a.merchants).map((a) => a.day)).toEqual([
      VISIT.day,
      start,
      start + 3,
    ]);
    expect(counter.asked).toBe(1);
    // převedená ves se už neptá a převod se nemění
    await load(villages, id, start + 40);
    expect(counter.asked).toBe(1);
    expect(stored(villages, id).merchantsFromInbox).toBe(start);
  });

  it('ves napřed: den převodu je den po jejím posledním dni – jízdní řád už spočítaných dnů platí', async () => {
    const { villages, id } = await village();
    answering(villages, [STOP]);
    await load(villages, id, VISIT.day + 2);
    caravansFrom(villages, VISIT.day - 30);
    const state = await load(villages, id, VISIT.day + 2);
    expect(state.merchantsFromInbox).toBe(VISIT.day + 3);
    expect(arrivals(state)).toEqual([VISIT.day]);
    // jízdní řád po převodu nic nepřiveze
    const later = nextMerchantVisit([STOP], VISIT.day + 3)!;
    const after = await load(villages, id, later.day + 1);
    expect(merchantKeys(after)).toEqual([]);
    expect(after.market?.arrivals.filter((a) => a.merchants).map((a) => a.day)).toEqual([
      VISIT.day,
    ]);
  });

  it('svět karavan ještě nejede (null): jízdní řád dál, ptá se při každém načtení znovu', async () => {
    const { villages, id } = await village();
    answering(villages, [STOP]);
    const counter = caravansFrom(villages, null);
    const state = await load(villages, id, VISIT.day);
    expect(state).not.toHaveProperty('merchantsFromInbox');
    expect(arrivals(state)).toEqual([VISIT.day]);
    await load(villages, id, VISIT.day + 1);
    expect(counter.asked).toBe(2);
  });

  it('ves bez zastávek ani s nezjištěnými se na svět karavan neptá a nepřevede', async () => {
    for (const answer of [[], null]) {
      const { villages, id } = await village();
      answering(villages, answer);
      const counter = caravansFrom(villages, DAY);
      expect(await load(villages, id, DAY + 3)).not.toHaveProperty('merchantsFromInbox');
      expect(counter.asked).toBe(0);
    }
  });

  it('dopočet po kouscích přes převod a příjezd karavany = vcelku', async () => {
    const start = VISIT.day + 1;
    const run = async (days: readonly number[]): Promise<VillageState> => {
      const { villages, id } = await village();
      answering(villages, [STOP]);
      caravansFrom(villages, start);
      await caravanArrives(villages, id, start + 2, 'caravan:503:7');
      let state = stored(villages, id);
      for (const day of days) state = await load(villages, id, day);
      return state;
    };
    const whole = await run([start + 10]);
    expect(await run([start, start + 2, start + 10])).toStrictEqual(whole);
    expect(whole.market?.arrivals.filter((a) => a.merchants).map((a) => a.day)).toEqual([
      VISIT.day,
      start + 2,
    ]);
  });
});
