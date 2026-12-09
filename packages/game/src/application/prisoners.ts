import type { Prisoner } from '../domain/village';
import { captiveSaleCoins } from '../domain/war/captives';
import type { CaptiveOutWhy } from '../domain/war';
import { travelLegDays } from '../domain/world/travel-tempo';
import {
  carriesPlague,
  plagueCarriedUntil,
  villageHasPlague,
} from '../domain/village/disasters/plague-carriers';
import { queueCaptiveOut, type CaptiveOutDeps } from './captive-out';
import type { RansomHooks } from './negotiate';
import type { HouseRepository } from './houses';
import { runUnderLocks, type PlayerLock } from './locks';
import type { RouteMapDeps } from './nearby';
import type { SettlementRepository } from './settlements';
import {
  placeOf,
  sendShipmentLocked,
  shipmentLockOwner,
  shipmentStages,
  type ShipmentDeps,
  type ShipmentPlace,
} from './shipments';
import type { VillageRecord, VillageRepository } from './villages';

// Zajatci (war.md – Vzdaní, zajetí a výkupné). Zajetí žije ve stavu vsí (`VillageState.prisoners`
// ve vsi věznitele, `Person.away` druhu `captive` ve vsi domova); věznitel o zajatci rozhoduje
// (`decidePrisoner` – držet, popravit, prodat pohana; Propustit zrušil Martin 8. 12. 2026 – groups.md,
// řádek 40), nebo se zajatec vykoupí jednáním (`ransom`) či mírem (`releasePrisoners`).
// Rozhodnutí zapíše řádek `prisoner` (primární klíč = klíč zajetí) – souběžná druhá rozhodnutí
// narazí na existující klíč a neprojdou. Propuštění pošle zajatce domů tempem výprav (travel.md
// – Pravidla 1; Martin 6. 12. 2026: „zajatec ano“), poprava ho zabije (nástupnictví hráče, je-li
// to jeho muž), prodej ho odvede s kupci (groups.md, řádek 41). Zajatec v domě je jednotkou výpravy
// věznitele (`Prisoner.journeyId` – plán 2026-12-08-captives-forest-herds, Úloha 9): každé
// rozhodnutí ho z ní odebere záměrem `captive-out`.

export type PrisonerDecision = 'released' | 'executed' | 'ransomed' | 'sold';

/** Zapsané rozhodnutí o zajatci. */
export interface PrisonerRecord {
  id: string;
  captorVillageId: string;
  homeVillageId: string;
  personId: number;
  decision: PrisonerDecision;
  decidedDay: number;
  decidedAt: Date;
}

/** Port repozitáře rozhodnutí o zajatcích. */
export interface PrisonerRepository {
  /** Zapíše rozhodnutí; true jen při zápisu – klíč zajetí už rozhodnutý → false (souběh). */
  claim(record: PrisonerRecord): Promise<boolean>;
  find(id: string): Promise<PrisonerRecord | null>;
}

const PRISONER_REASONS = {
  notFound: 'Takový zajatec tu není.',
  decided: 'O tomhle zajatci už je rozhodnuto.',
  noHome: 'Domovská ves zajatce zanikla.',
  notPagan: 'Prodat kupcům jde jen pohana.',
} as const;

/** `caravans` – fakta map cesty propuštěného domů (chybí – typické mapy). */
export interface PrisonerDeps extends RouteMapDeps {
  prisoners: PrisonerRepository;
  villages: Pick<VillageRepository, 'find' | 'listBySettlement' | 'inbox'>;
  settlements: Pick<SettlementRepository, 'find' | 'listActive'>;
  locks: PlayerLock;
  now: () => Date;
  /**
   * Výprava věznitele zajatce v domě (`Prisoner.journeyId`): rozhodnutí ho z ní odebere (záměr
   * `captive-out`). Chybí (testy bez výprav) – výprava se to nedozví.
   */
  captiveOut?: CaptiveOutDeps;
}

export type PrisonerResult = { ok: true } | { ok: false; reason: string };

/** Zajatec držený ve vsi s jejím záznamem. */
export interface HeldPrisoner {
  prisoner: Prisoner;
  captor: VillageRecord;
}

