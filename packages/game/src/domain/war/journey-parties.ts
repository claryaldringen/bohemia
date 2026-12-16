import type { BattleState } from './battle';
import { cloneData } from '../village/core/clone';
import { ageYears } from '../village/people/people';
import { directionBetween, sameCell, type GridCell } from '../village/people/world-grid';
import { HUNT } from '../village/rules/rules-wildlife';
import type { Pen, VillageState } from '../village/types';
import { commandFighter, type BattleSide, type Fighter } from './battle';
import { cellKey, gridOf, type TickContext, type TickOut } from './tick-context';
import type { CampaignPlace } from './war-types';
import { dropHunters } from './hunt-fight';
import { joinCarts, moveCarts } from './journey-carts';
import { homeVillage, horseWorkTicks, pickGroom, riderHorse, sendHorse } from './journey-horses';
import { killCaptive } from './journey-captives';
import {
  addHome,
  homeOf,
  homeVillageIds,
  isCaptive,
  memberHomeId,
  memberKey,
  sendPartyHome,
  villageOfPerson,
} from './journey-homes';
import { forestDoorFor, forestRegionAt } from './forest-regions';
import {
  buildingAtHand,
  churchDoorOf,
  exitGroups,
  houseAtHand,
  houseDoor,
  insideGroupIds,
  sameInside,
} from './journey-inside';
import { houseVillageOn } from './journey-settle';
import { disarm } from './journey-disarm';
import { huntHome, joinHunt, leaveHunt, quarryOut, startHunt } from './journey-hunt';
import type {
  DefendLeave,
  EnterTarget,
  FightRef,
  FightTarget,
  JourneyCartLoad,
  JourneyFight,
  PartyTarget,
  HorseWork,
  JourneyCommand,
  JourneyGroup,
  JourneyMember,
  JourneyOrder,
  JourneyParty,
  JourneyRecruit,
  JourneyState,
} from './journey-types';
import type { Pos } from './march-grid';
import { addHerders, animalDrive, driveAnimals } from './journey-animals';
import { sendGroup } from './movement';
import { inFight } from './orders';
import { cleanPatrolSettings, patrolBlocks, validPatrolSettings } from './patrol-types';
import { addLootArms, applyQuivers } from './journey-quiver';
import { WAR } from './rules-war';
import { setFire } from './journey-set-fire';
import { takeAtVillage } from './journey-take';
import { tradeAtVillage } from './journey-trade';
import { edgeCrossing } from './world-route';

// Skupiny výpravy (expeditions.md – Výběr a skupina, Rozkazy; plán 2026-11-14 – Rozhodnutí 2 a 3):
// rozkaz nese id lidí, ne id skupiny – krok podle nich skupiny dělí a spojuje a nové lidi ze vsi
// přidá. Skupina (`JourneyParty`) je výběr hráče s jedním rozkazem a lhůtou, hlouček
// (`JourneyGroup`) lidé jedné skupiny na jednom místě. Funkce mutují stav taktu (kopii, kterou
// `journeyTick` zahodí, chybí-li data) a jsou deterministické – žádná náhoda ani čas.

/**
 * Vůdce skupiny (expeditions.md – Koně mimo ves: upozornění nesou jméno vůdce; návrh Clauda):
 * vojvoda, jinak nejstarší muž, jinak nejstarší člen (`bornDay`, chybí = nejmladší), při shodě
 * nižší id osoby. Z `members` tak, jak jsou – živé předá volající.
 */
export function partyLeader(members: readonly JourneyMember[]): JourneyMember | undefined {
  let leader: JourneyMember | undefined;
  for (const m of members) if (leader === undefined || leads(m, leader)) leader = m;
  return leader;
}

/** Má `a` přednost před `b` ve vedení skupiny? */
function leads(a: JourneyMember, b: JourneyMember): boolean {
  if (a.lord !== b.lord) return a.lord;
  if ((a.female === true) !== (b.female === true)) return a.female !== true;
  const bornA = a.bornDay ?? Infinity;
  const bornB = b.bornDay ?? Infinity;
  if (bornA !== bornB) return bornA < bornB;
  return a.ref.personId < b.ref.personId;
}

/**
 * Příkaz v taktu (`stepJourney` ho volá pro každý záměr v pořadí `seq`): rozkaz lidem (`order`),
 * odvolání domů (`recall`), Osedlat (`saddle`), Sesednout (`dismount`), lov vsi (`hunt` –
 * `startHunt`, honci vyjdou v tomto taktu; běží-li jiný lov, nic), útok na zvíře (`strike`),
 * nastavení hlídání (`patrol` – `setPatrol`), ztráty skupiny v boji s vojskem či jinou výpravou
 * (`army-losses` – `armyLosses`), Útok na skupinu jiné výpravy (`attack` – `attackPeople`),
 * napadení skupiny jinou výpravou (`engaged` – `engage`), propuštění po boji (`released` –
 * `release`) a rozkaz hráče jeho lidem v boji této výpravy (`defend` – `defendPeople`, hráč záměru
 * `byPlayer`; Úloha B6). Rozkazy hráče platí jen pro skupiny bez `engaged`, `recall` pro všechny. `ctx` je
 * svět taktu pro příkazy, které čtou ves (koně
 * a vesničan); `out` dostane znalost map hloučků, které příkaz zastavil (zastavení je dojetí),
 * a události do vsi (`journey-horse`, `hunt-leave`).
 */
export function applyCommand(
  s: JourneyState,
  command: JourneyCommand,
  ctx: TickContext,
  out: TickOut,
  byPlayer: string = s.playerId,
): void {
  switch (command.kind) {
    case 'recall':
      recall(s, command.cells);
      break;
    case 'order':
      addHome(s, command.home);
      if (command.fight !== undefined) orderAfterFight(s, command, command.fight, out);
      else orderPeople(s, command, out);
      break;
    case 'saddle':
      addHome(s, command.home);
      saddle(s, command, ctx, out);
      break;
    case 'dismount':
      dismount(s, command, ctx);
      break;
    case 'disarm':
      disarm(s, chosenMembers(s, command.people));
      break;
    case 'hunt':
      addHome(s, command.home);
      startHunt(s, command.start, s.tick, command.home?.villageId);
      break;
    case 'strike':
      addHome(s, command.home);
      strike(s, command, out);
      break;
    case 'patrol':
      setPatrol(s, command);
      break;
    case 'trade':
      tradeAtVillage(s, command, chosenMembers(s, command.people), ctx, out);
      break;
    case 'take-goods':
      takeAtVillage(s, command, chosenMembers(s, command.people), ctx, out);
      break;
    case 'army-losses':
      armyLosses(s, command, out);
      break;
    case 'attack':
      addHome(s, command.home);
      if (command.fight !== undefined) orderAfterFight(s, command, command.fight, out);
      else attackPeople(s, command, out);
      break;
    case 'engaged':
      engage(s, command, out);
      break;
    case 'released':
      release(s, command, out);
      break;
    case 'defend':
      defendPeople(s, command, byPlayer, out);
      break;
    case 'enter':
      if (command.target.kind === 'house') enterHouse(s, command, command.target, ctx, out);
      else if (command.target.kind === 'church') {
        addHome(s, command.home);
        enterChurch(s, command, command.target, ctx, out);
      } else {
        addHome(s, command.home);
        enterForest(s, command, command.target, ctx, out);
      }
      break;
    case 'exit':
      exitGroups(s, command, s.tick, ctx, out);
      break;
    case 'set-fire':
      setFire(s, command, ctx, out);
      break;
    case 'surrender':
      // Pobít / Odvést / Nechat zaniká (groups.md, řádek 40 – vzdaní jsou zajatci; plán
      // 2026-12-08-captives-forest-herds, Úloha 5): příkaz se zahodí, volbu `surrendered` čtou jen
      // starší body, které ji už mají
      break;
  }
}

/** Týž boj (výprava a id boje). */
function sameFight(a: FightRef, b: FightRef): boolean {
  return a.journeyId === b.journeyId && a.fightId === b.fightId;
}

/**
 * Napadení (groups.md – Rozhodnutí plánu 9 a 10; plán 2026-12-06-groups – Úloha A2): lidé skupiny
 * `party` bojují jako obránci v boji `by` jiné výpravy – skupina dostane `engaged`, zastaví
 * (`stopRest`), lov opustí (`leaveHunt`), vlastní útok skončí a z vlastních bojů odejde
 * (`leaveFights`; boj, ve kterém pak nezbude žádná její skupina, skončí `withdrawn` a doručí se
 * jako každý konec – i boj proti tomu, kdo ji napadl). Rozkazy hráče jejím lidem neplatí
 * (`chosenMembers`) a čekání neběží, dokud nepřijde `released` téhož boje. Skupina, která už
 * napadená je, si nechá první boj (souběh dvou útoků – návrh Clauda); neznámá skupina – nic.
 * Skupina, která se k cizímu boji přidala (`side` – útočníci, groups.md, bod 30; Úloha A6), je v něm
 * stejně: stojí a poslouchá až po `released`.
 */
function engage(
  s: JourneyState,
  command: Extract<JourneyCommand, { kind: 'engaged' }>,
  out: TickOut,
): void {
  const party = s.parties.find((p) => p.id === command.party);
  if (party === undefined || party.engaged !== undefined) return;
  party.engaged = {
    journeyId: command.by.journeyId,
    fightId: command.by.fightId,
    ...(command.side === 'attack' ? { side: 'attack' as const } : {}),
  };
  leaveHunt(s, party.id);
  delete party.attack;
  delete party.joining;
  delete party.guardAt;
  leaveFights(s, party);
  stopRest(s, party, out);
}

/**
 * Propuštění po boji (groups.md – Rozhodnutí plánu 7; Review Focus 5): platí jen skupině napadené
 * bojem `by` – `engaged` zmizí a její hloučky na mapě `at` stojí na místě, kde obránci stáli na
 * konci boje (úsek se spočte znovu; stojící hloučky na stejném místě splynou). Skupina venku
 * stojí a čeká od tohoto taktu; zlomení obránci (`army-losses` s `turnHome` před ním) jdou domů
 * odtud. Propuštění jen některých (`left` – z boje odešli rozkazem hráče, Úloha B6) – `leaveFight`.
 * Opakované či cizí propuštění – nic.
 */
