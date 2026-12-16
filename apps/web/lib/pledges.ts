import {
  answerHelp,
  answerPledge,
  declineHelp,
  type PersonRef,
  type PledgeBody,
  type PledgeDeps,
  type PledgeVerdict,
} from '@bohemia/game';
import { gameDeps, playerToday } from './game';
import { summonsDeps } from './summons';

// Composition root slibu míru a žádosti o pomoc (plán 2026-12-11-peace-pledge – Úloha 6): use-casy
// `answerPledge`, `answerHelp` a `declineHelp` nad skutečnými repozitáři. Herní logika je v
// `packages/game/src/application/pledge.ts` a `help.ts`; dialog `help` má tvar Svolání, proto ho
// ukazuje `summonsDialogsForPlayer` (`lib/summons.ts`) s příznakem `help`.

/** Otevřená otázka slibu míru pro pána hráče (tlačítka: vypovědět útočníkovi / napadenému / nic). */
export interface PledgeDialogView {
  dialogId: string;
  attackerName: string;
  defenderName: string;
}

/** Tvar jednoho dialogu pro pohled (jen to, co pohled čte). */
export function pledgeView(dialog: { id: string; body: unknown }): PledgeDialogView {
  const body = dialog.body as PledgeBody;
  return { dialogId: dialog.id, attackerName: body.attackerName, defenderName: body.defenderName };
}

function pledgeDeps(): PledgeDeps {
  const deps = gameDeps();
  return {
    houses: deps.houses,
    vassalages: deps.vassalages,
    notices: deps.notices,
    villages: deps.villages,
    dialogs: deps.dialogs,
    stewardships: deps.stewardships,
    wars: deps.wars,
    passages: deps.passages,
    // muži pána z ochrany se s porušeným slibem (konec dohody) vrátí domů
    guards: deps,
  };
}

/** Otevřené otázky slibu míru hráče (pán váhá bez lhůty – dialog nemá odpočet ani výchozí volbu). */
export async function pledgeDialogsForPlayer(playerId: string): Promise<PledgeDialogView[]> {
  const open = await gameDeps().dialogs.listOpen(playerId);
  return open.filter((d) => d.kind === 'pledge').map(pledgeView);
}

type Outcome = { ok: true } | { error: string };

/** Pán rozhodne slib míru: vypoví útočníkovi, napadenému, nebo nic. */
export async function answerPledgeForPlayer(
  playerId: string,
  input: { dialogId: string; verdict: PledgeVerdict },
): Promise<Outcome> {
  const today = await playerToday(playerId);
  if (!today.ok) return { error: today.error };
  const result = await answerPledge(pledgeDeps(), {
    playerId,
    ...input,
    now: new Date(),
    today: today.day,
  });
  return result.ok ? { ok: true } : { error: result.reason };
}

/** Pán pošle napadenému vazalovi vybrané muže (žádost o pomoc). */
export async function answerHelpForPlayer(
  playerId: string,
  input: { dialogId: string; men: PersonRef[] },
): Promise<{ ok: true; sent: number; arrivesDay: number | null } | { error: string }> {
  const today = await playerToday(playerId);
  if (!today.ok) return { error: today.error };
  const result = await answerHelp(summonsDeps(), { playerId, ...input, today: today.day });
  return result.ok
    ? { ok: true, sent: result.sent, arrivesDay: result.arrivesDay }
    : { error: result.reason };
}

/** Pán muže neposílá („Nepošlu“) – nikdo nic neporušil. */
export async function declineHelpForPlayer(
  playerId: string,
  input: { dialogId: string },
): Promise<Outcome> {
  const result = await declineHelp(summonsDeps(), { playerId, ...input });
  return result.ok ? { ok: true } : { error: result.reason };
}
