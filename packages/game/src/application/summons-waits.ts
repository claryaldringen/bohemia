import type { House } from './houses';
import type { Dialog } from './dialogs';
import type { JourneyRepository } from './journeys';
import type { VillageRecord } from './villages';
import {
  npcVillages,
  playerVillageRecords,
  seatOf,
  summonsBody,
  type SummonsDeps,
} from './summons';

// Na koho se čeká (groups.md – bod 29; Martin 6. 12. 2026: „A pak prostě jen jen u každého vazala
// uvidím na muže z jakého sídla se ještě čeká“): přehled pána ve válce – u každého přímého vazala
// sídla, odkud muži ještě nedorazili. Jen čtení; splnění svolání hra neposuzuje.

/**
 * Proč se na muže ze sídla čeká: `messenger` – svolání nese posel, `answer` – vazal ještě
 * neodpověděl, `road` – poslaní muži jdou do vsi pána, `march` – vazal (nebo NPC vojvoda) je vede
 * a na sraz ještě nedošli.
 */
export type SummonsWaitStage = 'messenger' | 'answer' | 'road' | 'march';

export interface SummonsWait {
  /** Sídlo (ves), odkud muži přijdou. */
  villageId: string;
  name: string;
  stage: SummonsWaitStage;
  /** Muži na cestě (`road`, `march`); u `messenger` a `answer` počet ještě není známý. */
  men?: number;
  /** Den, kdy poslaní muži dorazí (`road`). */
  arrivesDay?: number;
}

/** Přímý vazal pána ve válce a sídla, odkud se na jeho muže (i muže jeho vazalů) čeká. */
export interface VassalSummonsWaits {
  vassalageId: string;
  waits: SummonsWait[];
}

export interface SummonsWaitDeps extends Pick<
  SummonsDeps,
  'settlements' | 'villages' | 'stewardships'
> {
  dialogs: Pick<SummonsDeps['dialogs'], 'listFor'>;
  vassalages: Pick<SummonsDeps['vassalages'], 'activeOf'>;
  houses: Pick<SummonsDeps['houses'], 'activeOf' | 'byId'>;
  journeys: Pick<JourneyRepository, 'activeOfPlayer' | 'checkpoint'>;
}

/**
 * U každého přímého vazala hráče, kterého ve válce `warId` svolal, sídla, odkud se ještě čeká na
 * muže (bod 29) – i na muže vazalů vazala svolaných na jeho svolání (`forDialogId`). Vazal, na
 * kterého se nečeká, má prázdné `waits`; nesvolaný vazal v seznamu není.
 */
export async function summonsWaits(
  deps: SummonsWaitDeps,
  input: { playerId: string; warId: string; today: number },
): Promise<VassalSummonsWaits[]> {
  const lord = await deps.houses.activeOf(input.playerId);
  if (!lord) return [];
  const out: VassalSummonsWaits[] = [];
  for (const v of await deps.vassalages.activeOf(lord.id)) {
    if (v.lordHouseId !== lord.id) continue;
    const dialogs = (await deps.dialogs.listFor(v.id, 'summons')).filter(
      (d) => summonsBody(d).warId === input.warId && d.status !== 'dropped',
    );
    if (dialogs.length === 0) continue;
    const waits: SummonsWait[] = [];
    for (const dialog of dialogs) waits.push(...(await dialogWaits(deps, dialog, input.today, 0)));
    out.push({ vassalageId: v.id, waits: merged(waits) });
  }
  return out;
}

/** Nejvýš tolik pater vazalů vazala (pojistka proti kruhu dohod). */
const MAX_DEPTH = 8;

