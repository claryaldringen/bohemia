import { dateOfDayIndex } from '../domain/calendar';
import type { DialogRepository } from './dialogs';
import { protectionReason } from './declare-war';
import type { HouseRepository, House } from './houses';
import { chronicleHouses, houseName } from './negotiation-chronicle';
import { endAgreement, type RenounceDeps } from './renounce';
import type { PassageRepository } from './passages';
import type { VassalageRepository, Vassalage } from './vassalages';
import { chronicleWar } from './war-chronicle';
import type { WarRepository } from './wars';
import { eachIsolated } from './world-task-failures';

// Slib míru mezi vazaly téhož pána (vassalage.md – Slib míru mezi vazaly téhož pána; groups.md –
// Doplnění při Úloze B13, body 3 a 4; plán 2026-12-11-peace-pledge – Úloha 2). Vazal, který napadne
// jiného vazala téhož pána, slib poruší. Pán hráč dostane dialog `pledge` (vypovědět útočníkovi /
// napadenému / nic) a **váhá bez lhůty** – hra za něj nikomu nevypoví (Martin 11. 12. 2026: „bude
// se to brát jako hráčovo váhání“). NPC pán vypoví útočníkovi hned. **NPC vazalové téhož pána**
// (kromě útočníka a napadeného) útočníkovi hned opovědí válku a stojí při napadeném (Martin
// 11. 12. 2026: „NPC se vždycky budou snažit dodržovat společenskou smlouvu feudálního řádu“) – u
// pána hráče i u NPC pána. Válka mezi útočníkem a napadeným běží dál; po výpovědi ji pán smí
// skončit podrobením (válečná výzva). Žádný další trest útočníkovi.

export interface PledgeDeps extends Omit<RenounceDeps, 'houses' | 'vassalages' | 'dialogs'> {
  houses: Pick<HouseRepository, 'activeOf' | 'byId'>;
  vassalages: Pick<VassalageRepository, 'activeOf' | 'byId' | 'end' | 'edgesNear'>;
  dialogs: Pick<DialogRepository, 'openOnce' | 'answer' | 'byId' | 'dropFor'>;
  wars: Pick<WarRepository, 'activeBetween' | 'start' | 'ownAttackAt'>;
  passages?: Pick<PassageRepository, 'voidBetween'>;
}

export type PledgeVerdict = 'attacker' | 'defender' | 'none';
export type PledgeResult = { ok: true } | { ok: false; reason: string };

export const PLEDGE_REASONS = {
  notYours: 'Tuhle otázku nemáš.',
  noLive: 'Dohoda už neplatí.',
  answered: 'Už jsi rozhodl.',
  noHouse: 'Nemáš živý rod.',
} as const;

const isAlive = (house: House | null): house is House => house !== null && house.endedAt === null;

/** Tělo dialogu `pledge`. */
export interface PledgeBody {
  attackerId: string;
  defenderId: string;
  lordId: string;
  warId: string;
  attackerVassalageId: string;
  defenderVassalageId: string;
  attackerName: string;
  defenderName: string;
}

function liveVassalage(
  all: readonly Vassalage[],
  lordId: string,
  vassalId: string,
): Vassalage | null {
  return all.find((v) => v.lordHouseId === lordId && v.vassalHouseId === vassalId) ?? null;
}

/**
 * Vazal `attackerId` napadl vazala `defenderId` pána `lordId` (válka `warId` už běží). Volá se při
 * doručení boje, opakované doručení nic nezdvojí (dialog, upozornění i kronika mají jedinečný klíč,
 * válka NPC vazala běžící válku nezakládá, výpověď NPC pána už neběží).
 */
