import { dateOfDayIndex, dayIndexOf } from '../domain/calendar';
import { NEGOTIATION, TRADE_REASONS } from '../domain/negotiation';
import {
  LEVY_GOODS,
  bundleOfAmounts,
  bundleOfShipmentBody,
  checkAidBundle,
  checkBundle,
  coinFirstSplit,
  corveeWorkers,
  dueGoods,
  flattenBundle,
  levyCoinPrices,
  levyParts,
  levyShort,
  overdueDebt,
  houseSpare,
  isEmptyBundle,
  noMacroGoods,
  repaidValue,
  scaleBundle,
  spareSplit,
  suggestSplit,
  sumBundles,
  type LevyAmounts,
  type LevyAnswerLine,
  type LevyCoinPrices,
  type LevyCoinSender,
  type LevyPart,
  type MacroBundle,
  type MacroGoods,
  type MacroSpare,
} from '../domain/vassalage';
import { ABSENT_VASSAL } from '../domain/vassalage/rules-absence';
import type { Person, VillageState } from '../domain/village';
import type { Dialog, DialogKind, DialogRepository } from './dialogs';
import type { House, HouseRepository } from './houses';
import { chronicleHouses, houseName, type NegotiationVillages } from './negotiation-chronicle';
import type { Loan, LoanRepository } from './loans';
import type { NegotiationRepository } from './negotiations';
import type { NoticeRepository } from './notices';
import { playerDays, type PlayerDayOf, type PlayerTimeDeps } from './player-time';
import {
  SHIPMENT_RACE,
  SHIPMENT_TARGET_TRAVELLING,
  sendCorvee,
  sendShipment,
  shipmentRiver,
  type ShipmentDeps,
} from './shipments';
import type { Vassalage, VassalageRepository } from './vassalages';
import { routeStages } from './nearby';
import { isIsolated } from './settlements';
import { eachIsolated, Failures } from './world-task-failures';

// Roční Odvody (vassalage.md – Roční dialog 1. 11.): každý herní rok 1. 11. se vazalovi s domluvenou
// dávkou otevře dialog; neodpoví-li, dialog počká a další 1. 11. o rok naroste (druhý nevznikne),
// každý zmeškaný rok je neplnění. Odpověď pošle zásilky z vsí rodu vazala a zapíše kroniku obou
// rodů a upozornění pánovi. Nic se nevymáhá. Neodpoví-li hráč do konce roku, odvede za něj
// formální správce předvyplněné (absence.md – Povinnosti vazala, když hráč nehraje).
// Podrobnosti: docs/code/vassalage.md – Roční Odvody.

/** Herní měsíc a den ročního dialogu. */
const LEVY_MONTH = 11;

/** Zaokrouhlovací mez porovnání hodnot splátek (kg obilí). */
const REPAY_EPSILON = 1e-6;

const NOT_YOUR_DIALOG = 'Tenhle dialog nemáš.';
export const DIALOG_CLOSED = 'Na tenhle dialog už je odpovězeno.';
const LEVY_ENDED = 'Dohoda už neplatí.';
export const LEVY_NOT_YOUR_VILLAGE = 'Odvádět smí jen vsi tvého rodu.';
export const LEVY_BAD_ANSWER = 'Součet po vsích nesedí s odpovědí.';
const LEVY_NO_TARGET = 'Pánova cílová ves neexistuje.';
const LEVY_MESSAGE_TOO_LONG = 'Vzkaz je příliš dlouhý.';

/** Body dialogu Odvody: jen odkaz na vazalství (dávka se čte z živých podmínek). */
export interface LevyBody extends Record<string, unknown> {
  vassalageId: string;
  lordHouseId: string;
}

/** Body dialogu splátky: odkaz na půjčku. */
interface RepayBody extends Record<string, unknown> {
  loanId: string;
  lordHouseId: string;
}

/**
 * `offsets` (úlohy světa): roční dialog i lhůta správce jdou ve dni hráče, který odpovídá – vazala,
 * dlužníka, plátce tributu (accounts.md – Posun času v úlohách světa).
 */
export interface AnnualLevyDeps extends NegotiationVillages, PlayerTimeDeps {
  dialogs: DialogRepository;
  vassalages: Pick<VassalageRepository, 'allActive' | 'activeOf' | 'byId' | 'addBreach'>;
  houses: Pick<HouseRepository, 'activeOf' | 'byId'>;
  notices: Pick<NoticeRepository, 'post'>;
  /** Půjčky: splátky přijdou v Odvodech jako řádek (bez nich Odvody splátky nenabízejí). */
  loans?: Pick<LoanRepository, 'allActive' | 'byId' | 'pay' | 'addBreach'>;
  /**
   * Tribut z míru (war.md – Konec války): opakovaná platba bez vazalství, přijde v Odvodech jako
   * dialog `tribute-send`; `dayOf` převede čas přijetí na herní den.
   */
  tributes?: Pick<NegotiationRepository, 'peaceTributes'> & { dayOf: (at: Date) => number };
}

/** Závislosti odpovědi: zásilky + dopočet vsi do dneška (composition root: `loadVillage`). */
export interface LevyDeps extends AnnualLevyDeps {
  shipments: ShipmentDeps;
  prepareVillage: (villageId: string, today: number) => Promise<unknown>;
}

/** Herní rok posledního 1. 11. do dne `today` (null – ještě žádný). */
function levyYearOf(today: number): number | null {
  const date = dateOfDayIndex(today);
  const year = date.month >= LEVY_MONTH ? date.year : date.year - 1;
  return year >= dateOfDayIndex(0).year ? year : null;
}

const levyDay = (year: number): number => dayIndexOf({ year, month: LEVY_MONTH, day: 1 });

/** Rok Odvodů ve dni `today` hráče, který odpovídá: rok a jeho 1. 11. (null – ještě žádný). */
function levyAt(today: number): { year: number; nov1: number; today: number } | null {
  const year = levyYearOf(today);
  return year === null ? null : { year, nov1: levyDay(year), today };
}

/** Má na dialog (v den hráče `day`) teprve odpovědět správce? */
type AwaitsSteward = (dialog: Dialog, day: number) => boolean;

/**
 * Otevře roční dialogy Odvody (worker 1× za minutu v úlohách světa; doběhne po výpadku: stačí den
 * po 1. 11. a chybějící dialog roku). Rok a 1. 11. jdou ve dni hráče, který odpovídá (vazal,
 * dlužník, plátce – s posunem času). Vazalství vzniklé až od 1. 11. toho roku se ptá příště.
 * Čekající dialog z minulého roku jen naroste (`years`) a každý zmeškaný rok zapíše neplnění.
 * Opakované volání nic nezdvojí. Vrací, kolik dialogů se otevřelo.
 */