function release(
  s: JourneyState,
  command: Extract<JourneyCommand, { kind: 'released' }>,
  out: TickOut,
): void {
  const party = s.parties.find((p) => p.id === command.party);
  if (party?.engaged === undefined || !sameFight(party.engaged, command.by)) return;
  if (command.left !== undefined) {
    leaveFight(s, party, command.left, command.at, out);
    return;
  }
  const then = party.engaged.then ?? [];
  delete party.engaged;
  const at = command.at;
  if (at !== null) {
    for (const g of s.groups) {
      if (g.party !== party.id || !sameCell(g.cell, at.cell)) continue;
      g.pos = { x: at.pos.x, z: at.pos.z };
      g.leg = null;
    }
    mergeGroups(s, party.id, (a, b) => a.arrived && b.arrived && samePlace(a, b));
  }
  if (party.phase === 'out') party.arrivedTick = s.tick;
  // rozkazy, které boj nestihl přijmout – jen lidem, kteří ve skupině do konce boje zůstali
  const groups = new Set(s.groups.filter((g) => g.party === party.id).map((g) => g.id));
  const stayed = new Set(s.members.filter((m) => groups.has(m.group)).map((m) => m.ref.personId));
  for (const { people, order } of then) {
    const mine = people.filter((id) => stayed.has(id));
    if (mine.length === 0) continue;
    if (order.kind === 'assault') {
      attackPeople(s, { kind: 'attack', target: order.target, people: mine }, out);
    } else orderPeople(s, { kind: 'order', order, people: mine }, out);
  }
}

/**
 * Rozkaz lidem, kteří byli při jeho zadání v cizím boji (`order` či `attack` s `fight`): kdo je v tom boji
 * pořád zapojený, provede ho po propuštění (`engaged.then`; novější rozkaz týmž lidem starší
 * nahradí) – pokud ho dřív nevyvede sám boj (`released.left`). Ostatní ho provedou hned.
 */
function orderAfterFight(
  s: JourneyState,
  command: Extract<JourneyCommand, { kind: 'order' | 'attack' }>,
  by: FightRef,
  out: TickOut,
): void {
  const order: DefendLeave =
    command.kind === 'order' ? command.order : { kind: 'assault', target: command.target };
  const wanted = new Set(command.people ?? []);
  for (const party of s.parties) {
    if (party.engaged === undefined || !sameFight(party.engaged, by)) continue;
    const groups = new Set(s.groups.filter((g) => g.party === party.id).map((g) => g.id));
    const people = s.members
      .filter((m) => m.status === 'active' && !isCaptive(m) && groups.has(m.group))
      .map((m) => m.ref.personId)
      .filter((id) => wanted.has(id));
    if (people.length === 0) continue;
    const older = (party.engaged.then ?? [])
      .map((t) => ({ ...t, people: t.people.filter((id) => !people.includes(id)) }))
      .filter((t) => t.people.length > 0);
    party.engaged.then = [...older, { people, order: cloneData(order) }];
  }
  if (chosenMembers(s, command.people).length === 0) return;
  if (command.kind === 'order') orderPeople(s, command, out);
  else attackPeople(s, command, out);
}

/**
 * Lidé `left.people` skupiny `party` v cizím boji odešli z boje rozkazem hráče (Úloha B6 – jako
 * útočník Jdi / Domů / Přes okraj, `orderPeople`): živí z nich tvoří vlastní skupinu (`gatherParty`;
 * celá skupina – `engaged` zmizí), její hloučky na mapě `at` stojí tam, kde z boje odešli, a dostane
 * rozkaz `left.order` (`orderParty`; nesousední políčko či mapa mimo místní mřížku – stojí), nebo cíl
 * Útoku (`assault` – `aimAt`, jako útočník, který z boje odejde Útokem na jiný cíl). Ostatní
 * lidé skupiny jsou v boji dál. Pozdější doručení téhož – nikdo z nich už ve skupině není, nic.
 */
function leaveFight(
  s: JourneyState,
  party: JourneyParty,
  left: { people: number[]; order: DefendLeave },
  at: { cell: GridCell; pos: Pos } | null,
  out: TickOut,
): void {
  const ids = new Set(left.people);
  const groups = new Set(s.groups.filter((g) => g.party === party.id).map((g) => g.id));
  const chosen = s.members.filter(
    (m) => m.status === 'active' && groups.has(m.group) && ids.has(m.ref.personId),
  );
  if (chosen.length === 0) return;
  const target = gatherParty(s, chosen, [], out);
  delete target.engaged;
  for (const g of s.groups) {
    if (g.party !== target.id || at === null || !sameCell(g.cell, at.cell)) continue;
    g.pos = { x: at.pos.x, z: at.pos.z };
    g.leg = null;
  }
  mergeGroups(s, target.id, (a, b) => a.arrived && b.arrived && samePlace(a, b));
  const leader = partyLeader(chosen)!;
  const from = s.groups.find((g) => g.id === leader.group)!;
  const order = left.order;
  if (order.kind === 'assault') {
    aimAt(s, target, order.target, out);
    return;
  }
  if (
    (order.kind === 'cross' && directionBetween(from.cell, order.cell) === null) ||
    leavesLocalMap(s, order)
  ) {
    if (target.phase === 'out') target.arrivedTick = s.tick;
    return;
  }
  orderParty(s, target, order, { cell: { ...from.cell }, pos: { ...from.pos } });
}

/**
 * Útok (groups.md – Rozhodnutí plánu 1–4, 8; `journey-fight.ts`): vybraní (`chosenMembers`) a noví
 * lidé ze vsi tvoří skupinu jako rozkaz (`gatherParty`), ta zastaví (`stopRest`) a dostane cíl
 * `attack` – krok taktu ji pošle k cíli a v dohledu otevře boj; čekání neběží (`arrivedTick` null).
 * Kdo útočí na zvíře, lov opustí (`quitHunt`), kdo bojuje jinde, z boje odejde (`leaveFights`).
 * Lidé, jejichž skupina s týmž cílem už bojuje, se nedělí – klik na člověka cíle (`personId`) jim
 * dá jeho jako cíl (`chooseFoe`). Stejně lidé, jejichž skupina už vede nájezd na cílovou ves: z něj
 * neodejdou a klik na vesničana v boji (`VillageTarget.personId`) jim dá jeho jako cíl (`strikeFoe`).
 * Útok na vlastní výpravu se zahodí – noví lidé ze vsi už odešli, stojí doma v nové skupině
 * (`standAtHome`); klik na vlastního zajatce (`personId` a ves cíle) ho zabije (`killCaptive` –
 * Úloha 4 plánu 2026-12-08-captives-forest-herds).
 */
function attackPeople(
  s: JourneyState,
  command: Extract<JourneyCommand, { kind: 'attack' }>,
  out: TickOut,
): void {
  const t = command.target;
  const fresh = freshMembers(s, command.recruits ?? []);
  if (t.kind === 'party' && t.journeyId === s.id) {
    // Útok na vlastního zajatce ho zabije bez boje (groups.md, řádek 40 – návrh Clauda; Úloha 4)
    if (t.personId !== undefined) killCaptive(s, t.personId, t.villageId, out);
    standAtHome(s, fresh, out);
    return;
  }
  const chosen = chosenMembers(s, command.people);
  let rest = chosen;
  if (t.kind === 'party') {
    const partyOfGroup = new Map(s.groups.map((g) => [g.id, g.party]));
    const fighting = new Set(
      (s.fights ?? []).flatMap((f) => (seatSide(s, f, t) === 'defend' ? f.parties : [])),
    );
    const busy = chosen.filter((m) => fighting.has(partyOfGroup.get(m.group)!));
    if (t.personId !== undefined)
      chooseFoe(s, busy, { journeyId: t.journeyId, personId: t.personId });
    rest = chosen.filter((m) => !busy.includes(m));
  } else if (
    t.kind === 'bridge' ||
    t.kind === 'building' ||
    t.kind === 'church' ||
    t.kind === 'structure'
  ) {
    // most (bridges.md – Zničení ve válce), stavba (groups.md – 31–35), kostel (55–56) a dřevěná
    // stavba (plán 2026-12-10-wooden-fire): všichni vybraní jdou
  } else if (t.kind === 'caravan') {
    // lidé, jejichž skupina už karavanu přepadla, z boje neodejdou (Úloha B14)
    const raid = (s.caravanRaids ?? []).find((r) => r.key === t.key && r.battle !== undefined);
    const partyOfGroup = new Map(s.groups.map((g) => [g.id, g.party]));
    rest = raid ? chosen.filter((m) => !raid.parties.includes(partyOfGroup.get(m.group)!)) : chosen;
  } else {
    // lidé, jejichž skupina už vede nájezd na tu ves, z něj neodejdou: Útok na vesničana – napadnou
    // ho (řízení mužů v nájezdu, groups.md – bod 7), bez vesničana bojují dál sami
    const raid = (s.raids ?? []).find((r) => r.target.villageId === t.villageId);
    const partyOfGroup = new Map(s.groups.map((g) => [g.id, g.party]));
    const busy = raid
      ? chosen.filter((m) => raid.parties.includes(partyOfGroup.get(m.group)!))
      : [];
    const personId = t.kind === 'village' ? t.personId : undefined;
    if (raid?.battle?.outcome === 'ongoing' && personId !== undefined) {
      const b = raid.battle;
      const mine = busy.flatMap((m) => {
        const f = b.fighters.find((x) => x.id === `a:${raid.people.indexOf(m.ref.personId)}`);
        return f ? [f] : [];
      });
      strikeFoe(b, mine, `d:${personId}`);
    }
    rest = chosen.filter((m) => !busy.includes(m));
  }
  if (rest.length === 0 && fresh.length === 0) return;
  quitHunt(s, rest, true, out);
  aimAt(s, gatherParty(s, rest, fresh, out), t, out);
}

/**
 * Skupina `target` dostane cíl Útoku `t` (`attackPeople`, obránce, který z boje odešel Útokem –
 * `leaveFight`): z jiného boje odejde, zastaví a čekání neběží; přidání k boji, Stráž a hlídání
 * zmizí, stejně obrana mostu (`defends`).
 */
function aimAt(s: JourneyState, target: JourneyParty, t: FightTarget, out: TickOut): void {
  leaveFights(s, target);
  stopRest(s, target, out);
  target.arrivedTick = null;
  target.attack = cloneData(t);
  delete target.joining;
  delete target.guardAt;
  delete target.patrol;
  delete target.bySteward;
  // Útok hráče převezme obránce mostu (plán 2026-12-10-bridge-defence – Úloha 4)
  delete target.defends;
}

/**
 * Strana skupiny `t` v boji `fight` výpravy `s` – útočníci výpravy (`attack`), cíl (`defend`), nebo
 * host na své straně; v boji není – null.
 */
function seatSide(
  s: JourneyState,
  fight: JourneyFight,
  t: Pick<PartyTarget, 'journeyId' | 'partyId'>,
): BattleSide | null {
  if (t.journeyId === s.id) return fight.parties.includes(t.partyId) ? 'attack' : null;
  if (sameTarget(fight.target, t)) return 'defend';
  return (fight.guests ?? []).find((g) => sameTarget(g, t))?.side ?? null;
}

