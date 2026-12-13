import type { WorldClock } from '../domain/calendar';
import type { GridCell } from '../domain/village/people/world-grid';
import { ageGroupOf } from '../domain/village/people/people';
import { sameCell } from '../domain/village/people/world-grid';
import { bridgeCutAt } from '../domain/war/journey-bridge';
import { arrowsAt } from '../domain/war/journey-arrows';
import { buildingBurnAt } from '../domain/war/journey-burn';
import { churchWorkAt, type ChurchAttackWork } from '../domain/war/journey-church';
import { plunderingAt } from '../domain/war/journey-plunder';
import { journeyWrecks, type JourneyWrecks } from '../domain/war/journey-site';
import { herdOf } from '../domain/war/journey-animals';
import { waitsForService } from '../domain/war/journey-service';
import type { HerdSpecies } from '../domain/village/types';
import {
  hoursPerTick,
  inSight,
  JOURNEY,
  partyLeader,
  patrolBlocks,
  patrolKey,
  upgradeJourney,
  warSceneBattleOf,
  type BattleSide,
  type BattleState,
  type CampaignPlace,
  type JourneyParty,
  type JourneyPhase,
  type JourneyState,
  type Pos,
  type SeenCell,
  type WarSceneBattle,
} from '../domain/war';
import { mapGrid, type SightGridCache } from './map-sight';
import type { CampaignCells } from './campaigns';
import type { HouseRepository } from './houses';
import type { KnowledgeRepository } from './knowledge';
import type { JourneyRepository } from './journeys';
import { houseName } from './negotiation-chronicle';
import { fightRoster, raidRoster, type FightRoster } from './fight-roster';
import { fightSeat } from './party-presence';
import type { PatrolPoint, PatrolRepository } from './patrols';
import { findPlayerVillage, type PlayerVillagesDeps } from './player-villages';
import type { TradeSpotDeps } from './group-trade';
import type { VillageRepository } from './villages';
import { warOpponent, type WarRepository } from './wars';

// Rozkazy a pohled na výjezd vojvody (lord-control.md – Rozkazy, Na místě a návrat, Soused; plán
// 2026-11-13 – Úloha 5). Web volá tyhle use-casy; stav počítá worker, tady se jen čte kontrolní
// bod a zapisují záměry hráče.

/** Pohled hráče na vlastní běžící výjezd. */
export interface JourneyView {
  journeyId: string;
  tick: number;
  day: number;
  phase: JourneyPhase;
  /** Políčko světa, na kterém skupina je. */
  cell: GridCell;
  home: GridCell;
  /**
   * Odkud výjezd vyjel a kam se vrací – dvorec domovské vsi (`musterExpedition`); scéna od něj měří
   * odjezd a příjezd (ves nemusí stát na místě vsi krajiny).
   */
  homePos: Pos;
  men: { personId: number; lord: boolean; mounted: boolean; wounded: boolean }[];
  group: { pos: Pos; goal: CampaignPlace | null; arrived: boolean };
  /** Celé dny zbývající do automatického návratu (3, 2, 1) – jen když skupina stojí na místě. */
  waitDaysLeft: number | null;
  /** Vojvoda žije – hráč smí rozkazovat. */
  controllable: boolean;
  /**
   * Co rod ví o mapě, na které skupina je (stopa a naposled viděné stavby – Úloha 6): znalost rodu
   * sloučená s tím, co výjezd viděl teď (`mergeKnowledge`, Úloha 11) – další výjezd tak má od
   * prvního taktu na mapě stopu i stavby z dřívějších. Na domovské mapě, kterou hráč zná celou,
   * a dokud rod o mapě nic neví, null.
   */
  seen: SeenCell | null;
}