export async function openAnnualDialogs(
  deps: AnnualLevyDeps,
  input: { today: number; stewards?: boolean },
): Promise<number> {
  const dayOf = playerDays(deps, input.today);
  // po lhůtě odpovídá za hráče správce po kouscích (`answerAbsentLevies`) – čekání na něj není
  // zmeškaný rok a dialog nenaroste; bez správců (`stewards`) narůstá jako dřív
  const awaits: AwaitsSteward = (dialog, day) => {
    const from = input.stewards ? levyStewardDay(dialog) : null;
    return from !== null && day >= from;
  };
  let opened = 0;
  // vazalství, půjčky a poplatky jsou různé dialogy – chyba jednoho druhu ostatní nezastaví
  const failures = new Failures();
  await failures.run(() =>
    eachIsolated(deps.vassalages.allActive(), async (v) => {
      if (!v.terms.tribute) return;
      const vassal = await deps.houses.byId(v.vassalHouseId);
      if (!vassal || vassal.playerId === null || vassal.endedAt !== null) return;
      const at = levyAt(await dayOf(vassal.playerId));
      if (!at || v.sinceDay >= at.nov1) return;
      const { year } = at;

      const waiting = await deps.dialogs.openFor(v.id, 'levy');
      if (waiting) {
        if (waiting.year >= year || awaits(waiting, at.today)) return;
        const added = await deps.dialogs.bumpYears(waiting.key, year);
        // každý zmeškaný 1. 11. je neplnění (zapsané ke dni, kdy se dalo odpovědět)
        for (let i = 0; i < added; i++) {
          await deps.vassalages.addBreach(v.id, 'levy', levyDay(waiting.year + 1 + i));
        }
        return;
      }
      const created = await deps.dialogs.openOnce(`levy:${v.id}:${year}`, {
        playerId: vassal.playerId,
        kind: 'levy',
        refId: v.id,
        year,
        body: { vassalageId: v.id, lordHouseId: v.lordHouseId } satisfies LevyBody,
      });
      if (!created) return;
      opened++;
      const lord = await deps.houses.byId(v.lordHouseId);
      await deps.notices.post({
        playerId: vassal.playerId,
        kind: 'levy-pending',
        payload: { lordName: lord ? await houseName(deps, lord) : '', years: 1 },
        gameDay: at.today,
      });
    }),
  );
  const { loans, tributes } = deps;
  if (loans) {
    await failures.run(async () => {
      opened += await openRepayDialogs(deps, dayOf, awaits);
    });
  }
  if (tributes) {
    await failures.run(async () => {
      opened += await openTributeDialogs(deps, tributes, dayOf, awaits);
    });
  }
  failures.throwIfAny();
  return opened;
}

/**
 * Tribut z míru: plátci (rod, který žije) se každý 1. 11. otevře dialog s domluveným zbožím do
 * pánovy – příjemcovy – vsi; čekající dialog jen naroste o rok. Neplnění se nevymáhá, řeší ho
 * hráči (war.md – Konec války). Mír přijatý až od 1. 11. toho roku se ptá příště – den přijetí
 * i rok jdou ve dni plátce (přijetí nese skutečný čas, převede se jeho dnešním posunem).
 */
async function openTributeDialogs(
  deps: AnnualLevyDeps,
  tributes: NonNullable<AnnualLevyDeps['tributes']>,
  dayOf: PlayerDayOf,
  awaits: AwaitsSteward,
): Promise<number> {
  let opened = 0;
  for (const t of await tributes.peaceTributes()) {
    const payer = await deps.houses.byId(t.payerHouseId);
    const recipient = await deps.houses.byId(t.recipientHouseId);
    const toVillageId = recipient?.lord?.villageId;
    if (!payer || payer.playerId === null || payer.endedAt !== null || !recipient || !toVillageId) {
      continue;
    }
    const input = levyAt(await dayOf(payer.playerId));
    if (!input) continue;
    if ((await dayOf(payer.playerId, tributes.dayOf(t.acceptedAt))) >= input.nov1) continue;
    const waiting = await deps.dialogs.openFor(t.negotiationId, 'tribute-send');
    if (waiting) {
      if (waiting.year >= input.year || awaits(waiting, input.today)) continue;
      const added = await deps.dialogs.bumpYears(waiting.key, input.year);
      // každý zmeškaný 1. 11. je neplnění (zapsané ke dni, kdy se dalo odpovědět)
      for (let i = 0; i < added; i++) {
        const day = levyDay(waiting.year + 1 + i);
        await tributeBreach(
          deps,
          `tribute-missed:${t.negotiationId}:${waiting.year + 1 + i}`,
          payer,
          recipient,
          day,
        );
      }
      continue;
    }
    const created = await deps.dialogs.openOnce(`tribute:${t.negotiationId}:${input.year}`, {
      playerId: payer.playerId,
      kind: 'tribute-send',
      refId: t.negotiationId,
      year: input.year,
      body: {
        negotiationId: t.negotiationId,
        fromHouseId: payer.id,
        toHouseId: recipient.id,
        toVillageId,
        goods: t.goods,
      },
    });
    if (!created) continue;
    opened++;
    await deps.notices.post({
      playerId: payer.playerId,
      kind: 'levy-pending',
      payload: { lordName: await houseName(deps, recipient), years: 1, peace: true },
      gameDay: input.today,
    });
  }
  return opened;
}

/** Neplnění splátky: půjčka a – trvá-li mezi věřitelem a dlužníkem vazalství – i vazalství. */
async function repayBreach(deps: AnnualLevyDeps, loan: Loan, day: number): Promise<void> {
  await deps.loans?.addBreach(loan.id);
  const list = await deps.vassalages.activeOf(loan.debtorHouseId);
  const v = list.find(
    (x) => x.lordHouseId === loan.creditorHouseId && x.vassalHouseId === loan.debtorHouseId,
  );
  if (v) await deps.vassalages.addBreach(v.id, 'repay', day);
}

/**
 * Splátky půjček v Odvodech (vassalage.md – Pomoc na žádost: „Splátky jako dávky“): dlužníkovi
 * s dluhem po splatnosti se 1. 11. otevře dialog `repay` (půjčka je samostatná dohoda – nezávisí
 * na vazalství); čekající dialog naroste a každý zmeškaný rok je neplnění. Rok jde ve dni dlužníka.
 * Vrací počet nových.
 */
