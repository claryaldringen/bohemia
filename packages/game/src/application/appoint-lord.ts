import { cellDistance } from '../domain/world/placement';
import {
  APPOINT_LORD,
  appointCandidate,
  departAppointee,
  familyAway,
  holderStamp,
  isVillageAbandoned,
  isVillageExtinct,
  withAwaitingLord,
  type VillageMail,
  type VillageState,
} from '../domain/village';
import type { HouseRepository } from './houses';
import { movingTidings, type MovingRaids } from './moving-tidings';
import type { SettlementRepository } from './settlements';
import type { VillageRecord, VillageRepository } from './villages';
import { saveVillage } from './save-village';
import { departByMail } from './village-mail';

// Dosazení vojvody do vsi bez muže rodu (seniorate.md – Ves bez muže rodu – dosazení vojvody):
// ves, která zůstala bez muže rodu (`VillageState.awaitingLord`), dostane nejstaršího vhodného
// muže z jiné vsi rodu. Postup je idempotentní a snese přerušení mezi kroky: 1. cílová ves si
// zapíše, koho čeká (`appointee`), 2. muž s rodinou odejde ze své vsi a družina jde v témže uložení
// poštou (`departByMail`) do schránky cílové vsi na den příjezdu (`ref` jedinečný – druhý zápis se
// zahodí). Opakované volání dokončí, co zbylo, a nic nezdvojí. Bez kandidáta ves čeká a zkusí se při dalším dopočtu.

export interface AppointLordDeps {
  settlements: SettlementRepository;
  villages: VillageRepository;
  houses: Pick<HouseRepository, 'activeOf'>;
  /** Stopy přepadení na mapách cesty družiny (`movingTidings`) – chybí, nese jen zprávy vsi. */
  caravans?: MovingRaids;
}

/** Kolikrát se zkusí verzovaný zápis vsi při souběžné změně. */
const SAVE_ATTEMPTS = 5;

/** Ves rodu: záznam a poloha jejího sídla na mapě světa (null – sídlo z doby před mřížkou). */
interface RodVillage {
  record: VillageRecord;
  cell: { x: number; y: number } | null;
}

/** Ves se nesimuluje – nic neposílá ani nepřijímá. */
function sleeps(state: VillageState): boolean {
  return isVillageExtinct(state) || isVillageAbandoned(state);
}

/**
 * Pošle vojvody do vsí hráče, které čekají (`awaitingLord`) a nemají vyslance. Vrací, kolik vojvodů
 * nově vyrazilo. Volající drží zámek hráče.
 */
export async function appointLords(
  deps: AppointLordDeps,
  input: { playerId: string; today: number },
): Promise<number> {
  const house = await deps.houses.activeOf(input.playerId);
  const exclude = house?.lord ? [house.lord] : [];
  const rod = await loadRod(deps, input.playerId);
  let sent = 0;
  for (const target of rod) {
    const state = target.record.state;
    if (sleeps(state) || state.journey !== undefined) continue;
    const waiting = withAwaitingLord(state).awaitingLord;
    if (!waiting) continue;
    if (waiting.appointee) {
      // vyslanec ze vsi, která rodu hráče nepatří (ves mezitím přešla – vzdání, postoupení): z cizí
      // vsi nikoho neposílat a nezapisovat do ní; ves vyslance zapomene a vybere si nového
      const home = rod.find((v) => v.record.id === waiting.appointee!.fromVillageId);
      if (home) {
        const days = APPOINT_LORD.daysPerMapStep * distance(target, home);
        await finishDeparture(deps, target, waiting.appointee.personId, days);
      } else {
        await forgetAppointee(deps, target.record.id, waiting.appointee.fromVillageId);
      }
      continue;
    }
    // vsi, odkud už někdo vyrazil v tomto průchodu, kandidát nemění (stavy se čtou znovu)
    const fresh = await loadRod(deps, input.playerId);
    const candidate = appointCandidate(
      fresh.map((v) => ({ villageId: v.record.id, state: v.record.state })),
      target.record.id,
      input.today,
      exclude,
    );
    if (!candidate) continue;
    const from = fresh.find((v) => v.record.id === candidate.villageId);
    if (!from) continue;
    const days = APPOINT_LORD.daysPerMapStep * distance(target, from);
    const claimed = await claim(deps, target.record.id, {
      fromVillageId: candidate.villageId,
      personId: candidate.personId,
      arrivesDay: input.today + days,
    });
    if (!claimed) continue;
    sent += 1;
    await finishDeparture(deps, { ...target, record: claimed }, candidate.personId, days);
  }
  return sent;
}

/** Vzdálenost sídel vsí v mapách (nejméně 1; sídlo bez polohy – 1). */
function distance(a: RodVillage, b: RodVillage): number {
  if (!a.cell || !b.cell) return 1;
  return Math.max(1, cellDistance(a.cell, b.cell));
}