export interface JourneyReadDeps {
  journeys: Pick<JourneyRepository, 'activeOfPlayer' | 'checkpoint' | 'onCell'>;
  world: WorldClock;
  /**
   * Úložiště znalosti rodu (Úloha 11) – jeden dotaz na pohled (mapa skupiny); bez něj jen čerstvé
   * `seen` výjezdu. Stav výjezdu znalost rodu nenese – kontrolní body nerostou.
   */
  knowledge?: Pick<KnowledgeRepository, 'of'>;
  /**
   * Registr hlídek – stojící hloučky hlídek domovské vsi (`PatrolSpotView`, závora ve scéně); bez
   * něj pohled hlídky nenese. Čte se jen u výpravy, která hlídá.
   */
  patrols?: Pick<PatrolRepository, 'ofVillage'>;
  /**
   * Napadená ves a mapa nájezdu (plán 2026-12-06-groups – Úloha B4c): opevnění cílové vsi pro boj
   * nájezdu ve scéně (`ExpeditionView.raids` – hradby jako u boje tažení). Čte se jen za běžícího
   * boje nájezdu; bez nich je boj nájezdu ve scéně bez hradeb.
   */
  villages?: Pick<VillageRepository, 'find'>;
  cells?: Pick<CampaignCells, 'mapOf'>;
  /**
   * Porty ověření místa Obchodu skupiny (`tradeSpot` – táž kontrola jako příkaz `trade`; plán
   * 2026-12-11-group-trade, Úloha 6): bez nich pohled skupiny `trade` nenese.
   */
  trade?: TradeSpotDeps;
}

/**
 * Stojící hlouček hlídky, jak ho kreslí scéna (patrols.md – Co hráč vidí; plán 2026-12-05-patrols –
 * Úloha 9): bod registru hlídek – cíl směru dovnitř (`JourneyPatrolSpot.target`) a které směry
 * blokuje (u každého závora). Poplatky ani vlastní lidé do scény nejdou.
 */
export interface PatrolSpotView {
  target: Pos;
  inward: boolean;
  outward: boolean;
}

/** Hloučky hlídek v bodech registru `points` podle klíče (`patrolKey`) – pohled scény. */
export function patrolSpotViews(points: readonly PatrolPoint[]): Map<string, PatrolSpotView> {
  return new Map(
    points.map((p) => [
      p.key,
      {
        target: { x: p.target.x, z: p.target.z },
        inward: p.settings.inward.blocked,
        outward: p.settings.outward.blocked,
      },
    ]),
  );
}

/** Lidé skupiny `party` (ze všech jejích hloučků). */
export function membersOf(state: JourneyState, party: number): JourneyState['members'] {
  const groups = new Set(state.groups.filter((g) => g.party === party).map((g) => g.id));
  return state.members.filter((m) => groups.has(m.group));
}

/**
 * Hráč skupině rozkazuje – nejsou to dezertéři z hladu (`deserter` – plán 2026-12-06-groups, Úloha
 * B1) ani posel se zprávou (`messenger` – Úloha B15; po doručení nebo napadení už posel není).
 * Napadenou skupinu (`engaged`) řídí hráč v boji jako útočník (groups.md, bod 7 – Úloha B6).
 * Padlý vojvoda nevadí (Rozhodnutí plánu 12).
 */
export function controllable(party: JourneyParty): boolean {
  return party.deserter === undefined && party.messenger === undefined;
}

/** Celé dny do návratu: 3 hned po dojetí, pak 2, 1; skupina, která jede, nebo se vrací – null. */
export function waitDaysLeft(
  state: JourneyState,
  party: JourneyParty,
  world: WorldClock,
): number | null {
  if (state.phase !== 'out' || party.phase !== 'out' || party.arrivedTick === null) return null;
  // hlídka s blokováním stojí, dokud ji hráč neodvolá (plán 2026-12-05-patrols – Úloha 1)
  if (patrolBlocks(party.patrol)) return null;
  // svolaní čekají do konce služby, ne 3 dny (groups.md – 12k) – konec služby ukáže `serviceUntil`
  if (waitsForService(state, party)) return null;
  const elapsedDays = ((state.tick - party.arrivedTick) * hoursPerTick(world)) / 24;
  return Math.max(1, Math.ceil(JOURNEY.waitDays - elapsedDays));
}

/** Cizí (nebo vlastní) jezdec na mapě vsi – co o něm hostitel smí vědět. */
export interface JourneyVisitor {
  journeyId: string;
  own: boolean;
  /** Jméno vojvody. */
  leader: string;
  /** Jméno rodu (jako v panelu Rod). */
  house: string;
  tick: number;
  pos: Pos;
  /** Cíl na této mapě; jiný cíl hostitel nevidí. */
  goal: Pos | null;
  men: { lord: boolean; mounted: boolean }[];
}

