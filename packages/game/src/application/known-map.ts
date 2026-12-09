import { villageDigest } from '../domain/village';
import type { GridCell } from '../domain/village/people/world-grid';
import type { SeenCell } from '../domain/war';
import { heardRaids, type HeardRaid } from '../domain/world';
import type { HouseRepository } from './houses';
import type { KnowledgeRepository, KnownCell } from './knowledge';
import type { SettlementRepository } from './settlements';
import type { VillageRepository } from './villages';

// Známá mapa z domova (lord-control.md – Co vojvoda vidí: „Známou mapu jde otevřít kdykoli
// z domova“; plán 2026-11-13 – Úloha 12a): hráč si prohlédne, co jeho rod o cizí mapě ví. Čte se
// jen znalost jeho vlastního živého rodu – cizí rod ani rod, který už skončil, nic nevydá.

export interface KnownMapDeps {
  houses: Pick<HouseRepository, 'activeOf'>;
  knowledge: Pick<KnowledgeRepository, 'of' | 'knownCellsOf'>;
}

/** Znalost rodu hráče o mapě na políčku; `null` – rod mapu nezná (nebo hráč rod nemá). */
export async function knownMapFor(
  deps: Pick<KnownMapDeps, 'houses' | 'knowledge'>,
  input: { playerId: string; cell: GridCell },
): Promise<{ seen: SeenCell } | null> {
  const house = await deps.houses.activeOf(input.playerId);
  if (!house) return null;
  const seen = await deps.knowledge.of(house.id, input.cell);
  return seen ? { seen } : null;
}

/**
 * Mapy, které rod hráče zná, a rod, který na nich sídlí. `houseId` dostane políčko jen tehdy, když
 * rod na mapě viděl aspoň jednu stavbu vsi jejího **současného** držitele (`seen.parts` neprázdné
 * a `seen.villageId` – id vsi, ne sídla – je ves sídla na políčku): stopa, která mapu jen projela
 * (id vsi bez jediné viděné stavby), ani ves po změně držitele rod nesmí prozradit (world.md – Co je
 * veřejné). Jinak `null` – políčko zůstává ve znalosti, jen se nepřiřadí k žádnému rodu. Seznam je
 * jeden dotaz úložiště (`knownCellsOf`) – cena nároste s průzkumem rodu jen o řádky.
 */
export async function knownVillagesOf(
  deps: KnownMapDeps,
  input: { playerId: string },
): Promise<{ cell: GridCell; houseId: string | null }[]> {
  const house = await deps.houses.activeOf(input.playerId);
  if (!house) return [];
  return (await deps.knowledge.knownCellsOf(house.id)).map((known) => ({
    cell: { x: known.cell.x, y: known.cell.y },
    houseId: seenHolder(known),
  }));
}

/** Rod držitele mapy, jehož ves rod na mapě viděl (aspoň jednu stavbu); jinak null. */
function seenHolder(known: KnownCell): string | null {
  if (known.seenParts === 0 || known.seenVillageId === null) return null;
  return known.villageIds.includes(known.seenVillageId) ? known.holderHouseId : null;
}

export interface KnownRaidsDeps {
  houses: Pick<HouseRepository, 'byId'>;
  settlements: Pick<SettlementRepository, 'listActive'>;
  villages: Pick<VillageRepository, 'stampsOf' | 'digestsOf' | 'find'>;
}

/**
 * Přepadení karavan, o kterých rod `houseId` ví v den `day` – značky na mapě světa (news.md – Co
 * hráč vidí; plán zpráv – Úloha 8): jen platná přepadení ze zpráv vsí hráče rodu (`heardRaids` –
 * každé jednou, s vsí, kam zpráva došla první). Vsi čte souhrnem (`digestsOf`), ves bez souhrnu
 * současné verze celou. Rod bez hráče (NPC) nebo neznámý – nic.
 */
export async function knownRaidsOf(
  deps: KnownRaidsDeps,
  input: { houseId: string; day: number },
): Promise<HeardRaid[]> {
  const house = await deps.houses.byId(input.houseId);
  if (!house?.playerId) return [];
  const settlements = await deps.settlements.listActive(house.playerId);
  const stamps = await deps.villages.stampsOf(settlements.map((s) => s.id));
  const ids = stamps.map((s) => s.id);
  const digests = new Map((await deps.villages.digestsOf(ids)).map((d) => [d.id, d.digest]));
  const villages = await Promise.all(
    ids.map(async (id) => {
      const digest = digests.get(id);
      if (digest) return { id, tidings: digest.tidings };
      const record = await deps.villages.find(id);
      return { id, tidings: record ? villageDigest(record.state).tidings : undefined };
    }),
  );
  return heardRaids(villages, input.day);
}