/** Zajatci držení ve vsích hráče `playerId` (uložený stav, v pořadí sídel). */
export async function heldPrisoners(
  deps: Pick<PrisonerDeps, 'villages' | 'settlements'>,
  playerId: string,
): Promise<HeldPrisoner[]> {
  const held: HeldPrisoner[] = [];
  for (const settlement of await deps.settlements.listActive(playerId)) {
    for (const captor of await deps.villages.listBySettlement(settlement.id)) {
      for (const prisoner of captor.state.prisoners ?? []) held.push({ prisoner, captor });
    }
  }
  return held;
}

/** Místo sídla, které už neexistuje – počátek místní mřížky, bez dotazu na fakta map. */
const UNKNOWN_PLACE: ShipmentPlace = { cell: { x: 0, y: 0 }, ownerId: '', isolated: true };

/**
 * Dny cesty propuštěného domů tempem výprav (travel.md – Pravidla 1; Martin 6. 12. 2026: „zajatec
 * ano“): úseky map od dvorce věznitele k domovu (`shipmentStages` – fakta map z úložiště karavan,
 * v místní mřížce odříznutého rodu typické mapy), dny `travelLegDays` s odchodem v den propuštění
 * `today` – v zimě sněhem (travel.md – Pravidla 1, sníh).
 */
async function travelDays(
  deps: Pick<PrisonerDeps, 'settlements' | 'caravans'>,
  captor: VillageRecord,
  home: VillageRecord,
  today: number,
): Promise<number> {
  const [from, to] = await Promise.all([placeOf(deps, captor), placeOf(deps, home)]);
  const stages = await shipmentStages(
    deps,
    from ?? UNKNOWN_PLACE,
    to ?? UNKNOWN_PLACE,
    captor.state,
    home.id,
  );
  return travelLegDays({ stages }, today * 1000);
}

/** Proč zajatec z výpravy věznitele zmizí (`captive-out`) po rozhodnutí `decision`. */
const OUT_WHY: Record<PrisonerDecision, CaptiveOutWhy> = {
  executed: 'executed',
  sold: 'sold',
  released: 'released',
  ransomed: 'released',
};

/**
 * Provede rozhodnutí o zajatci `held` (zápis rozhodnutí, události do obou vsí). Propuštění:
 * věznitelova ves ho přestane živit hned, domov ho uvidí za `travelDays`. Poprava: domov ho
 * pohřbí jako padlého muže rodu. Prodej: domov ho ztratí jako prodaného (`captive-reconciled`),
 * věznitel dostane mince za otroka (`captive-sold`). Zajatce v domě odebere i z výpravy věznitele
 * (`captive-out` – před událostí věznitele). Vrací false, když už je o zajatci rozhodnuto. `resume`
 * (schránka jednání po pádu – audit A2): zapsané stejné rozhodnutí neselže, události se dopíšou
 * (jedinečné `ref` – co už je ve schránce vsi, se nezdvojí; záměr výpravě podruhé nic neudělá).
 */
