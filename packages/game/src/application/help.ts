import { dateOfDayIndex, dayIndexOf } from '../domain/calendar';
import type { PersonRef } from '../domain/village';
import type { Dialog } from './dialogs';
import { holdsVillages } from './houses';
import { houseName } from './negotiation-chronicle';
import { playerDays } from './player-time';
import {
  carry,
  classifyMen,
  dispatchSummons,
  npcLeadPlayer,
  npcMen,
  refsByVillage,
  seatOf,
  summonsBody,
  SUMMONS_REASONS,
  type AnswerSummonsResult,
  type SummonsArrivalDeps,
  type SummonsBody,
  type SummonsDeps,
} from './summons';
import { eachIsolated, Failures } from './world-task-failures';

// Napadený zvenku pošle posly i pánovi (plán 2026-12-11-peace-pledge – Úloha 4; groups.md – bod 18
// „NPC přijde vždy, hráč rozhodne sám“ a Doplnění při Úloze B13, bod 7): hra za napadený rod (hráč
// může být právě pryč) pošle pánovi, jemuž napadený slouží, žádost o pomoc – zprávu nese posel B15
// (`carry`, mail `help`). Pán hráč dostane po doručení dialog `help` (pošlu muže / nepošlu), NPC pán
// pošle všechny, kdo můžou, hned po doručení (`stepHelp`). Hráč, který nepošle, nic neporušil
// (vassalage.md – Pomoc a ochrana jsou na žádost) – neplnění se nezapisuje. Muži jdou jako hosté do
// napadené vsi na dny služby (`sendMen` jako při odpovědi na Svolání), pán je neřídí.

/**
 * Tělo dialogu `help` má tvar `SummonsBody`, aby odpověď šla stejnou cestou jako Svolání
 * (`dispatchSummons`): `lordHouseId` je **žadatel** (napadený rod, komu muži jdou), `vassalHouseId`
 * **ten, kdo pomáhá** (pán), `vassalageId` dohoda žadatel – pán, `targetVillageId` napadená ves,
 * `max` – pán rozhoduje sám, kolik pošle (`men` 0), `days` dny služby.
 */
export type HelpBody = SummonsBody;

export const HELP_REASONS = {
  nobody: 'Nemáš koho poslat.',
  notFound: 'Taková žádost není.',
} as const;

const helpBody = (d: Pick<Dialog, 'body'>): HelpBody => summonsBody(d);

const fail = (reason: string): { ok: false; reason: string } => ({ ok: false, reason });

/**
 * Dny služby poslaných mužů (návrh Clauda): dny domluvené v dohodě, jinak zbytek herního roku –
 * žádné nové číslo pravidla.
 */
function helpDays(terms: { service?: { days: number } }, today: number): number {
  const agreed = terms.service?.days;
  if (agreed !== undefined && agreed > 0) return agreed;
  const year = dateOfDayIndex(today).year;
  return Math.max(1, dayIndexOf({ year: year + 1, month: 1, day: 1 }) - today);
}

/**
 * Napadený rod `defenderId` ve vsi `villageId` ve válce `warId` pošle posla pánovi (každému pánovi
 * z živých dohod, jeden stupeň). Jednou za válku a pána (opakované doručení po pádu workeru ani
 * další útok téže války žádost nezdvojí). Bez pána, bez války, bez vsi pána nebo bez posla (ve vsi
 * není koho poslat) nic. Vrací otevřené nebo nesené dialogy.
 */
