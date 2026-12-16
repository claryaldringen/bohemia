import { INVITES } from '../domain/world';
import { expireNewcomerWaits, type NewcomerWorldDeps } from './newcomers';
import {
  answerAbsentLevies,
  openAnnualDialogs,
  type AnnualLevyDeps,
  type LevyDeps,
} from './annual-levies';
import { expireNegotiations, type ExpireNegotiationsDeps } from './negotiation-expiry';
import { deliverPendingAcceptances, type PendingAcceptanceDeps } from './negotiate';
import { advanceChristianity, type ChristianityDeps } from './advance-christianity';
import { stepCaravans, type StepCaravansDeps } from './step-caravans';
import type { TravelRepository } from './travel-legs';
import type { ActivityRepository } from './activity';
import type { HouseRepository } from './houses';
import {
  chronicleHouses,
  houseName,
  UNNAMED_HOUSE,
  type NegotiationVillages,
} from './negotiation-chronicle';
import type { InviteRepository } from './invites';
import type { NoticeRepository } from './notices';
import { playerDays, type PlayerTimeDeps } from './player-time';
import {
  notifyProtectionEnding,
  quietWars,
  type ProtectionNoticeDeps,
  type QuietWarsDeps,
} from './declare-war';
import { sendDomainFood, type DomainFoodDeps } from './domain-food';
import { returnStewardRefugees, type StewardRefugeDeps } from './refuge-return';
import { stepStewardGuards, type StewardGuardsDeps } from './steward-guards';
import { reconcileShipments, type ShipmentDeps } from './shipments';
import { lapsePledges, stepPledges, type StepPledgesDeps } from './pledge';
import { lapseHelps, stepHelp } from './help';
import { answerAbsentSummons, lapseSummons, stepSummons, type SummonsDeps } from './summons';
import { returnStrandedPeople, type VillageMailDeps } from './village-mail';
import { eachIsolated, WorldTasksError, type WorldTaskFailure } from './world-task-failures';

/** Port kreditů nástupnictví bez losu (vassalage.md – Pozvaný jako vazal). */
export interface SuccessionCreditRepository {
  /** Připíše pozvateli kredit za pozvaného; true jen poprvé (unikát na pozvaného). */
  grantOnce(playerId: string, inviteeId: string, at: Date): Promise<boolean>;
  /** Počet nevyužitých kreditů pozvatele. */
  unused(playerId: string): Promise<number>;
  /** Použije jeden kredit při nástupnictví v herní den `deathDay`; false, když žádný není. */
  consumeOne(playerId: string, deathDay: number): Promise<boolean>;
}

/** `offsets`: upozornění pozvatele nese jeho den (posun času hráče). */
export interface SuccessionCreditDeps extends PlayerTimeDeps {
  invites: InviteRepository;
  activity: ActivityRepository;
  credits: SuccessionCreditRepository;
  notices: NoticeRepository;
  houses: HouseRepository;
  /** Vsi – zápis „Pozvaný se rozehrál“ do kroniky pozvatele; chybí – bez zápisu. */
  villages?: NegotiationVillages['villages'];
}

/**
 * Připíše pozvatelům kredity za pozvané, kteří byli ve hře aspoň `INVITES.playedDays` různých dnů,
 * a pošle jim upozornění `'invitee-played'`. Zdrojem pozvaných jsou využité pozvánkové kódy, ne
 * vazalství: kód zůstává, i když pozvaný vazalství vypověděl, přešel pod jiného pána nebo pán
 * vymřel (pozvaný pak začal nezávisle) – kredit se má připsat vždy (vassalage.md). Vrací počet
 * nově připsaných kreditů.
 */
export async function grantSuccessionCredits(
  deps: SuccessionCreditDeps,
  input: { now: Date; today: number },
): Promise<number> {
  const dayOf = playerDays(deps, input.today);
  let granted = 0;
  await eachIsolated(await deps.invites.listUsed(), async (invite) => {
    if (invite.usedBy === null) return;
    if ((await deps.activity.distinctDays(invite.usedBy)) < INVITES.playedDays) return;
    if (!(await deps.credits.grantOnce(invite.issuerId, invite.usedBy, input.now))) return;
    granted++;
    const invitee = await deps.houses.activeOf(invite.usedBy);
    const day = await dayOf(invite.issuerId);
    await deps.notices.post({
      playerId: invite.issuerId,
      kind: 'invitee-played',
      // jen veřejné id rodu pozvaného – id účtu cizího hráče do prohlížeče nepatří
      payload: { houseId: invitee?.id ?? null },
      gameDay: day,
    });
    // zpráva do kroniky pozvatele (absence.md – Upozornění jen to, na co je potřeba reagovat)
    const issuer = deps.villages ? await deps.houses.activeOf(invite.issuerId) : null;
    if (deps.villages && issuer) {
      const villages = { villages: deps.villages };
      const name = invitee?.lord ? await houseName(villages, invitee) : null;
      await chronicleHouses(villages, [issuer], `invitee-played:${invite.usedBy}`, {
        day,
        kind: 'invitee-played',
        ...(name !== null && name !== UNNAMED_HOUSE ? { name } : {}),
      });
    }
  });
  return granted;
}