async function conclude(
  deps: PrisonerDeps,
  held: HeldPrisoner,
  decision: PrisonerDecision,
  today: number,
  resume = false,
): Promise<PrisonerResult> {
  const { prisoner, captor } = held;
  const home = await deps.villages.find(prisoner.ref.villageId);
  if (!home) return { ok: false, reason: PRISONER_REASONS.noHome };
  const claimed = await deps.prisoners.claim({
    id: prisoner.id,
    captorVillageId: captor.id,
    homeVillageId: home.id,
    personId: prisoner.ref.personId,
    decision,
    decidedDay: today,
    decidedAt: deps.now(),
  });
  if (!claimed && (!resume || (await deps.prisoners.find(prisoner.id))?.decision !== decision)) {
    return { ok: false, reason: PRISONER_REASONS.decided };
  }
  const personId = prisoner.ref.personId;
  // událost věznitele jde až poslední (audit A2, M1): dokud není zapsaná, zajatec zůstává ve stavu
  // věznitele a opakování ho najde; po jejím použití dopočtem by už událost domova nikdo nedopsal.
  // Před ní zajatec v domě zmizí z výpravy věznitele (`captive-out`)
  const captorEvent = async (): Promise<void> => {
    if (prisoner.journeyId !== undefined && deps.captiveOut) {
      await queueCaptiveOut(deps.captiveOut, prisoner.journeyId, {
        prisonerId: prisoner.id,
        why: OUT_WHY[decision],
        day: today,
      });
    }
    await deps.villages.inbox.post({
      villageId: captor.id,
      day: today,
      ref: `captive:${prisoner.id}:captor`,
      body:
        decision === 'sold'
          ? { kind: 'captive-sold', prisonerId: prisoner.id, coins: captiveSaleCoins(captor.state) }
          : { kind: 'captive-returns', role: 'captor', prisonerId: prisoner.id, personId },
    });
  };
  if (decision === 'executed' || decision === 'sold') {
    await deps.villages.inbox.post(
      decision === 'executed'
        ? {
            villageId: home.id,
            day: today,
            ref: `captive:${prisoner.id}:fell`,
            body: { kind: 'line-man-fell', personId, campaignId: prisoner.id },
          }
        : {
            villageId: home.id,
            day: today,
            ref: `captive:${prisoner.id}:sold`,
            body: { kind: 'captive-reconciled', prisonerId: prisoner.id, personId },
          },
    );
    await captorEvent();
    return { ok: true };
  }
  const homeDay = today + (await travelDays(deps, captor, home, today));
  // z vsi věznitele s morem ho propuštěný nese domů, dojde-li tam do `PLAGUE.carryDays` (plán nákaz
  // – Úloha 11)
  const plague =
    villageHasPlague(captor.state) && carriesPlague(plagueCarriedUntil(undefined, today), homeDay);
  await deps.villages.inbox.post({
    villageId: home.id,
    day: homeDay,
    ref: `captive:${prisoner.id}:home`,
    body: {
      kind: 'captive-returns',
      role: 'home',
      prisonerId: prisoner.id,
      personId,
      ...(plague ? { plague: true as const } : {}),
    },
  });
  await captorEvent();
  return { ok: true };
}

/**
 * Věznitel rozhodne o zajatci: `hold` (nic se nemění), `execute` (poprava – smrt a nástupnictví),
 * `sell` (pohana prodá kupcům jako otroka – groups.md, řádek 41; křesťan a starý zajatec bez víry
 * ne). Propustit není (groups.md, řádek 40) – domů ho pustí jen výkupné a mír (`ransomHooks`).
 * Zajatec musí být v některé vsi hráče; druhé rozhodnutí o témž zajatci neprojde. Pod zámkem hráče.
 */
export async function decidePrisoner(
  deps: PrisonerDeps,
  input: {
    playerId: string;
    prisonerId: string;
    action: 'hold' | 'execute' | 'sell';
    today: number;
  },
): Promise<PrisonerResult> {
  return deps.locks.run(input.playerId, async (): Promise<PrisonerResult> => {
    const held = (await heldPrisoners(deps, input.playerId)).find(
      (h) => h.prisoner.id === input.prisonerId,
    );
    if (!held) return { ok: false, reason: PRISONER_REASONS.notFound };
    if (input.action === 'hold') return { ok: true };
    if (input.action === 'sell' && held.prisoner.pagan !== true) {
      return { ok: false, reason: PRISONER_REASONS.notPagan };
    }
    return conclude(deps, held, input.action === 'sell' ? 'sold' : 'executed', input.today);
  });
}

/** Závislosti hráčem nezávislých hlásičů výkupného (jednání běží bez zámku hráče). */
export interface RansomDeps extends PrisonerDeps {
  houses: Pick<HouseRepository, 'byId'>;
  shipments: ShipmentDeps;
  prepareVillage: (villageId: string, today: number) => Promise<unknown>;
}

/** Rod `houseId` a jeho hráč; rod bez hráče nic nedrží. */
async function playerOf(deps: Pick<RansomDeps, 'houses'>, houseId: string): Promise<string | null> {
  return (await deps.houses.byId(houseId))?.playerId ?? null;
}

/** Zajatci `ids` držení hráčem `captorPlayerId`; chybí-li kterýkoli, null. */
async function holdAll(
  deps: RansomDeps,
  captorPlayerId: string,
  ids: readonly string[],
): Promise<HeldPrisoner[] | null> {
  const held = await heldPrisoners(deps, captorPlayerId);
  const found = ids.map((id) => held.find((h) => h.prisoner.id === id));
  return found.every((h) => h !== undefined) ? (found as HeldPrisoner[]) : null;
}