export interface VisitorsDeps extends PlayerVillagesDeps {
  journeys: Pick<JourneyRepository, 'onCell' | 'checkpoint'>;
  houses: Pick<HouseRepository, 'byId' | 'activeOf'>;
  cells: CampaignCells;
  grids?: SightGridCache;
  /** Registr hlídek – závora u stojícího hloučku hlídky na mapě (`PatrolSpotView`). */
  patrols?: Pick<PatrolRepository, 'onCells'>;
  /** Války rodu hráče (`ExpeditionVisitor.atWar`); bez nich je rod v míru se všemi. */
  wars?: Pick<WarRepository, 'activeOf'>;
}

/** Skupina výpravy na mapě vsi – co o ní hostitel smí vědět (expeditions.md – Soused). */
export interface ExpeditionVisitor {
  journeyId: string;
  partyId: number;
  own: boolean;
  /** Domovská ves vlastní skupiny (id lidí platí jen v ní); cizí skupina null. */
  villageId: string | null;
  /** Jméno vůdce skupiny; beze jména null. */
  leaderName: string | null;
  /** Jméno rodu (jako v panelu Rod). */
  houseName: string;
  /**
   * Rod skupiny je ve válce s rodem hráče – pravé tlačítko na ni je Útok (groups.md – Rozhodnutí
   * Martina, bod 2); vlastní rod a mír false.
   */
  atWar: boolean;
  /**
   * Boj na této mapě, ve kterém jsou lidé hráče – napadení, nebo host boje (plán 2026-12-06-groups –
   * Úlohy A4 a A6; `warSceneBattleOf` ze strany lidí hráče) – a skupina v něm bojuje (útočník,
   * napadený i host, na kterékoli straně): scéna kreslí boj místo hloučků; jinak chybí.
   */
  fight?: WarSceneBattle;
  /** Kdo je který bojovník boje `fight` (výběr a Útok ve scéně – Úloha B6); bez boje chybí. */
  fightRoster?: FightRoster;
  tick: number;
  /**
   * Hloučky skupiny na této mapě (cíl jen u vlastní skupiny); `patrol` – hlouček stojí a hlídá
   * (bod registru hlídek – závora ve scéně je vidět i u cizí hlídky).
   */
  groups: {
    id: number;
    pos: Pos;
    goal: Pos | null;
    patrol?: PatrolSpotView;
    /**
     * Muži hloučku sekají pilíř mostu u tohoto místa (`bridgeCutAt` – i cizí skupina: hráč vidí,
     * jak mu sekají most); jinak chybí.
     */
    cutting?: Pos;
    /** Muži hloučku zapalují stavbu u tohoto místa (`buildingBurnAt` – pochodeň); jinak chybí. */
    lighting?: Pos;
    /**
     * Lidé hloučku dnes vyplenili dům (`plunderingAt` – dveře a střed domu): scéna do vzplanutí domu
     * ukazuje, jak chodí ke dveřím a zpět (plán 2026-12-09-house-plunder, Úloha 10); jinak chybí.
     */
    plundering?: { door: Pos; house: Pos };
    /**
     * Střelci hloučku dnes zapálili dům zápalnými šípy (`arrowsAt` – střed domu a počet střelců):
     * scéna do vzplanutí domu kreslí šípy s plamenem (Úloha 11); jinak chybí.
     */
    arrows?: { house: Pos; archers: number };
    /**
     * Muži hloučku u napadeného kostela (`churchWorkAt` – i cizí skupina: hráč vidí, jak mu vyrážejí
     * dveře, nesou žebřík či střílejí na střechu; plán 2026-12-10-church-attack, Úloha 10); jinak
     * chybí.
     */
    churchWork?: ChurchAttackWork;
    /**
     * Kusy dobytka hloučku – druh každého kusu (plán 2026-12-08-captives-forest-herds, Úloha 15):
     * scéna je kreslí v šiku za hloučkem, i cizí stádo bez pasáka (hráč k němu pošle člověka –
     * groups.md, řádky 49 a 54). Bez kusů chybí.
     */
    animals?: HerdSpecies[];
  }[];
  people: {
    /** Id osoby v její vsi – jen u vlastní skupiny; cizí id hostitel nezná (null). */
    personId: number | null;
    /** Hlouček (`groups[].id`), ve kterém člověk na této mapě je. */
    group: number;
    lord: boolean;
    mounted: boolean;
    /** Vede koně za uzdu. */
    led: boolean;
    female: boolean;
    child: boolean;
    /**
     * Zajatec skupiny (Úloha 6 plánu 2026-12-08-captives-forest-herds) – scéna ho kreslí s pouty
     * (i u cizí skupiny); `personId` je pak null. Chybí – vlastní člověk skupiny.
     */
    captive?: true;
  }[];
  /**
   * Co výprava ve vsi hráče zničila a ves se to dozví až další herní den (`journeyWrecks`; groups.md
   * – 31–35): přeseknuté mosty, hořící obydlí, kostely se zapálenou střechou, hořící ohrady a modly a prolomené úseky – scéna je ukáže hned. Výprava, která něco zničila,
   * je ve výsledku i mimo dohled – pak bez hloučků a lidí. Jinak chybí.
   */
  wrecks?: JourneyWrecks;
}

