import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { advanceVillage } from '../../core/simulate';
import { goldenWorld } from '../../core/__tests__/village-golden-fixture';
import type { ChronicleEvent, VillageState } from '../../types';

// Nálet sarančat na ves jako Vlkov (disasters.md – Sarančata, cíl: nálet je jako krutý rok – plná
// pojistka ho pokryje bez úmrtí hladem; Otázka 6 čeká – platí doporučení; plán
// 2026-12-04-plagues.md, Úloha 5): ves zlatého otisku (20 let pod správcem – pole, stáda, rod,
// pojistka zásob) dostane vynucený roj v nejhorší den okna příletu (15. 7. – ozim ani jař ještě
// nejsou sklizené) a žije rok dál. Nikdo neumře hlady, škoda je vidět na úrodě, seně, pastvě
// a jablkách proti téže vsi bez náletu.

const at = (year: number, month: number, day: number): number => dayIndexOf({ year, month, day });
const LAND = at(523, 7, 15);
const END = at(524, 9, 1);

const harvests = (s: VillageState, from: number, to: number): number =>
  s.chronicle
    .filter((e) => e.kind === 'harvest' && e.day >= from && e.day <= to)
    .reduce((sum, e) => sum + (e.kind === 'harvest' ? e.kg : 0), 0);

const hungerDeaths = (s: VillageState, from: number): ChronicleEvent[] =>
  s.chronicle.filter((e) => e.kind === 'death' && e.day >= from && e.cause === 'hunger');

describe('sarančata na vsi jako Vlkov', () => {
  const world = goldenWorld();
  const run = (start: VillageState): VillageState =>
    advanceVillage(start, END, world.obstacles, world.landscape);
  const forced: VillageState = {
    ...world.start,
    disasters: {
      ...world.start.disasters,
      override: { ...world.start.disasters?.override, locusts: { [LAND]: true } },
    },
  };
  const eaten = run(forced);
  const plain = run(world.start);

  it('roj sežral úrodu a otavu, ves přežije rok bez úmrtí hladem', () => {
    const event = eaten.chronicle.find((e) => e.kind === 'locusts');
    expect(event?.day).toBe(LAND + 2);
    expect(event?.kind === 'locusts' && event.partIds.length).toBeGreaterThan(0);
    expect(hungerDeaths(eaten, LAND)).toEqual([]);
    expect(hungerDeaths(plain, LAND)).toEqual([]);
    // 5. 12. 2026: roj 15. 7. 523 – ozim 3422 → 2064 kg (půlka sklizená před náletem), jař
    // 264 → 53 kg, jablka 146 → 73 kg, otava a pastva −80 %, 1. 11. víc ovcí na maso; zásoby
    // obilí ≈ 19 t – nikdo neumře hlady. Po létě bez deště se další rok líhnou – ves je v květnu
    // vybije celé (Úloha 12), po deštivém létě vajíčka nejsou; tak či tak 1. 9. 524 konec
    const after = harvests(eaten, LAND, at(523, 9, 30));
    const afterPlain = harvests(plain, LAND, at(523, 9, 30));
    expect(after).toBeLessThan(afterPlain);
    const hatch = eaten.chronicle.filter((e) => e.kind === 'locust-hatch');
    expect(hatch.every((e) => e.kind === 'locust-hatch' && e.done === 1 && e.loss === 0)).toBe(
      true,
    );
    expect(eaten.locusts).toBeUndefined();
  });
});