export async function askLordForHelp(
  deps: SummonsDeps,
  input: { defenderId: string; villageId: string; warId: string; today: number },
): Promise<Dialog[]> {
  const defender = await deps.houses.byId(input.defenderId);
  if (!defender || defender.endedAt !== null) return [];
  const war = (await deps.wars.activeOf(defender.id)).find((w) => w.id === input.warId);
  if (!war) return [];
  const opened: Dialog[] = [];
  const year = dateOfDayIndex(input.today).year;
  for (const edge of await deps.vassalages.activeOf(defender.id)) {
    if (edge.vassalHouseId !== defender.id) continue;
    const lord = await deps.houses.byId(edge.lordHouseId);
    if (!lord || lord.endedAt !== null) continue;
    // dialog drží pán hráč i rod pod NPC (NPC účet); dialog povýšeného vesničana (nikdo ho
    // neuvidí) drží napadený hráč
    const holder = holdsVillages(lord) ? lord.playerId : defender.playerId;
    if (holder === null) continue;
    const key = `help:${war.id}:${lord.id}`;
    if ((await deps.dialogs.listFor(edge.id, 'help')).some((d) => d.key === key)) continue;
    const seat = await seatOf(deps, lord);
    if (!seat) continue;
    const route = await carry(deps, {
      mail: 'help',
      key,
      vassalageId: edge.id,
      fromVillageId: input.villageId,
      toVillageId: seat,
      today: input.today,
    });
    if (route.kind === 'nobody') continue;
    const body: HelpBody = {
      warId: war.id,
      warHouses: [...war.houses] as [string, string],
      vassalageId: edge.id,
      lordHouseId: defender.id,
      vassalHouseId: lord.id,
      targetVillageId: input.villageId,
      men: 0,
      max: true,
      days: helpDays(edge.terms, input.today),
      openedDay: input.today,
      ...(route.kind === 'now' ? {} : { fromVillageId: input.villageId }),
      ...(route.kind === 'days' ? { arrivesDay: route.arrivesDay } : {}),
    };
    const dialog = await deps.dialogs.openOnce(key, {
      playerId: holder,
      kind: 'help',
      refId: edge.id,
      year,
      body: { ...body },
      ...(route.kind === 'now' ? {} : { status: 'carried' as const }),
    });
    if (!dialog) continue;
    opened.push(dialog);
    if (route.kind === 'now') await announceHelp(deps, dialog, input.today);
  }
  return opened;
}

/** Pán hráč se dozví, kdo prosí o pomoc (NPC pán nic – odpoví `stepHelp`). Opakování nic nezdvojí. */
async function announceHelp(
  deps: Pick<SummonsDeps, 'houses' | 'villages' | 'notices'>,
  dialog: Dialog,
  day: number,
): Promise<void> {
  const body = helpBody(dialog);
  const lord = await deps.houses.byId(body.vassalHouseId);
  if (!lord?.playerId) return;
  const defender = await deps.houses.byId(body.lordHouseId);
  const target = await deps.villages.find(body.targetVillageId);
  // útočník = druhý rod války (bod 10 Rozhodnutí plánu: „Ctibor prosí o pomoc proti Bořivojovi“)
  const attackerId = body.warHouses.find((id) => id !== body.lordHouseId);
  const attacker = attackerId ? await deps.houses.byId(attackerId) : null;
  await deps.notices.post({
    playerId: lord.playerId,
    kind: 'help-asked',
    payload: {
      dialogId: dialog.id,
      name: defender ? await houseName(deps, defender) : '',
      targetName: target?.name ?? '',
      ...(attacker
        ? { attackerName: await houseName(deps, attacker), attackerHouseId: attacker.id }
        : {}),
    },
    gameDay: day,
    ref: `help-asked:${dialog.id}`,
  });
}

/**
 * Posel se žádostí `key` dohody `vassalageId` došel v den `day` (krok výpravy – událost `help`):
 * žádost se pánovi otevře a pán hráč dostane upozornění. Skončila-li mezitím válka nebo dohoda,
 * žádost se jen zavře. `caught` – posla chytili: žádost nedorazí a napadený dostane
 * `messenger-caught`. Opakované doručení nic nezdvojí (podmíněné `reveal` a `lapse`).
 */
