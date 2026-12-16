import { pendingStewardDepartures } from '../domain/village';
import { settlementLandscape } from './enter-game';
import { acceptHolderTransfers } from './escheat';
import { loadVillage } from './load-village';
import { tryRunUnderLocks, type PlayerLock } from './locks';
import { settleSuccessionOf } from './player-departure';
import { closeDynastyDay, type DynastyDeps } from './restart-game';
import { releaseEndedProtection } from './protection';
import { settleStewardDeparturesSafely } from './settle-steward-departures';
import type { Settlement } from './settlements';
import { heldDay } from './village-holds';
import { deliverVillageMailSafely, hasVillageMail } from './village-mail';
import type { VillageRecord, VillageStamp } from './villages';
import type { PlayerBehind, WorldQueue } from './world-queue';
import type { TravelRepository } from './travel-legs';
import type { VassalageRepository } from './vassalages';
import { awakeSince } from './activity';

// Krok světa (docs/superpowers/plans/2026-10-31-worker.md – 1. Co worker dělá): worker posouvá vsi
// hráčů nejvíc pozadu po dávkách do jejich dneška, i když nikdo není online. Zámek hráče jen
// zkouší (`tryRun`) – když ho drží web (hráč právě jedná), hráče přeskočí; web si stejně dopočte,
// co potřebuje. Výsledek jedné vsi na dávkách nezávisí (determinismus „po kouscích“); to platí
// pro ves, která je na mapě sama. Na mapě s víc vsemi vidí ves při dávce sousedy tak staré, jak
// jsou uložení (až `stepDays` dní starší než ona; ves počítaná po sousedovi vidí souseda dál než
// sebe) – stejně jako dřív, kdy soused byl tak starý, jak dávno hráč hrál. Výjimka z „po kouscích“:
// konec rodu zjišťuje `closeDynastyDay` ke dni dávky, ne ke dni hráče.

/**
 * Nejvýš o tolik herních dní posune worker vsi hráče v jedné dávce (plán – 1. Co worker dělá:
 * 10 dní ≈ 0,2 s Vlkova) – zámek hráče tak drží nejvýš jednu dávku jedné vsi. Není to herní
 * pravidlo (výsledek vsi na dávkách nezávisí), jen mez práce – proto ne v `rules*.ts`.
 */
export const WORLD_STEP_DAYS = 10;

export interface AdvancePlayerDeps extends DynastyDeps {
  /** Seed světa – krajina nového sídla ze schránky správce se odvodí z jeho políčka. */
  worldSeed: number;
  locks: PlayerLock;
  /** Hodiny jen pro statistiku (ms, např. `performance.now`) – výsledek neovlivní; bez nich 0. */
  now?: () => number;
  /**
   * Dohody – muži na ochraně podle skončené dohody odejdou při dopočtu domů
   * (`releaseEndedProtection`); chybí – pojistka neběží.
   */
  vassalages?: Pick<VassalageRepository, 'byId'>;
  /** Registr cest – noha návratu mužů z ochrany (`releaseEndedProtection`). */
  travel?: Pick<TravelRepository, 'record'>;
}

export interface AdvancePlayerInput {
  playerId: string;
  /** Dnešní den hráče (`playerDay` – den světa + posun) – dál se nepočítá nikdy. */
  today: number;
  /** Nejvýš o tolik dní za dávku (`WORLD_STEP_DAYS`). */
  stepDays: number;
}

/**
 * `done` – dávka hráče doběhla; `busy` – zámek hráče držel někdo jiný (web), hráč se přeskočil
 * (posunuté vsi zůstanou posunuté); `failed` – chyba (`error`).
 */
export type PlayerStepOutcome = 'done' | 'busy' | 'failed';

/** Co dávka hráče udělala. */
export interface PlayerStep {
  playerId: string;
  outcome: PlayerStepOutcome;
  /** Cílový den dávky: `min(dnešek, nejstarší lastDay nespící vsi + stepDays)`. */
  targetDay: number;
  /** Kolik vsí se posunulo. */
  villages: number;
  /** Součet posunutých herních dní přes vsi. */
  days: number;
  /** Kolik nových vsí vzniklo ze schránek správce (dopočte je další kolo). */
  founded: number;
  /** Hra hráče skončila (vymřel rod nebo všechny vsi) – zjištěno po dávce. */
  gameOver: boolean;
  /** Jak dlouho dávka trvala (ms, z `deps.now`). */
  ms: number;
  /** Jen u `failed`: ves, u které chyba nastala (null – mimo ves), a chyba. */
  error?: { villageId: string | null; cause: unknown };
}