/** Týž cíl Útoku – výprava a skupina (vybraný člověk nerozhoduje). */
export function sameTarget(
  a: Pick<PartyTarget, 'journeyId' | 'partyId'>,
  b: Pick<PartyTarget, 'journeyId' | 'partyId'>,
): boolean {
  return a.journeyId === b.journeyId && a.partyId === b.partyId;
}

/**
 * Klik na člověka cíle (groups.md – Rozhodnutí plánu 3): bojovníci lidí `members`, kteří v boji
 * stojí na nohou, napadnou člověka `t.personId` skupiny `t` na straně obrany – cíl `d:<id>`, nebo host
 * napadených `j:<výprava>:<id>` (`foeId`; `commandFighter` – řízený muž); není-li v jejich boji, nic.
 * Po jeho pádu bojují zase podle rozkazu skupiny (`journey-fight.ts`).
 */
export function chooseFoe(
  s: JourneyState,
  members: readonly JourneyMember[],
  t: { journeyId: string; personId: number },
): void {
  const ids = new Set(members.map((m) => `a:${m.ref.personId}`));
  for (const fight of s.fights ?? []) {
    const foe = foeId(s, fight, t.journeyId, t.personId);
    if (!fight.battle.fighters.some((f) => f.id === foe && f.side === 'defend' && inFight(f))) {
      continue;
    }
    for (const f of fight.battle.fighters) {
      if (f.side !== 'attack' || !ids.has(f.id) || !inFight(f)) continue;
      f.controlled = true;
      commandFighter(fight.battle, f.id, { strike: foe });
    }
  }
}

/**
 * Hráč řídí své lidi v boji této výpravy stejně jako útočník svou skupinu (groups.md, bod 7 – Martin
 * 7. 12. 2026: „Obránce by měl řídit svoje lidi v boji stejně jako útočník a stejně jako je tomu
 * v klasických realtimových strategiích, třeba v 0AD.“; plán 2026-12-06-groups – Úloha B6): záměr
 * `defend` hráče `byPlayer` platí jen bojovníkům jeho lidí v boji `fightId` – lidé cíle (`d:<id>`)
 * nebo hosta (`j:<výprava>:<id>`) z výpravy `journeyId`, jejíž hráč je `byPlayer`; cizí lidé, neznámý
 * či skončený boj – nic. Rozkaz:
 * - Útok (`assault`) na skupinu druhé strany téhož boje – na člověka ho bojovník, který bojuje,
 *   napadne (`commandFighter` – `chosen`; po jeho pádu bojuje zase sám – `releaseChosen`), bez
 *   člověka bojují dál, jako klik útočníka na člověka jeho cíle (`chooseFoe`); Útok na vlastní
 *   výpravu se zahodí (jako `attackPeople`); starší `attack` – jen ten člověk v témže boji;
 * - Jdi, Domů, Přes okraj a Útok na jiný cíl (skupina mimo boj či na téže straně, ves) – z boje
 *   odejdou hned jako útočníci (`leaveFights`): bojovníci, kteří neleží, jsou pryč z bojiště (`fled`)
 *   a jejich výprava dostane v tomto taktu propuštění jen jich (`released.left`) s rozkazem a místem
 *   prvního z nich; ostatní lidé skupiny bojují dál.
 */
function defendPeople(
  s: JourneyState,
  command: Extract<JourneyCommand, { kind: 'defend' }>,
  byPlayer: string,
  out: TickOut,
): void {
  const fight = (s.fights ?? []).find((f) => f.id === command.fightId);
  if (fight?.battle.outcome !== 'ongoing') return;
  const prefix = fighterPrefix(fight, command.journeyId);
  if (prefix === null || fightPlayer(fight, command.journeyId) !== byPlayer) return;
  const b = fight.battle;
  const mine = command.people
    .map((id) => b.fighters.find((x) => x.id === `${prefix}${id}`))
    .filter((f) => f !== undefined && f.state !== 'down') as Fighter[];
  const order = command.order;
  if (order.kind === 'attack') {
    strikeFoe(b, mine, foeId(s, fight, order.journeyId, order.personId));
    return;
  }
  if (mine.length === 0) return;
  if (order.kind === 'assault' && order.target.kind === 'party') {
    const t = order.target;
    if (t.journeyId === command.journeyId) return;
    const side = seatSide(s, fight, t);
    if (side !== null && side !== mine[0]!.side) {
      if (t.personId !== undefined) strikeFoe(b, mine, foeId(s, fight, t.journeyId, t.personId));
      return;
    }
  }
  for (const f of mine) {
    f.state = 'fled';
    f.aim = null;
    f.chosen = null;
    f.goal = null;
    f.controlled = false;
  }
  const party =
    fight.target.journeyId === command.journeyId
      ? fight.target.partyId
      : fight.guests!.find((g) => g.journeyId === command.journeyId)!.partyId;
  const first = mine[0]!;
  (out.fightCommands ??= []).push({
    journeyId: command.journeyId,
    tick: s.tick,
    body: {
      kind: 'released',
      party,
      by: { journeyId: s.id, fightId: fight.id },
      at: { cell: { ...fight.cell }, pos: { x: first.pos.x, z: first.pos.z } },
      left: { people: mine.map((f) => f.ref), order: cloneData(order) },
    },
  });
}

/** Bojovníci `mine`, kteří bojují, napadnou bojovníka `foe` druhé strany (`commandFighter`). */
export function strikeFoe(b: JourneyFight['battle'], mine: readonly Fighter[], foe: string): void {
  const target = b.fighters.find((x) => x.id === foe);
  if (target === undefined || !inFight(target)) return;
  for (const f of mine) {
    if (!inFight(f) || target.side === f.side) continue;
    f.controlled = true;
    commandFighter(b, f.id, { strike: target.id });
  }
}

/** Předpona id bojovníků lidí výpravy `journeyId` v boji: cíl `d:`, host `j:<výprava>:`; jinak null. */
function fighterPrefix(fight: JourneyFight, journeyId: string): string | null {
  if (fight.target.journeyId === journeyId) return 'd:';
  return (fight.guests ?? []).some((g) => g.journeyId === journeyId) ? `j:${journeyId}:` : null;
}

/** Hráč výpravy `journeyId` v boji – cíle, nebo hosta; není v něm – null. */
function fightPlayer(fight: JourneyFight, journeyId: string): string | null {
  if (fight.target.journeyId === journeyId) return fight.target.playerId;
  return (fight.guests ?? []).find((g) => g.journeyId === journeyId)?.playerId ?? null;
}

/** Id bojovníka člověka `personId` výpravy `journeyId` v boji výpravy `s` (útočník, cíl, host). */
function foeId(s: JourneyState, fight: JourneyFight, journeyId: string, personId: number): string {
  if (journeyId === s.id) return `a:${personId}`;
  if (journeyId === fight.target.journeyId) return `d:${personId}`;
  return `j:${journeyId}:${personId}`;
}

/**
 * Skupina `party` odejde ze všech bojů (groups.md – Rozhodnutí plánu 8): nepatří už k bojujícím
 * skupinám (`parties`) a bojovníci jejích lidí, kteří stojí na nohou, jsou pryč z bojiště (`fled`) –
 * v boji dál nejednají; ostatní bojují dál. Ležící zůstane ležet (raněný jde se skupinou).
 */
export function leaveFights(s: JourneyState, party: JourneyParty): void {
  // nájezd na ves (Úloha B4): skupina ho přestane vést – její bojovníky z boje vyvede krok nájezdu
  for (const raid of s.raids ?? []) raid.parties = raid.parties.filter((id) => id !== party.id);
  // cíl hloučků v boji (Útok na dřevěnou stavbu) skupinou odchází
  for (const g of s.groups) if (g.party === party.id) delete g.objective;
  const caravans = (s.caravanRaids ?? []).flatMap((r) => (r.battle ? [r] : []));
  if (s.fights === undefined && caravans.length === 0) return;
  const groups = new Set(s.groups.filter((g) => g.party === party.id).map((g) => g.id));
  const ids = new Set(
    s.members.filter((m) => groups.has(m.group)).map((m) => `a:${m.ref.personId}`),
  );
  // boje skupin a přepadení karavan kupců (Úloha B14) – tytéž bojovníky `a:<id osoby>`
  for (const fight of [...(s.fights ?? []), ...caravans] as {
    parties: number[];
    battle: BattleState;
  }[]) {
    fight.parties = fight.parties.filter((id) => id !== party.id);
    for (const f of fight.battle.fighters) {
      if (f.side !== 'attack' || !ids.has(f.id) || f.state === 'down') continue;
      f.state = 'fled';
      f.aim = null;
      f.chosen = null;
      f.goal = null;
      f.controlled = false;
    }
  }
}

/**
 * Ztráty skupiny v boji s vojskem (patrols.md – Vojsko proti hlídce, bod 4; plán 2026-12-05-patrols,
 * Úloha 12) či s jinou výpravou (groups.md – Rozhodnutí plánu 7; Úloha A2 – `by`): padlí jsou
 * `fallen`, ranění `wounded` (zpomalí návrat), domovská ves dostane `journey-casualty` s `by: 'army'`
 * (smrt s nástupnictvím, rány jako ve válce), zajatí `captured` zmizí bez události (Úloha 4 plánu
 * 2026-12-08-captives-forest-herds – ves se to dozví od věznitele); čísla platí jen vlastním lidem,
 * ne zajatcům výpravy; s `turnHome` jde skupina `party` domů – i ranění se
 * zbytkem. Kdo už na výpravě není nebo nežije, se přeskočí; hloučky bez živých smaže krok
 * (`afterLosses`). Ztráty boje skupin mají `ref` podle boje a osoby
 * (`journey:<id>:fight:<výprava>:<boj>:<osoba>`) – doručené podruhé ves zahodí; domů pošlou jen
 * skupinu, kterou boj `by` drží (`engaged` – opakované doručení už ne); stejně jen jednou toulce
 * lidí (`quivers`) a kořist bojiště (`field` – plán luku, Úloha 5a).
 */
