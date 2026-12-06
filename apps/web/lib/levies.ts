import {
  answerLevy,
  levyDialogs,
  loadVillage,
  type LevyAnswerLine,
  type LevyDialogView,
  type MacroBundle,
} from '@bohemia/game';
import { gameDeps, landscapeOfSettlement, playerToday } from './game';

// Composition root dialogů Odvody (úloha 4.4): use-casy `levyDialogs` a `answerLevy` nad
// skutečnými repozitáři. Herní logika je v `packages/game/src/application/annual-levies.ts`.

type LevyDeps = Parameters<typeof levyDialogs>[0];

/** Zásilky mezi vsemi (Odvody, výkupné) – repozitáře a zámky, čas ze světa. */
export function shipmentDeps(): LevyDeps['shipments'] {
  const deps = gameDeps();
  return {
    shipments: deps.shipments,
    worldSeed: deps.worldSeed,
    // fakta map cesty – dny zásilek a lidí tempem výprav (travel.md – Pravidla 1)
    caravans: deps.caravans,
    villages: deps.villages,
    settlements: deps.settlements,
    houses: deps.houses,
    worldReports: deps.worldReports,
    worldDirectory: deps.worldDirectory,
    // hlídky na cestě zásilky (patrols.md – Rozhodnutí plánu 7)
    patrols: deps.patrols,
    landscapes: deps.landscapes,
    // nohy zásilek a lidí do registru cest (docs/code/world.md – Registr cest)
    travel: deps.travel,
    locks: deps.locks,
    now: deps.now,
  };
}

/** Dopočet odesílající vsi do dneška (zásilky, výkupné); `null`, když ves nebo sídlo chybí. */
export const prepareVillage: LevyDeps['prepareVillage'] = async (villageId, today) => {
  const deps = gameDeps();
  const village = await deps.villages.find(villageId);
  const settlement = village ? await deps.settlements.find(village.settlementId) : null;
  if (!village || !settlement) return null;
  return loadVillage(
    { villages: deps.villages, pause: deps.pause },
    { villageId, today, landscape: landscapeOfSettlement(settlement) },
  );
};

/** Závislosti Odvodů: zásilky a dopočet odesílající vsi do dneška. */
export function levyDeps(): LevyDeps {
  const deps = gameDeps();
  return {
    dialogs: deps.dialogs,
    vassalages: deps.vassalages,
    houses: deps.houses,
    notices: deps.notices,
    loans: deps.loans,
    villages: deps.villages,
    shipments: shipmentDeps(),
    prepareVillage,
  };
}

/**
 * Otevřené dialogy Odvody hráče s předvyplněným rozdělením po vsích. Počítá se jen na vyžádání
 * (dopočítá a načte vsi rodu do dneška – přebytek a ceny trhu pro napřed mince), proto není
 * součástí dotazu na ves.
 */
export async function levyDialogsForPlayer(
  playerId: string,
): Promise<{ dialogs: LevyDialogView[] } | { error: string }> {
  // svět ještě neběží – dialogy bez dopočtu (jako dřív)
  const today = await playerToday(playerId);
  const input = today.ok ? { playerId, today: today.day } : { playerId };
  return { dialogs: await levyDialogs(levyDeps(), input) };
}

/** Hráč odpoví na dialog Odvody (pošle zásilky z vsí rodu). */
export async function answerLevyForPlayer(
  playerId: string,
  input: {
    dialogId: string;
    lines: LevyAnswerLine[];
    split: Record<string, MacroBundle>;
    message: string | null;
  },
): Promise<{ ok: true; arrivesDay: number | null; boats?: number } | { error: string }> {
  const today = await playerToday(playerId);
  if (!today.ok) return { error: today.error };
  const result = await answerLevy(levyDeps(), { playerId, ...input, today: today.day });
  return result.ok
    ? {
        ok: true,
        arrivesDay: result.arrivesDay,
        ...(result.boats ? { boats: result.boats } : {}),
      }
    : { error: result.reason };
}