async function openRepayDialogs(
  deps: AnnualLevyDeps,
  dayOf: PlayerDayOf,
  awaits: AwaitsSteward,
): Promise<number> {
  let opened = 0;
  for (const loan of (await deps.loans?.allActive()) ?? []) {
    const debtor = await deps.houses.byId(loan.debtorHouseId);
    if (!debtor || debtor.playerId === null || debtor.endedAt !== null) continue;
    const at = levyAt(await dayOf(debtor.playerId));
    if (!at || loan.sinceDay >= at.nov1) continue;
    const waiting = await deps.dialogs.openFor(loan.id, 'repay');
    if (waiting) {
      if (waiting.year >= at.year || awaits(waiting, at.today)) continue;
      const added = await deps.dialogs.bumpYears(waiting.key, at.year);
      for (let i = 0; i < added; i++) await repayBreach(deps, loan, levyDay(waiting.year + 1 + i));
      continue;
    }
    if (overdueDebt(loan.schedule, loan.paidKg, at.year) <= REPAY_EPSILON) continue;
    const created = await deps.dialogs.openOnce(`repay:${loan.id}:${at.year}`, {
      playerId: debtor.playerId,
      kind: 'repay',
      refId: loan.id,
      year: at.year,
      body: { loanId: loan.id, lordHouseId: loan.creditorHouseId } satisfies RepayBody,
    });
    if (!created) continue;
    opened++;
    const creditor = await deps.houses.byId(loan.creditorHouseId);
    await deps.notices.post({
      playerId: debtor.playerId,
      kind: 'levy-pending',
      payload: { lordName: creditor ? await houseName(deps, creditor) : '', years: 1, loan: true },
      gameDay: at.today,
    });
  }
  return opened;
}

/** Ves rodu pro Odvody: id, jméno, mapa (sídlo) a místní mřížka odříznutého rodu. */
interface LevyVillage {
  id: string;
  name: string;
  cell: { x: number; y: number };
  isolated: boolean;
  state: unknown;
}

/** Vsi rodu pro Odvody – jen vsi, které rod drží. */
async function houseVillages(
  deps: Pick<ShipmentDeps, 'settlements' | 'villages'>,
  playerId: string,
): Promise<LevyVillage[]> {
  const out = [];
  for (const settlement of await deps.settlements.listActive(playerId)) {
    for (const village of await deps.villages.listBySettlement(settlement.id)) {
      out.push({
        id: village.id,
        name: village.name,
        cell: settlement.worldCell ?? { x: 0, y: 0 },
        isolated: isIsolated(settlement),
        state: village.state,
      });
    }
  }
  return out;
}

/** Cílová ves dávky: `targetVillageId` z podmínek, jinak vlastní (sídelní) ves pána. */
function targetOf(v: Vassalage, lordVillageId: string | undefined): string | null {
  return v.terms.targetVillageId ?? lordVillageId ?? null;
}

/** Otevřený dialog Odvody pro rozhraní. */
export interface LevyDialogView {
  dialogId: string;
  /** `levy` – roční dávka vazalství, `repay` – řádek splátky půjčky (samostatná dohoda). */
  kind: 'levy' | 'repay' | 'trade-send' | 'fee-send' | 'tribute-send' | 'judgment';
  /**
   * U `trade-send` (obchod mezi hráči, plán – úloha 4.7) je `lordHouseId` / `lordName` druhá strana
   * obchodu a `agreed` zboží, které má hráč poslat; `vassalageId` je prázdné.
   */
  /** U `repay` prázdné (půjčka nezávisí na vazalství) – místo něj `loanId`. */
  vassalageId: string;
  loanId?: string;
  /** U `repay` dluh po splatnosti v kg obilí (zaplatit smí i jiným zbožím podle hodnoty). */
  owedKg?: number;
  lordHouseId: string;
  lordName: string;
  /** Za kolik let dialog čeká (2 = nepřišla odpověď na minulý 1. 11.). */
  years: number;
  /** Domluvená dávka za všechny čekající roky (roční dávka × `years`). */
  agreed: MacroBundle;
  /**
   * Vsi rodu s předvyplněným dílem podle přebytku; `corveeHands` = kolik lidí může ves poslat na
   * robotu (`corveeWorkers` – dospělí od 16 let, ne muži rodu), podle toho dialog ukáže lidi × dny.
   */
  villages: {
    villageId: string;
    name: string;
    suggested: MacroBundle;
    corveeHands: number;
    /**
     * Ceny řádků v mincích na trhu vsi (vassalage.md – Napřed mince) – jen u dávky a splátky;
     * dialog z nich ukáže, kolik zboží zaplatí mince (`settleLevy` jako server).
     */
    coinPrices?: LevyCoinPrices;
  }[];
  /** Herní den, kdy za hráče odvede předvyplněné správce (absence.md); bez něj dialog čeká. */
  stewardDay?: number;
}

/** Roční dialogy 1. 11., za které po lhůtě odvede správce (absence.md – Povinnosti vazala). */
const STEWARD_KINDS: readonly DialogKind[] = ['levy', 'repay', 'tribute-send'];

/** Den, kdy za hráče odpoví správce – konec lhůty od 1. 11. roku dialogu (null – nečeká na něj). */
export function levyStewardDay(dialog: Pick<Dialog, 'kind' | 'year'>): number | null {
  return STEWARD_KINDS.includes(dialog.kind)
    ? levyDay(dialog.year) + ABSENT_VASSAL.levyAnswerDays
    : null;
}

function withSteward(view: LevyDialogView, dialog: Dialog): LevyDialogView {
  const stewardDay = levyStewardDay(dialog);
  return stewardDay === null ? view : { ...view, stewardDay };
}

/**
 * Otevřené dialogy Odvody hráče s předvyplněným rozdělením po vsích (počítá se jen na vyžádání –
 * načítá stavy vsí rodu): u každé vsi menší z přebytku a z dopravy do pánovy cílové vsi.
 */
export async function levyDialogs(
  deps: LevyDeps,
  input: { playerId: string; today?: number },
): Promise<LevyDialogView[]> {
  if (input.today !== undefined) {
    // přebytek i ceny trhu (napřed mince) dne, kdy hráč odpoví – jako odpověď a správce
    const today = input.today;
    for (const village of await houseVillages(deps.shipments, input.playerId)) {
      await deps.prepareVillage(village.id, today);
    }
  }
  return dialogViews(deps, input.playerId, suggestSplit);
}

/** Předvyplnění po vsích: hráči `suggestSplit` (celé domluvené), správci `spareSplit` (co může). */
type SplitFn = typeof suggestSplit;

