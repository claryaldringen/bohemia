import type { CampaignOutbox, FightCommand } from '../domain/war';
import { breakAway, type BreakAwayDeps } from './break-away';
import { attackCaseOf } from './attack-case';
import { startWarByAttack, type WarDeps } from './declare-war';
import { pledgeBroken, type PledgeDeps } from './pledge';
import type { JourneyRepository } from './journeys';
import { callVassals } from './call-help';
import { askLordForHelp } from './help';
import type { SummonsDeps } from './summons';
import { deliverAdoptions, type UnitAdoptionDeps } from './unit-adoption';

// Doručení konce boje ze schránky bodu – společné pro tažení u hlídky (patrols.md – Vojsko proti
// hlídce, body 3 a 4) a boj skupin výprav (groups.md – Rozhodnutí plánu 7, 9 a 11; plán
// 2026-12-06-groups – Úloha A3). Volá se po událostech do vsí, před smazáním schránky; pád mezi
// tím doručí totéž znovu – nic se nezdvojí.

/** Porty doručení (`StepCampaignsDeps.patrolFight`, `StepJourneysDeps.fightDelivery`). */
export interface FightDeliveryDeps {
  journeys: Pick<JourneyRepository, 'checkpoint' | 'intentsAfter' | 'addIntent'>;
  war: WarDeps;
  /** Předání jednotek výpravám jiných hráčů (`deliverAdoptions`); chybí – předání se nedoručí. */
  adoption?: UnitAdoptionDeps;
  /**
   * Slib míru (`pledgeBroken`): útok vazala na vazala téhož pána; chybí – válka vznikne bez
   * dialogu a opovědi NPC vazalů (dnešní chování).
   */
  pledge?: PledgeDeps;
  /**
   * Posli vazalům napadeného (`callVassals`, plán 2026-12-11-peace-pledge – Úloha 3); chybí –
   * vazalé se nesvolají (dnešní chování).
   */
  help?: SummonsDeps;
  /**
   * Odtržení vojvody vsi rodu (`breakAway`, plán 2026-12-11-peace-pledge – Úloha 5); chybí – boj
   * s vojvodou jiné vsi rodu zůstane bez války (dnešní chování).
   */
  breakAway?: BreakAwayDeps;
}

/**
 * - **záměry výpravám** (`journeyCommands` – ztráty hlídky, napadení, ztráty obránců a propuštění)
 *   jako záměr cílové výpravy za jejího hráče, s taktem boje; výprava, která už takt spočetla (bod
 *   je za ním), ho dostane v prvním taktu za bodem. Pořadí pole platí: záměr jedné výpravě nejde
 *   na dřívější takt než předchozí (`engaged` vždy před `released` téhož boje; při shodném taktu
 *   rozhoduje pořadí zápisu). Záměr se stejným tělem od taktu boje už zapsaný (doručení po pádu)
 *   se nezapíše znovu – raněný by dostal rány dvakrát a propuštěná skupina by byla zase v boji.
 *   Skončená výprava nic.
 * - **útok** (`attacks`) – druh útoku (`attackCaseOf`); `startWarByAttack` rodem útočníka
 *   `attackerHouseId` v den boje (`outside`, `fellows`; k tomu napadený pošle posly vazalům –
 *   `callVassals`, pánovi žádost o pomoc – `askLordForHelp`; u `fellows` slib míru – `pledgeBroken`); běží-li válka, jen střet (opakované
 *   doručení tak válku nezdvojí). Boj na vlastní ves (`own` – groups.md, bod 15) válku nezačne;
 *   útok hlavy rodu na vojvodu jiné vsi rodu (`inside`) ves odtrhne (`breakAway`) a válka začne
 *   mezi hlavou rodu a novým rodem (groups.md – Rozhodnutí 19). Chráněný
 *   nebo zaniklý rod – válka nevznikne, boj už proběhl (rozkaz ochranu ověřil).
 * - **předání jednotek** (`adoptions` – plán 2026-12-08-captives-forest-herds, Úloha 2) výpravám
 *   hráčů, kteří lidi dostávají (`deliverAdoptions`), po záměrech z boje.
 */