/**
 * Dávka jednoho hráče: cílový den `T = min(dnešek, nejstarší lastDay + stepDays)`; každá nespící
 * ves aktivního sídla s `lastDay < T` (v pořadí jako `dynastyStatus`) se zvlášť pod zámkem hráče
 * (`tryRun`) dopočte do `T` (`loadVillage` – s přestávkami `pause`; ves s tažením u ní nejvýš do
 * meze bariéry `VillageHolds` – ves na mezi se do nejstaršího dne nepočítá) a vybaví se její odchozí
 * schránky správce (`settleStewardDeparturesSafely` – nová ves syna vznikne v den odchodu a je
 * pozadu, vezme ji další kolo) a doručí se její odchozí schránka (`deliverVillageMailSafely`, má-li
 * poštu – `hasVillageMail`). Ves dvojice na jedné mapě (`mapPartnerOwnersOf`) se dopočte pod zámky
 * obou pánů (`tryRunUnderLocks`, obsazený zámek druhého pána = `busy`); druhý pán ji pak najde
 * hotovou. Ves, kterou už dopočítal web (`lastDay` ≥ cíl), se nedopočítává – pod
 * zámkem se jen doručí její odchozí schránka (pád webu mezi uložením vsi a doručením; bez pošty nic
 * neuloží) a do `villages` ani `days` se nepočítá. Ves na cestě se posouvá jako každá jiná – se
 * správcem ji založí simulace v den příjezdu, bez něj čeká na hráče. Když se něco posunulo, jedno
 * závěrečné držení zjistí konec rodu (`closeDynastyDay` v den `T`) – jen když jsou všechny nespící
 * vsi právě na `T`; ze smíšených dnů (web mezitím posunul ves, nová ves ze schránky) by mohl vyjít
 * falešný konec rodu, a tak se ověří po další dávce (nejpozději na dnešku). Spící vsi se
 * nepočítají vůbec.
 */
export async function advancePlayer(
  deps: AdvancePlayerDeps,
  input: AdvancePlayerInput,
): Promise<PlayerStep> {
  const started = deps.now?.() ?? 0;
  const step: PlayerStep = {
    playerId: input.playerId,
    outcome: 'done',
    targetDay: input.today,
    villages: 0,
    days: 0,
    founded: 0,
    gameOver: false,
    ms: 0,
  };
  const finish = (): PlayerStep => ({ ...step, ms: (deps.now?.() ?? 0) - started });
  let villageId: string | null = null;
  try {
    // 2. krok převodu odúmrti: sídla čekající na hráče převezme pod jeho zámkem (escheat.ts)
    const accepted = await deps.locks.tryRun(input.playerId, () =>
      acceptHolderTransfers(deps, input.playerId),
    );
    if (!accepted.ran) {
      step.outcome = 'busy';
      return finish();
    }
    const { settlements, stamps } = await stampsOfPlayer(deps, input.playerId);
    const awake = stamps.filter((s) => !s.asleep);
    // bariéra ves × tažení (village-holds.ts): ves s tažením u ní jen do jeho meze; ves na mezi
    // nečeká na ostatní vsi hráče ani je nebrzdí (do nejstaršího dne se nepočítá)
    const limits = deps.villages.holds
      ? await deps.villages.holds.limitOf(awake.map((s) => s.id))
      : new Map<string, number>();
    const dayOf = (s: VillageStamp): number => heldDay(input.today, s.lastDay, limits.get(s.id));
    const open = awake.filter((s) => s.lastDay < dayOf(s));
    const oldest = Math.min(input.today, ...open.map((s) => s.lastDay));
    const target = Math.min(input.today, oldest + input.stepDays);
    // držitelé druhých sídel na mapě – jen pro vsi, které se budou dopočítávat (jeden dotaz)
    const partners = deps.villages.mapPartnerOwnersOf
      ? await deps.villages.mapPartnerOwnersOf(open.map((s) => s.settlementId))
      : new Map<string, string>();
    step.targetDay = target;
    // záznamy dopočtené v této dávce – závěrečné zjištění konce rodu je nenačítá znovu
    const advanced = new Map<string, VillageRecord>();
    let failure: { villageId: string; cause: unknown } | null = null;
    for (const stamp of awake) {
      const to = Math.min(target, dayOf(stamp));
      villageId = stamp.id;
      try {
        if (stamp.lastDay >= to) {
          // ves dopočítal web – worker ji nedopočítává, jen doručí její odchozí schránku (pád webu
          // mezi uložením vsi a doručením – village-mail.ts); do vsí ani dní dávky se nepočítá
          const delivered = await deps.locks.tryRun(input.playerId, () =>
            deliverVillageMailSafely(deps, stamp.id),
          );
          if (!delivered.ran) {
            step.outcome = 'busy';
            return finish();
          }
          continue;
        }
        const settlement = settlements.find((s) => s.id === stamp.settlementId);
        if (!settlement) continue;
        const landscape = settlementLandscape(settlement, deps.landscapes);
        // dvojice vsí na jedné mapě se dopočte pod zámky obou pánů (druhý pán ji pak najde hotovou)
        const partner = partners.get(stamp.settlementId);
        const lockedPlayers = partner === undefined ? [input.playerId] : [input.playerId, partner];
        const held = await tryRunUnderLocks(deps.locks, lockedPlayers, async () => {
          const village = await loadVillage(deps, {
            villageId: stamp.id,
            today: to,
            landscape,
          });
          if (!village) return { village, founded: 0 };
          const founded =
            pendingStewardDepartures(village.state).length === 0
              ? []
              : await settleStewardDeparturesSafely(deps, {
                  playerId: input.playerId,
                  villageId: stamp.id,
                });
          // odchozí schránka vsi (village-mail.ts) – i bez odchodů správce; bez pošty ani dotaz
          if (hasVillageMail(village.state)) await deliverVillageMailSafely(deps, stamp.id);
          if (deps.vassalages) {
            await releaseEndedProtectionSafely(
              { ...deps, vassalages: deps.vassalages },
              { village, settlement, today: input.today },
            );
          }
          return { village, founded: founded.length };
        });
        if (!held.ran) {
          step.outcome = 'busy';
          return finish();
        }
        const { village, founded } = held.value;
        if (!village) continue; // ves mezitím zmizela (restart hry)
        advanced.set(village.id, village);
        step.villages++;
        step.days += Math.max(0, village.state.lastDay - stamp.lastDay);
        step.founded += founded;
      } catch (error) {
        // chyba jedné vsi nezastaví ostatní vsi hráče (výsledek vsí na pořadí nezávisí) – hráč
        // se označí `failed` na konci, první chyba se zapíše
        failure ??= { villageId: stamp.id, cause: error };
      }
    }
    if (failure) {
      step.outcome = 'failed';
      step.error = failure;
      return finish();
    }
    villageId = null;
    if (advanced.size === 0) return finish();
    const closed = await deps.locks.tryRun(input.playerId, () =>
      closeAtDay(deps, input.playerId, target, advanced),
    );
    if (!closed.ran) step.outcome = 'busy';
    else step.gameOver = closed.value?.gameOver ?? false;
  } catch (error) {
    step.outcome = 'failed';
    step.error = { villageId, cause: error };
  }
  return finish();
}