async function dialogViews(
  deps: LevyDeps,
  playerId: string,
  splitOf: SplitFn,
): Promise<LevyDialogView[]> {
  const out: LevyDialogView[] = [];
  const own = await houseVillages(deps.shipments, playerId);
  for (const dialog of await deps.dialogs.listOpen(playerId)) {
    if (dialog.kind === 'repay') {
      const view = await repayView(deps, dialog, own, splitOf);
      if (view) out.push(withSteward(view, dialog));
      continue;
    }
    if (isSendKind(dialog.kind)) {
      const view = await tradeView(deps, dialog, own, splitOf);
      if (view) out.push(withSteward(view, dialog));
      continue;
    }
    if (dialog.kind !== 'levy') continue;
    const v = await deps.vassalages.byId(dialog.refId);
    if (!v || v.endedAt !== null || !v.terms.tribute) continue;
    const lord = await deps.houses.byId(v.lordHouseId);
    const targetId = targetOf(v, lord?.lord?.villageId);
    const targetCell = targetId ? await cellOfVillage(deps.shipments, targetId) : null;
    const agreed = scaleBundle(v.terms.tribute, dialog.years);
    const spares = await Promise.all(
      own.map(async (village) => ({
        id: village.id,
        prices: pricesOf(village.state),
        spare: await levySpare(deps.shipments, village, targetId, targetCell),
      })),
    );
    const split = coinFirstSplit(agreed, spares, splitOf);
    const view: LevyDialogView = {
      dialogId: dialog.id,
      kind: 'levy',
      vassalageId: v.id,
      lordHouseId: v.lordHouseId,
      lordName: lord ? await houseName(deps, lord) : '',
      years: dialog.years,
      agreed,
      villages: own.map((village) => ({
        villageId: village.id,
        name: village.name,
        suggested: split[village.id] ?? bundleOfAmounts(sumBundles([])),
        corveeHands: corveeHandsOf(village.state),
        coinPrices: pricesOf(village.state),
      })),
    };
    out.push(withSteward(view, dialog));
  }
  return out;
}

/**
 * Nejvýš tolik nepřítomných vazalů obslouží správce v jednom volání úloh světa (CR 15. 12. 2026 –
 * dopočet všech jejich vsí jinak stojí smyčku vsí workeru); technická mez, ne pravidlo hry.
 */
export const ABSENT_LEVY_PLAYERS_PER_CALL = 10;

/**
 * Úloha světa (absence.md – Povinnosti vazala, když hráč nehraje): na roční Odvody (dávka, splátka,
 * tribut), na které hráč neodpověděl do konce lhůty (`ABSENT_VASSAL.levyAnswerDays` od 1. 11.),
 * odpoví formální správce rodu – potvrdí domluvené jako loni a odvede předvyplněné: u každé vsi
 * rodu menší z přebytku a z dopravy. Nemá-li na to ves, odvede, co může, a míň než domluveno je
 * neplnění jako u odpovědi hráče. Vsi rodu se nejdřív dopočítají do dneška (uspané vsi také).
 * Selže-li odeslání chybou, která se sama nespraví (cílová ves chybí…), uzavře se dialog jako
 * „nic neodvedl“ (neplnění); dohoda, která už neplatí, dialog zahodí; souběh se zkusí příště.
 * Odpověď hráče do lhůty má přednost – podmíněné uzavření dialogu pustí jen jednu. Vazal dostane
 * upozornění `levy-steward`, pán `levy-sent` se `steward`. Vrací počet odpovědí správce.
 */
export async function answerAbsentLevies(
  deps: LevyDeps,
  input: { today: number; limit?: number },
): Promise<number> {
  // lhůta i odpověď ve dni hráče, kterému dialog patří (rok dialogu je v jeho dni)
  const dayOf = playerDays(deps, input.today);
  const due = new Map<string, Dialog[]>();
  for (const kind of STEWARD_KINDS) {
    for (const dialog of await deps.dialogs.openOfKind(kind)) {
      const day = levyStewardDay(dialog);
      if (day === null || (await dayOf(dialog.playerId)) < day) continue;
      due.set(dialog.playerId, [...(due.get(dialog.playerId) ?? []), dialog]);
    }
  }
  let answered = 0;
  // po kouscích: dopočet vsí všech vazalů v jednom volání by držel smyčku workeru – zbytek příští
  // volání (`due` se počítá znovu z otevřených dialogů, odpověď z vsí dopočtených do dne vazala);
  // mez čerpá jen vazal, u kterého se něco vyřídilo – kdo čeká nebo selhal, ostatní nezablokuje
  const limit = input.limit ?? ABSENT_LEVY_PLAYERS_PER_CALL;
  let served = 0;
  await eachIsolated(due, async ([playerId, dialogs]) => {
    if (served >= limit) return;
    let progress = false;
    const today = await dayOf(playerId);
    for (const village of await houseVillages(deps.shipments, playerId)) {
      await deps.prepareVillage(village.id, today);
    }
    for (const dialog of dialogs) {
      // výhled znovu po každé odpovědi – předchozí zásilka už ze vsí odešla
      const views = await dialogViews(deps, playerId, spareSplit);
      const view = views.find((v) => v.dialogId === dialog.id);
      if (!view) {
        // dohoda už neplatí (vazalství, půjčka) – dialog zmizí, ať se nezkouší každou minutu
        await deps.dialogs.lapse(dialog.id);
        if (!progress) served++;
        progress = true;
        continue;
      }
      const answer = (split: Record<string, MacroBundle>): Promise<AnswerLevyResult> => {
        const amounts = sumBundles(Object.values(split));
        const lines = LEVY_GOODS.filter((good) => amounts[good] > 0).map((good) => ({
          good,
          amount: amounts[good],
        }));
        const answerInput = { playerId, dialogId: dialog.id, lines, split, message: null };
        return answerDialog(deps, { ...answerInput, today }, true);
      };
      let split = Object.fromEntries(view.villages.map((v) => [v.villageId, v.suggested]));
      let result = await answer(split);
      const retry = result.ok
        ? false
        : result.reason === SHIPMENT_RACE || result.reason === SHIPMENT_TARGET_TRAVELLING;
      if (!result.ok && result.reason !== DIALOG_CLOSED && !retry) {
        // chyba, která se sama nespraví (pán nemá cílovou ves, ves zanikla…): uzavřít jako
        // „nic neodvedl“ = neplnění; souběh (SHIPMENT_RACE) i cílová ves na cestě (dorazí – pošle
        // se pak, nic se neztratí ani nezapíše neplnění) se zkusí příští kolo
        split = {};
        result = await answer(split);
        if (!result.ok && result.reason !== DIALOG_CLOSED) await deps.dialogs.lapse(dialog.id);
      }
      if (!result.ok) continue;
      answered++;
      if (!progress) served++;
      progress = true;
      await deps.notices.post({
        playerId,
        kind: 'levy-steward',
        payload: {
          lordName: view.lordName,
          kind: dialog.kind,
          parts: result.parts,
          short: result.short,
          arrivesDay: result.arrivesDay,
        },
        gameDay: today,
      });
    }
  });
  return answered;
}

/** Kolik lidí může ves poslat na robotu (stav vsi v den jejího posledního spočítaného dne). */
function corveeHandsOf(state: unknown): number {
  const village = state as VillageState;
  return corveeWorkers(village, village.lastDay).length;
}