function armyLosses(
  s: JourneyState,
  command: Extract<JourneyCommand, { kind: 'army-losses' }>,
  out: TickOut,
): void {
  const fallen = new Set(command.fallen);
  const wounded = new Set(command.wounded);
  const by = command.by;
  // zajatí nepřítelem (Úloha 4) zmizí bez události – ves se to dozví od věznitele
  const captured = new Set(command.captured ?? []);
  if (captured.size > 0) {
    s.members = s.members.filter(
      (m) => m.status !== 'active' || isCaptive(m) || !captured.has(m.ref.personId),
    );
  }
  for (const m of s.members) {
    const id = m.ref.personId;
    if (m.status !== 'active' || isCaptive(m) || (!fallen.has(id) && !wounded.has(id))) continue;
    const dead = fallen.has(id);
    if (dead) m.status = 'fallen';
    else {
      m.wounded = true;
      m.woundedDay ??= s.day;
    }
    out.events.push({
      villageId: villageOfPerson(s, id),
      day: s.day,
      ref:
        by === undefined
          ? `journey:${s.id}:${s.tick}:${out.events.length}`
          : `journey:${s.id}:fight:${by.journeyId}:${by.fightId}:${id}`,
      body: {
        kind: 'journey-casualty',
        journeyId: s.id,
        personId: id,
        outcome: dead ? 'dead' : 'wounded',
        by: 'army',
      },
    });
  }
  const party = s.parties.find((p) => p.id === command.party);
  const held = by === undefined || (party?.engaged !== undefined && sameFight(party.engaged, by));
  // toulce a kořist bojiště (archery.md – Pravidla 5.4) – jen z boje, který skupinu drží
  if (held && command.quivers) applyQuivers(s, command.party, command.quivers);
  if (held && command.field) addLootArms(s, command.field);
  if (command.turnHome && held && party?.phase === 'out') turnHome(s, party);
}

/**
 * Nastavení hlídání (patrols.md – Pravidla 2 a 3; plán 2026-12-05-patrols – Úloha 1, Rozhodnutí 1
 * a 2): platí celým skupinám vybraných lidí (`chosenMembers` – bez dělení, bez `engaged`), které
 * jsou venku – vracející se skupina nehlídá (návrh Clauda). Neplatné nastavení se zahodí; null
 * i nastavení bez blokování pole smaže – skupina jen stojí, pohled i registr ji vidí bez hlídání.
 * Jedoucí skupině platí až od zastavení; stojící skupině lhůta (`waitDays`) začne znovu od tohoto
 * taktu – nastavení je rozkaz (návrh Clauda). Hlídku správce značí `bySteward` (Úloha 7) – nastavení
 * hráče z ní udělá hlídku hráče.
 */
function setPatrol(s: JourneyState, command: Extract<JourneyCommand, { kind: 'patrol' }>): void {
  const { settings } = command;
  if (settings !== null && !validPatrolSettings(settings)) return;
  const partyOfGroup = new Map(s.groups.map((g) => [g.id, g.party]));
  const chosen = new Set(
    chosenMembers(s, command.people, true).map((m) => partyOfGroup.get(m.group)),
  );
  for (const p of s.parties) {
    if (!chosen.has(p.id) || p.phase !== 'out') continue;
    if (settings !== null && patrolBlocks(settings)) {
      p.patrol = cleanPatrolSettings(settings);
      if (command.bySteward === true) p.bySteward = true;
      else delete p.bySteward;
    } else {
      delete p.patrol;
      delete p.bySteward;
    }
    if (p.arrivedTick !== null) p.arrivedTick = s.tick;
    // nastavení je rozkaz – obránce mostu převezme (plán 2026-12-10-bridge-defence – Úloha 4)
    delete p.defends;
  }
}

/**
 * Komu příkaz hráče platí: živí lidé výpravy z `people` (chybí = všichni), jejichž skupina hráče
 * poslouchá – nejsou to dezertéři (`deserter` – plán 2026-12-06-groups, Úloha B1) ani posel se zprávou
 * (`messenger` – Úloha B15) ani výprava pro věci (`fetch` – Úloha 8) ani svolaní po konci služby (`serviceOver` – groups.md, 12k) a skupina není
 * napadená (bez `engaged`; rozkaz, Útok a lov jí dává hráč záměrem `defend` do výpravy boje); zajatci
 * nikdy – neútočí, nehlídají, nesedlají (Úloha 4 – Jdi a Domů jim dává `chosenCaptives`). Příkazy,
 * které boj neopouštějí (Stráž, Osedlat, Sesednout, Pobít / Odvést / Nechat), platí i napadené
 * skupině (`engagedToo` – jako útočníkovi v boji; Úloha B6, návrh Clauda); v pořadí `members`.
 */
export function chosenMembers(
  s: JourneyState,
  people: readonly number[] | undefined,
  engagedToo = false,
): JourneyMember[] {
  const deaf = new Set(
    s.parties
      .filter(
        (p) =>
          (p.engaged !== undefined && !engagedToo) ||
          p.deserter ||
          p.serviceOver ||
          p.messenger ||
          p.fetch,
      )
      .map((p) => p.id),
  );
  const partyOfGroup = new Map(s.groups.map((g) => [g.id, g.party]));
  const wanted = people === undefined ? null : new Set(people);
  // uvnitř budovy rozkazy neplatí – ven jen Vyjít (Úloha 7 plánu 2026-12-08-captives-forest-herds)
  const inside = insideGroupIds(s);
  return s.members.filter(
    (m) =>
      m.status === 'active' &&
      !isCaptive(m) &&
      !inside.has(m.group) &&
      !deaf.has(partyOfGroup.get(m.group)!) &&
      (wanted === null || wanted.has(m.ref.personId)),
  );
}

/**
 * Zajatci, kterým platí rozkaz `order` (Úloha 4 plánu 2026-12-08-captives-forest-herds): živí zajatci
 * skupin, které hráče poslouchají (jako `chosenMembers`) – vybraní ves a číslem `captives`; bez nich
 * všichni, chybí-li i `people` (rozkaz všem), jinak žádný.
 */
function chosenCaptives(
  s: JourneyState,
  command: Extract<JourneyCommand, { kind: 'order' }>,
): JourneyMember[] {
  if (command.captives === undefined && command.people !== undefined) return [];
  const wanted =
    command.captives === undefined
      ? null
      : new Set(command.captives.map((ref) => memberKey({ ref })));
  const deaf = new Set(
    s.parties.filter((p) => p.engaged !== undefined || p.messenger || p.fetch).map((p) => p.id),
  );
  const partyOfGroup = new Map(s.groups.map((g) => [g.id, g.party]));
  const inside = insideGroupIds(s);
  return s.members.filter(
    (m) =>
      m.status === 'active' &&
      isCaptive(m) &&
      !inside.has(m.group) &&
      !deaf.has(partyOfGroup.get(m.group)!) &&
      (wanted === null || wanted.has(memberKey(m))),
  );
}

/**
 * Noví lidé ze vsi – `recruits`, kteří ve výpravě nejsou (ves a číslo – `memberKey`; každý jednou),
 * zatím bez hloučku.
 */
function freshMembers(s: JourneyState, recruits: readonly JourneyRecruit[]): JourneyMember[] {
  const known = new Set(s.members.map(memberKey));
  const fresh: JourneyMember[] = [];
  for (const recruit of recruits) {
    if (known.has(memberKey(recruit))) continue;
    known.add(memberKey(recruit));
    fresh.push(recruitMember(recruit, -1));
  }
  return fresh;
}

/**
 * Noví lidé stojí doma v novém hloučku skupiny `party` (id z `nextId`), s nimi vozy ze vsi `carts`
 * (Úloha B2). Jezdec, který vyjel rovnou na koni (starý adaptér s `horseId`), hned ohlásí vsi koně
 * venku (`journey-horse`).
 */
function joinAtHome(
  s: JourneyState,
  party: number,
  fresh: readonly JourneyMember[],
  out: TickOut,
  carts: readonly JourneyCartLoad[] = [],
): void {
  // lidé z víc vsí – hlouček za každou ves u jejího dvorce (Úloha B9); vozy jedou s prvním
  const byVillage = new Map<string, JourneyMember[]>();
  for (const m of fresh) {
    const v = memberHomeId(s, m);
    byVillage.set(v, [...(byVillage.get(v) ?? []), m]);
  }
  let first = true;
  for (const [villageId, people] of byVillage) {
    const home = homeOf(s, villageId);
    const g: JourneyGroup = {
      id: s.nextId++,
      party,
      order: 'follow-leader',
      cell: { ...home.cell },
      pos: { ...home.pos },
      goal: null,
      route: [],
      leg: null,
      arrived: true,
      crossings: [],
    };
    s.groups.push(g);
    if (first) joinCarts(s, carts, g.id);
    first = false;
    for (const m of people) {
      m.group = g.id;
      s.members.push(m);
      if (m.horse === 'ridden' && m.horseId !== undefined) {
        sendHorse(s, out, m.ref.personId, m.horseId);
      }
    }
  }
}

/**
 * Noví lidé bez rozkazu stojí doma v nové skupině; její lhůta (3 dny, pak jde domů sama) běží od
 * tohoto taktu – hráč je mezitím může poslat znovu. Nikdo nový – nic.
 */
function standAtHome(
  s: JourneyState,
  fresh: readonly JourneyMember[],
  out: TickOut,
  carts: readonly JourneyCartLoad[] = [],
): void {
  if (fresh.length === 0) return;
  const party: JourneyParty = { id: s.nextId++, phase: 'out', arrivedTick: s.tick };
  s.parties.push(party);
  joinAtHome(s, party.id, fresh, out, carts);
}

/**
 * Svolaní muži (groups.md – body 12, 12d a 12e; plán 2026-12-06-groups – Úloha B8): noví lidé
 * `recruits` (kdo už ve výpravě je, se přeskočí) tvoří novou skupinu – stojí u dvorců svých vsí
 * (`homes` – `joinAtHome`), nebo všichni na místě `at` (muži ze služby v pánově vsi); `npcLead`
 * mezi nimi ji vede jako NPC velitel. Rozkaz `order` jde od místa velitele (jinak prvního z nich);
 * rozkaz, který neplatí, se zahodí a skupina stojí.
 */