async function dialogWaits(
  deps: SummonsWaitDeps,
  dialog: Dialog,
  today: number,
  depth: number,
): Promise<SummonsWait[]> {
  const body = summonsBody(dialog);
  const vassal = await deps.houses.byId(body.vassalHouseId);
  if (!vassal) return [];
  const waits: SummonsWait[] = [];
  if (dialog.status === 'carried' || dialog.status === 'open') {
    const seat = await seatOf(deps, vassal);
    const village = seat ? await deps.villages.find(seat) : null;
    if (village) {
      waits.push({
        villageId: village.id,
        name: village.name,
        stage: dialog.status === 'carried' ? 'messenger' : 'answer',
      });
    }
  } else if (dialog.status === 'answered') {
    const villages = await houseVillages(deps, vassal, today);
    waits.push(
      ...(body.lead ? await marching(deps, dialog, villages) : onRoad(dialog, villages, today)),
    );
  }
  // vazalové vazala svolaní na jeho svolání – jejich muži se počítají k němu
  if (depth < MAX_DEPTH) {
    for (const sub of await deps.vassalages.activeOf(vassal.id)) {
      if (sub.lordHouseId !== vassal.id) continue;
      for (const d of await deps.dialogs.listFor(sub.id, 'summons')) {
        if (summonsBody(d).forDialogId !== dialog.id || d.status === 'dropped') continue;
        waits.push(...(await dialogWaits(deps, d, today, depth + 1)));
      }
    }
  }
  return waits;
}

/** Vsi rodu: hráč všechny své, NPC rod ty, které spravuje (stav uložený). */
async function houseVillages(
  deps: SummonsWaitDeps,
  house: House,
  today: number,
): Promise<VillageRecord[]> {
  return house.playerId !== null
    ? playerVillageRecords(deps, house.playerId)
    : npcVillages(deps, house, today, false);
}

/** Muži, které vazal poslal na svolání `dialog` a do vsi pána ještě nedošli. */
function onRoad(dialog: Dialog, villages: readonly VillageRecord[], today: number): SummonsWait[] {
  const refId = `summons:${dialog.id}`;
  const waits: SummonsWait[] = [];
  for (const village of villages) {
    const going = village.state.people.filter(
      (p) =>
        p.away?.kind === 'service' &&
        p.away.refId === refId &&
        p.away.atHostFrom !== undefined &&
        p.away.atHostFrom > today,
    );
    if (going.length === 0) continue;
    waits.push({
      villageId: village.id,
      name: village.name,
      stage: 'road',
      men: going.length,
      arrivesDay: Math.max(...going.map((p) => p.away!.atHostFrom!)),
    });
  }
  return waits;
}

/**
 * Muži, které vazal vede (u NPC vazala NPC vojvoda ve výpravě toho, kdo svolání drží) a jejichž
 * služba ještě nezačala – na sraz nedošli (`serviceDays`, journey.md – Svolaní muži).
 */
async function marching(
  deps: SummonsWaitDeps,
  dialog: Dialog,
  villages: readonly VillageRecord[],
): Promise<SummonsWait[]> {
  const ids = new Map(villages.map((v) => [v.id, v.name]));
  const counts = new Map<string, number>();
  for (const id of await deps.journeys.activeOfPlayer(dialog.playerId)) {
    const state = (await deps.journeys.checkpoint(id))?.state;
    for (const m of state?.members ?? []) {
      if (m.status !== 'active' || m.serviceDays === undefined || !ids.has(m.ref.villageId)) {
        continue;
      }
      counts.set(m.ref.villageId, (counts.get(m.ref.villageId) ?? 0) + 1);
    }
  }
  return [...counts].map(([villageId, men]) => ({
    villageId,
    name: ids.get(villageId) ?? '',
    stage: 'march' as const,
    men,
  }));
}

/** Stejné sídlo a stav jednou (muži sečtení, nejpozdější příchod). */
function merged(waits: readonly SummonsWait[]): SummonsWait[] {
  const out: SummonsWait[] = [];
  for (const w of waits) {
    const same = out.find((o) => o.villageId === w.villageId && o.stage === w.stage);
    if (!same) {
      out.push({ ...w });
      continue;
    }
    if (w.men !== undefined) same.men = (same.men ?? 0) + w.men;
    if (w.arrivesDay !== undefined) {
      same.arrivesDay = Math.max(same.arrivesDay ?? w.arrivesDay, w.arrivesDay);
    }
  }
  return out;
}
