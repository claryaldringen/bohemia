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
  for (const invite of await deps.invites.listUsed()) {
    if (invite.usedBy === null) continue;
    if ((await deps.activity.distinctDays(invite.usedBy)) < INVITES.playedDays) continue;
    if (!(await deps.credits.grantOnce(invite.issuerId, invite.usedBy, input.now))) continue;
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
  }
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
 * (`stepCaravans`) a úklid registru cest (`TravelRepository.prune`). Schránky, karavany a registr mají
 * vlastní ochranu: selhání dřívější úlohy jejich doručení nezastaví a naopak – první chyba se
 * vyhodí až na konci (jako chyba jedné schránky nebo vsi v kole). Dřívější úlohy dál jdou za sebou
 * a chyba zastaví ty po ní – na pořadí závisí (jídlo domény po obnově zásilek, Odvody správce před
 * novým rokem).
 */
export async function runWorldTasks(
  deps: WorldTaskDeps,
  input: { now: Date; today: number },
): Promise<void> {
  let failure: unknown = null;
  try {
    await runOrderedTasks(deps, input);
  } catch (error) {
    failure = error;
  }
  if (deps.acceptances) {
    try {
      await deliverPendingAcceptances(deps.acceptances, input);
    } catch (error) {
      failure ??= error;
    }
  }
  if (deps.caravans) {
    try {
      await stepCaravans(deps.caravans, input.today);
    } catch (error) {
      failure ??= error;
    }
  }
  if (deps.travel) {
    try {
      await deps.travel.prune(input.today * 1000 - 1000);
    } catch (error) {
      failure ??= error;
    }
  }
  if (failure !== null) throw failure;
}

/** Úlohy světa před schránkami účinků – za sebou, chyba zastaví ty po ní (`runWorldTasks`). */
async function runOrderedTasks(
  deps: WorldTaskDeps,
  input: { now: Date; today: number },
): Promise<void> {
  await grantSuccessionCredits(deps, input);
  if (deps.shipments) await reconcileShipments(deps.shipments, input.today);
  if (deps.refugees) await returnStewardRefugees(deps.refugees, { today: input.today });
  if (deps.domainFood) await sendDomainFood(deps.domainFood, { today: input.today });
  if (deps.stewards) await answerAbsentLevies(deps.stewards.levies, { today: input.today });
  if (deps.levies) await openAnnualDialogs(deps.levies, { today: input.today });
  if (deps.wars) {
    await quietWars(deps.wars, input);
    await notifyProtectionEnding(deps.wars, input);
  }
  if (deps.stewards) {
    await stepSummons(deps.stewards.summons, { today: input.today });
    await stepHelp(deps.stewards.summons, { today: input.today });
    await answerAbsentSummons(deps.stewards.summons, { today: input.today });
  }
  if (deps.pledges) await stepPledges(deps.pledges, input);
  if (deps.summons) {
    await lapseSummons(deps.summons);
    await lapsePledges(deps.summons);
    await lapseHelps(deps.summons);
  }
  if (deps.negotiationExpiry) await expireNegotiations(deps.negotiationExpiry, input);
  if (deps.newcomers) await expireNewcomerWaits(deps.newcomers, input);
  if (deps.christianity) await advanceChristianity(deps.christianity, input.today);
  if (deps.villageMail) await returnStrandedPeople(deps.villageMail);
  if (deps.stewardGuards) {
    await stepStewardGuards(deps.stewardGuards, { nowMs: input.now.getTime() });
  }
}
