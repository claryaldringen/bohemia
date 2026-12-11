import {
  ageYears,
  announcePassage,
  answerNpcSummons,
  answerPassage,
  answerSummons,
  houseName,
  passagesToAnswer,
  summonVassals,
  summonsBody,
  summonsOffer,
  summonsStewardDay,
  type PersonRef,
  type SummonsDeps,
  type SummonsMode,
} from '@bohemia/game';
import { levyDeps } from './levies';
import { gameDeps, playerToday } from './game';
import { summonVassalsActionForPlayer } from './village';

// Composition root svolání vazalů a ohlášení průchodu (Úloha 6.13): use-casy `summonVassals`,
// `answerSummons`, `announcePassage` a `answerPassage` nad skutečnými repozitáři. Herní logika je
// v `packages/game/src/application/summons.ts` a `passage.ts`.

/** Muž schopný služby v dialogu Svolání. */
export interface SummonsManView {
  villageId: string;
  personId: number;
  name: string | null;
  age: number;
  strength: number;
  /** Muž rodu se svým jezdeckým koněm – jezdec (groups.md – 12l). */
  rider?: true;
  /** Vesničan – jde jen v doprovodu, do počtu se nepočítá (12g, 12l). */
  escort?: true;
}

/**
 * Otevřený dialog Svolání s muži rodu (jezdci první, pak nejzdatnější) a do roku 1350 i vesničany
 * do doprovodu; předvybraní `picked` (klíče `villageId:personId`).
 */
export interface SummonsDialogView {
  dialogId: string;
  lordName: string;
  targetName: string;
  men: number;
  days: number;
  /** Pán chce všechny muže, kdo můžou (groups.md – 12j); `men` = všichni schopní služby. */
  max?: true;
  /** Žádost o pomoc (dialog `help`): tlačítka Pošlu muže / Nepošlu místo Svolání. */
  help?: true;
  /** Herní den, kdy za hráče pošle domluvené muže správce (absence.md). */
  stewardDay?: number;
  /** Do roku 1350 se počítají jezdci, ostatní jsou doprovod (groups.md – 12l). */
  riders?: true;
  candidates: SummonsManView[];
  picked: string[];
}

/** Ohlášení průchodu, na které hráč může odpovědět. */
export interface PassageView {
  passageId: string;
  name: string;
  etaDay: number;
  message: string;
}

export function summonsDeps(): SummonsDeps {
  const deps = gameDeps();
  const levy = levyDeps();
  return {
    dialogs: deps.dialogs,
    vassalages: deps.vassalages,
    houses: deps.houses,
    wars: deps.wars,
    notices: deps.notices,
    villages: deps.villages,
    settlements: deps.settlements,
    shipments: levy.shipments,
    stewardships: deps.stewardships,
    prepareVillage: levy.prepareVillage,
    // svolání nese posel (docs/code/war.md – Svolání)
    messengers: deps.messengers,
  };
}

/** Otevřené dialogy Svolání hráče (počítá se na vyžádání spolu s Odvody). */
export async function summonsDialogsForPlayer(playerId: string): Promise<SummonsDialogView[]> {
  const today = await playerToday(playerId);
  if (!today.ok) return [];
  const deps = summonsDeps();
  // svolání NPC vazala drží svolávající, než ho NPC splní – hráči se neukazuje
  const own = await deps.houses.activeOf(playerId);
  const open = (await deps.dialogs.listOpen(playerId)).filter(
    (d) => (d.kind === 'summons' || d.kind === 'help') && summonsBody(d).vassalHouseId === own?.id,
  );
  if (open.length === 0) return [];
  const views: SummonsDialogView[] = [];
  for (const dialog of open) {
    const body = summonsBody(dialog);
    const lord = await deps.houses.byId(body.lordHouseId);
    const target = await deps.villages.find(body.targetVillageId);
    // maximum (groups.md – 12j): vazal rozhodne sám – předvybraní jsou všichni, kdo můžou
    const offer = await summonsOffer(deps, {
      playerId,
      today: today.day,
      men: body.max ? 'max' : body.men,
    });
    const candidates = offer.candidates.map((m) => ({
      villageId: m.ref.villageId,
      personId: m.ref.personId,
      name: m.name,
      age: ageYears(m.bornDay, today.day),
      strength: Math.round(m.strength * 10) / 10,
      ...(m.rider ? { rider: true as const } : {}),
      ...(m.escort ? { escort: true as const } : {}),
    }));
    const counted = candidates.filter((m) => (offer.riders ? m.rider : !m.escort)).length;
    views.push({
      dialogId: dialog.id,
      lordName: lord ? await houseName(deps, lord) : '',
      targetName: target?.name ?? '',
      men: body.max ? counted : body.men,
      ...(body.max ? { max: true as const } : {}),
      ...(dialog.kind === 'help' ? { help: true as const } : {}),
      days: body.days,
      // žádost o pomoc nemá odpočet – pán jen váhá
      ...(dialog.kind === 'help' ? {} : { stewardDay: summonsStewardDay(dialog) }),
      ...(offer.riders ? { riders: true as const } : {}),
      candidates,
      picked: offer.picked.map((r) => `${r.villageId}:${r.personId}`),
    });
  }
  return views;
}