/** Řádek splátky půjčky: dluh po splatnosti a rozdělení po vsích předvyplněné podle přebytku. */
async function repayView(
  deps: LevyDeps,
  dialog: Dialog,
  own: Awaited<ReturnType<typeof houseVillages>>,
  splitOf: SplitFn,
): Promise<LevyDialogView | null> {
  const loan = await deps.loans?.byId(dialog.refId);
  if (!loan || loan.status !== 'active') return null;
  const owedKg = overdueDebt(loan.schedule, loan.paidKg, dialog.year);
  const creditor = await deps.houses.byId(loan.creditorHouseId);
  const targetCell = await cellOfVillage(deps.shipments, loan.creditorVillageId);
  const agreed = bundleOfGoods(repayAgreed(loan, dialog.year));
  const spares = await Promise.all(
    own.map(async (village) => ({
      id: village.id,
      prices: pricesOf(village.state),
      spare: await levySpare(deps.shipments, village, loan.creditorVillageId, targetCell),
    })),
  );
  const split = coinFirstSplit(agreed, spares, splitOf);
  return {
    dialogId: dialog.id,
    kind: 'repay',
    vassalageId: '',
    loanId: loan.id,
    owedKg,
    lordHouseId: loan.creditorHouseId,
    lordName: creditor ? await houseName(deps, creditor) : '',
    years: dialog.years,
    agreed,
    villages: own.map((village) => ({
      villageId: village.id,
      name: village.name,
      suggested: split[village.id] ?? bundleOfAmounts(sumBundles([])),
      corveeHands: 0,
      coinPrices: pricesOf(village.state),
    })),
  };
}

/** Domluvené zboží splátek do roku `year`; po částečné splátce jen dluh přepočtený na obilí. */
function repayAgreed(loan: Loan, year: number): MacroGoods {
  return loan.paidKg === 0
    ? dueGoods(loan.schedule, year)
    : { ...noMacroGoods(), grainKg: overdueDebt(loan.schedule, loan.paidKg, year) };
}

/** Ceny řádků Odvodů v mincích na trhu vsi (napřed mince – cena dne posledního dopočtu vsi). */
function pricesOf(state: unknown): LevyCoinPrices {
  return levyCoinPrices((state as VillageState).market);
}

/**
 * Vsi rodu, které odeslaly, v pořadí rodu (jako předvyplnění) s cenami trhu – stav po dopočtu do
 * dneška a odeslání zásilky (ceny se zásilkou nemění).
 */
async function coinSenders(
  deps: LevyDeps,
  playerId: string,
  shipping: readonly [string, MacroBundle][],
): Promise<LevyCoinSender[]> {
  const sent = new Map(shipping);
  const out: LevyCoinSender[] = [];
  for (const village of await houseVillages(deps.shipments, playerId)) {
    const bundle = sent.get(village.id);
    if (bundle) out.push({ id: village.id, bundle, prices: pricesOf(village.state) });
  }
  return out;
}

/** Body dialogu obchodu (`openTradeDialogs` v `negotiate.ts`). */
interface TradeBody {
  fromHouseId: string;
  toHouseId: string;
  toVillageId: string;
  goods: MacroBundle;
  /** Jen u rozsudku (`judgment`): dohoda obžalovaného s pánem (zápis neplnění) a pán. */
  vassalageId?: string;
  lordHouseId?: string;
}

/** Dialogy odeslání zboží druhé straně: obchod, poplatek z míru a tribut z míru (stejná odpověď). */
type SendKind = 'trade-send' | 'fee-send' | 'tribute-send' | 'judgment';
const isSendKind = (kind: string): kind is SendKind =>
  kind === 'trade-send' || kind === 'fee-send' || kind === 'tribute-send' || kind === 'judgment';

const tradeBodyOf = (dialog: Dialog): TradeBody => dialog.body as unknown as TradeBody;

/** Dialog odeslání obchodu: dohodnuté zboží, rozdělení po vsích předvyplněné podle přebytku. */
async function tradeView(
  deps: LevyDeps,
  dialog: Dialog,
  own: Awaited<ReturnType<typeof houseVillages>>,
  splitOf: SplitFn,
): Promise<LevyDialogView | null> {
  const body = tradeBodyOf(dialog);
  const partner = await deps.houses.byId(body.toHouseId);
  const targetCell = await cellOfVillage(deps.shipments, body.toVillageId);
  const spares = await Promise.all(
    own.map(async (village) => ({
      id: village.id,
      spare: await levySpare(deps.shipments, village, body.toVillageId, targetCell),
    })),
  );
  const split = splitOf(body.goods, spares);
  return {
    dialogId: dialog.id,
    kind: dialog.kind as SendKind,
    vassalageId: '',
    lordHouseId: body.toHouseId,
    lordName: partner ? await houseName(deps, partner) : '',
    years: dialog.kind === 'tribute-send' ? dialog.years : 1,
    agreed: dialog.kind === 'tribute-send' ? scaleBundle(body.goods, dialog.years) : body.goods,
    villages: own.map((village) => ({
      villageId: village.id,
      name: village.name,
      suggested: split[village.id] ?? bundleOfAmounts(sumBundles([])),
      corveeHands: 0,
    })),
  };
}

/** Zboží bez lidí a roboty jako svazek. */
function bundleOfGoods(goods: MacroGoods): MacroBundle {
  return { ...goods, people: { families: 0, men: 0, women: 0 }, laborDays: 0 };
}

/**
 * Výhled jedné vsi rodu k cílové vsi `targetId` na mapě `targetCell` (bez mapy cíle – vlastní mapa):
 * přebytek v mezi dopravy po úsecích cesty tempem výprav (`routeStages` – travel.md, Pravidla 1;
 * odříznutý rod typické mapy) a po řece (`shipmentRiver`).
 */
async function levySpare(
  deps: ShipmentDeps,
  village: LevyVillage,
  targetId: string | null,
  targetCell: { x: number; y: number } | null,
): Promise<MacroSpare> {
  const to = targetCell ?? village.cell;
  const state = village.state as VillageState;
  const stages = await routeStages(village.isolated ? {} : deps, {
    from: village.cell,
    to,
    ...(targetId !== null && targetCell ? { targetVillageId: targetId } : {}),
    home: state,
  });
  return houseSpare(
    [{ state, stages, river: shipmentRiver(deps, village.cell, to) }],
    noMacroGoods(),
  );
}

async function cellOfVillage(
  deps: Pick<ShipmentDeps, 'settlements' | 'villages'>,
  villageId: string,
): Promise<{ x: number; y: number } | null> {
  const village = await deps.villages.find(villageId);
  const settlement = village ? await deps.settlements.find(village.settlementId) : null;
  return settlement?.worldCell ? { x: settlement.worldCell.x, y: settlement.worldCell.y } : null;
}