export function musterParty(
  s: JourneyState,
  command: Extract<JourneyCommand, { kind: 'muster' }>,
  out: TickOut,
): void {
  for (const home of command.homes) addHome(s, home);
  const fresh = freshMembers(s, command.recruits);
  if (fresh.length === 0) return;
  // služba svolaných (groups.md – 12k): muž ze služby nese její konec, vedení muži dny od srazu
  for (const m of fresh) {
    const until = command.recruits.find((r) => r.ref.personId === m.ref.personId)?.serviceUntil;
    if (until !== undefined) m.serviceUntil = until;
    else if (command.serviceDays !== undefined) m.serviceDays = command.serviceDays;
  }
  const lead = fresh.find((m) => m.ref.personId === command.npcLead);
  const party: JourneyParty = {
    id: s.nextId++,
    phase: 'out',
    arrivedTick: s.tick,
    ...(lead ? { npcLead: { personId: lead.ref.personId } } : {}),
  };
  s.parties.push(party);
  const at = command.at;
  if (at === undefined) joinAtHome(s, party.id, fresh, out);
  else {
    const g: JourneyGroup = {
      id: s.nextId++,
      party: party.id,
      order: 'follow-leader',
      cell: { ...at.cell },
      pos: { ...at.pos },
      goal: null,
      route: [],
      leg: null,
      arrived: true,
      crossings: [],
    };
    s.groups.push(g);
    for (const m of fresh) s.members.push({ ...m, group: g.id });
  }
  const leader = lead ?? fresh[0]!;
  const from = at ?? homeOf(s, leader.ref.villageId);
  orderParty(s, party, command.order, { cell: { ...from.cell }, pos: { ...from.pos } });
}

/**
 * Rozkaz lidem (Rozhodnutí 3): vybraní jsou lidé `people`, kteří jsou ve výpravě živí a jejich
 * skupina hráče poslouchá (chybí = všichni takoví), a noví lidé `recruits` (id, která ve výpravě
 * nejsou) – ti stojí doma v novém hloučku. Napřed ověření: „Přes okraj“ na políčko nesousedící
 * s hloučkem vůdce výběru se zahodí; noví lidé ale ze vsi už odešli (`musterExpedition`), proto
 * stojí doma v nové skupině bez rozkazu (`standAtHome` – jako u Osedlat). Pak vybraní, kteří útočí
 * na zvíře, lov opustí (`quitHunt`), tvoří jednu skupinu (`gatherParty`), její hloučky, které stojí
 * na stejném místě, splynou (nováčci doma tak přejdou do hloučku skupiny, která stojí celá doma)
 * a rozkaz dostanou všechny hloučky skupiny (`orderParty`).
 */
function orderPeople(
  s: JourneyState,
  command: Extract<JourneyCommand, { kind: 'order' }>,
  out: TickOut,
): JourneyParty | null {
  // kusy dobytka (Úloha 13 plánu 2026-12-08-captives-forest-herds): vybrané kusy bez lidí ve výběru
  // vede nejbližší vlastní člověk do `HERDS.herderM` (groups.md, řádek 48)
  const drive = animalDrive(s, command, leadGroups(s));
  const fresh = freshMembers(s, command.recruits ?? []);
  const chosen = addHerders(
    s,
    drive,
    [...chosenMembers(s, command.people), ...chosenCaptives(s, command)],
    fresh,
    chosenMembers(s, undefined),
  );
  if (chosen.length === 0 && fresh.length === 0) {
    driveAnimals(s, drive, null, out);
    return null;
  }
  // místo vůdce výběru (nový člověk stojí doma) – k němu se měří „Jdi sem“ i „Přes okraj“
  const leader = partyLeader([...chosen, ...fresh])!;
  const at =
    leader.group < 0
      ? homeOf(s, leader.ref.villageId)
      : s.groups.find((g) => g.id === leader.group)!;
  const from: CampaignPlace = { cell: { ...at.cell }, pos: { ...at.pos } };
  const order = command.order;
  if (
    (order.kind === 'cross' && directionBetween(from.cell, order.cell) === null) ||
    leavesLocalMap(s, order)
  ) {
    standAtHome(s, fresh, out, command.carts);
    driveAnimals(s, drive, null, out);
    return null;
  }
  quitHunt(s, chosen, order.kind !== 'home', out);
  const target = gatherParty(s, chosen, fresh, out, command.carts);
  mergeGroups(s, target.id, (a, b) => a.arrived && b.arrived && samePlace(a, b));
  driveAnimals(s, drive, target, out);
  orderParty(s, target, order, from);
  return target;
}

/**
 * Pasáci kusů `animals` bez lidí ve výběru (groups.md, řádek 48; Úloha 15 plánu
 * 2026-12-08-captives-forest-herds): u každého hloučku s vybranými kusy nejbližší vlastní člověk,
 * který rozkaz poslouchá, do `HERDS.herderM` (`addHerders`) – use-case jim pošle rozkaz s kusy, jako
 * by je hráč vybral s nimi. Nikdo – [].
 */
export function herdersOf(s: JourneyState, animals: readonly number[]): JourneyMember[] {
  return addHerders(
    s,
    animalDrive(s, { animals }, leadGroups(s)),
    [],
    [],
    chosenMembers(s, undefined),
  );
}

/**
 * Hloučky, jejichž kusy dobytka rozkaz vede (Úloha 13): venku (uvnitř budovy rozkazy neplatí) a jejich
 * skupina hráče poslouchá – jako u lidí (`chosenMembers`).
 */
function leadGroups(s: JourneyState): Set<number> {
  const deaf = new Set(
    s.parties
      .filter(
        (p) => p.engaged !== undefined || p.deserter || p.serviceOver || p.messenger || p.fetch,
      )
      .map((p) => p.id),
  );
  return new Set(s.groups.filter((g) => !g.inside && !deaf.has(g.party)).map((g) => g.id));
}

/**
 * Vejít do domu (groups.md, řádek 40; Úloha 7 plánu 2026-12-08-captives-forest-herds; Úloha 4 plánu
 * Dobývání budov): dům vsi výpravy (`homeVillageIds`), nebo obydlí cizí vsi k dispozici
 * (`houseAtHand` – válka a uvnitř nikdo jiného rodu; ves na mapě prvního z vybraných), který stojí
 * (`houseDoor`); jinak se příkaz zahodí. Vybraní (jako `order`, do domu vlastní vsi i lidé ze vsi
 * `recruits`) jdou ke dveřím rozkazem Jdi a hloučky jejich skupiny nesou `entering` – po dojití
 * vejdou zajatci a ozbrojení, ostatní stojí u dveří (`settleInside`).
 */
function enterHouse(
  s: JourneyState,
  command: Extract<JourneyCommand, { kind: 'enter' }>,
  t: Extract<EnterTarget, { kind: 'house' }>,
  ctx: TickContext,
  out: TickOut,
): void {
  const own = homeVillageIds(s).includes(t.villageId);
  const cell = own ? homeOf(s, t.villageId).cell : cellOfChosen(s, command);
  if (cell === null) return;
  // do obydlí vsi vlastního rodu se neozbrojení nastěhují (`settleMembers`), i když není domovská
  if (
    !houseAtHand(s, t.villageId, t.dwellingId, cell, ctx) &&
    houseVillageOn(s, cell, ctx) !== t.villageId
  ) {
    return;
  }
  const door = houseDoor(s, t.villageId, t.dwellingId, ctx, cell);
  if (door === null) return;
  const party = orderPeople(
    s,
    {
      kind: 'order',
      order: { kind: 'go', pos: door, cell: { ...cell } },
      ...pick(command),
      ...(own && command.recruits !== undefined ? { recruits: command.recruits } : {}),
      ...(own && command.home !== undefined ? { home: command.home } : {}),
    },
    out,
  );
  if (party === null) return;
  for (const g of s.groups) if (g.party === party.id) g.entering = { ...t };
}

/** Mapa, na které stojí první z vybraných lidí `command` (cizí ves, do jejíhož domu jdou); jinak null. */
function cellOfChosen(
  s: JourneyState,
  command: Extract<JourneyCommand, { kind: 'enter' }>,
): GridCell | null {
  const first = chosenMembers(s, command.people)[0];
  const g = first === undefined ? undefined : s.groups.find((x) => x.id === first.group);
  return g === undefined ? null : { ...g.cell };
}

/**
 * Vejít do kostela (groups.md, řádek 55; plán 2026-12-10-church-attack – Rozhodnutí plánu 4, Úloha 6):
 * jen kostel vsi výpravy (`homeVillageIds` – kostel cizí vsi se zahodí), který stojí se střechou
 * (`churchDoorOf`). Vybraní (jako `order`, i lidé ze vsi `recruits`) jdou ke dveřím rozkazem Jdi
 * a hloučky jejich skupiny nesou `entering` – po dojití vejdou vlastní lidé, kolik se vejde, zajatci
 * stojí u dveří (`settleInside`).
 */
function enterChurch(
  s: JourneyState,
  command: Extract<JourneyCommand, { kind: 'enter' }>,
  t: Extract<EnterTarget, { kind: 'church' }>,
  ctx: TickContext,
  out: TickOut,
): void {
  const own = homeVillageIds(s).includes(t.villageId);
  const cell = own ? homeOf(s, t.villageId).cell : cellOfChosen(s, command);
  if (cell === null) return;
  if (!buildingAtHand(s, t.villageId, { kind: 'church', churchId: t.churchId }, cell, ctx)) return;
  const door = churchDoorOf(s, t.villageId, t.churchId, ctx);
  if (door === null) return;
  const party = orderPeople(
    s,
    {
      kind: 'order',
      order: { kind: 'go', pos: door, cell: { ...cell } },
      ...pick(command),
      ...(own && command.recruits !== undefined ? { recruits: command.recruits } : {}),
      ...(own && command.home !== undefined ? { home: command.home } : {}),
    },
    out,
  );
  if (party === null) return;
  const target: EnterTarget = { kind: 'church', villageId: t.villageId, churchId: t.churchId };
  for (const g of s.groups) if (g.party === party.id) g.entering = { ...target };
}

/**
 * Vejít do hustého lesa (groups.md, řádky 44–46; Úloha 10 plánu 2026-12-08-captives-forest-herds):
 * les je oblast hustého lesa pod kliknutím (`forestRegionAt`; jinde se příkaz zahodí). Vybraní (jako
 * `order`, i lidé ze vsi `recruits`) jdou rozkazem Jdi ke dveřím lesa nejblíž kliknutí, dosažitelným
 * z místa vůdce výběru (`forestDoorFor`; vůdce na jiné mapě – dveře nejblíž kliknutí bez ohledu na
 * dosažitelnost; nedosažitelný les – zahodí se) a hloučky jejich skupiny nesou `entering` – po
 * dojití vejdou (`settleInside`).
 */