export async function pledgeBroken(
  deps: PledgeDeps,
  input: {
    attackerId: string;
    defenderId: string;
    lordId: string;
    warId: string;
    now: Date;
    today: number;
  },
): Promise<void> {
  const lord = await deps.houses.byId(input.lordId);
  const attacker = await deps.houses.byId(input.attackerId);
  const defender = await deps.houses.byId(input.defenderId);
  if (!isAlive(lord) || !isAlive(attacker) || !isAlive(defender)) return;
  const lordEdges = await deps.vassalages.activeOf(lord.id);
  const attackerVassalage = liveVassalage(lordEdges, lord.id, attacker.id);
  const defenderVassalage = liveVassalage(lordEdges, lord.id, defender.id);
  if (!attackerVassalage || !defenderVassalage) return;

  const attackerName = await houseName(deps, attacker);
  const defenderName = await houseName(deps, defender);

  // NPC vazalové téhož pána stojí při napadeném – dřív než výpověď, aby pád mezi kroky nic neztratil
  await npcVassalsDefy(deps, {
    lord,
    lordEdges,
    attacker,
    defender,
    attackerName,
    defenderName,
    warId: input.warId,
    now: input.now,
    today: input.today,
  });

  await chronicleHouses(deps, [lord, attacker, defender], `pledge:${input.warId}`, {
    day: input.today,
    kind: 'pledge-broken',
    attacker: attackerName,
    defender: defenderName,
  });

  if (lord.kind === 'npc') {
    const ended = await endAgreement(deps, {
      agreement: attackerVassalage,
      reason: 'pledge-broken',
      byHouseId: lord.id,
      message: null,
      now: input.now,
      today: input.today,
    });
    if (ended) {
      await postDecided(deps, {
        verdict: 'attacker',
        lord,
        attacker,
        defender,
        attackerName,
        defenderName,
        ref: `pledge-decided:${input.warId}`,
        today: input.today,
      });
    }
    return;
  }
  // pán hráč: otázka čeká, dokud neodpoví (váhání – bez lhůty a bez rozhodnutí správcem)
  if (lord.playerId === null) return;
  const body: PledgeBody = {
    attackerId: attacker.id,
    defenderId: defender.id,
    lordId: lord.id,
    warId: input.warId,
    attackerVassalageId: attackerVassalage.id,
    defenderVassalageId: defenderVassalage.id,
    attackerName,
    defenderName,
  };
  const opened = await deps.dialogs.openOnce(`pledge:${input.warId}`, {
    playerId: lord.playerId,
    kind: 'pledge',
    // s koncem vazalství útočníka dialog zmizí (`dropFor`)
    refId: attackerVassalage.id,
    year: dateOfDayIndex(input.today).year,
    body: { ...body },
  });
  if (!opened) return;
  await deps.notices.post({
    playerId: lord.playerId,
    kind: 'pledge-broken',
    payload: {
      attackerName,
      defenderName,
      attackerHouseId: attacker.id,
      defenderHouseId: defender.id,
    },
    gameDay: input.today,
    ref: `pledge-broken:${input.warId}`,
  });
}

/**
 * Upozornění `pledge-decided` útočníkovi a napadenému (hráčům) a zápis do jejich kronik (absence.md –
 * Upozornění jen to, na co je potřeba reagovat); `ref` dělá opakování bezpečné.
 */
async function postDecided(
  deps: PledgeDeps,
  input: {
    verdict: PledgeVerdict;
    lord: House;
    attacker: House;
    defender: House;
    attackerName: string;
    defenderName: string;
    ref: string;
    today: number;
  },
): Promise<void> {
  const lordName = await houseName(deps, input.lord);
  for (const house of [input.attacker, input.defender]) {
    if (house.playerId === null) continue;
    await deps.notices.post({
      playerId: house.playerId,
      kind: 'pledge-decided',
      payload: {
        lordName,
        attackerName: input.attackerName,
        defenderName: input.defenderName,
        verdict: input.verdict,
      },
      gameDay: input.today,
      ref: input.ref,
    });
  }
  await chronicleHouses(deps, [input.attacker, input.defender], input.ref, {
    day: input.today,
    kind: 'pledge-decided',
    lord: lordName,
    attacker: input.attackerName,
    defender: input.defenderName,
    verdict: input.verdict,
  });
}

/**
 * NPC vazalové pána (kromě útočníka a napadeného) opovědí útočníkovi válku. Kdo už s útočníkem
 * válčí, nic nového nezakládá; chráněný útočník (ochrana nováčka) opověď nedostane. Válka je
 * stejná jako opověď hráče (`declared`, kronika, zrušení ohlášených průchodů); pán a napadený
 * (hráči) i útočník dostanou upozornění, kdo opověděl.
 */
async function npcVassalsDefy(
  deps: PledgeDeps,
  input: {
    lord: House;
    lordEdges: readonly Vassalage[];
    attacker: House;
    defender: House;
    attackerName: string;
    defenderName: string;
    warId: string;
    now: Date;
    today: number;
  },
): Promise<void> {
  for (const edge of input.lordEdges) {
    if (edge.lordHouseId !== input.lord.id) continue;
    if (edge.vassalHouseId === input.attacker.id || edge.vassalHouseId === input.defender.id) {
      continue;
    }
    const npc = await deps.houses.byId(edge.vassalHouseId);
    if (!isAlive(npc) || npc.kind !== 'npc') continue;
    if (await deps.wars.activeBetween(npc.id, input.attacker.id)) continue;
    if (await protectionReason(deps, input.attacker, input.now)) continue;
    const { war, created } = await deps.wars.start({
      houses: [npc.id, input.attacker.id],
      startedAt: input.now,
      startedDay: input.today,
      how: 'declared',
    });
    if (!created) continue;
    await chronicleWar(
      deps,
      npc,
      input.attacker,
      'declared',
      `war-declared:${war.id}`,
      input.today,
    );
    await deps.passages?.voidBetween(npc.id, input.attacker.id, input.now);
    const name = await houseName(deps, npc);
    if (input.attacker.playerId !== null) {
      await deps.notices.post({
        playerId: input.attacker.playerId,
        kind: 'war-declared',
        payload: { houseId: npc.id, name },
        gameDay: input.today,
        ref: `war-declared:${war.id}`,
      });
    }
    for (const side of [input.lord, input.defender]) {
      if (side.playerId === null) continue;
      await deps.notices.post({
        playerId: side.playerId,
        kind: 'pledge-defied',
        payload: { name, attackerName: input.attackerName },
        gameDay: input.today,
        ref: `pledge-defied:${war.id}`,
      });
    }
  }
}