/**
 * Výsledek odpovědi: `parts` – odvedeno z domluveného po řádcích (napřed mince – `levyParts`),
 * `short` – míň, než bylo domluveno (u splátky hodnota pod dluhem po splatnosti).
 */
export type AnswerLevyResult =
  | {
      ok: true;
      arrivesDay: number | null;
      boats?: number;
      dialog: Dialog;
      parts: LevyPart[];
      short: boolean;
    }
  | { ok: false; reason: string };

/**
 * Vazal odpoví na dialog Odvody: `split` = co pošle která ves rodu (id vsi → svazek), `lines` =
 * totéž po řádcích celkem (musí souhlasit se součtem `split`), `message` = vzkaz pánovi. Zásilky
 * jdou po jedné vsi (zámky po sobě, ne naráz) s jedinečným klíčem `levy:<dialog>:<ves>` –
 * opakování po pádu nebo dvojklik nic nezdvojí. Teprve potom se dialog podmíněně uzavře a vítěz
 * zapíše kroniku obou rodů, upozornění pánovi (co, kdy dorazí, vzkaz) a méně než domluveno
 * jako neplnění (`addBreach`). Posílat víc než domluveno smí.
 */
export function answerLevy(deps: LevyDeps, input: LevyAnswerInput): Promise<AnswerLevyResult> {
  return answerDialog(deps, input, false);
}

/** Odpověď na dialog Odvody (hráč, nebo po lhůtě formální správce za něj). */
export interface LevyAnswerInput {
  playerId: string;
  dialogId: string;
  lines: LevyAnswerLine[];
  split: Record<string, MacroBundle>;
  message: string | null;
  today: number;
}

/** `steward` – odpovídá formální správce za nepřítomného hráče (pán to vidí v upozornění). */
async function answerDialog(
  deps: LevyDeps,
  input: LevyAnswerInput,
  steward: boolean,
): Promise<AnswerLevyResult> {
  const dialog = await deps.dialogs.byId(input.dialogId);
  if (
    !dialog ||
    dialog.playerId !== input.playerId ||
    (dialog.kind !== 'levy' && dialog.kind !== 'repay' && !isSendKind(dialog.kind))
  ) {
    return { ok: false, reason: NOT_YOUR_DIALOG };
  }
  if (dialog.status !== 'open') return { ok: false, reason: DIALOG_CLOSED };
  if (input.message !== null && input.message.length > NEGOTIATION.messageMaxChars) {
    return { ok: false, reason: LEVY_MESSAGE_TOO_LONG };
  }
  if (dialog.kind === 'repay') return answerRepay(deps, dialog, input, steward);
  if (isSendKind(dialog.kind)) return answerTrade(deps, dialog, input, steward);
  const v = await deps.vassalages.byId(dialog.refId);
  if (!v || v.endedAt !== null || !v.terms.tribute) return { ok: false, reason: LEVY_ENDED };
  const vassal = await deps.houses.activeOf(input.playerId);
  if (!vassal || vassal.id !== v.vassalHouseId) return { ok: false, reason: NOT_YOUR_DIALOG };
  const lord = await deps.houses.byId(v.lordHouseId);

  const checked = await checkAnswer(deps, input);
  if (!checked.ok) return checked;
  const { shipping } = checked;

  // zboží a lidé (natrvalo) zásilkou, robota lidmi na čas (vassalage.md – Lidé a robota)
  const refs: SplitRefs = {
    goods: (villageId) => `levy:${dialog.id}:${villageId}`,
    corvee: (villageId) => `levy:${dialog.id}:${villageId}:corvee`,
  };
  const targetId = targetOf(v, lord?.lord?.villageId);
  if (shipping.length > 0 && !targetId) return { ok: false, reason: LEVY_NO_TARGET };
  const sending = await sendSplit(deps, {
    playerId: input.playerId,
    shipping,
    toVillageId: targetId ?? '',
    purpose: 'levy',
    refs,
    today: input.today,
  });
  if (!sending.ok) return sending;
  const { arrivesDay, boats } = sending;

  // dialog uzavře jediné volání – ostatní (dvojklik) dostanou DIALOG_CLOSED a nic nezdvojí
  if (!(await deps.dialogs.answer(dialog.id, 'open'))) {
    return { ok: false, reason: DIALOG_CLOSED };
  }

  // napřed mince: řádek zboží splní i mince za cenu trhu vsi (vassalage.md – Napřed mince); jen
  // co ze vsí opravdu odešlo
  const senders = await coinSenders(deps, input.playerId, sending.sent);
  const parts = levyParts(scaleBundle(v.terms.tribute, dialog.years), senders);
  const short = levyShort(parts);
  if (short) await deps.vassalages.addBreach(v.id, 'levy', input.today);
  const lordName = lord ? await houseName(deps, lord) : '';
  const vassalName = await houseName(deps, vassal);
  const sides = [lord, vassal].filter((h) => h !== null);
  await chronicleHouses(deps, sides, `levy:${dialog.id}`, {
    day: input.today,
    kind: 'levy',
    lord: lordName,
    vassal: vassalName,
    years: dialog.years,
    parts,
  });
  if (lord?.playerId) {
    await deps.notices.post({
      playerId: lord.playerId,
      kind: 'levy-sent',
      payload: {
        vassalName,
        years: dialog.years,
        // jen odeslané řádky, bez id účtů
        parts: parts.filter((p) => p.sent > 0),
        arrivesDay,
        ...(input.message ? { message: input.message } : {}),
        ...(steward ? { steward: true } : {}),
      },
      gameDay: input.today,
    });
  }
  return {
    ok: true,
    arrivesDay,
    ...(boats > 0 ? { boats } : {}),
    dialog: { ...dialog, status: 'answered' },
    parts,
    short,
  };
}

/** Klíče odeslání jedné odpovědi ze vsi: zboží a (u Odvodů) robota. */
interface SplitRefs {
  goods: (villageId: string) => string;
  corvee?: (villageId: string) => string;
}

/**
 * Pošle rozdělení odpovědi po vsích (vassalage.md – Odvody; CR 15. 12. 2026): vsi napřed dopočte
 * a všechny ověří nanečisto (`dryRun`) – chyba kterékoli vsi vrátí chybu dřív, než cokoli odejde –,
 * teprve pak posílá. Vrací, co ze vsí rodu pod klíči odpovědi opravdu odešlo (`sentSplit`), i ze
 * zásilek přerušeného dřívějšího pokusu – ty se znovu neposílají (`refId`), ani když hráč rozdělí
 * jinak.
 */
async function sendSplit(
  deps: LevyDeps,
  input: {
    playerId: string;
    shipping: readonly [string, MacroBundle][];
    toVillageId: string;
    purpose: string;
    refs: SplitRefs;
    today: number;
  },
): Promise<
  | { ok: true; arrivesDay: number | null; boats: number; sent: [string, MacroBundle][] }
  | { ok: false; reason: string }