export async function deliverFightOutbox(
  deps: FightDeliveryDeps,
  outbox: CampaignOutbox,
  attackerHouseId: string | null,
  nowMs: number,
): Promise<void> {
  const after = new Map<string, number>();
  for (const command of outbox.journeyCommands ?? []) {
    const tick = await queueFightCommand(deps.journeys, command, after.get(command.journeyId));
    if (tick !== null) after.set(command.journeyId, tick);
  }
  if (deps.adoption && outbox.adoptions) await deliverAdoptions(deps.adoption, outbox.adoptions);
  if (attackerHouseId === null) return;
  for (const attack of outbox.attacks ?? []) {
    const { kind, commonLordId } = await attackCaseOf(deps.war, attack, attackerHouseId);
    // Na vlastní ves (`own`) bez války (groups.md, bod 15); na vojvodu jiné vsi rodu (`inside`)
    // odtržení a válka s novým rodem. `outside` a `fellows` začnou válku jako dřív, `fellows`
    // k tomu ještě slib míru.
    if (kind === 'own') continue;
    if (kind === 'inside') {
      if (!deps.breakAway || attack.defenderVillageId === undefined) continue;
      const away = await breakAway(deps.breakAway, {
        attackerHouseId,
        villageId: attack.defenderVillageId,
        now: new Date(nowMs),
        today: attack.day,
      });
      if (away.ok) {
        await startWarByAttack(deps.war, {
          attackerId: attackerHouseId,
          defenderId: away.houseId,
          now: new Date(nowMs),
          today: attack.day,
        });
      }
      continue;
    }
    const war = await startWarByAttack(deps.war, {
      attackerId: attackerHouseId,
      defenderId: attack.defenderHouseId,
      now: new Date(nowMs),
      today: attack.day,
    });
    if (kind === 'fellows' && commonLordId !== null && deps.pledge && war.ok) {
      await pledgeBroken(deps.pledge, {
        attackerId: attackerHouseId,
        defenderId: attack.defenderHouseId,
        lordId: commonLordId,
        warId: war.warId,
        now: new Date(nowMs),
        today: attack.day,
      });
    }
    // napadený zvenku (i vazal vazala téhož pána) pošle posly vlastním vazalům do napadené vsi
    // a žádost o pomoc pánovi; u slibu míru má pán napřed dialog `pledge`, pak `help`
    if (war.ok && deps.help && attack.defenderVillageId !== undefined) {
      const call = {
        defenderId: attack.defenderHouseId,
        villageId: attack.defenderVillageId,
        warId: war.warId,
        today: attack.day,
      };
      await callVassals(deps.help, call);
      await askLordForHelp(deps.help, call);
    }
  }
}

/** Kolikrát se zkusí zapsat záměr výpravě, které mezitím posunul bod souběžný worker. */
const TRIES = 3;

/**
 * Záměr z boje cílové výpravě (`deliverFightOutbox`), nejvýš jednou, nejdřív v taktu `notBefore`
 * (předchozí záměr téže výpravě z pole). Vrátí takt zapsaného (nebo už zapsaného) záměru; výprava
 * skončila nebo není – null.
 */
async function queueFightCommand(
  journeys: FightDeliveryDeps['journeys'],
  command: FightCommand,
  notBefore = -Infinity,
): Promise<number | null> {
  const body = JSON.stringify(command.body);
  const earlier = await journeys.intentsAfter(command.journeyId, command.tick - 1);
  const done = earlier.find(
    (i) => i.body.kind === command.body.kind && JSON.stringify(i.body) === body,
  );
  if (done) return done.tick;
  for (let attempt = 0; attempt < TRIES; attempt++) {
    const point = await journeys.checkpoint(command.journeyId);
    if (!point || point.state.phase === 'done') return null;
    const queued = await journeys.addIntent(command.journeyId, {
      tick: Math.max(command.tick, point.state.tick + 1, notBefore),
      byPlayer: point.state.playerId,
      body: command.body,
    });
    if (queued) return queued.tick;
  }
  return null;
}