/** Závislosti úloh světa; `shipments` jen tam, kde se zásilky obnovují (worker). */
export type WorldTaskDeps = SuccessionCreditDeps & {
  shipments?: ShipmentDeps & PlayerTimeDeps;
  /**
   * Návrat uprchlíků (war.md – Varování, poslové a útěk do hradiště): správce a NPC rod vrátí lidi
   * domů po odtažení vojska, návrat po pádu se dopíše (`returnStewardRefugees`).
   */
  refugees?: StewardRefugeDeps;
  levies?: AnnualLevyDeps;
  /** Války a ochrana nováčka (war.md): utichání válek, upozornění na konec ochrany. */
  wars?: QuietWarsDeps & ProtectionNoticeDeps;
  /** Svolání bez odpovědi se s koncem války zavře (vassalage.md – Svolání; groups.md, bod 29). */
  summons?: Parameters<typeof lapseSummons>[0];
  /**
   * Otázku slibu míru, kterou zdědil rod pod NPC, rozhodne NPC výpovědí útočníkovi
   * (`stepPledges` – plán 2026-12-12-restart-npc, Úloha 2).
   */
  pledges?: StepPledgesDeps;
  /** Nováček po týdnu čekání dostane pána losem, nebo začne svobodný (newcomers.md). */
  newcomers?: NewcomerWorldDeps;
  /** Jídlo domény po žních (hillfort.md – Jídlo domény): vsi držitele si rozdělí přebytek. */
  domainFood?: DomainFoodDeps;
  /**
   * Lidé a mince z výsledku trhu pro domovskou ves, která zanikla, když už výsledek ležel v její
   * schránce, jdou zpět k hostiteli (markets.md – Rozhodnutí plánu 3, bod 13, a plánu 4, bod 9 –
   * `returnStrandedPeople`).
   */
  villageMail?: VillageMailDeps;
  /**
   * Za nepřítomného hráče jedná po lhůtě formální správce (absence.md – Povinnosti vazala, když
   * hráč nehraje): odvede roční Odvody a pošle muže na Svolání. Týmiž porty svolání dorazí po dnech
   * cesty a NPC vazal po doručení pošle muže a obešle své vazaly (`stepSummons` – Úloha B9).
   */
  stewards?: { levies: LevyDeps; summons: SummonsDeps };
  /** Návrh v jednání bez odpovědi vyprší po lhůtě (absence.md). */
  negotiationExpiry?: ExpireNegotiationsDeps;
  /** Roční los objevu křesťanství a křest NPC rodů (christianity.md). */
  christianity?: ChristianityDeps;
  /**
   * Schránky účinků přijatých jednání, po kterých web spadl (audit A2, vassalage.md – Přijetí
   * a schránka účinků): pomoc, výkupné, mír, obchod a kronika (`deliverPendingAcceptances`).
   */
  acceptances?: PendingAcceptanceDeps;
  /**
   * Svět dálkových karavan kupců (markets.md – Mýto a cesty karavan): krok do dneška
   * (`stepCaravans`) – zápisy kupců, mýta a otočení do schránek vsí na trase.
   */
  caravans?: StepCaravansDeps;
  /**
   * Registr cest (plán 2026-12-05-travel-tempo – Úloha 6): úklid nohou, které skončily před
   * včerejškem (`prune(today × 1000 − 1000)`) – scéna se na ně už neptá.
   */
  travel?: Pick<TravelRepository, 'prune'>;
  /**
   * Hlídky správce při moru (patrols.md – Pravidla 10; plán 2026-12-05-patrols – Úloha 7): vyslání
   * hlídačů k výstupům vsi a jejich odvolání (`stepStewardGuards`).
   */
  stewardGuards?: StewardGuardsDeps;
};

/**
 * Úlohy světa, které worker pouští jednou za minutu mezi koly: kredity nástupnictví, obnova
 * zásilek po pádu (`reconcileShipments`), návrat uprchlíků za správce (`returnStewardRefugees`), jídlo domény po žních (`sendDomainFood` – po obnově
 * zásilek, ať vidí, co je na cestě), správce za nepřítomné (Odvody před otevřením nového roku,
 * ať loňský dialog nenaroste; Svolání před propadnutím s koncem války), vypršení jednání, konec
 * týdne čekání nováčků (`expireNewcomerWaits`), roční los křesťanství (`advanceChristianity`),
 * lidé a mince z výsledků trhu pro zaniklé vsi zpět k hostiteli (`returnStrandedPeople`), hlídky
 * správce při moru (`stepStewardGuards`) a nakonec
 * účinky přijatých jednání po pádu webu (`deliverPendingAcceptances`), krok světa karavan
 * (`stepCaravans`) a úklid registru cest (`TravelRepository.prune`). Úlohy jdou v pevném pořadí;
 * chyba jedné (i jednoho záznamu uvnitř – `eachIsolated`) ostatní nezastaví. Úloha, která na
 * pořadí závisí (`after` – jídlo domény po obnově zásilek, Odvody nového roku po odpovědích
 * správce), se po chybě té, na které závisí, v tom kole přeskočí. Chyby se vyhodí na konci jako
 * `WorldTasksError` se jménem každé úlohy (worker je zaloguje).
 */