/**
 * Pán hráč odpoví na dialog `pledge`: vypoví útočníkovi (`attacker`), napadenému (`defender`), nebo
 * nic (`none`). Odpoví jen pán dialogu a jednou (podmíněná odpověď `dialogs.answer`); výpověď platí
 * hned jako formální vypovězení (`endAgreement`), ostatní dohody obou stran trvají a válka běží dál.
 * Útočník a napadený dostanou `pledge-decided`.
 */
export async function answerPledge(
  deps: PledgeDeps,
  input: { playerId: string; dialogId: string; verdict: PledgeVerdict; now: Date; today: number },
): Promise<PledgeResult> {
  const lord = await deps.houses.activeOf(input.playerId);
  if (!lord) return { ok: false, reason: PLEDGE_REASONS.noHouse };
  const dialog = await deps.dialogs.byId(input.dialogId);
  if (!dialog || dialog.kind !== 'pledge' || dialog.playerId !== input.playerId) {
    return { ok: false, reason: PLEDGE_REASONS.notYours };
  }
  if (dialog.status === 'answered') return { ok: false, reason: PLEDGE_REASONS.answered };
  if (dialog.status !== 'open') return { ok: false, reason: PLEDGE_REASONS.noLive };
  const body = dialog.body as unknown as PledgeBody;
  const vassalageId =
    input.verdict === 'attacker'
      ? body.attackerVassalageId
      : input.verdict === 'defender'
        ? body.defenderVassalageId
        : null;
  const agreement = vassalageId === null ? null : await deps.vassalages.byId(vassalageId);
  if (vassalageId !== null && (!agreement || agreement.endedAt !== null)) {
    return { ok: false, reason: PLEDGE_REASONS.noLive };
  }
  if (!(await deps.dialogs.answer(dialog.id, 'open', { verdict: input.verdict }))) {
    return { ok: false, reason: PLEDGE_REASONS.answered };
  }
  if (agreement) {
    await endAgreement(deps, {
      agreement,
      reason: 'pledge-broken',
      byHouseId: lord.id,
      message: null,
      now: input.now,
      today: input.today,
    });
  }
  const attacker = await deps.houses.byId(body.attackerId);
  const defender = await deps.houses.byId(body.defenderId);
  if (attacker && defender) {
    await postDecided(deps, {
      verdict: input.verdict,
      lord,
      attacker,
      defender,
      attackerName: body.attackerName,
      defenderName: body.defenderName,
      ref: `pledge-decided:${body.warId}`,
      today: input.today,
    });
  }
  return { ok: true };
}

/** Závislosti úlohy světa `stepPledges`. */
export interface StepPledgesDeps extends PledgeDeps {
  dialogs: PledgeDeps['dialogs'] & Pick<DialogRepository, 'openOfKind' | 'lapse'>;
}

/**
 * Úloha světa: otázku slibu míru, kterou zdědil rod pod NPC (hráč začal znovu – hand-over.ts),
 * rozhodne NPC jako NPC pán – výpovědí útočníkovi (`answerPledge` s verdiktem `attacker` pod NPC
 * účtem, který dialog drží). Podmíněná odpověď nic nezdvojí; dohoda už neplatí → otázka propadne.
 * Vrací počet rozhodnutých.
 */
export async function stepPledges(
  deps: StepPledgesDeps,
  input: { now: Date; today: number },
): Promise<number> {
  let decided = 0;
  await eachIsolated(deps.dialogs.openOfKind('pledge'), async (dialog) => {
    const lord = await deps.houses.byId((dialog.body as unknown as PledgeBody).lordId);
    if (!isAlive(lord) || lord.kind !== 'npc') return;
    const result = await answerPledge(deps, {
      playerId: dialog.playerId,
      dialogId: dialog.id,
      verdict: 'attacker',
      now: input.now,
      today: input.today,
    });
    if (result.ok) decided++;
    else if (result.reason === PLEDGE_REASONS.noLive) await deps.dialogs.lapse(dialog.id);
  });
  return decided;
}

/**
 * Úloha světa: otázka slibu míru s koncem války mezi útočníkem a napadeným propadne (válka už
 * neběží, není o čem rozhodovat). Opakování nic nezdvojí (podmíněné `lapse`). Vrací počet propadlých.
 */
export async function lapsePledges(deps: {
  dialogs: Pick<DialogRepository, 'openOfKind' | 'lapse'>;
  wars: Pick<WarRepository, 'activeBetween'>;
}): Promise<number> {
  let lapsed = 0;
  await eachIsolated(deps.dialogs.openOfKind('pledge'), async (dialog) => {
    const body = dialog.body as unknown as PledgeBody;
    const war = await deps.wars.activeBetween(body.attackerId, body.defenderId);
    if (war?.id === body.warId) return;
    if (await deps.dialogs.lapse(dialog.id)) lapsed++;
  });
  return lapsed;
}