/**
 * Skupiny výprav na mapě vsi `villageId` hráče. Hostitel vidí skupinu, když vidí aspoň jeden její
 * hlouček na této mapě (`inSight`: 150 m, v lese 50 m, lidmi a domy vsi); vlastní skupiny vidí
 * vždy. Ve výsledku jsou jen hloučky na této mapě a lidé v nich. Ves jiného hráče: prázdno.
 */
export async function expeditionVisitorsOn(
  deps: VisitorsDeps,
  input: { playerId: string; villageId: string },
): Promise<ExpeditionVisitor[]> {
  // napřed levně: vlastník a políčko z otisku vsi a sídla (bez stavu vsi), pak seznam jezdců na mapě
  const [stamp] = await deps.villages.stampsOfVillages([input.villageId]);
  const settlement = stamp ? await deps.settlements.find(stamp.settlementId) : null;
  if (!settlement || settlement.ownerId !== input.playerId || !settlement.worldCell) return [];
  const cell: GridCell = { x: settlement.worldCell.x, y: settlement.worldCell.y };
  const states = await statesOnCell(deps, cell);
  if (states.length === 0) return [];
  // stav vsi (domy a den pro dohled) jen když je co ověřovat – cizí skupina na mapě
  const foreign = states.some((s) => s.playerId !== input.playerId);
  const own = foreign ? await findPlayerVillage(deps, input) : null;
  if (foreign && !own) return [];
  const eyes = own
    ? own.village.state.dwellings.map((d) => ({ x: d.position.x, z: d.position.z }))
    : [];
  const grid = own ? await mapGrid(deps, cell, own.village.state.lastDay) : null;
  return visitorsOf(deps, {
    playerId: input.playerId,
    cell,
    states,
    eyes,
    grid,
    villageId: input.villageId,
  });
}

/**
 * Skupiny výprav na mapě `cell` pro hráče se skupinou na ní (cizí mapa za skupinou – plán
 * 2026-12-06-groups – Úloha A4): vlastní skupiny vždy, cizí, když je vidí některý hlouček hráče na
 * té mapě (`inSight` jako u vsi, očima jsou jen hloučky – domy cizí mapy hráči nepatří). Skupina,
 * která útočí na lidi hráče, je vidět vždy (s bojem). Hráč bez skupiny na mapě: prázdno.
 */
export async function expeditionVisitorsOnCell(
  deps: VisitorsDeps,
  input: { playerId: string; cell: GridCell },
): Promise<ExpeditionVisitor[]> {
  const { playerId, cell } = input;
  const states = await statesOnCell(deps, cell);
  const mine = states.filter((s) => s.playerId === playerId);
  const eyes = mine.flatMap((s) =>
    s.groups
      .filter(
        (g) =>
          sameCell(g.cell, cell) &&
          s.members.some((m) => m.group === g.id && m.status === 'active'),
      )
      .map((g) => ({ x: g.pos.x, z: g.pos.z })),
  );
  const [first] = mine;
  if (first === undefined || eyes.length === 0) return [];
  const foreign = states.some((s) => s.playerId !== playerId);
  const grid = foreign ? await mapGrid(deps, cell, first.day) : null;
  return visitorsOf(deps, { playerId, cell, states, eyes, grid });
}