export async function runWorldTasks(
  deps: WorldTaskDeps,
  input: { now: Date; today: number },
): Promise<void> {
  const failures: WorldTaskFailure[] = [];
  const failed = new Set<string>();
  for (const task of worldTasks(deps, input)) {
    const blocker = task.after?.find((name) => failed.has(name));
    if (blocker !== undefined) {
      failed.add(task.name);
      failures.push({
        task: task.name,
        error: new Error(`přeskočena – v tomto kole selhala úloha ${blocker}`),
      });
      continue;
    }
    try {
      await task.run();
    } catch (error) {
      failed.add(task.name);
      failures.push({ task: task.name, error });
    }
  }
  if (failures.length > 0) throw new WorldTasksError(failures);
}

/** Jedna úloha světa: jméno do logu, běh a úlohy, které musí v kole projít před ní. */
interface WorldTask {
  name: string;
  run: () => Promise<unknown>;
  after?: readonly string[];
}

/** Úloha `name` nad závislostí `dep`; bez závislosti (vstupní bod ji nezapojil) se nepouští. */
function task<D>(
  name: string,
  dep: D | undefined,
  run: (dep: D) => Promise<unknown>,
  after?: readonly string[],
): WorldTask | null {
  if (dep === undefined) return null;
  return { name, run: () => run(dep), ...(after ? { after } : {}) };
}

/** Úlohy světa v pořadí, ve kterém jdou (jen ty, jejichž závislosti vstupní bod zapojil). */
function worldTasks(deps: WorldTaskDeps, input: { now: Date; today: number }): WorldTask[] {
  const today = { today: input.today };
  const { stewards, summons } = deps;
  const tasks = [
    task('grantSuccessionCredits', deps, (d) => grantSuccessionCredits(d, input)),
    task('reconcileShipments', deps.shipments, (d) => reconcileShipments(d, input.today)),
    task('returnStewardRefugees', deps.refugees, (d) => returnStewardRefugees(d, today)),
    task('sendDomainFood', deps.domainFood, (d) => sendDomainFood(d, today), [
      'reconcileShipments',
    ]),
    task('answerAbsentLevies', stewards?.levies, (d) => answerAbsentLevies(d, today)),
    task(
      'openAnnualDialogs',
      deps.levies,
      (d) => openAnnualDialogs(d, { ...today, stewards: stewards?.levies !== undefined }),
      ['answerAbsentLevies'],
    ),
    task('quietWars', deps.wars, (d) => quietWars(d, input)),
    task('notifyProtectionEnding', deps.wars, (d) => notifyProtectionEnding(d, input)),
    task('stepSummons', stewards?.summons, (d) => stepSummons(d, today)),
    task('stepHelp', stewards?.summons, (d) => stepHelp(d, today)),
    task('answerAbsentSummons', stewards?.summons, (d) => answerAbsentSummons(d, today)),
    task('stepPledges', deps.pledges, (d) => stepPledges(d, input)),
    task('lapseSummons', summons, (d) => lapseSummons(d)),
    task('lapsePledges', summons, (d) => lapsePledges(d)),
    task('lapseHelps', summons, (d) => lapseHelps(d)),
    task('expireNegotiations', deps.negotiationExpiry, (d) => expireNegotiations(d, input)),
    task('expireNewcomerWaits', deps.newcomers, (d) => expireNewcomerWaits(d, input)),
    task('advanceChristianity', deps.christianity, (d) => advanceChristianity(d, input.today)),
    task('returnStrandedPeople', deps.villageMail, (d) => returnStrandedPeople(d)),
    task('stepStewardGuards', deps.stewardGuards, (d) =>
      stepStewardGuards(d, { nowMs: input.now.getTime() }),
    ),
    // schránky účinků, karavany a registr cest – za úlohami výš, na nich nezávisí
    task('deliverPendingAcceptances', deps.acceptances, (d) => deliverPendingAcceptances(d, input)),
    task('stepCaravans', deps.caravans, (d) => stepCaravans(d, input.today)),
    task('pruneTravel', deps.travel, (d) => d.prune(input.today * 1000 - 1000)),
  ];
  return tasks.filter((t): t is WorldTask => t !== null);
}