export async function helpArrived(
  deps: SummonsArrivalDeps,
  input: { vassalageId: string; key: string; day: number; caught?: boolean },
): Promise<void> {
  const dialog = (await deps.dialogs.listFor(input.vassalageId, 'help')).find(
    (d) => d.key === input.key,
  );
  if (dialog?.status !== 'carried') return;
  const body = helpBody(dialog);
  if (input.caught) {
    if (!(await deps.dialogs.lapse(dialog.id))) return;
    const defender = await deps.houses.byId(body.lordHouseId);
    if (!defender?.playerId) return;
    const from = body.fromVillageId ? await deps.villages.find(body.fromVillageId) : null;
    await deps.notices.post({
      playerId: defender.playerId,
      kind: 'messenger-caught',
      payload: { villageId: body.fromVillageId ?? '', name: from?.name ?? '', dialogId: dialog.id },
      gameDay: input.day,
      ref: `help-caught:${dialog.id}`,
    });
    return;
  }
  const war = await deps.wars.activeBetween(body.warHouses[0], body.warHouses[1]);
  const v = await deps.vassalages.byId(body.vassalageId);
  if (war?.id !== body.warId || !v || v.endedAt !== null) {
    await deps.dialogs.lapse(dialog.id);
    return;
  }
  if (!(await deps.dialogs.reveal(dialog.id, { openedDay: input.day }))) return;
  await announceHelp(deps, dialog, input.day);
}

/**
 * Posel se žádostí nevyšel – výprava skončila dřív (`strandedIntents`): žádost donese pošta v den
 * `arrivesDay` (`stepHelp`). Žádost, která už má den pošty nebo došla, se nezmění.
 */
export async function helpByPost(
  deps: Pick<SummonsDeps, 'dialogs'>,
  input: { vassalageId: string; key: string; arrivesDay: number },
): Promise<void> {
  const dialog = (await deps.dialogs.listFor(input.vassalageId, 'help')).find(
    (d) => d.key === input.key,
  );
  if (dialog?.status !== 'carried' || helpBody(dialog).arrivesDay !== undefined) return;
  await deps.dialogs.patchCarried(dialog.id, { arrivesDay: input.arrivesDay });
}

type Found = { ok: true; dialog: Dialog; body: HelpBody } | { ok: false; reason: string };

/** Otevřená žádost patřící hráči, válka běží, dohoda platí. */
async function openHelp(deps: SummonsDeps, dialogId: string, playerId: string): Promise<Found> {
  const dialog = await deps.dialogs.byId(dialogId);
  if (!dialog || dialog.kind !== 'help' || dialog.playerId !== playerId) {
    return fail(HELP_REASONS.notFound);
  }
  if (dialog.status !== 'open') return fail(SUMMONS_REASONS.answered);
  const body = helpBody(dialog);
  const war = await deps.wars.activeBetween(body.warHouses[0], body.warHouses[1]);
  if (war?.id !== body.warId) return fail(SUMMONS_REASONS.warOver);
  const v = await deps.vassalages.byId(body.vassalageId);
  if (!v || v.endedAt !== null) return fail(SUMMONS_REASONS.ended);
  return { ok: true, dialog, body };
}

/**
 * Pán hráč pošle muže `men` (z kterékoli své vsi, jen schopné služby – jako při odpovědi na
 * Svolání) do napadené vsi na dny služby. Napadený dostane „Ctibor poslal 3 muže.“
 * (`summons-sent`). Nemá-li koho poslat (`men` prázdné), `Nemáš koho poslat.`.
 */
export async function answerHelp(
  deps: SummonsDeps,
  input: { playerId: string; dialogId: string; men: readonly PersonRef[]; today: number },
): Promise<AnswerSummonsResult> {
  const found = await openHelp(deps, input.dialogId, input.playerId);
  if (!found.ok) return found;
  const { dialog, body } = found;
  const lord = await deps.houses.activeOf(input.playerId);
  if (!lord || lord.id !== body.vassalHouseId) return fail(HELP_REASONS.notFound);
  if (input.men.length === 0) return fail(HELP_REASONS.nobody);
  const checked = await classifyMen(deps, input);
  if (!checked.ok) return fail(checked.reason);
  return dispatchSummons(
    deps,
    {
      dialog,
      body,
      vassal: lord,
      byVillage: checked.byVillage,
      escort: checked.escort,
      message: '',
    },
    input.today,
  );
}

/** Pán hráč muže neposílá – nic se nezapisuje a nikdo nic neporušil (groups.md – bod 29). */
export async function declineHelp(
  deps: SummonsDeps,
  input: { playerId: string; dialogId: string },
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const found = await openHelp(deps, input.dialogId, input.playerId);
  if (!found.ok) return found;
  if (!(await deps.dialogs.answer(found.dialog.id, 'open', { sent: 0 }))) {
    return fail(SUMMONS_REASONS.answered);
  }
  return { ok: true };
}