/**
 * Pojistka ochrany (`releaseEndedProtection`) – chybu zapíše do logu, dopočet vsi nezastaví (zkusí
 * se při další dávce). Bez mužů na ochraně ani dotaz.
 */
async function releaseEndedProtectionSafely(
  deps: Parameters<typeof releaseEndedProtection>[0],
  input: Parameters<typeof releaseEndedProtection>[1],
): Promise<void> {
  try {
    await releaseEndedProtection(deps, input);
  } catch (error) {
    console.error(`Ves ${input.village.id}: návrat mužů z ochrany po konci dohody selhal.`, error);
  }
}

/**
 * Konec rodu v den `target`, když jsou všechny nespící vsi hráče právě na něm (jinak null).
 * Záznamy z dávky (`advanced`) se použijí, dokud se jejich verze nezměnila; ostatní se načtou.
 */
async function closeAtDay(
  deps: AdvancePlayerDeps,
  playerId: string,
  target: number,
  advanced: ReadonlyMap<string, VillageRecord>,
): Promise<{ gameOver: boolean } | null> {
  const { settlements, stamps } = await stampsOfPlayer(deps, playerId);
  if (stamps.some((s) => !s.asleep && s.lastDay !== target)) return null;
  const villages: VillageRecord[] = [];
  for (const stamp of stamps) {
    const known = advanced.get(stamp.id);
    const village = known?.version === stamp.version ? known : await deps.villages.find(stamp.id);
    if (village) villages.push(village);
  }
  const status = await closeDynastyDay(deps, { settlements, villages, today: target });
  if (!status.gameOver) await settleSuccessionOf(deps, { playerId, today: target });
  return { gameOver: status.gameOver };
}

/** Aktivní sídla hráče a otisky jejich vsí v pořadí jako `dynastyStatus` (sídelní první). */
async function stampsOfPlayer(
  deps: DynastyDeps,
  playerId: string,
): Promise<{ settlements: Settlement[]; stamps: VillageStamp[] }> {
  const settlements = await deps.settlements.listActive(playerId);
  const all = await deps.villages.stampsOf(settlements.map((s) => s.id));
  const stamps = settlements.flatMap((s) => all.filter((v) => v.settlementId === s.id));
  return { settlements, stamps };
}

