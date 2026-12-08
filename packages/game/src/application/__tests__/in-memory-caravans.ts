import type { CaravanLedgerEntry, NewVillageEvent, VillageEvent } from '../../domain/village';
import type { GridCell } from '../../domain/village/people/world-grid';
import type { Tiding } from '../../domain/world';
import type {
  CaravanDaySave,
  CaravanMapRow,
  CaravanRepository,
  CaravanWorldRow,
  MerchantCaravan,
} from '../caravans';
import type { VillageInbox } from '../inbox';
import type { CaravanRaidTrace } from '../caravan-raids';
import { TIDINGS } from '../../domain/world';

// Svět karavan v paměti pro testy kroku (`stepCaravans`) – chová se jako adaptér DB: uložení jen
// z dne, který byl načten (souběh), karavany, mýta a paměť moru jako kopie.

export class InMemoryCaravans implements CaravanRepository {
  worldRow: CaravanWorldRow | null = null;
  readonly caravans = new Map<string, MerchantCaravan>();
  readonly tolls = new Map<string, number>();
  /** Paměť kupců o moru – id vsi → den, kdy ho karavana poznala. */
  readonly plague = new Map<string, number>();
  rows: CaravanMapRow[] = [];
  /** Stopy přepadení podle klíče karavany (`caravan_raid`). */
  readonly traces = new Map<string, CaravanRaidTrace>();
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

  knownPlague(): Promise<Map<string, number>> {
    return Promise.resolve(new Map(this.plague));
  }

  maps(): Promise<CaravanMapRow[]> {
    return Promise.resolve(this.rows);
  }

  /** Dotazy `mapsOn` – mapy každého dotazu (test počítá, že přehled a cesta se ptají jednou). */
  readonly mapsOnQueries: GridCell[][] = [];

  mapsOn(cells: readonly GridCell[]): Promise<CaravanMapRow[]> {
    this.mapsOnQueries.push(cells.map((c) => ({ x: c.x, y: c.y })));
    const keys = new Set(cells.map((c) => `${c.x},${c.y}`));
    return Promise.resolve(this.rows.filter((r) => keys.has(`${r.cell.x},${r.cell.y}`)));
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
    for (const [villageId, seenDay] of save.plague) {
      if (seenDay === null) this.plague.delete(villageId);
      else this.plague.set(villageId, seenDay);
    }
    for (const t of save.raids ?? []) this.traces.set(t.key, structuredClone(t));
    for (const [k, t] of this.traces) {
      if (t.day < save.day - TIDINGS.raidDays) this.traces.delete(k);
    }
    return Promise.resolve(true);
  }

  raids(fromDay: number): Promise<CaravanRaidTrace[]> {
    const list = [...this.traces.values()]
      .filter((t) => t.day >= fromDay)
      .sort((a, b) => (a.key < b.key ? -1 : 1));
    return Promise.resolve(structuredClone(list));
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

/**
 * Sídlo na mapě: jedna ves se stezkou kostry (zastávka, s morem `plague`, s vyúčtováním kupců
 * karavan `ledger` ze souhrnu vsi), nebo bez vsi; bez povodní.
 */
export function caravanRow(
  cell: GridCell,
  options: {
    village?: boolean;
    weatherSeed?: number | null;
    milliDays?: number;
    plague?: boolean;
    ledger?: CaravanLedgerEntry[];
    /** Zprávy ze souhrnu vsi (plán zpráv – Úloha 2). */
    tidings?: Tiding[];
    /** Ves spí. */
    asleep?: boolean;
    /** Souhrn neplatné verze – bez faktů stezky. */
    noFacts?: boolean;
  } = {},
): CaravanMapRow {
  const key = `${cell.x},${cell.y}`;
  return {
    cell,
    settlementId: `s:${key}`,
    weatherSeed: options.weatherSeed ?? null,
    villages:
      options.village === false
        ? []
        : [
            {
              id: `v:${key}`,
              asleep: options.asleep ?? false,
              caravanFacts: options.noFacts
                ? null
                : { milliDays: options.milliDays ?? 1000, fordBridges: false },
              ...(options.plague ? { plague: true } : {}),
              ...(options.ledger ? { ledger: options.ledger } : {}),
              ...(options.tidings ? { tidings: options.tidings } : {}),
            },
          ],
  };
}