/**
 * Jde zajatce `held` ještě propustit – o žádném není rozhodnuto a domovská ves každého stojí?
 * Uložený stav vsi věznitele vede zajatce i po rozhodnutí, dokud ves nepoužije událost schránky.
 */
async function releasable(deps: PrisonerDeps, held: readonly HeldPrisoner[]): Promise<boolean> {
  for (const { prisoner } of held) {
    if ((await deps.prisoners.find(prisoner.id)) !== null) return false;
    if ((await deps.villages.find(prisoner.ref.villageId)) === null) return false;
  }
  return true;
}

/**
 * Hlásiče výkupného pro jednání (`NegotiateDeps.ransom`): kontrola, že zajatce drží jedna strana
 * a druhá je jeho rod; po přijetí zaplatí výkupné z vsi platícího věznitelově vsi (zásilka) a propustí;
 * mír propustí zajatce bez platby.
 *
 * Výkupné je nedělitelné – buď se zaplatí a zajatci jsou propuštěni, nebo se nezaplatí nic: ověření,
 * platba i zápis rozhodnutí běží pod zámkem věznitele (o zajatci mezitím nerozhodne – `decidePrisoner`
 * čeká na týž zámek) i držitele vsi plátce (zásilka), oba v pevném pořadí (`runUnderLocks`).
 */
export function ransomHooks(deps: RansomDeps): RansomHooks {
  return {
    async check(parties, line) {
      for (const captorHouse of parties) {
        const captorPlayer = await playerOf(deps, captorHouse);
        if (captorPlayer === null) continue;
        const held = await holdAll(deps, captorPlayer, line.prisonerIds);
        if (held) return { ok: true, captorHouseId: captorHouse };
      }
      return { ok: false, reason: 'Tohle zajetí už neplatí nebo ho nedržíš ty ani druhá strana.' };
    },
    async apply(input) {
      const captorPlayer = await playerOf(deps, input.captorHouseId);
      const payer = await deps.houses.byId(input.payerHouseId);
      const captor = await deps.houses.byId(input.captorHouseId);
      const from = payer?.lord?.villageId;
      const to = captor?.lord?.villageId;
      if (captorPlayer === null || !from || !to) return 'Výkupné teď nejde poslat.';
      const payerPlayer = await shipmentLockOwner(deps.shipments, from);
      if (payerPlayer === null) return 'Výkupné teď nejde poslat.';
      // dopočet vsi plátce může trvat – běží ještě bez zámků
      await deps.prepareVillage(from, input.today);
      return runUnderLocks(deps.locks, [captorPlayer, payerPlayer], async () => {
        const refId = `ransom:${input.negotiationId}`;
        // opakování po pádu (schránka jednání – audit A2): výkupné už odešlo celé – neplatí se
        // znovu, jen se dokončí propuštění zajatců, které ves věznitele ještě vede
        const paid = (await deps.shipments.shipments.findByRef(refId))?.postedAt != null;
        const held = paid
          ? (await heldPrisoners(deps, captorPlayer)).filter((h) =>
              input.line.prisonerIds.includes(h.prisoner.id),
            )
          : await holdAll(deps, captorPlayer, input.line.prisonerIds);
        if (!held || (!paid && !(await releasable(deps, held)))) return 'Tohle zajetí už neplatí.';
        const sent = await sendShipmentLocked(deps.shipments, {
          fromVillageId: from,
          toVillageId: to,
          bundle: input.line.price,
          purpose: 'ransom',
          refId,
          today: input.today,
        });
        if (!sent.ok) return sent.reason;
        // po ověření výš a pod zámkem věznitele zápis selhat nemá; kdyby přesto, volající se to dozví
        let failed: string | null = null;
        for (const h of held) {
          const done = await conclude(deps, h, 'ransomed', input.today, paid);
          if (!done.ok) failed ??= done.reason;
        }
        return failed;
      });
    },
    async release(input) {
      for (const houseId of input.parties) {
        const player = await playerOf(deps, houseId);
        if (player === null) continue;
        const held = (await heldPrisoners(deps, player)).filter((h) =>
          input.prisonerIds.includes(h.prisoner.id),
        );
        // opakování po pádu dopíše události už propuštěných (`resume`); jinak rozhodnutí nezdvojí
        await deps.locks.run(player, async () => {
          for (const h of held) await conclude(deps, h, 'released', input.today, true);
        });
      }
    },
  };
}