export interface WorldStepDeps extends AdvancePlayerDeps {
  queue: WorldQueue;
}

export interface WorldStepInput {
  /** Dnešní herní den světa (z hodin – `currentWorld`); dnešek hráče přidá fronta. */
  worldDay: number;
  /** Nejvýš o tolik dní za dávku hráče (`WORLD_STEP_DAYS`). */
  stepDays: number;
  /** Nejvýš tolik hráčů za kolo. */
  limit: number;
  /**
   * Hráči s odkladem (zámek držel web – 2 s, chyba – 1 až 15 min), kteří se v tomto kole
   * přeskočí. Odklady drží volající (worker) v mapě se svými hodinami – use-case hodiny nezná.
   */
  skip?: ReadonlySet<string>;
  /** Vrátí true, když se má kolo ukončit (signál workeru) – kontroluje se mezi hráči. */
  shouldStop?: () => boolean;
  /**
   * Skutečný okamžik kola (hodiny workeru): vsi hráčů nečinných déle než `ABSENCE.sleepDays`
   * skutečných dnů spí – worker je počítá s nejnižší předností, jen když nikdo vzhůru nezaostává
   * (`awakeSince`, absence.md – Zátěž serveru). Chybí – nikdo nespí (testy, měření).
   */
  now?: Date;
}

/** Souhrn kola. */
export interface WorldStep {
  /** Dávky hráčů v pořadí fronty (nejvíc pozadu první). */
  players: PlayerStep[];
  /** Kolik vsí se posunulo a o kolik dní celkem. */
  villages: number;
  days: number;
  /**
   * Nikdo (kromě odložených) nebyl pozadu – další práce přibude nejdřív s dalším herním dnem
   * (nebo posunem času hráče, novou vsí); jinak worker pokračuje hned dalším kolem.
   */
  idle: boolean;
  /**
   * Kolik vsí drží tažení u nich (`priorityVillages`) – jejich mez roste s taktem tažení, ne s herním
   * dnem, a tak worker s nimi nespí do dalšího dne, jen krátce.
   */
  held: number;
  /**
   * Kolik dávek kola patřilo spícím hráčům (nečinní – worker.md, Uspání nečinných); spící se
   * berou jen v kole, kdy nikdo vzhůru nezaostává.
   */
  asleep: number;
}

/**
 * Kolo workeru: z fronty (`WorldQueue.behind` – hráči s přednostní vsí pod mezí bariéry, pak nejvíc
 * pozadu; `priorityVillages` a jejich meze `VillageHolds.limitOf`; nečinní hráči – `now` – až když
 * nikdo vzhůru nezaostává) vezme nejvýš `limit` hráčů bez odkladu a každému posune vsi o dávku (`advancePlayer`). Chyba u jednoho hráče ostatní
 * nezastaví – vrátí se v jeho `PlayerStep` (`failed`). Celý worker bez procesu kolem.
 */
export async function advanceWorldStep(
  deps: WorldStepDeps,
  input: WorldStepInput,
): Promise<WorldStep> {
  const skip = input.skip ?? new Set<string>();
  // vsi s tažením u nich jdou přednostně – tažení čeká na jejich předchozí den (village-holds.ts)
  const priority = await deps.queue.priorityVillages();
  const holds =
    priority.length > 0 && deps.villages.holds
      ? await deps.villages.holds.limitOf(priority)
      : new Map<string, number>();
  // uspání nečinných (absence.md – Zátěž serveru): spící hráči až tehdy, když nikdo vzhůru
  // (mimo odložené) nezaostává – worker na nich šetří jen při nedostatku kapacity
  const since = input.now ? awakeSince(input.now) : undefined;
  const pick = async (asleep?: boolean): Promise<PlayerBehind[]> => {
    const sleep =
      since !== undefined && asleep !== undefined ? { awakeSince: since, asleep } : undefined;
    const queue = await deps.queue.behind(input.worldDay, input.limit + skip.size, holds, sleep);
    return queue.filter((p) => !skip.has(p.playerId)).slice(0, input.limit);
  };
  let due = await pick(since === undefined ? undefined : false);
  const sleeping = due.length === 0 && since !== undefined;
  if (sleeping) due = await pick(true);
  const players: PlayerStep[] = [];
  for (const player of due) {
    if (input.shouldStop?.()) break;
    players.push(
      await advancePlayer(deps, {
        playerId: player.playerId,
        today: player.today,
        stepDays: input.stepDays,
      }),
    );
  }
  return {
    players,
    villages: players.reduce((sum, p) => sum + p.villages, 0),
    days: players.reduce((sum, p) => sum + p.days, 0),
    idle: due.length === 0,
    held: priority.length,
    asleep: sleeping ? players.length : 0,
  };
}
