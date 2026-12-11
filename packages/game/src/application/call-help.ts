import { summonFrom, summonsBody, type SummonResult, type SummonsDeps } from './summons';

// Napadený zvenku pošle posly vazalům (plán 2026-12-11-peace-pledge – Úloha 3; groups.md –
// Rozhodnutí 18 a Doplnění při Úloze B13, bod 5–6): hra za napadený rod (hráč může být právě pryč)
// svolá jeho vazaly do napadené vsi – domluvený počet mužů a dny služby jako při svolání pánem
// (návrh Clauda, Martin 11. 12. 2026 – otázka 4), posli jdou z napadené vsi (`summonFrom` nese
// zprávu `sendMessenger`). NPC vazal přijde vždy (`stepSummons` → `answerNpcSummons`), hráč dostane
// dialog Svolání; vazal vazalů dostane svolání od pána, který ho drží. Neplnění se nezapisuje.

/**
 * Napadený rod `defenderId` svolá vazaly do vsi `villageId` ve válce `warId`. Jednou za válku
 * a vazalství (opakované doručení po pádu workeru ani další útok téže války svolání nezdvojí).
 * Dialogy NPC vazalů drží hráč napadeného rodu; má-li pán (NPC) jen hráče-vazaly, první z nich.
 * Bez vazalů, bez války nebo bez živého rodu nic.
 */
export async function callVassals(
  deps: SummonsDeps,
  input: { defenderId: string; villageId: string; warId: string; today: number },
): Promise<SummonResult | null> {
  const defender = await deps.houses.byId(input.defenderId);
  if (!defender || defender.endedAt !== null) return null;
  const war = (await deps.wars.activeOf(defender.id)).find((w) => w.id === input.warId);
  if (!war) return null;
  const edges = (await deps.vassalages.activeOf(defender.id)).filter(
    (v) => v.lordHouseId === defender.id,
  );
  const fresh: string[] = [];
  let holder = defender.playerId;
  for (const v of edges) {
    const done = (await deps.dialogs.listFor(v.id, 'summons')).some(
      (d) => summonsBody(d).warId === input.warId && summonsBody(d).lordHouseId === defender.id,
    );
    if (!done) fresh.push(v.id);
    if (holder === null) holder = (await deps.houses.byId(v.vassalHouseId))?.playerId ?? null;
  }
  if (fresh.length === 0 || holder === null) return null;
  return summonFrom(deps, {
    lord: defender,
    holderPlayerId: holder,
    warId: input.warId,
    war: { warHouses: [...war.houses], forDialog: null },
    targetVillageId: input.villageId,
    fromVillageId: input.villageId,
    vassalageIds: fresh,
    today: input.today,
  });
}