> {
  for (const [villageId] of input.shipping) await deps.prepareVillage(villageId, input.today);
  let arrivesDay: number | null = null;
  let boats = 0;
  for (const dryRun of [true, false]) {
    const mode = dryRun ? { dryRun: true as const } : {};
    for (const [villageId, bundle] of input.shipping) {
      const goods: MacroBundle = input.refs.corvee ? { ...bundle, laborDays: 0 } : bundle;
      if (!isEmptyBundle(goods)) {
        const result = await sendShipment(deps.shipments, {
          fromVillageId: villageId,
          toVillageId: input.toVillageId,
          bundle: goods,
          purpose: input.purpose,
          refId: input.refs.goods(villageId),
          today: input.today,
          ...mode,
        });
        if (!result.ok) return { ok: false, reason: result.reason };
        if (!dryRun) {
          arrivesDay = Math.max(arrivesDay ?? 0, result.arrivesDay);
          boats += result.boats ?? 0;
        }
      }
      if (input.refs.corvee && bundle.laborDays > 0) {
        const corvee = await sendCorvee(deps.shipments, {
          fromVillageId: villageId,
          toVillageId: input.toVillageId,
          laborDays: bundle.laborDays,
          refId: input.refs.corvee(villageId),
          today: input.today,
          ...mode,
        });
        if (!corvee.ok) return { ok: false, reason: corvee.reason };
        if (!dryRun) arrivesDay = Math.max(arrivesDay ?? 0, corvee.arrivesDay);
      }
    }
  }
  return { ok: true, arrivesDay, boats, sent: await sentSplit(deps, input.playerId, input.refs) };
}

/**
 * Co ze vsí rodu pod klíči odpovědi opravdu odešlo: zboží podle uložených zásilek
 * (`bundleOfShipmentBody`), robota podle lidí, kteří na ni odešli (dny u pána).
 */
async function sentSplit(
  deps: LevyDeps,
  playerId: string,
  refs: SplitRefs,
): Promise<[string, MacroBundle][]> {
  const out: [string, MacroBundle][] = [];
  for (const village of await houseVillages(deps.shipments, playerId)) {
    const record = await deps.shipments.shipments.findByRef(refs.goods(village.id));
    const corveeRef = refs.corvee?.(village.id);
    const laborDays = corveeRef ? corveeDaysSent(village.state as VillageState, corveeRef) : 0;
    if (!record && laborDays <= 0) continue;
    const goods = record
      ? bundleOfShipmentBody(record.body)
      : { ...noMacroGoods(), people: { families: 0, men: 0, women: 0 }, laborDays: 0 };
    out.push([village.id, { ...goods, laborDays }]);
  }
  return out;
}

/** Člověkodny roboty `refId`, na které lidé ze vsi odešli (dny u pána – `dispatchCorvee`). */
function corveeDaysSent(state: Pick<VillageState, 'people'>, refId: string): number {
  return state.people.reduce((sum: number, p: Person) => {
    const away = p.away;
    if (away?.refId !== refId || away.atHostFrom === undefined) return sum;
    return sum + Math.max(0, (away.atHostUntil ?? away.atHostFrom) - away.atHostFrom);
  }, 0);
}

/** Společná kontrola odpovědi: jen vsi rodu, čísla v mezích, řádky souhlasí se součtem po vsích. */
async function checkAnswer(
  deps: LevyDeps,
  input: {
    playerId: string;
    lines: LevyAnswerLine[];
    split: Record<string, MacroBundle>;
  },
): Promise<
  { ok: true; shipping: [string, MacroBundle][]; sent: LevyAmounts } | { ok: false; reason: string }
> {
  // jen vsi rodu vazala (ne spravované cizí) a smysluplná čísla
  const own = new Set((await houseVillages(deps.shipments, input.playerId)).map((x) => x.id));
  const shipping: [string, MacroBundle][] = [];
  for (const [villageId, bundle] of Object.entries(input.split)) {
    if (isEmptyBundle(bundle)) continue;
    if (!own.has(villageId)) return { ok: false, reason: LEVY_NOT_YOUR_VILLAGE };
    const bad = checkBundle(bundle);
    if (bad) return { ok: false, reason: bad };
    shipping.push([villageId, bundle]);
  }
  const sent = sumBundles(shipping.map(([, b]) => b));
  const stated: Record<string, number> = {};
  for (const line of input.lines) stated[line.good] = (stated[line.good] ?? 0) + line.amount;
  for (const good of LEVY_GOODS) {
    if (Math.abs((stated[good] ?? 0) - sent[good]) > 1e-6) {
      return { ok: false, reason: LEVY_BAD_ANSWER };
    }
  }
  return { ok: true, shipping, sent };
}

/**
 * Odpověď na řádek splátky půjčky: pošle zboží z vsí rodu dlužníka do věřitelovy vsi (klíč
 * `repay:<dialog>:<ves>`), zapíše zaplacenou hodnotu (jiné zboží platí podle hodnoty, mince napřed
 * za cenu trhu vsi – `repaidValue`) a míň než dluh po splatnosti je neplnění (půjčka i vazalství,
 * pokud trvá).
 * Půjčka je samostatná dohoda: odpovědět lze i po vypovězení vazalství.
 */
async function answerRepay(
  deps: LevyDeps,
  dialog: Dialog,
  input: {
    playerId: string;
    lines: LevyAnswerLine[];
    split: Record<string, MacroBundle>;
    message: string | null;
    today: number;
  },
  steward: boolean,
): Promise<AnswerLevyResult> {
  const loan = await deps.loans?.byId(dialog.refId);
  if (!loan || loan.status !== 'active') return { ok: false, reason: LEVY_ENDED };
  const debtor = await deps.houses.activeOf(input.playerId);
  if (!debtor || debtor.id !== loan.debtorHouseId) return { ok: false, reason: NOT_YOUR_DIALOG };
  const checked = await checkAnswer(deps, input);
  if (!checked.ok) return checked;
  const { shipping } = checked;
  const owedKg = overdueDebt(loan.schedule, loan.paidKg, dialog.year);

  const sending = await sendSplit(deps, {
    playerId: input.playerId,
    shipping,
    toVillageId: loan.creditorVillageId,
    purpose: 'repay',
    refs: { goods: (villageId) => `repay:${dialog.id}:${villageId}` },
    today: input.today,
  });
  if (!sending.ok) return sending;
  const { arrivesDay } = sending;
  const sent = sumBundles(sending.sent.map(([, b]) => b));
  if (!(await deps.dialogs.answer(dialog.id, 'open'))) {
    return { ok: false, reason: DIALOG_CLOSED };
  }

  // napřed mince za cenu trhu vsi (vassalage.md – Napřed mince: splátky stejně jako dávky)
  const agreed = repayAgreed(loan, dialog.year);
  const senders = await coinSenders(deps, input.playerId, sending.sent);
  const paidKg = repaidValue(agreed, senders);
  await deps.loans?.pay(loan.id, paidKg, deps.shipments.now());
  const short = paidKg + REPAY_EPSILON < owedKg;
  if (short) await repayBreach(deps, loan, input.today);
  const settled = levyParts(bundleOfGoods(agreed), senders);
  const creditor = await deps.houses.byId(loan.creditorHouseId);
  if (creditor?.playerId) {
    const parts: LevyPart[] = LEVY_GOODS.filter((g) => sent[g] > 0).map((good) => ({
      good,
      sent: sent[good],
      agreed: 0,
    }));
    await deps.notices.post({
      playerId: creditor.playerId,
      kind: 'levy-sent',
      payload: {
        vassalName: await houseName(deps, debtor),
        years: dialog.years,
        parts,
        arrivesDay,
        loan: true,
        ...(input.message ? { message: input.message } : {}),
        ...(steward ? { steward: true } : {}),
      },
      gameDay: input.today,
    });
  }
  return { ok: true, arrivesDay, dialog: { ...dialog, status: 'answered' }, parts: settled, short };
}

