import { markBreakawayNobles } from '../domain/vassalage';
import { currentLord, isVillageAbandoned, isVillageExtinct } from '../domain/village';
import type { HouseRepository } from './houses';
import { chronicleHouses, houseName } from './negotiation-chronicle';
import type { NoticeRepository } from './notices';
import type { StewardshipRepository } from './stewardships';
import type { VassalageRepository } from './vassalages';
import type { VillageRepository } from './villages';
import { saveVillage } from './save-village';

// Odtržení (groups.md – Rozhodnutí 19 a Doplnění při Úloze B13; plán 2026-12-11-peace-pledge –
// Úloha 5). Rod uvnitř funguje jako vazalství: napadne-li hlava rodu vojvodu **jiné vsi rodu**,
// ten se s vsí odtrhne jako samostatný rod a je mezi nimi válka (Martin 6. 12. 2026). Vojvoda vsi
// rodu je NPC (rod nemá), takže se za něj nic nerozhoduje – ves přejde pod správu `breakaway`
// nového NPC rodu (jako povýšený vesničan, ale bez vazalství) a hráč v ní jen sleduje. Ves
// formálně zůstává na účtu hráče (návrh Clauda – „rod bez hráče“ se neumí držet); hra ji řídí jako
// NPC ves. Hlava rodu ji smí podrobit válkou (`war-demand`), odtržení tím nezaniká.

export interface BreakAwayDeps {
  houses: Pick<HouseRepository, 'byId' | 'create' | 'setLord' | 'end'>;
  villages: Pick<VillageRepository, 'find' | 'save' | 'findMap' | 'saveMap' | 'inbox'>;
  stewardships: Pick<StewardshipRepository, 'of' | 'start'>;
  vassalages: Pick<VassalageRepository, 'activeOf' | 'reassignLord'>;
  notices: NoticeRepository;
}

export type BreakAwayResult = { ok: true; houseId: string } | { ok: false; reason: string };

export const BREAKAWAY_REASONS = {
  notPossible: 'Ves se odtrhnout nemůže.',
} as const;

/**
 * Hlava rodu `attackerHouseId` napadla vojvodu vsi `villageId` svého rodu. Založí nový NPC rod
 * s vojvodou vsi, ves přejde pod jeho správu `breakaway`, povýšení vesničané žijící ve vsi přejdou
 * k němu (Martin 6. 12. 2026: „se svou vsí a svými vazaly“ – návrh Clauda: vazalství hlavy rodu
 * s jinými hráči zůstanou hlavě rodu). Válku začíná volající (`startWarByAttack` nového rodu
 * s rodem útočníka). Idempotentní: ves, která už má správu `breakaway` tohoto rodu, se znovu
 * neodtrhne, vrátí se její rod. Ves se správou jiného druhu (správce hráč, povýšený šlechtic),
 * spící ves nebo ves bez vojvody se neodtrhne.
 */
export async function breakAway(
  deps: BreakAwayDeps,
  input: { attackerHouseId: string; villageId: string; now: Date; today: number },
): Promise<BreakAwayResult> {
  const fail = { ok: false, reason: BREAKAWAY_REASONS.notPossible } as const;
  const attacker = await deps.houses.byId(input.attackerHouseId);
  const village = await deps.villages.find(input.villageId);
  if (!attacker || attacker.endedAt !== null || !village) return fail;
  const lord = currentLord(village.state);
  if (!lord || isVillageExtinct(village.state) || isVillageAbandoned(village.state)) return fail;

  let houseId: string;
  const existing = await deps.stewardships.of(village.id);
  if (existing) {
    if (existing.kind !== 'breakaway' || existing.holderHouseId !== attacker.id) return fail;
    houseId = existing.stewardHouseId;
  } else {
    const npc = await deps.houses.create({ playerId: null, kind: 'npc', createdAt: input.now });
    await deps.houses.setLord(npc.id, { villageId: village.id, personId: lord.id });
    const started = await deps.stewardships.start({
      villageId: village.id,
      stewardHouseId: npc.id,
      holderHouseId: attacker.id,
      kind: 'breakaway',
      vassalageId: null,
      since: input.now,
    });
    if (!started) {
      // souběh: ves mezitím dostala správu – nový rod je zbytečný
      await deps.houses.end(npc.id, input.now, input.today);
      return fail;
    }
    houseId = npc.id;
  }
  await markNobles(deps, village.id, houseId);
  await moveVassals(deps, attacker.id, houseId, village.id);

  const npc = await deps.houses.byId(houseId);
  if (!npc) return fail;
  const name = await houseName(deps, npc);
  await chronicleHouses(deps, [attacker, npc], `breakaway:${village.id}`, {
    day: input.today,
    kind: 'breakaway',
    name,
  });
  if (attacker.playerId !== null) {
    await deps.notices.post({
      playerId: attacker.playerId,
      kind: 'breakaway',
      payload: { name, villageId: village.id, houseId },
      gameDay: input.today,
      ref: `breakaway:${village.id}`,
    });
  }
  return { ok: true, houseId };
}

/** Kolikrát se zkusí zápis do vsi, kterou mezitím posunul worker. */
const SAVE_ATTEMPTS = 5;

/**
 * Do stavu vsi se zapíše `nobles` jako u povýšeného vesničana a vojvoda s muži rodu vsi a jejich
 * rodinami dostanou `noble` nového rodu (`markBreakawayNobles`): senior rodu ani dosazení vojvody
 * ves nepočítá, rod nevymře, dokud v ní žije jeho muž, pozve huť a křtí se podle NPC rodu. Zápis je
 * idempotentní; kdyby selhal, zopakuje ho další doručení téhož útoku.
 */
async function markNobles(deps: BreakAwayDeps, villageId: string, houseId: string): Promise<void> {
  for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt++) {
    const current = await deps.villages.find(villageId);
    const next = current ? markBreakawayNobles(current.state, houseId) : null;
    if (!current || !next) return;
    if (await saveVillage(deps.villages, current, next)) return;
  }
}

/**
 * Povýšení vesničané (NPC rody s vazalstvím `ennoble` k hlavě rodu), jejichž hlava žije v odtržené
 * vsi, přejdou k novému rodu. Opakované volání nic nemění (vazalství už má nového pána).
 */
async function moveVassals(
  deps: BreakAwayDeps,
  attackerId: string,
  newHouseId: string,
  villageId: string,
): Promise<void> {
  for (const edge of await deps.vassalages.activeOf(attackerId)) {
    if (edge.lordHouseId !== attackerId || edge.origin !== 'ennoble') continue;
    const vassal = await deps.houses.byId(edge.vassalHouseId);
    if (vassal?.kind !== 'npc' || vassal.lord?.villageId !== villageId) continue;
    await deps.vassalages.reassignLord(edge.id, newHouseId);
  }
}
