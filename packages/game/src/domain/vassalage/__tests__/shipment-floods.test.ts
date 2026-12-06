import { describe, expect, it } from 'vitest';
import { dateOfDayIndex, dayIndexOf } from '../../calendar';
import { yearWeather } from '../../village/disasters/weather';
import { FLOOD } from '../../village/rules/rules-disasters';
import type { VillageState } from '../../village/types';
import type { RouteFord } from '../../world/route-floods';
import type { RiverPath } from '../../world/skeleton';
import { travelLegDays } from '../../world/travel-tempo';
import { dispatchShipment } from '../shipment';
import { bundle, DAY, sender, stagesOf } from './shipment-fixtures';

// Zásilka přes mapu s řekou za povodně (plán mostů, mýta a karavan – Úloha 18; Martin 4. 12. 2026
// – výprava na trh „(i zásilka)“ u zatopené řeky počká, až voda opadne).

/** První seed počasí s povodní v roce zásilky a den, kdy voda přijde. */
const YEAR = dateOfDayIndex(DAY).year;
const WEATHER = Array.from({ length: 100 }, (_, i) => i + 1).find(
  (seed) => yearWeather(seed, YEAR).flood !== null,
)!;
const flood = yearWeather(WEATHER, YEAR).flood!;
const FLOOD_DAY = dayIndexOf({ year: YEAR, month: flood.month, day: flood.day });
/**
 * Zásilka přes 3 typické mapy (`stagesOf(3)`): brod 1. mapy (uprostřed jejího úseku) v den povodně
 * (travel.md – Pravidla 1; `legFloodWaits`).
 */
const STAGES = stagesOf(3);
const SENT = FLOOD_DAY - Math.floor((STAGES[0]! + STAGES[1]! / 2) / 1000);
const FORD: RouteFord[] = [{ step: 1, weatherSeed: WEATHER }];

/** Odesílatel s hotovým molem a dvěma čluny. */
function withBoats(): VillageState {
  const s = sender();
  s.piers = [{ id: 1, position: { x: 10, z: 10, rotation: 0 }, builtDay: DAY - 100 }];
  s.boats = [
    { id: 1, builtDay: DAY - 50 },
    { id: 2, builtDay: DAY - 50 },
  ];
  return s;
}

const down = (cells: number): RiverPath => ({ direction: 'down', cells });

describe('dispatchShipment u zatopeného brodu', () => {
  it('po zemi počká, až voda opadne: dojde později a nosiči se vrátí později', () => {
    const input = {
      bundle: bundle({ grainKg: 600 }),
      cells: 3,
      stages: STAGES,
      firstStep: 'E' as const,
    };
    const dry = dispatchShipment(sender(), SENT, input);
    const wet = dispatchShipment(sender(), SENT, { ...input, fords: FORD });
    if (!dry.ok || !wet.ok) throw new Error('zásilka měla jít');
    expect(dry.arrivesDay).toBe(SENT + travelLegDays({ stages: STAGES }));
    expect(wet.arrivesDay).toBe(dry.arrivesDay + FLOOD.standDays);
    const days = (s: VillageState): number => s.trade!.expeditions.at(-1)!.days;
    expect(days(wet.state)).toBe(days(dry.state) + FLOOD.standDays);
    expect(wet.body).toEqual(dry.body);
  });

  it('bez povodně, bez brodu a člunem po řece beze změny', () => {
    const input = {
      bundle: bundle({ grainKg: 600 }),
      cells: 3,
      stages: STAGES,
      firstStep: 'E' as const,
    };
    const after = SENT + FLOOD.standDays + 10;
    const later = dispatchShipment(sender(), after, input);
    expect(dispatchShipment(sender(), after, { ...input, fords: FORD })).toEqual(later);
    expect(dispatchShipment(sender(), SENT, { ...input, fords: [] })).toEqual(
      dispatchShipment(sender(), SENT, input),
    );
    const boat = dispatchShipment(withBoats(), SENT, { ...input, river: down(3) });
    const boatWet = dispatchShipment(withBoats(), SENT, { ...input, river: down(3), fords: FORD });
    if (!boat.ok) throw new Error('zásilka měla jít');
    expect(boat.state.trade!.expeditions.at(-1)!.boats).toEqual([1, 2]);
    expect(boatWet).toEqual(boat);
  });
});