function enterForest(
  s: JourneyState,
  command: Extract<JourneyCommand, { kind: 'enter' }>,
  t: Extract<EnterTarget, { kind: 'forest' }>,
  ctx: TickContext,
  out: TickOut,
): void {
  const grid = gridOf(t.cell, s.day, ctx);
  const forestId = forestRegionAt(grid, t.pos);
  // kusy ze vsi, které nikdo nevede, jdou zpět (Úloha 13)
  const back = (): void => driveAnimals(s, animalDrive(s, command, new Set()), null, out);
  if (forestId === null) return back();
  const chosen = [
    ...chosenMembers(s, command.people),
    ...chosenCaptives(s, { kind: 'order', order: { kind: 'home' }, ...pick(command) }),
  ];
  const fresh = freshMembers(s, command.recruits ?? []);
  const leader = partyLeader([...chosen, ...fresh]);
  if (leader === undefined) return back();
  const at =
    leader.group < 0
      ? homeOf(s, leader.ref.villageId)
      : s.groups.find((g) => g.id === leader.group)!;
  const from = sameCell(at.cell, t.cell) ? at.pos : t.pos;
  const door = forestDoorFor(grid, forestId, from, t.pos);
  if (door === null) return back();
  const party = orderPeople(
    s,
    {
      kind: 'order',
      order: { kind: 'go', pos: door, cell: { ...t.cell } },
      ...pick(command),
      ...(command.recruits === undefined ? {} : { recruits: command.recruits }),
      ...(command.home === undefined ? {} : { home: command.home }),
      ...(command.animals === undefined ? {} : { animals: command.animals }),
      ...(command.villageAnimals === undefined ? {} : { villageAnimals: command.villageAnimals }),
    },
    out,
  );
  if (party === null) return;
  const target: EnterTarget = { kind: 'forest', cell: { ...t.cell }, pos: { ...t.pos } };
  for (const g of s.groups) if (g.party === party.id) g.entering = { ...target };
}

/** Výběr lidí a zajatců příkazu Vejít jako u `order`. */
function pick(
  command: Extract<JourneyCommand, { kind: 'enter' }>,
): Pick<Extract<JourneyCommand, { kind: 'order' }>, 'people' | 'captives'> {
  return {
    ...(command.people === undefined ? {} : { people: command.people }),
    ...(command.captives === undefined ? {} : { captives: command.captives }),
  };
}

/**
 * Vybraní `chosen` a noví lidé `fresh` tvoří jednu skupinu (Rozhodnutí 3) a ta se vrátí:
 * - výběr právě celé jedné skupiny (nováčci navíc) si nechá její id, jinak dostane nové (`nextId`);
 * - skupina, z níž je vybraná jen část, si nechá zbytek: její hloučky zastaví a lhůta jí běží od
 *   tohoto taktu (`stopRest`); smíšený hlouček se rozdělí (vybraní v novém hloučku na stejném místě);
 * - noví lidé stojí doma v novém hloučku skupiny (`joinAtHome`);
 * - práce s koňmi jde s jezdci (`carryHorseWork`).
 */
function gatherParty(
  s: JourneyState,
  chosen: readonly JourneyMember[],
  fresh: readonly JourneyMember[],
  out: TickOut,
  carts: readonly JourneyCartLoad[] = [],
): JourneyParty {
  const parties = new Map(s.parties.map((p) => [p.id, p]));
  const groups = new Map(s.groups.map((g) => [g.id, g]));
  const partyOf = (m: JourneyMember): JourneyParty => parties.get(groups.get(m.group)!.party)!;
  // ves a číslo – zajatec může mít číslo vlastního člověka (Úloha 4)
  const picked = new Set(chosen.map(memberKey));
  const touched = s.parties.filter((p) => chosen.some((m) => partyOf(m) === p));
  const only = touched.length === 1 ? touched[0]! : null;
  const whole =
    only !== null &&
    s.members.every(
      (m) => m.status !== 'active' || partyOf(m) !== only || picked.has(memberKey(m)),
    );
  const target: JourneyParty =
    whole && only ? only : { id: s.nextId++, phase: 'out', arrivedTick: null };
  if (target !== only) {
    s.parties.push(target);
    const riders = new Set(chosen.filter((m) => !isCaptive(m)).map((m) => m.ref.personId));
    carryHorseWork(s, touched, target, riders, out);
  }

  for (const g of [...s.groups]) {
    if (g.party === target.id) continue;
    const inside = s.members.filter((m) => m.group === g.id);
    const mine = inside.filter((m) => picked.has(memberKey(m)));
    if (mine.length === 0) continue;
    if (!inside.some((m) => m.status === 'active' && !picked.has(memberKey(m)))) {
      // celý hlouček (i s padlými) přejde do skupiny výběru
      g.party = target.id;
      continue;
    }
    const part: JourneyGroup = { ...cloneData(g), id: s.nextId++, party: target.id };
    s.groups.push(part);
    for (const m of mine) m.group = part.id;
    // zůstali jen zajatci – vozy a stádo jdou s vlastními lidmi (Úloha 4, návrh Clauda)
    if (inside.every((m) => m.status !== 'active' || picked.has(memberKey(m)) || isCaptive(m))) {
      moveCarts(s, g.id, part.id);
    }
  }
  if (fresh.length > 0) joinAtHome(s, target.id, fresh, out, carts);
  for (const p of touched) if (p !== target) stopRest(s, p, out);
  s.parties = s.parties.filter((p) => s.groups.some((g) => g.party === p.id));
  return target;
}

/**
 * Vybraní `chosen`, kteří útočí na zvíře, lov opustí (plán 2026-11-22-hunting – Úloha 7): celá
 * skupina s `hunting` → `leaveHunt`; z části skupiny v běžícím souboji dál nejednají jen oni
 * (`dropHunters`) a zbytek loví dál. Rozkaz ven (`outbound` – ne Domů) dělá z lidí, které ves počítá
 * jako útočníky (`huntId`), běžnou výpravu – `releaseStrikers`.
 */
function quitHunt(
  s: JourneyState,
  chosen: readonly JourneyMember[],
  outbound: boolean,
  out: TickOut,
): void {
  const picked = new Set(chosen.map(memberKey));
  const partyOfGroup = new Map(s.groups.map((g) => [g.id, g.party]));
  for (const p of [...s.parties]) {
    if (!p.hunting) continue;
    const inside = s.members.filter((m) => partyOfGroup.get(m.group) === p.id);
    const mine = inside.filter((m) => picked.has(memberKey(m))).map((m) => m.ref.personId);
    if (mine.length === 0) continue;
    if (inside.every((m) => m.status !== 'active' || picked.has(memberKey(m)))) {
      leaveHunt(s, p.id);
    } else if (s.hunt?.fight.outcome === 'ongoing') {
      dropHunters(s.hunt.fight, mine);
    }
  }
  if (outbound) releaseStrikers(s, chosen, out);
}

/**
 * Lidé `members`, které ves počítá jako útočníky lovu (`huntId`), zůstávají venku jako běžná výprava
 * (plán 2026-11-22-hunting – Rozhodnutí 3): ves dostane `hunt-leave` na den po rozkazu (od něj je
 * práce vsi zase počítá jako pryč – jako `away-ends` od dalšího dne) a značka zmizí. Kdo byl ve
 * výpravě už předtím, značku nemá – nic.
 */
function releaseStrikers(s: JourneyState, members: readonly JourneyMember[], out: TickOut): void {
  const byHunt = new Map<number, number[]>();
  for (const m of members) {
    if (m.huntId === undefined) continue;
    byHunt.set(m.huntId, [...(byHunt.get(m.huntId) ?? []), m.ref.personId]);
    delete m.huntId;
  }
  for (const [huntId, personIds] of byHunt) {
    out.events.push({
      villageId: huntHome(s).villageId,
      day: s.day + 1,
      ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
      body: { kind: 'hunt-leave', journeyId: s.id, huntId, personIds },
    });
  }
}

/** Proč člověk výpravy na zvíře nejde (`strikeRefusal`). */
export type StrikeRefusal = 'woman' | 'young' | 'wounded' | 'away';

/**
 * Proč člověk `m` výpravy `s` na zvíře nejde (povel `strike`; hunting.md – Pravidla 4): žena
 * (`woman`), mladší `HUNT.minAge` let z `bornDay` (`young`; chybí – smí), raněný (`wounded` – plán,
 * Rozhodnutí 2), mimo domovskou mapu, kde běží souboj, nebo mu vesničan sedlá či odvádí koně
 * (`away` – návrh Clauda); jinak null. Nový člověk ze vsi (bez hloučku) stojí doma.
 */
export function strikeRefusal(s: JourneyState, m: JourneyMember): StrikeRefusal | null {
  if (m.female === true) return 'woman';
  if (m.bornDay !== undefined && ageYears(m.bornDay, s.day) < HUNT.minAge) return 'young';
  if (m.wounded) return 'wounded';
  const cell = s.groups.find((g) => g.id === m.group)?.cell ?? homeOf(s, m.ref.villageId).cell;
  const saddling = s.parties.some((p) => p.horseWork?.riders.includes(m.ref.personId) === true);
  if (saddling || !sameCell(cell, huntHome(s).cell)) return 'away';
  return null;
}

/**
 * Útok na vyhnané zvíře (`strike`; hunting.md – Pravidla 4; plán 2026-11-22-hunting – Úloha 7): bez
 * zvířete venku (`quarryOut`) se zahodí – noví lidé ze vsi ale už odešli (use-case je poslal pryč),
 * proto se hned vrátí (`goHome`). Z vybraných vypadnou a zůstanou, kde jsou, ti, kdo nejdou
 * (`strikeRefusal` – žena, mladší 14 let, raněný, mimo domovskou mapu, práce s koňmi). Ostatní
 * tvoří skupinu jako rozkaz (`gatherParty`), ta loví
 * (`hunting`, lhůta neběží), každý stojí ve vlastním hloučku na místě toho svého (`standApart`)
 * a `joinHunt` je přidá do souboje. Noví lidé ze vsi jsou ve vsi útočníci lovu (`huntId` – use-case
 * je tak značí; kdo byl ve výpravě, je pryč jako dosud). Člen se značkou jiného lovu (přišel na
 * předchozí lov) dostane značku tohoto – use-case mu ji změnil i ve vsi a ves zaplatí další den
 * (`moveHuntAway`; jeden den práce na každý lov – návrh Clauda).
 */
function strike(
  s: JourneyState,
  command: Extract<JourneyCommand, { kind: 'strike' }>,
  out: TickOut,
): void {
  const fresh = freshMembers(s, command.recruits ?? []);
  const hunt = s.hunt;
  if (hunt === undefined || !quarryOut(hunt)) {
    goHome(s, fresh, out);
    return;
  }
  const chosen = chosenMembers(s, command.people).filter((m) => strikeRefusal(s, m) === null);
  const ready = fresh.filter((m) => strikeRefusal(s, m) === null);
  goHome(
    s,
    fresh.filter((m) => !ready.includes(m)),
    out,
  );
  if (chosen.length === 0 && ready.length === 0) return;
  for (const m of ready) m.huntId = hunt.id;
  for (const m of chosen) if (m.huntId !== undefined) m.huntId = hunt.id;
  const target = gatherParty(s, chosen, ready, out);
  leaveFights(s, target);
  delete target.attack;
  delete target.joining;
  delete target.guardAt;
  stopRest(s, target, out);
  target.hunting = true;
  standApart(s, target);
  joinHunt(s, target.id, s.tick);
}