/** Všechny vsi hráče s polohou jejich sídel (pořadí sídel a vsí v nich). */
async function loadRod(deps: AppointLordDeps, playerId: string): Promise<RodVillage[]> {
  const out: RodVillage[] = [];
  for (const settlement of await deps.settlements.listActive(playerId)) {
    for (const record of await deps.villages.listBySettlement(settlement.id)) {
      out.push({ record, cell: settlement.worldCell });
    }
  }
  return out;
}

/**
 * Zapíše do cílové vsi, koho čeká (i čekání starší vsi). Vrací uloženou ves, nebo null – ves se
 * mezitím změnila tak, že vyslanec už nepatří (už ho má, nečeká); souběžný zápis se zopakuje.
 */
async function claim(
  deps: AppointLordDeps,
  villageId: string,
  appointee: NonNullable<VillageState['awaitingLord']>['appointee'],
): Promise<VillageRecord | null> {
  for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt++) {
    const current = await deps.villages.find(villageId);
    if (!current) return null;
    const waiting = withAwaitingLord(current.state).awaitingLord;
    if (!waiting || waiting.appointee || !appointee) return null;
    const next: VillageState = { ...current.state, awaitingLord: { ...waiting, appointee } };
    const saved = await saveVillage(deps.villages, current, next);
    if (saved) return saved;
  }
  return null;
}

/**
 * Ves zapomene vyslance ze vsi `fromVillageId`, která rodu hráče nepatří (`awaitingLord` čeká dál
 * bez `appointee`); při dalším průchodu dostane kandidáta z rodu hráče. Verzovaný zápis.
 */
async function forgetAppointee(
  deps: AppointLordDeps,
  villageId: string,
  fromVillageId: string,
): Promise<void> {
  for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt++) {
    const current = await deps.villages.find(villageId);
    const waiting = current?.state.awaitingLord;
    if (!current || waiting?.appointee?.fromVillageId !== fromVillageId) return;
    const rest = { ...waiting };
    delete rest.appointee;
    const next: VillageState = { ...current.state, awaitingLord: rest };
    if (await saveVillage(deps.villages, current, next)) return;
  }
}

/**
 * Druhá a třetí část: muž (je-li ještě ve své vsi) s rodinou vyrazí – odejde z domova a družina se
 * se zprávami domova ke dni odchodu pošle poštou cílové vsi (`departByMail` – odchod a zpráva
 * v jednom uložení, nic se nezdvojí ani neztratí). Dorazí `days` dní po odchodu. Vyslanec
 * povýšení (`appointee.houseId` – povýšení přerušené před odchodem) jde jako povýšený
 * (`noble-arrives`), ne jako vojvoda rodu. Když už ve své vsi není, je hotovo.
 */
async function finishDeparture(
  deps: AppointLordDeps,
  target: RodVillage,
  personId: number,
  days: number,
): Promise<void> {
  const appointee = target.record.state.awaitingLord?.appointee;
  if (!appointee) return;
  await sendAppointee(deps, target.record, { ...appointee, personId }, days);
}

/**
 * Muž `appointee.personId` ze vsi `appointee.fromVillageId` odejde s rodinou do vsi `target`
 * (`departByMail`): jako vojvoda rodu (`lord-arrives`, `ref` `appoint:<cíl>:<od kdy čeká>:<ves>:<muž>`
 * – každý vyslanec svůj, i když ves mezitím vyslance zapomněla a vybrala jiného), nebo s `houseId`
 * jako povýšený (`noble-arrives`, `ref` `ennoble:<cíl>:<od kdy čeká>`). Den příjezdu = den odchodu
 * (`lastDay` vsi odkud) + `days`. Muž ve vsi není, nebo je jeho rodina pryč – nic (počká).
 */
export async function sendAppointee(
  deps: Pick<AppointLordDeps, 'villages' | 'settlements' | 'caravans'>,
  target: VillageRecord,
  appointee: { fromVillageId: string; personId: number; houseId?: string },
  days: number,
): Promise<void> {
  const since = target.state.awaitingLord?.sinceDay ?? 0;
  const { fromVillageId, personId, houseId } = appointee;
  await departByMail(deps, fromVillageId, async (source) => {
    if (!source.state.people.some((p) => p.id === personId)) return null;
    const day = source.state.lastDay;
    // muž nebo jeho rodina je pryč (výprava…) – odchod počká na další průchod, až budou doma
    if (familyAway(source.state, personId, day)) return null;
    const departure = departAppointee(source.state, day, personId, target.name);
    // zprávy domova ke dni odchodu (news.md – Pravidla 2: stěhování)
    const carried = await movingTidings(deps, source, target, day);
    const common = {
      party: departure.party,
      fromVillageId: source.id,
      ...holderStamp(target.state),
      ...carried,
    };
    const mail: VillageMail =
      houseId === undefined
        ? {
            villageId: target.id,
            day: day + days,
            ref: `appoint:${target.id}:${since}:${source.id}:${personId}`,
            body: { kind: 'lord-arrives', ...common },
          }
        : {
            villageId: target.id,
            day: day + days,
            ref: `ennoble:${target.id}:${since}`,
            body: { kind: 'noble-arrives', houseId, ...common },
          };
    return { state: departure.state, mail: [mail] };
  });
}