/**
 * Odpověď na dialog obchodu (vassalage.md – Hospodářství mezi hráči): pošle zboží z vsí rodu do
 * domluvené vsi druhé strany (klíč `trade:<dialog>:<ves>`; doveze ten, kdo posílá). Celé, míň,
 * nebo nic – nic se nevynucuje; druhá strana dostane upozornění, co a kdy dorazí (a že poslal
 * míň než domluveno). Lidé ani robota v obchodu nejsou.
 */
async function answerTrade(
  deps: LevyDeps,
  dialog: Dialog,
  input: {
    playerId: string;
    lines: LevyAnswerLine[];
    split: Record<string, MacroBundle>;
    message: string | null;
    today: number;
  },
  steward: boolean,
): Promise<AnswerLevyResult> {
  const body = tradeBodyOf(dialog);
  const sender = await deps.houses.activeOf(input.playerId);
  if (!sender || sender.id !== body.fromHouseId) return { ok: false, reason: NOT_YOUR_DIALOG };
  for (const bundle of Object.values(input.split)) {
    // rozsudek smí ukládat i lidi (vrácení lidí) a poplatek z míru také (war.md – Konec války);
    // obchod a tribut jen zboží
    const withPeople = dialog.kind === 'judgment' || dialog.kind === 'fee-send';
    if (!withPeople && !isEmptyBundle(bundle) && checkAidBundle(bundle) !== null) {
      return { ok: false, reason: TRADE_REASONS.badGoods };
    }
  }
  const checked = await checkAnswer(deps, input);
  if (!checked.ok) return checked;
  const { shipping } = checked;

  const sending = await sendSplit(deps, {
    playerId: input.playerId,
    shipping,
    toVillageId: body.toVillageId,
    purpose: 'trade',
    refs: { goods: (villageId) => `${dialog.kind.replace('-send', '')}:${dialog.id}:${villageId}` },
    today: input.today,
  });
  if (!sending.ok) return sending;
  const { arrivesDay } = sending;
  const sent = sumBundles(sending.sent.map(([, b]) => b));
  if (!(await deps.dialogs.answer(dialog.id, 'open'))) {
    return { ok: false, reason: DIALOG_CLOSED };
  }

  const agreed = flattenBundle(
    dialog.kind === 'tribute-send' ? scaleBundle(body.goods, dialog.years) : body.goods,
  );
  const parts: LevyPart[] = LEVY_GOODS.filter((g) => agreed[g] > 0 || sent[g] > 0).map((good) => ({
    good,
    sent: sent[good],
    agreed: agreed[good],
  }));
  const short = LEVY_GOODS.some((g) => sent[g] < agreed[g]);
  if (dialog.kind === 'judgment' && short)
    await judgmentBreach(deps, dialog, body, sender, input.today);
  const partner = await deps.houses.byId(body.toHouseId);
  if (dialog.kind === 'tribute-send' && short && partner) {
    await tributeBreach(deps, `tribute:${dialog.id}`, sender, partner, input.today);
  }
  if (partner?.playerId) {
    await deps.notices.post({
      playerId: partner.playerId,
      kind: 'levy-sent',
      payload: {
        vassalName: await houseName(deps, sender),
        years: 1,
        // jen odeslané řádky; `short` – poslal míň, než bylo domluveno (nic se nevynucuje)
        parts: parts.filter((p) => p.sent > 0),
        arrivesDay,
        trade: true,
        ...(dialog.kind === 'judgment' ? { judgment: true } : {}),
        short,
        ...(input.message ? { message: input.message } : {}),
        ...(steward ? { steward: true } : {}),
      },
      gameDay: input.today,
    });
  }
  return { ok: true, arrivesDay, dialog: { ...dialog, status: 'answered' }, parts, short };
}

/**
 * Rozsudek splněn míň než uloženo (nebo vůbec): neplnění vůči pánovi a zápis do kronik obžalovaného
 * a pána – „Ctibor neposlechl pána“. Nic dalšího se nevynucuje (vassalage.md – Mír a spory).
 */
async function judgmentBreach(
  deps: LevyDeps,
  dialog: Dialog,
  body: TradeBody,
  defendant: House,
  today: number,
): Promise<void> {
  if (body.vassalageId) await deps.vassalages.addBreach(body.vassalageId, 'judgment', today);
  const lord = body.lordHouseId ? await deps.houses.byId(body.lordHouseId) : null;
  await chronicleHouses(deps, [defendant, ...(lord ? [lord] : [])], `judgment:${dialog.id}`, {
    day: today,
    kind: 'disobeyed',
    name: await houseName(deps, defendant),
  });
}

/**
 * Tribut z míru nesplněn celý (war.md – Konec války: „neplnění se zapíše a řešení je na hráčích“):
 * záznam do kronik obou rodů a – trvá-li mezi nimi vazalství (plátce vazal příjemce) – i neplnění
 * dohody. Nic se nevynucuje.
 */
async function tributeBreach(
  deps: AnnualLevyDeps,
  ref: string,
  payer: House,
  recipient: House,
  day: number,
): Promise<void> {
  const list = await deps.vassalages.activeOf(payer.id);
  const v = list.find((x) => x.lordHouseId === recipient.id && x.vassalHouseId === payer.id);
  if (v) await deps.vassalages.addBreach(v.id, 'levy', day);
  await chronicleHouses(deps, [payer, recipient], ref, {
    day,
    kind: 'tribute-short',
    payer: await houseName(deps, payer),
    recipient: await houseName(deps, recipient),
  });
}