/**
 * Noví lidé ze vsi, kteří nikam nejdou (zahozený útok) – ze vsi už odešli, proto se hned vrátí:
 * nová skupina doma jde domů (`away-ends` s nimi po dojetí). Nikdo nový – nic.
 */
function goHome(s: JourneyState, fresh: readonly JourneyMember[], out: TickOut): void {
  if (fresh.length === 0) return;
  const party: JourneyParty = { id: s.nextId++, phase: 'out', arrivedTick: s.tick };
  s.parties.push(party);
  joinAtHome(s, party.id, fresh, out);
  turnHome(s, party);
}

/**
 * Každý živý člověk skupiny `party` stojí ve vlastním hloučku na místě toho svého (útok – poloha
 * hloučku je poloha bojovníka): první živý zůstane v původním hloučku i s padlými, ostatní dostanou
 * kopii hloučku s novým id (`nextId`).
 */
export function standApart(s: JourneyState, party: JourneyParty): void {
  for (const g of s.groups.filter((x) => x.party === party.id)) {
    const living = s.members.filter((m) => m.group === g.id && m.status === 'active');
    for (const m of living.slice(1)) {
      const own: JourneyGroup = { ...cloneData(g), id: s.nextId++ };
      s.groups.push(own);
      m.group = own.id;
    }
  }
}

/**
 * Práce s koňmi po rozdělení nebo spojení skupin (plán 2026-11-14 – Rozhodnutí 7: rozkaz během
 * sedlání platí po něm; návrh Clauda): jezdci z výběru `picked` si ji vezmou s sebou – nová skupina
 * `target` čeká na tu ze skupin `touched`, která skončí nejpozději, a sejdou se v ní jezdci prací
 * téhož druhu. Skupině zbudou její ostatní jezdci; bez nich nečeká. Jezdec z práce jiného druhu
 * (osedlání i sesednutí v jednom výběru) ji opustí – sesedaný zůstane na koni (kůň je venku dál),
 * sedlaný zůstane bez koně a ves dostane `journey-horse` null (kůň, kterého vesničan vedl, je zase
 * v ohradě).
 */
function carryHorseWork(
  s: JourneyState,
  touched: readonly JourneyParty[],
  target: JourneyParty,
  picked: ReadonlySet<number>,
  out: TickOut,
): void {
  const works = touched.flatMap((p) =>
    p.horseWork?.riders.some((id) => picked.has(id)) ? [p.horseWork] : [],
  );
  let kept: HorseWork | undefined;
  for (const w of works) if (kept === undefined || w.untilTick > kept.untilTick) kept = w;
  if (kept !== undefined) {
    const kind = kept.kind;
    const riders = works
      .filter((w) => w.kind === kind)
      .flatMap((w) => w.riders.filter((id) => picked.has(id)));
    target.horseWork = { ...cloneData(kept), riders };
    if (kind === 'unsaddle') {
      for (const w of works) {
        if (w.kind !== 'saddle') continue;
        for (const id of w.riders) if (picked.has(id)) sendHorse(s, out, id, null);
      }
    }
  }
  for (const p of touched) {
    const rest = p.horseWork?.riders.filter((id) => !picked.has(id));
    if (rest === undefined) continue;
    if (rest.length > 0) p.horseWork!.riders = rest;
    else delete p.horseWork;
  }
}

/**
 * Osedlat (expeditions.md – Koně; plán 2026-11-14 – Rozhodnutí 7): vybraní jsou lidé
 * `chosenMembers` a noví lidé `recruits` – ti stojí doma v nové skupině bez rozkazu; ostatní zůstanou
 * ve svých skupinách (Osedlat skupiny nedělí ani nespojuje). Po skupinách; skupina, která už
 * s koňmi pracuje (`horseWork`), příkaz nevidí:
 * - jezdec s koněm vedeným za uzdu nasedne hned (i venku);
 * - jezdci bez koně u sebe, jejichž hlouček je na domovské mapě a kůň v ohradě (`riderHorse`),
 *   dostanou jednu práci `saddle`: vesničan `pickGroom` k hloučku vůdce těchto jezdců
 *   (`partyLeader`), ohrada koně prvního z nich, trvání `horseWorkTicks`; ves hned dostane
 *   `journey-horse` za každého (kůň s `riderId` jezdce je v ohradě – `applyJourneyHorse` ho vezme);
 * - jezdec venku s koněm v ohradě nenasedne („Kůň je doma.“).
 */
function saddle(
  s: JourneyState,
  command: Extract<JourneyCommand, { kind: 'saddle' }>,
  ctx: TickContext,
  out: TickOut,
): void {
  const chosen = offHunt(s, chosenMembers(s, command.people, true));
  const fresh = freshMembers(s, command.recruits ?? []);
  if (fresh.length > 0) {
    standAtHome(s, fresh, out);
    chosen.push(...fresh);
  }
  if (chosen.length === 0) return;
  const groups = new Map(s.groups.map((g) => [g.id, g]));
  const skip = new Set(s.members.map((m) => m.ref.personId));
  const home = lazyHomeVillage(s, ctx);
  for (const party of s.parties) {
    if (party.horseWork) continue;
    const waiting: { m: JourneyMember; horseId: number; pen: Pen }[] = [];
    for (const m of chosen) {
      const g = groups.get(m.group)!;
      if (g.party !== party.id) continue;
      if (m.horse === 'led') {
        m.mounted = true;
        m.horse = 'ridden';
        continue;
      }
      const own = homeOf(s, m.ref.villageId);
      if (m.horse !== undefined || m.horseId === undefined || !sameCell(g.cell, own.cell)) {
        continue;
      }
      // koně z ohrady vede jeden vesničan – za skupinu jen jezdci jedné vsi (Úloha B9)
      if (waiting.length > 0 && memberHomeId(s, waiting[0]!.m) !== own.villageId) continue;
      const village = home(own.villageId);
      const found = village && riderHorse(village, m.ref.personId, m.horseId, s.day);
      if (found) waiting.push({ m, horseId: m.horseId, pen: found.pen });
    }
    const village = waiting.length > 0 ? home(memberHomeId(s, waiting[0]!.m)) : null;
    if (village === null) continue;
    const near = groups.get(partyLeader(waiting.map((w) => w.m))!.group)!.pos;
    const pen = { x: waiting[0]!.pen.x, z: waiting[0]!.pen.z };
    const groom = pickGroom(village, s.day, near, skip);
    const ticks = horseWorkTicks({
      kind: 'saddle',
      groom: groom?.from ?? null,
      pen,
      riders: near,
      day: s.day,
    });
    party.horseWork = {
      kind: 'saddle',
      groomId: groom?.personId ?? null,
      riders: waiting.map((w) => w.m.ref.personId),
      fromTick: s.tick,
      untilTick: s.tick + ticks,
      pen,
    };
    for (const w of waiting) sendHorse(s, out, w.m.ref.personId, w.horseId);
  }
}

/**
 * Sesednout (expeditions.md – Koně: jde kdykoli) jezdcům na koni (`horse: 'ridden'`) z výběru
 * `chosenMembers`, po skupinách; skupina, která už s koňmi pracuje, příkaz nevidí:
 * - doma (hlouček na domovské mapě, kůň jezdce ve vsi – `riderHorse`) s vesničanem (`pickGroom`)
 *   jedna práce `unsaddle` – jezdci sedí do `untilTick`, pak je kůň v ohradě (`finishHorseWork`);
 * - jinak hned `mounted` false a kůň vedený za uzdu (`led`) – mimo ves, doma bez nikoho (Rozhodnutí
 *   7: kůň zůstane u jezdce do návratu) i kůň, o kterém ves neví (starší bod).
 */
function dismount(
  s: JourneyState,
  command: Extract<JourneyCommand, { kind: 'dismount' }>,
  ctx: TickContext,
): void {
  const chosen = offHunt(s, chosenMembers(s, command.people, true)).filter(
    (m) => m.horse === 'ridden',
  );
  if (chosen.length === 0) return;
  const groups = new Map(s.groups.map((g) => [g.id, g]));
  const skip = new Set(s.members.map((m) => m.ref.personId));
  const home = lazyHomeVillage(s, ctx);
  for (const party of s.parties) {
    if (party.horseWork) continue;
    const riding = chosen.filter((m) => groups.get(m.group)!.party === party.id);
    const atHome: { m: JourneyMember; pen: Pen }[] = [];
    for (const m of riding) {
      const own = homeOf(s, m.ref.villageId);
      if (!sameCell(groups.get(m.group)!.cell, own.cell)) continue;
      if (atHome.length > 0 && memberHomeId(s, atHome[0]!.m) !== own.villageId) continue;
      const village = home(own.villageId);
      const found = village && riderHorse(village, m.ref.personId, m.horseId, s.day);
      if (found) atHome.push({ m, pen: found.pen });
    }
    const village = atHome.length > 0 ? home(memberHomeId(s, atHome[0]!.m)) : null;
    if (village !== null) {
      const near = groups.get(partyLeader(atHome.map((h) => h.m))!.group)!.pos;
      const groom = pickGroom(village, s.day, near, skip);
      if (groom !== null) {
        const pen = { x: atHome[0]!.pen.x, z: atHome[0]!.pen.z };
        const ticks = horseWorkTicks({
          kind: 'unsaddle',
          groom: groom.from,
          pen,
          riders: near,
          day: s.day,
        });
        party.horseWork = {
          kind: 'unsaddle',
          groomId: groom.personId,
          riders: atHome.map((h) => h.m.ref.personId),
          fromTick: s.tick,
          untilTick: s.tick + ticks,
          pen,
        };
      }
    }
    const unsaddled = new Set(party.horseWork?.riders ?? []);
    for (const m of riding) {
      if (unsaddled.has(m.ref.personId)) continue;
      m.mounted = false;
      m.horse = 'led';
    }
  }
}

/**
 * Lidé z `members` mimo skupiny, které útočí na zvíře – Osedlat a Sesednout útočníka v souboji
 * nezmění (kůň bojovníka je stav souboje; návrh Clauda – jiný rozkaz lov opustí, pak jde obojí).
 */
function offHunt(s: JourneyState, members: JourneyMember[]): JourneyMember[] {
  const hunting = new Set(s.parties.filter((p) => p.hunting).map((p) => p.id));
  if (hunting.size === 0) return members;
  const partyOfGroup = new Map(s.groups.map((g) => [g.id, g.party]));
  return members.filter((m) => !hunting.has(partyOfGroup.get(m.group)!));
}