/** Kontrolní body výprav s hloučkem na mapě `cell` (převedené `upgradeJourney`). */
async function statesOnCell(
  deps: Pick<VisitorsDeps, 'journeys'>,
  cell: GridCell,
): Promise<JourneyState[]> {
  const states: JourneyState[] = [];
  for (const id of await deps.journeys.onCell(cell)) {
    const point = await deps.journeys.checkpoint(id);
    if (point) states.push(upgradeJourney(point.state));
  }
  return states;
}

/** Rody ve válce s rodem hráče (`warOpponent`); bez rodu nebo bez úložiště válek nikdo. */
async function enemyHousesOf(deps: VisitorsDeps, playerId: string): Promise<Set<string>> {
  const house = deps.wars ? await deps.houses.activeOf(playerId) : null;
  if (!house || !deps.wars) return new Set();
  return new Set((await deps.wars.activeOf(house.id)).map((w) => warOpponent(w, house.id)));
}

/**
 * Cizí boje na mapě `cell`, ve kterých má hráč lidi (Úlohy A4 a A6): napadená skupina (strana
 * obránce), nebo host boje (jeho strana) – klíč `<výprava>:<boj>`; k nim běžící nájezd na ves
 * hráče `villageId` na mapě (strana obránce, klíč `<výprava>:raid:<nájezd>`). Vlastní boje hráče
 * ukazuje pohled jeho výpravy (`ExpeditionView.fights`).
 */
function fightSides(
  states: readonly JourneyState[],
  playerId: string,
  cell: GridCell,
  villageId?: string,
): Map<string, { battle: BattleState; day: number; side: BattleSide; roster: FightRoster }> {
  const out = new Map<
    string,
    { battle: BattleState; day: number; side: BattleSide; roster: FightRoster }
  >();
  for (const state of states) {
    if (state.playerId === playerId) continue;
    for (const f of state.fights ?? []) {
      if (!sameCell(f.cell, cell)) continue;
      const side =
        f.target.playerId === playerId
          ? 'defend'
          : f.guests?.find((g) => g.playerId === playerId)?.side;
      if (side) {
        const roster = fightRoster(state, f, playerId);
        out.set(`${state.id}:${f.id}`, { battle: f.battle, day: state.day, side, roster });
      }
    }
    // nájezd na ves hráče na této mapě, dokud boj běží: útočníci jsou bojovníci boje, ne hosté –
    // scéna je jinak kreslí dvakrát (boj nájezdu z `warSceneFor` i hloučky hostů)
    for (const raid of state.raids ?? []) {
      const battle = raid.battle;
      if (villageId === undefined || raid.target.villageId !== villageId) continue;
      if (!battle || battle.outcome !== 'ongoing' || !sameCell(raid.target.cell, cell)) continue;
      const roster = raidRoster(state, raid, playerId, playerId);
      out.set(`${state.id}:raid:${raid.id}`, { battle, day: state.day, side: 'defend', roster });
    }
  }
  return out;
}

/**
 * Skupiny výprav `states` na mapě `cell`, jak je vidí hráč: vlastní celé, cizí jen hloučky
 * v dohledu očí `eyes` (`inSight` po mřížce `grid`) – a skupina, která bojuje s lidmi hráče, celá.
 */