/** Pán svolá vazaly do své vsi `targetVillageId` (pod zámkem vsi, právo `war`). */
export async function summonVassalsForPlayer(
  playerId: string,
  input: { warId: string; vassalageIds: string[]; targetVillageId: string },
): Promise<{ ok: true; opened: number; skipped: string[] } | { error: string }> {
  const done = await summonVassalsActionForPlayer(playerId, input.targetVillageId, async (ctx) => ({
    result: await summonVassals(summonsDeps(), { playerId, ...input, today: ctx.day }),
    today: ctx.day,
  }));
  if ('error' in done) return done;
  const { result, today } = done;
  if (!result.ok) return { error: result.reason };
  // NPC vazal plní hned a přesně – mimo zámek vsi (`sendMen` bere zámek držitele sám)
  for (const dialogId of result.npcDialogIds) {
    await answerNpcSummons(summonsDeps(), { dialogId, today });
  }
  return { ok: true, opened: result.opened.length, skipped: result.skipped.map((s) => s.reason) };
}

/** Vazal odpoví na Svolání – pošle vybrané muže rodu, nebo je vede sám (`mode`). */
export async function answerSummonsForPlayer(
  playerId: string,
  input: { dialogId: string; men: PersonRef[]; message: string | null; mode?: SummonsMode },
): Promise<{ ok: true; sent: number; arrivesDay: number | null } | { error: string }> {
  const today = await playerToday(playerId);
  if (!today.ok) return { error: today.error };
  const result = await answerSummons(summonsDeps(), { playerId, ...input, today: today.day });
  return result.ok
    ? { ok: true, sent: result.sent, arrivesDay: result.arrivesDay }
    : { error: result.reason };
}

function passageDeps(): Parameters<typeof announcePassage>[0] {
  const deps = gameDeps();
  return {
    passages: deps.passages,
    houses: deps.houses,
    wars: deps.wars,
    notices: deps.notices,
    villages: deps.villages,
    now: () => new Date(),
  };
}

/** Ohlášení průchodu, na která hráč může odpovědět (panel války). */
export async function passagesForPlayer(playerId: string): Promise<PassageView[]> {
  const deps = passageDeps();
  const views: PassageView[] = [];
  for (const p of await passagesToAnswer(deps, playerId)) {
    const from = await deps.houses.byId(p.fromHouseId);
    views.push({
      passageId: p.id,
      name: from ? await houseName(deps, from) : '',
      etaDay: p.etaDay,
      message: p.message,
    });
  }
  return views;
}

/** Odpověď na ohlášení průchodu (`trust` false = „Nevěřit“). */
export async function answerPassageForPlayer(
  playerId: string,
  input: { passageId: string; trust: boolean; message: string },
): Promise<{ ok: true } | { error: string }> {
  const today = await playerToday(playerId);
  if (!today.ok) return { error: today.error };
  const result = await answerPassage(passageDeps(), { playerId, ...input, today: today.day });
  return result.ok ? { ok: true } : { error: result.reason };
}