/**
 * Domovské vsi taktu (`homeVillage`) – každá načtená jen jednou a jen tehdy, když ji příkaz
 * potřebuje (id vsi; chybí – `home`).
 */
function lazyHomeVillage(s: JourneyState, ctx: TickContext): (id?: string) => VillageState | null {
  const villages = new Map<string, VillageState | null>();
  return (id = s.home.villageId) => {
    if (!villages.has(id)) villages.set(id, homeVillage(s, ctx, id));
    return villages.get(id)!;
  };
}

/**
 * Zbytek skupiny po rozdělení stojí, kde je, a čeká (expeditions.md – Výběr a skupina): hloučky
 * zastaví, lhůta běží od tohoto taktu. Hlouček, který šel a zastavil, dojel – znalost jeho mapy jde
 * rodu jako po dojetí.
 */
export function stopRest(s: JourneyState, p: JourneyParty, out: TickOut): void {
  const shared = new Set<string>();
  for (const g of s.groups) {
    if (g.party !== p.id) continue;
    if (!g.arrived && !shared.has(cellKey(g.cell))) {
      shared.add(cellKey(g.cell));
      shareKnowledge(s, g.cell, out);
    }
    g.goal = null;
    g.route = [];
    g.leg = null;
    g.arrived = true;
    delete g.patrolHeld;
  }
  p.phase = 'out';
  p.arrivedTick = s.tick;
  delete p.crossing;
}

/**
 * Rozkaz skupině `party` – dostanou ho všechny její hloučky; `from` je místo vůdce. „Jdi sem“ míří
 * na místo `pos` na mapě `order.cell` (chybí = mapa vůdce), „Přes okraj“ na místo naproti na okraji
 * sousední mapy (`edgeCrossing` od vůdce; nesousední políčko se zahodí beze změny), „Domů“ do
 * domovské vsi. Nový rozkaz nahradí starý, zruší čekání i hlídání (`patrol`, `bySteward` – plán
 * 2026-12-05-patrols, Rozhodnutí 2) a obranu mostu (`defends`); „Jdi sem“ a „Přes okraj“ vrátí
 * i skupinu, která se vrací.
 */
export function orderParty(
  s: JourneyState,
  party: JourneyParty,
  order: JourneyOrder,
  from: CampaignPlace,
): void {
  if (leavesLocalMap(s, order)) return;
  const groups = s.groups.filter((g) => g.party === party.id);
  switch (order.kind) {
    case 'go': {
      const to = { cell: order.cell ?? from.cell, pos: order.pos };
      for (const g of groups) sendGroup(g, to);
      party.phase = 'out';
      delete party.crossing;
      break;
    }
    case 'cross': {
      if (directionBetween(from.cell, order.cell) === null) return;
      // cíl do pohledu: místo naproti na okraji sousední mapy; hlouček zastaví, kde okraj přejde
      const to = { cell: order.cell, pos: edgeCrossing(from.cell, order.cell, from.pos) };
      for (const g of groups) sendGroup(g, to);
      party.phase = 'out';
      party.crossing = true;
      break;
    }
    case 'home':
      // každý hlouček do vsi svých lidí – skupinu z víc vsí Domů rozdělí (Úloha B9)
      sendPartyHome(s, party.id);
      party.phase = 'returning';
      delete party.crossing;
      break;
  }
  party.arrivedTick = null;
  delete party.patrol;
  delete party.bySteward;
  // rozkaz převezme obránce mostu (plán 2026-12-10-bridge-defence – Úloha 4)
  delete party.defends;
  // rozkaz útok ukončí a lidi skupiny z boje vyvede (groups.md – Rozhodnutí plánu 8)
  delete party.attack;
  delete party.joining;
  delete party.guardAt;
  leaveFights(s, party);
  // nový rozkaz platí hned i u hloučku, který zastavila hlídka (`patrolStep`) – i u hloučků, které
  // Domů oddělilo podle vsí; vchod do budovy ruší (Úloha 7 – `enterHouse` ho dá znovu)
  for (const g of s.groups) {
    if (g.party !== party.id) continue;
    delete g.patrolHeld;
    delete g.entering;
  }
}

/**
 * Vede rozkaz z mapy vsi výpravy v místní mřížce rodu (`localGrid` – lov odříznutého nováčka;
 * hunting.md – Lov odříznutého nováčka)? „Přes okraj“ vždy, „Jdi sem“ na jiné políčko než domovské;
 * takový rozkaz se zahodí jako „Přes okraj“ na nesousední políčko. Výprava ve světě – nikdy.
 */
export function leavesLocalMap(
  s: Pick<JourneyState, 'localGrid' | 'home'>,
  order: JourneyOrder,
): boolean {
  if (s.localGrid !== true) return false;
  if (order.kind === 'cross') return true;
  return order.kind === 'go' && order.cell !== undefined && !sameCell(order.cell, s.home.cell);
}

/**
 * Odvolání domů (worker a válka – lord-control.md, Pořadí zavedení): skupiny s hloučkem na
 * některém z `cells`, nebo s cílem tam, jdou domů. Skupina, která se už vrací, jde dál.
 */
function recall(s: JourneyState, cells: readonly GridCell[]): void {
  const on = (cell: GridCell): boolean => cells.some((c) => sameCell(c, cell));
  for (const p of s.parties) {
    if (p.phase === 'returning') continue;
    const there = s.groups.some(
      (g) => g.party === p.id && (on(g.cell) || (g.goal !== null && on(g.goal.cell))),
    );
    if (there) turnHome(s, p);
  }
}

/**
 * Skupina jde domů bez rozkazu hráče – po čekání, odvolání, konci lovu nebo zlomu v boji (i jako
 * obránce); skupina, která útočí na zvíře, napřed lov opustí (`leaveHunt`), útočící skupina boj
 * (`leaveFights`). Hlídání (`patrol`, `bySteward`), útok (`attack`) i obrana mostu (`defends`)
 * skončí.
 */
export function turnHome(s: JourneyState, party: JourneyParty): void {
  leaveHunt(s, party.id);
  delete party.attack;
  delete party.joining;
  delete party.guardAt;
  leaveFights(s, party);
  party.phase = 'returning';
  party.arrivedTick = null;
  delete party.crossing;
  delete party.patrol;
  delete party.bySteward;
  delete party.defends;
  sendPartyHome(s, party.id);
  for (const g of s.groups) if (g.party === party.id) delete g.patrolHeld;
}

/**
 * Rod výpravy převzalo NPC (population.md – Rod převezme NPC; záměr `all-home`): výprava přejde na
 * NPC účet `playerId` a každá skupina venku jde domů (`turnHome` – ať ji vede hráč, zástupce, nebo
 * NPC velitel). Nájezd, který skupina vedla, pak nikdo nevede a v příštím taktu skončí ústupem jako
 * po rozkazu Domů; kořist, dobytek a zajatci jdou se skupinou. Skupina už na cestě domů beze změny.
 */
export function allHome(s: JourneyState, playerId: string): void {
  s.playerId = playerId;
  for (const p of s.parties) if (p.phase === 'out') turnHome(s, p);
}

/**
 * Hloučky skupiny `party`, pro které platí `same`, splynou do prvního z nich (pořadí `groups`):
 * jeho lidé přejdou, druhý hlouček zmizí.
 */
export function mergeGroups(
  s: JourneyState,
  party: number,
  same: (a: JourneyGroup, b: JourneyGroup) => boolean,
): void {
  const groups = s.groups.filter((g) => g.party === party);
  const gone = new Set<JourneyGroup>();
  for (let i = 0; i < groups.length; i++) {
    const a = groups[i]!;
    if (gone.has(a)) continue;
    for (let j = i + 1; j < groups.length; j++) {
      const b = groups[j]!;
      // hlouček v budově splyne jen s hloučkem v téže budově (Úloha 10)
      if (gone.has(b) || !sameInside(a, b) || !same(a, b)) continue;
      gone.add(b);
      // stojí na stejném místě – paměť cesty druhého vede sem také
      if (!a.crossings && b.crossings) a.crossings = b.crossings;
      for (const m of s.members) if (m.group === b.id) m.group = a.id;
      moveCarts(s, b.id, a.id);
    }
  }
  if (gone.size > 0) s.groups = s.groups.filter((g) => !gone.has(g));
}

/** Hloučky stojí na stejném místě (políčko i poloha). */
export function samePlace(a: JourneyGroup, b: JourneyGroup): boolean {
  return sameCell(a.cell, b.cell) && a.pos.x === b.pos.x && a.pos.z === b.pos.z;
}

/**
 * Nový člověk výpravy v hloučku `group`: zdravý, živý; jezdec s `horseId` a `strengthMounted`. Kůň
 * je v ohradě, dokud ho jezdec neosedlá.
 */
export function recruitMember(recruit: JourneyRecruit, group: number): JourneyMember {
  return {
    ref: { ...recruit.ref },
    lord: recruit.lord,
    mounted: false,
    ...(recruit.horseId === undefined ? {} : { horseId: recruit.horseId }),
    strength: recruit.strength,
    ...(recruit.strengthMounted === undefined ? {} : { strengthMounted: recruit.strengthMounted }),
    fight: recruit.fight,
    health: WAR.combat.health,
    wounded: false,
    status: 'active',
    group,
    ...(recruit.name === undefined ? {} : { name: recruit.name }),
    ...(recruit.female ? { female: true as const } : {}),
    ...(recruit.bornDay === undefined ? {} : { bornDay: recruit.bornDay }),
    ...(recruit.bow === undefined ? {} : { bow: recruit.bow }),
    ...(recruit.riding === undefined ? {} : { riding: recruit.riding }),
    ...(recruit.line ? { line: true as const } : {}),
    ...(recruit.hasBow === undefined ? {} : { hasBow: recruit.hasBow }),
    ...(recruit.bowStrength === undefined ? {} : { bowStrength: recruit.bowStrength }),
    ...(recruit.quiver === undefined ? {} : { quiver: recruit.quiver }),
    ...(recruit.foodKg === undefined ? {} : { foodKg: recruit.foodKg }),
  };
}

/**
 * Znalost mapy `cell` do úložiště rodu (Úloha 10): celé, co o ní výprava zná – sloučení
 * (`mergeKnowledge`) z toho vezme, co je novější. Domovská mapa a mapa bez záznamu nic nevydají.
 */
export function shareKnowledge(s: JourneyState, cell: GridCell, out: TickOut): void {
  const seen = s.seen?.[cellKey(cell)];
  if (seen) (out.knowledge ??= []).push({ cell: { x: cell.x, y: cell.y }, seen });
}