/**
 * NPC pán žádost splní bez dialogu (groups.md – bod 18: „NPC přijde vždy“): všichni muži rodu
 * schopní služby ze vsí, které spravuje, vede je NPC velitel (`npcMen`, jako `answerNpcSummons`).
 * Volá úloha světa `stepHelp`; opakování nic nezdvojí.
 */
export async function answerNpcHelp(
  deps: SummonsDeps,
  input: { dialogId: string; today: number },
): Promise<AnswerSummonsResult> {
  const dialog = await deps.dialogs.byId(input.dialogId);
  if (!dialog || dialog.kind !== 'help') return fail(HELP_REASONS.notFound);
  if (dialog.status !== 'open') return fail(SUMMONS_REASONS.answered);
  const body = helpBody(dialog);
  const npc = await deps.houses.byId(body.vassalHouseId);
  if (!npc || npc.kind !== 'npc' || npc.endedAt !== null) return fail(HELP_REASONS.notFound);
  const war = await deps.wars.activeBetween(body.warHouses[0], body.warHouses[1]);
  if (war?.id !== body.warId) return fail(SUMMONS_REASONS.warOver);
  const v = await deps.vassalages.byId(body.vassalageId);
  if (!v || v.endedAt !== null) return fail(SUMMONS_REASONS.ended);
  const { men, escort } = await npcMen(deps, npc, body, input.today);
  const byVillage = refsByVillage([...men, ...escort]);
  const lead = men[0]
    ? {
        playerId: await npcLeadPlayer(deps, body, dialog),
        npcLead: men[0],
        home: body.targetVillageId,
      }
    : undefined;
  return dispatchSummons(
    deps,
    { dialog, body, vassal: npc, byVillage, escort, message: '', lead },
    input.today,
  );
}

/**
 * Úloha světa: žádost, kterou nesl posel po dnech cesty (`arrivesDay`), dorazí v ten den (ve dni
 * hráče, který dialog drží); otevřené žádosti NPC pánů splní `answerNpcHelp`. Opakování nic
 * nezdvojí.
 */
export async function stepHelp(deps: SummonsDeps, input: { today: number }): Promise<void> {
  const dayOf = playerDays(deps, input.today);
  // nesené a otevřené žádosti jsou různé řádky – chyba jedné skupiny druhou nezastaví
  const failures = new Failures();
  await failures.run(() =>
    eachIsolated(deps.dialogs.carriedOfKind('help'), async (dialog) => {
      const body = helpBody(dialog);
      if (body.arrivesDay === undefined || (await dayOf(dialog.playerId)) < body.arrivesDay) return;
      await helpArrived(deps, {
        vassalageId: body.vassalageId,
        key: dialog.key,
        day: body.arrivesDay,
      });
    }),
  );
  await failures.run(() =>
    eachIsolated(deps.dialogs.openOfKind('help'), async (dialog) => {
      const lord = await deps.houses.byId(helpBody(dialog).vassalHouseId);
      if (lord?.kind !== 'npc') return;
      const today = await dayOf(dialog.playerId);
      const result = await answerNpcHelp(deps, { dialogId: dialog.id, today });
      // dohoda nebo rod NPC skončily – žádost zmizí; konec války ji zavře `lapseHelps`
      if (!result.ok && result.reason !== SUMMONS_REASONS.warOver) {
        await deps.dialogs.lapse(dialog.id);
      }
    }),
  );
  failures.throwIfAny();
}

/** Úloha světa: žádost bez odpovědi (otevřená i nesená) s koncem války propadne. Vrací počet. */
export async function lapseHelps(deps: Pick<SummonsDeps, 'dialogs' | 'wars'>): Promise<number> {
  let lapsed = 0;
  const waiting = [
    ...(await deps.dialogs.openOfKind('help')),
    ...(await deps.dialogs.carriedOfKind('help')),
  ];
  await eachIsolated(waiting, async (dialog) => {
    const body = helpBody(dialog);
    const war = await deps.wars.activeBetween(body.warHouses[0], body.warHouses[1]);
    if (war?.id === body.warId) return;
    if (await deps.dialogs.lapse(dialog.id)) lapsed++;
  });
  return lapsed;
}