async function visitorsOf(
  deps: VisitorsDeps,
  input: {
    playerId: string;
    cell: GridCell;
    states: readonly JourneyState[];
    eyes: readonly Pos[];
    grid: Awaited<ReturnType<typeof mapGrid>> | null;
    /** Ves hráče na mapě – co v ní výprava zničila (`wrecks`); cizí mapa chybí. */
    villageId?: string;
  },
): Promise<ExpeditionVisitor[]> {
  const { playerId, cell, states, eyes, grid, villageId } = input;
  // hlídky na mapě jen, stojí-li tu některá skupina, která hlídá
  const patrolling = states.some((s) => s.parties.some((p) => patrolBlocks(p.patrol)));
  const spots =
    patrolling && deps.patrols ? patrolSpotViews(await deps.patrols.onCells([cell])) : null;
  const enemies = states.some((s) => s.playerId !== playerId)
    ? await enemyHousesOf(deps, playerId)
    : new Set<string>();
  const sides = fightSides(states, playerId, cell, villageId);
  const visitors: ExpeditionVisitor[] = [];
  for (const state of states) {
    const mine = state.playerId === playerId;
    const house = await deps.houses.byId(state.houseId);
    const found = villageId === undefined ? null : journeyWrecks(state, villageId);
    const wrecks =
      found &&
      found.bridges.length +
        found.burning.length +
        (found.churches?.length ?? 0) +
        (found.structures?.length ?? 0) +
        (found.breaches?.length ?? 0) +
        (found.gatesShut ? 1 : 0) >
        0
        ? found
        : null;
    const before = visitors.length;
    for (const party of state.parties) {
      // boj na této mapě, ve kterém jsou lidé hráče a skupina v něm bojuje – ze strany lidí hráče
      const seat = fightSeat(state, party);
      const raid = (state.raids ?? []).find((r) => r.parties.includes(party.id));
      const fought =
        (seat ? sides.get(`${seat.journeyId}:${seat.fightId}`) : undefined) ??
        (raid ? sides.get(`${state.id}:raid:${raid.id}`) : undefined);
      const fight = fought ? warSceneBattleOf(fought.battle, fought.day, fought.side) : null;
      // hlouček v domě, v lese či v kostele nevidí nikdo – ani hráč, ukáže ho panel domu, odznak lesa
      // a panel kostela (groups.md, řádky 41–45 a 55)
      const seen = state.groups.filter(
        (g) =>
          g.party === party.id &&
          g.inside === undefined &&
          sameCell(g.cell, cell) &&
          (mine || fight !== null || eyes.some((e) => inSight(grid, e, g.pos))),
      );
      if (seen.length === 0) continue;
      const ids = new Set(seen.map((g) => g.id));
      const active = membersOf(state, party.id).filter((m) => m.status === 'active');
      const leaderName = partyLeader(active.filter((m) => m.captive === undefined))?.name ?? null;
      visitors.push({
        journeyId: state.id,
        partyId: party.id,
        own: mine,
        villageId: mine ? state.home.villageId : null,
        leaderName,
        houseName: house ? await houseName(deps, house) : (leaderName ?? ''),
        atWar: !mine && enemies.has(state.houseId),
        ...(fight && fought ? { fight, fightRoster: fought.roster } : {}),
        tick: state.tick,
        groups: seen.map((g) => {
          const patrol = spots?.get(patrolKey(state.id, g.id));
          const cutting = bridgeCutAt(state, g);
          const lighting = buildingBurnAt(state, g);
          const plundering = plunderingAt(state, g);
          const arrows = arrowsAt(state, g);
          const churchWork = churchWorkAt(state, g);
          const animals = herdOf(state, g.id).map((a) => a.species);
          return {
            id: g.id,
            pos: { ...g.pos },
            // cíl jen u vlastní skupiny – o cizí smí hostitel znát jen jméno a rod
            goal: mine && g.goal && sameCell(g.goal.cell, cell) ? { ...g.goal.pos } : null,
            ...(patrol ? { patrol } : {}),
            ...(cutting ? { cutting } : {}),
            ...(lighting ? { lighting } : {}),
            ...(plundering ? { plundering } : {}),
            ...(arrows ? { arrows } : {}),
            ...(churchWork ? { churchWork } : {}),
            ...(animals.length > 0 ? { animals } : {}),
          };
        }),
        people: active
          .filter((m) => ids.has(m.group))
          .map((m) => ({
            // zajatce výběr čísla neadresuje – čísla lidí se mezi vsemi opakují (Úloha 6)
            personId: mine && m.captive === undefined ? m.ref.personId : null,
            group: m.group,
            lord: m.lord,
            mounted: m.mounted,
            led: m.horse === 'led',
            female: m.female === true,
            child: m.bornDay !== undefined && ageGroupOf(m.bornDay, state.day) === 'child',
            ...(m.captive === undefined ? {} : { captive: true as const }),
          })),
        ...(wrecks ? { wrecks } : {}),
      });
    }
    // zničené je vidět, i když útočníci nejsou – jen zánik, bez hloučků a lidí
    const first = state.parties[0];
    if (wrecks && visitors.length === before && first) {
      visitors.push({
        journeyId: state.id,
        partyId: first.id,
        own: mine,
        villageId: mine ? state.home.villageId : null,
        leaderName: null,
        houseName: house ? await houseName(deps, house) : '',
        atWar: !mine && enemies.has(state.houseId),
        tick: state.tick,
        groups: [],
        people: [],
        wrecks,
      });
    }
  }
  return visitors;
}
