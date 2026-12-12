import type { CampaignOutbox, JourneyIntent, JourneyState } from '../../domain/war';
import type { GridCell } from '../../domain/village/people/world-grid';
import type { CheckpointSave } from '../journeys';
import type { JourneyCheckpoint, JourneyRepository } from '../journeys';

/** Verze bodu v paměti = obsah řádku (jako dřív u tažení). */
function versionOf(row: { tick: number; state: string; outbox: string | null }): string {
  return JSON.stringify([row.tick, row.state, row.outbox]);
}

/** Id běžící výpravy hráče z domovské vsi, jinak null. */
function activeInRows(
  rows: ReadonlyMap<string, { status: 'active' | 'done'; state: string }>,
  owners: ReadonlyMap<string, string>,
  playerId: string,
  villageId: string | null,
): string | null {
  // výprava hráče – starší výprava z vsi `villageId` napřed (jako adaptér), jinak první běžící
  let first: string | null = null;
  for (const [id, r] of rows) {
    if (r.status !== 'active') continue;
    const s = JSON.parse(r.state) as JourneyState;
    if ((owners.get(id) ?? s.playerId) !== playerId) continue;
    if (s.home.villageId === villageId) return id;
    first ??= id;
  }
  return first;
}

/** Úložiště výjezdů v paměti – stav ukládá jako JSON (jako jsonb v DB). */
export class InMemoryJourneys implements JourneyRepository {
  readonly rows = new Map<
    string,
    { status: 'active' | 'done'; tick: number; state: string; outbox: string | null }
  >();
  readonly intents: (JourneyIntent & { journeyId: string })[] = [];
  /**
   * Držitel výpravy po předání rodu NPC (sloupec `journey.player_id` v DB – `InMemoryHandOver`);
   * bez záznamu platí `playerId` ze stavu jako při založení.
   */
  readonly owners = new Map<string, string>();
  /** Kolikrát se uložil kontrolní bod. */
  saves = 0;
  /** Další `create` selže touto chybou (test vrácení mužů). */
  failCreate: Error | null = null;
  private seq = 0;

  create(state: JourneyState): Promise<void> {
    if (this.failCreate) return Promise.reject(this.failCreate);
    // jedna běžící výprava na dvojici hráč × domovská ves; jedna na hráče (index v DB od Úlohy B9
    // plánu 2026-12-06-groups) hlídá jen DB – testy tu drží i starší výpravy za ves (`per_village`)
    const same = [...this.rows].some(([id, r]) => {
      const s = JSON.parse(r.state) as JourneyState;
      return (
        r.status === 'active' &&
        (this.owners.get(id) ?? s.playerId) === state.playerId &&
        s.home.villageId === state.home.villageId
      );
    });
    if (same) return Promise.reject(new Error('journey_player_home_active_idx'));
    this.rows.set(state.id, {
      status: 'active',
      tick: state.tick,
      state: JSON.stringify(state),
      outbox: null,
    });
    return Promise.resolve();
  }

  active(): Promise<string[]> {
    return Promise.resolve(
      [...this.rows]
        .filter(([, r]) => r.status === 'active' || r.outbox !== null)
        .map(([id]) => id),
    );
  }

  activeIn(playerId: string, villageId: string): Promise<string | null> {
    return Promise.resolve(activeInRows(this.rows, this.owners, playerId, villageId));
  }

  activeOfPlayer(playerId: string): Promise<string[]> {
    // řádky jsou v pořadí založení (Map drží pořadí vložení)
    return Promise.resolve(
      [...this.rows]
        .filter(
          ([id, r]) =>
            r.status === 'active' &&
            (this.owners.get(id) ?? (JSON.parse(r.state) as JourneyState).playerId) === playerId,
        )
        .map(([id]) => id),
    );
  }

  onCell(cell: GridCell): Promise<string[]> {
    return Promise.resolve(
      [...this.rows]
        .filter(([, r]) => {
          if (r.status !== 'active') return false;
          const s = JSON.parse(r.state) as JourneyState;
          // výprava místní mřížky rodu nestojí na políčku světa (jako adaptér)
          if (s.localGrid) return false;
          return s.groups.some((g) => g.cell.x === cell.x && g.cell.y === cell.y);
        })
        .map(([id]) => id),
    );
  }

  activeAlarming(villageId: string): Promise<string[]> {
    return Promise.resolve(
      [...this.rows]
        .filter(([, r]) => {
          if (r.status !== 'active') return false;
          const alarm = (JSON.parse(r.state) as JourneyState).alarm;
          return (
            (alarm?.villages.some((v) => v.villageId === villageId) ?? false) ||
            (alarm?.flights.some((f) => f.hostVillageId === villageId) ?? false)
          );
        })
        .map(([id]) => id),
    );
  }

  checkpoint(journeyId: string): Promise<JourneyCheckpoint | null> {
    const row = this.rows.get(journeyId);
    if (!row) return Promise.resolve(null);
    return Promise.resolve({
      state: JSON.parse(row.state) as JourneyState,
      outbox: row.outbox === null ? null : (JSON.parse(row.outbox) as CampaignOutbox),
      version: versionOf(row),
    });
  }

  intentsAfter(journeyId: string, tick: number): Promise<JourneyIntent[]> {
    return Promise.resolve(
      this.intents
        .filter((i) => i.journeyId === journeyId && i.tick > tick)
        .sort((a, b) => a.tick - b.tick || a.seq - b.seq)
        .map(({ tick: t, seq, byPlayer, body }) => ({ tick: t, seq, byPlayer, body })),
    );
  }

  saveCheckpoint(
    journeyId: string,
    input: {
      fromTick: number;
      seenIntents: number;
      state: JourneyState;
      outbox: CampaignOutbox | null;
    },
  ): Promise<CheckpointSave> {
    const row = this.rows.get(journeyId);
    // konec výpravy počítá všechny záměry za bodem (`seenIntents` – JourneyRepository)
    const done = input.state.phase === 'done';
    const inRange = this.intents.filter(
      (i) =>
        i.journeyId === journeyId &&
        i.tick > input.fromTick &&
        (done || i.tick <= input.state.tick),
    );
    if (
      !row ||
      (row.status === 'done' && input.state.phase !== 'done') ||
      row.tick !== input.fromTick ||
      inRange.length !== input.seenIntents
    ) {
      return Promise.resolve('stale');
    }
    this.saves++;
    row.tick = input.state.tick;
    row.state = JSON.stringify(input.state);
    row.outbox = input.outbox ? JSON.stringify(input.outbox) : null;
    if (input.state.phase === 'done') row.status = 'done';
    return Promise.resolve('saved');
  }

  clearOutbox(journeyId: string, tick: number): Promise<void> {
    const row = this.rows.get(journeyId);
    if (row && row.tick === tick) row.outbox = null;
    return Promise.resolve();
  }

  end(journeyId: string): Promise<void> {
    const row = this.rows.get(journeyId);
    if (row) {
      row.status = 'done';
      row.state = JSON.stringify({ ...(JSON.parse(row.state) as JourneyState), phase: 'done' });
      row.outbox = null;
    }
    return Promise.resolve();
  }

  addIntent(journeyId: string, intent: Omit<JourneyIntent, 'seq'>): Promise<JourneyIntent | null> {
    const row = this.rows.get(journeyId);
    if (!row || row.status !== 'active' || intent.tick <= row.tick) return Promise.resolve(null);
    const stored = { ...structuredClone(intent), seq: ++this.seq };
    this.intents.push({ ...stored, journeyId });
    return Promise.resolve(stored);
  }
}
