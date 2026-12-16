import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../domain/calendar';
import { obstaclesOf } from '../../domain/landscape';
import { advanceVillage, nextYearEnd, type VillageState } from '../../domain/village';
import { makeLandscape } from '../../domain/village/__tests__/placement-fixtures';
import { foundVillageForSettlement } from '../found-village';
import { loadVillage } from '../load-village';
import type { SeedSource } from '../settlements';
import type { Pause } from '../villages';
import { InMemoryVillages } from './in-memory-villages';

// Dlouhý dopočet ve webu po letech s průběžným uložením (village-core.md – Dlouhý dopočet po
// letech; arch-web-ops.md nález 7): cizí zápis do schránky během dopočtu zahodí jen rozpočítaný
// rok, ne celý dopočet, a výsledek je totožný s dopočtem najednou.

const TODAY = dayIndexOf({ year: 503, month: 4, day: 12 });
/** Přes tři přelomy roku. */
const END = TODAY + 3 * 365 + 60;
/** Cizí zápis do schránky po tolika dopočítaných dnech (karavana každou skutečnou minutu). */
const WRITE_EVERY = 1_000;
const landscape = makeLandscape();
const seeds: SeedSource = { nextSeed: () => 4242 };

async function founded(): Promise<{
  villages: InMemoryVillages;
  villageId: string;
  state: VillageState;
}> {
  const villages = new InMemoryVillages();
  const result = await foundVillageForSettlement(
    { villages, seeds },
    {
      settlementId: 'settlement-1',
      landscape,
      today: TODAY,
      name: 'Libice',
      dwelling: { x: -50, z: -50, rotation: 0 },
    },
  );
  if (!result.ok) throw new Error(result.reason);
  return { villages, villageId: result.village.id, state: result.village.state };
}

/** Přelomy roku mezi `from` a `to` (konce let, které dopočet projde celé). */
function yearEnds(from: number, to: number): number[] {
  const ends: number[] = [];
  for (let end = nextYearEnd(from); end <= to; end = nextYearEnd(end)) ends.push(end);
  return ends;
}

describe('dlouhý dopočet po letech', () => {
  it('s cizími zápisy do schránky uprostřed dopočtu se dopočte a stav je jako najednou', async () => {
    const { villages, villageId, state: start } = await founded();
    // dopočet najednou čistě doménou – bez úložiště, bez dělení
    const expected = advanceVillage(start, END, obstaclesOf(landscape), landscape);

    // cizí hráč píše do schránky vsi během dopočtu (každých WRITE_EVERY dopočítaných dní) – zápis
    // zvedne verzi vsi; událost patří až za dopočítávaný rozsah, výsledek nemění
    let computed = 0;
    let writes = 0;
    const pause: Pause = (day) => {
      if (day === undefined) return null;
      computed++;
      if (computed % WRITE_EVERY === 0) {
        writes++;
        void villages.inbox.post({
          villageId,
          day: END + 30 + writes,
          ref: `caravan-${writes}`,
          body: { kind: 'chronicle', event: { day: END + 30, kind: 'line-named', name: 'Kupec' } },
        });
      }
      return null;
    };
    const record = await loadVillage({ villages, pause }, { villageId, today: END, landscape });
    expect(writes).toBeGreaterThan(0);
    expect(record?.state.lastDay).toBe(END);
    expect(JSON.stringify(record?.state)).toBe(JSON.stringify(expected));
    // průběžně uložené roky: každý přelom roku jedno uložení a řádek deníku
    const ends = yearEnds(TODAY, END);
    expect(ends.length).toBe(3);
    expect(villages.saves).toBeGreaterThanOrEqual(ends.length + 1);
    expect([...(villages.yearLog.get(villageId)?.keys() ?? [])]).toHaveLength(ends.length);
  });
});
