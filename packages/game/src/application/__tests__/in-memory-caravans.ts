import type { NewVillageEvent, VillageEvent } from '../../domain/village';
import type { GridCell } from '../../domain/village/people/world-grid';
import type {
  CaravanDaySave,
  CaravanMapRow,
  CaravanRepository,
  CaravanWorldRow,
  MerchantCaravan,
} from '../caravans';
import type { VillageInbox } from '../inbox';

// Svět karavan v paměti pro testy kroku (`stepCaravans`) – chová se jako adaptér DB: uložení jen
// z dne, který byl načten (souběh), karavany a mýta jako kopie.

export class InMemoryCaravans implements CaravanRepository {
  worldRow: CaravanWorldRow | null = null;
  readonly caravans = new Map<string, MerchantCaravan>();
  readonly tolls = new Map<string, number>();
  rows: CaravanMapRow[] = [];
  /** Uložení spadne (pád mezi zápisy do schránek a uložením světa). */
  failSave = false;

  world(): Promise<CaravanWorldRow | null> {
    return Promise.resolve(this.worldRow);
  }

  active(): Promise<MerchantCaravan[]> {
    const list = [...this.caravans.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
    return Promise.resolve(structuredClone(list));
  }

  knownTolls(): Promise<Map<string, number>> {
    return Promise.resolve(new Map(this.tolls));
  }

  maps(): Promise<CaravanMapRow[]> {
    return Promise.resolve(this.rows);
  }

  saveDay(save: CaravanDaySave): Promise<boolean> {
    if (this.failSave) return Promise.reject(new Error('Uložení světa karavan spadlo.'));
    if ((this.worldRow?.day ?? null) !== save.fromDay) return Promise.resolve(false);
    this.worldRow = { day: save.day, startedDay: save.startedDay };
    for (const key of save.gone) this.caravans.delete(key);
    for (const c of save.caravans) this.caravans.set(c.key, structuredClone(c));
    for (const [key, coins] of save.tolls) {
      if (coins === 0) this.tolls.delete(key);
      else this.tolls.set(key, coins);
    }
    return Promise.resolve(true);
  }
}

/** Schránky vsí jako seznam zápisů – druhý zápis téhož `ref` se zahodí (jako DB). */
export class CaravanInbox implements Pick<VillageInbox, 'post'> {
  readonly events: NewVillageEvent[] = [];
  private readonly refs = new Set<string>();

  post(event: NewVillageEvent): Promise<VillageEvent | null> {
    if (this.refs.has(event.ref)) return Promise.resolve(null);
    this.refs.add(event.ref);
    this.events.push(structuredClone(event));
    const { villageId, day, body } = event;
    return Promise.resolve({ id: event.ref, villageId, day, body, seq: this.events.length });
  }
}

/** Sídlo na mapě: jedna ves se stezkou kostry (zastávka), nebo bez vsi; bez povodní. */
export function caravanRow(
  cell: GridCell,
  options: {
    village?: boolean;
    tollCoins?: number;
    weatherSeed?: number | null;
    milliDays?: number;
  } = {},
): CaravanMapRow {
  const key = `${cell.x},${cell.y}`;
  return {
    cell,
    settlementId: `s:${key}`,
    tollCoins: options.tollCoins ?? 0,
    weatherSeed: options.weatherSeed ?? null,
    villages:
      options.village === false
        ? []
        : [
            {
              id: `v:${key}`,
              asleep: false,
              caravanFacts: { milliDays: options.milliDays ?? 1000, fordBridges: false },
            },
          ],
  };
}
