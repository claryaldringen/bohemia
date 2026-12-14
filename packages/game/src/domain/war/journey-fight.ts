import { cloneData } from '../village/core/clone';
import { sameCell, type GridCell } from '../village/people/world-grid';
import type { VillageState } from '../village/types';
import {
  battleTick,
  openBattle,
  rankSpot,
  type BattleAttacker,
  type BattleField,
  type BattleSide,
  type BattleState,
  type Fighter,
} from './battle';
import { cellKey, gridOf, MissingData, type TickContext, type TickOut } from './tick-context';
import { beatAtDoor, doorHeld, doorQueue, leaveDoor } from './church-door-fight';
import type { Defender } from './defenders';
import { memberFightStrength } from './fight-strength';
import { homeVillage, riderHorse } from './journey-horses';
import { chooseFoe, sameTarget, standApart, stopRest, turnHome } from './journey-parties';
import { approachBridge } from './journey-bridge';
import { approachBuilding } from './journey-burn';
import { approachStructure } from './journey-structure';
import { approachChurch } from './journey-church';
import { outsidePresences } from './journey-inside';
import { approachCaravan, caravanRaidStep, inCaravanRaid } from './journey-caravan';
import { approachVillage, inRaid, raidStep } from './journey-raid';
import type {
  DoorSeat,
  FightGuest,
  FightRef,
  FightSeat,
  PartyTarget,
  JourneyFight,
  JourneyGroup,
  JourneyMember,
  JourneyParty,
  JourneyState,
  LootArms,
  PartyPresence,
  PartyRider,
} from './journey-types';
import { giveCaptives, takeCaptives, type TakenPerson } from './journey-captives';
import { groupHome, homeOf, isCaptive, memberHomeId } from './journey-homes';
import type { Pos } from './march-grid';
import { sendGroup } from './movement';
import { dist2, inFight } from './orders';
import { quiverOf, sweepField, type FieldSweep } from './arrows';
import { addLootArms, attackerBow, quiversOf, setMemberQuiver } from './journey-quiver';
import { partyDefenders } from './patrol-fight';
import { inSight } from './sight';
import { WAR } from './rules-war';
import { hoursPerTick, tickRandom } from './ticks';

// Útok a boj skupin výpravy (groups.md – body 2, 6–8; plán 2026-12-06-groups – Úloha A1,
// Rozhodnutí plánu 1–8): skupina s cílem `attack` jde k nejbližšímu hloučku cíle – skupiny jiné
// výpravy na své mapě (fakta světa kroku `partiesOn`, obnovená každý takt). Jakmile je cíl
// v dohledu kteréhokoli jejího hloučku (`inSight`), otevře se boj muž po muži (`battle.ts` – tentýž
// boj jako tažení a hlídka) na mřížce pochodu mapy bez opevnění: její lidé silou podle člověka
// (`fightStrength`) proti lidem hloučků cíle (`partyDefenders`). Každý takt `battleTick`, propis
// poloh, zdraví a ztrát útočníků; konec boje pošle zlomené domů, vítěze na další skupinu rodu ve
// válce v dohledu, jinak stojí a čekají. Boj patří útočníkovi – napadená výprava dostane záměry
// (`TickOut.fightCommands`, Úloha A2): `engaged` při otevření, `army-losses` a `released` na
// konci (i když výprava útočníka skončí uprostřed boje – `abandonFights`). Mutuje stav taktu (kopii,
// kterou `journeyTick` zahodí, chybí-li data); náhoda jen ze seedu výpravy, taktu a id boje.
// Ves reaguje (Úloha A5, Rozhodnutí plánu 13): hráč napadené skupiny dostane při otevření boje
// upozornění `party-attacked`. Stráž (groups.md, bod 20 – Martin 6. 12. 2026: „Mezi stráží
// a vojskem držícím místo není žádný rozdíl - jen v počtu“): hlídka za války sama zaútočí na
// nepřítele blíž než `WAR.holdPlaceM` (`guard`) a po útoku se vrátí na své místo (`guardAt`).
// Víc útočníků v jednom boji (groups.md, bod 30 – Martin 6. 12. 2026: „Ano, každý může zaútočit na
// toho na oho chce. Nevím, proč by měl někdo dostat hlášku už bojují“; Úloha A6): útok na skupinu,
// která už bojuje v boji jiné výpravy, se k tomu boji přidá na opačnou stranu, než stojí cíl
// (`joinFight` – skupina stojí v dohledu, `joining`); výprava, které boj patří, ji z fakt přijme
// (`admitGuests` – host boje `FightGuest`) a pošle jí `engaged`, na konci ztráty a propuštění.
// Boj u vyražených dveří kostela (plán 2026-12-10-church-attack – Úloha 9; `church-door-fight.ts`):
// `openDoorFight` z Útoku na kostel otevře boj s lidmi v kostele (`JourneyFight.door`), před každým
// taktem fronta (`doorQueue`), vyhraný boj nechá útok na kostel běžet (kořist a zapálení).

/** Část boje, kterou sdílí boj skupin a přepadení karavany (`journey-caravan.ts`). */
type FightBody = Pick<JourneyFight, 'battle' | 'parties'>;

/**
 * Takt útoků a bojů výpravy (`journeyTick` po příkazech a čekání, před pohybem): napřed Stráž za
 * války (`guard` – nepřítel blízko dostane útok), pak skupiny s útokem mimo boj (přiblížení,
 * otevření boje, přidání do boje s týmž cílem), nakonec takt každého boje. Vrátí, zda někdo
 * z útočníků padl či byl raněn (`afterLosses`).
 */
export function fightTick(s: JourneyState, tick: number, ctx: TickContext, out: TickOut): boolean {
  for (const p of s.parties) {
    if (p.patrol !== undefined && p.phase === 'out' && p.attack === undefined && !p.engaged) {
      guard(s, p, ctx);
    }
  }
  for (const p of [...s.parties]) {
    if (p.attack === undefined || inBattle(s, p) || inRaid(s, p) || inCaravanRaid(s, p)) continue;
    // cíl ves (Úloha B4): přiblížení a nájezd (`journey-raid.ts`)
    if (p.attack.kind === 'village') approachVillage(s, p, tick, ctx, out);
    else if (p.attack.kind === 'caravan') approachCaravan(s, p, tick, ctx, out);
    // cíl most (bridges.md – Zničení ve válce): k pilíři a sekat (`journey-bridge.ts`)
    else if (p.attack.kind === 'bridge') approachBridge(s, p, ctx, out);
    // cíl dům (groups.md – 31–35, 58): nájezd na jeho ves, pak zapálit (`journey-burn.ts`)
    else if (p.attack.kind === 'building') approachBuilding(s, p, tick, ctx, out);
    // cíl kostel (groups.md – 55–56): nájezd na jeho ves, kořist a zapálení (`journey-church.ts`)
    else if (p.attack.kind === 'church') approachChurch(s, p, tick, ctx, out);
    // cíl dřevěná stavba (plán 2026-12-10-wooden-fire): nájezd na její ves s cílem hloučků (`journey-structure.ts`)
    else if (p.attack.kind === 'structure') approachStructure(s, p, tick, ctx, out);
    else approach(s, p, tick, ctx, out);
  }
  let losses = false;
  for (const fight of [...(s.fights ?? [])]) {
    if (battleStep(s, fight, tick, ctx, out)) losses = true;
  }
  if (s.fights?.length === 0) delete s.fights;
  for (const raid of [...(s.raids ?? [])]) {
    if (raidStep(s, raid, tick, ctx, out)) losses = true;
  }
  // přepadení karavan kupců (Úloha B14)
  for (const raid of s.caravanRaids ?? []) {
    if (caravanRaidStep(s, raid, tick, ctx, out)) losses = true;
  }
  return losses;
}

/** Je skupina v některém boji výpravy? */
function inBattle(s: JourneyState, p: JourneyParty): boolean {
  return (s.fights ?? []).some((f) => f.parties.includes(p.id));
}

/** Hloučky skupiny s živými lidmi (pořadí `groups`). */
export function mannedGroups(s: JourneyState, p: JourneyParty): JourneyGroup[] {
  const alive = new Set(s.members.filter((m) => m.status === 'active').map((m) => m.group));
  return s.groups.filter((g) => g.party === p.id && alive.has(g.id));
}

/**
 * Skupiny výprav venku na mapě (`partiesOn` bez hloučků v kostele – `outsidePresences`); svět bez
 * dotazu – žádné, nenačtené – `MissingData`.
 */
function presencesOn(cell: GridCell, ctx: TickContext): readonly PartyPresence[] {
  return outsidePresences(allPresencesOn(cell, ctx));
}

/**
 * Všechny skupiny výprav na mapě i s hloučky v kostele (`partiesOn` – boj u dveří kostela a zajetí
 * v něm); svět bez dotazu – žádné, nenačtené – `MissingData`.
 */
function allPresencesOn(cell: GridCell, ctx: TickContext): readonly PartyPresence[] {
  const on = ctx.world.partiesOn;
  if (on === undefined) return [];
  const found = on(cell);
  if (found === null) throw new MissingData([{ ...cell }], []);
  return found;
}

/** Hloučky cíle s lidmi na mapě `cell` (pořadí z fakt) a jezdci na koni v nich. */
type Spot = { pos: Pos; members: number[]; riders?: PartyRider[] };

/**
 * Lidé hloučků `spots` do boje (`partyDefenders` – v šiku kolem místa hloučku na mřížce bojiště
 * `field`) – jezdec z fakt na koni (groups.md, bod 25).
 */
function spotDefenders(
  home: VillageState,
  spots: readonly Spot[],
  day: number,
  field: BattleField,
): Defender[] {
  return partyDefenders(
    home,
    spots,
    day,
    field.grid,
    spots.flatMap((g) => g.riders ?? []),
  );
}

function spotsOf(presence: PartyPresence | undefined, cell: GridCell): Spot[] {
  return (presence?.groups ?? []).filter((g) => sameCell(g.cell, cell) && g.members.length > 0);
}

/**
 * Stráž za války (groups.md, bod 20): skupina rodu ve válce (`enemyHouses`), jejíž hlouček je blíž
 * než `WAR.holdPlaceM` od některého hloučku Stráže na téže mapě (i když už bojuje – přidá se k boji,
 * bod 30), dostane útok – nejbližší (při shodě první z fakt). Místo Stráže (`guardAt`) je místo jejího
 * prvního hloučku – po útoku se tam vrátí (`endAttack`). V míru nic; mapy se čtou jen za války.
 */
function guard(s: JourneyState, p: JourneyParty, ctx: TickContext): void {
  const enemies = ctx.world.enemyHouses;
  if (enemies === undefined || enemies.size === 0) return;
  const own = mannedGroups(s, p);
  const first = own[0];
  if (first === undefined) return;
  // Stráž na cestě na své místo (po útoku, nebo hlídání zadané za chůze) – místem je cíl cesty
  const post = first.goal ?? first;
  const reach = WAR.holdPlaceM * WAR.holdPlaceM;
  const cells = new Map(own.map((g) => [cellKey(g.cell), g.cell]));
  let best: PartyPresence | null = null;
  let bestD = Infinity;
  for (const cell of cells.values()) {
    const here = own.filter((g) => sameCell(g.cell, cell));
    for (const x of presencesOn(cell, ctx)) {
      if (x.journeyId === s.id || !enemies.has(x.houseId)) continue;
      for (const spot of spotsOf(x, cell)) {
        for (const g of here) {
          const d = dist2(g.pos, spot.pos);
          if (d <= reach && d < bestD) {
            best = x;
            bestD = d;
          }
        }
      }
    }
  }
  if (best === null) return;
  const { journeyId, partyId, playerId, houseId, villageId } = best;
  p.attack = { kind: 'party', journeyId, partyId, playerId, houseId, villageId };
  p.guardAt = { cell: { ...post.cell }, pos: { ...post.pos } };
}

/**
 * Přiblížení (Rozhodnutí plánu 4): cíl se hledá na mapách hloučků skupiny (v pořadí hloučků). Na
 * žádné není (odešel, výprava skončila, nemá lidi) – útok skončí, skupina stojí a čeká (`stopRest`).
 * V dohledu – boj (`openFight`), nebo, bojuje-li cíl v boji jiné výpravy, přidání k němu
 * (`joinFight`; groups.md, bod 30). Jinak jdou všechny hloučky k hloučku cíle nejbližšímu prvnímu z nich
 * na mapě cíle; cíl se obnoví, až hlouček stojí (došel, nebo nový útok) a cíl je jinde – po cestě
 * se úsek nepočítá znovu každý takt. Volá ho i Útok na kostel, když útok přejde na skupinu, kterou
 * hořící střecha vyhnala ven (`journey-church.ts`).
 */
export function approach(
  s: JourneyState,
  p: JourneyParty,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  const own = mannedGroups(s, p);
  if (own.length === 0) return;
  const t = p.attack as PartyTarget;
  const cells = new Map(own.map((g) => [cellKey(g.cell), g.cell]));
  let cell: GridCell | null = null;
  let presence: PartyPresence | null = null;
  let spots: Spot[] = [];
  for (const c of cells.values()) {
    const found = presencesOn(c, ctx).find((x) => sameTarget(x, t));
    spots = spotsOf(found, c);
    if (found !== undefined && spots.length > 0) {
      cell = c;
      presence = found;
      break;
    }
  }
  if (cell === null || presence === null) {
    endAttack(s, p, out);
    return;
  }
  const grid = gridOf(cell, s.day, ctx);
  const here = own.filter((g) => sameCell(g.cell, cell));
  if (here.some((g) => spots.some((x) => inSight(grid, g.pos, x.pos)))) {
    const seat = presence.fight;
    if (seat !== null && seat.journeyId !== s.id) joinFight(s, p, seat, cell, ctx, out);
    else openFight(s, p, cell, spots, tick, ctx, out);
    return;
  }
  delete p.joining;
  const lead = (here[0] ?? own[0]!).pos;
  const spot = nearest(lead, spots);
  for (const g of own) {
    const goal = g.goal;
    const walking = goal !== null && !g.arrived && sameCell(goal.cell, cell);
    const there =
      goal !== null && sameCell(goal.cell, cell) && samePos(g.orderedPos ?? goal.pos, spot.pos);
    if (walking || there) continue;
    sendGroup(g, { cell, pos: { ...spot.pos } });
  }
}

/**
 * Útok skončí (cíl odešel, nemá lidi, nikdo nemůže bojovat, boj vyhraný bez dalšího cíle) – skupina
 * stojí a čeká. Stráž, která útočila sama (`guardAt`) a hlídá dál, jde zpátky na své místo.
 */
export function endAttack(s: JourneyState, p: JourneyParty, out: TickOut): void {
  const post = p.patrol !== undefined ? p.guardAt : undefined;
  delete p.attack;
  delete p.joining;
  delete p.guardAt;
  stopRest(s, p, out);
  if (post === undefined) return;
  for (const g of s.groups) if (g.party === p.id) sendGroup(g, post);
  p.arrivedTick = null;
}

/**
 * Přidání k cizímu boji (groups.md, bod 30; Úloha A6): cíl v dohledu bojuje v boji `seat` jiné
 * výpravy – skupina zastaví a čeká, až ji ten boj přijme (`joining` na opačnou stranu, než stojí cíl;
 * přijme ji výprava, které boj patří – `admitGuests`). Válku začne vůči rodu cíle jako otevření boje
 * (`attacks`) a hráč cíle dostane `party-attacked`, není-li na té straně boje už někdo z rodu
 * výpravy. Čeká-li už na týž boj a stranu – nic (hlásí se jednou).
 */
function joinFight(
  s: JourneyState,
  p: JourneyParty,
  seat: FightSeat,
  cell: GridCell,
  ctx: TickContext,
  out: TickOut,
): void {
  const side: BattleSide = seat.side === 'attack' ? 'defend' : 'attack';
  const want: FightSeat = { journeyId: seat.journeyId, fightId: seat.fightId, side };
  if (p.joining !== undefined && sameSeat(p.joining, want)) return;
  p.joining = want;
  // stojí v dohledu – čekání (`waitDays`) skupině s útokem neběží
  stopRest(s, p, out);
  const t = p.attack as PartyTarget;
  (out.attacks ??= []).push({
    defenderHouseId: t.houseId,
    defenderVillageId: t.villageId,
    day: s.day,
  });
  // nový útočník z jiného rodu (Rozhodnutí plánu 13): na straně výpravy ještě nikdo z jejího rodu
  const others = presencesOn(cell, ctx).some(
    (x) =>
      x.houseId === s.houseId &&
      ((x.fight !== null && sameSeat(x.fight, want)) ||
        (x.joining !== undefined && sameSeat(x.joining, want))),
  );
  const own = s.parties.some(
    (q) =>
      q !== p &&
      ((q.joining !== undefined && sameSeat(q.joining, want)) ||
        (q.engaged !== undefined &&
          sameSeat({ ...q.engaged, side: q.engaged.side ?? 'defend' }, want))),
  );
  if (others || own) return;
  out.notices.push({
    playerId: t.playerId,
    kind: 'party-attacked',
    payload: { villageId: t.villageId, houseId: s.houseId },
    gameDay: s.day,
  });
}

/** Týž boj a strana. */
function sameSeat(a: FightSeat, b: FightSeat): boolean {
  return sameFight(a, b) && a.side === b.side;
}

/** Týž boj (výprava a id boje). */
function sameFight(a: FightRef, b: FightRef): boolean {
  return a.journeyId === b.journeyId && a.fightId === b.fightId;
}

/**
 * Otevření boje (Rozhodnutí plánu 4–6): skupina zastaví, každý její člověk stojí ve vlastním hloučku
 * (`standApart` – poloha hloučku je poloha bojovníka). Bojují její živí nezranění lidé na mapě
 * cíle (`a:<id osoby>`, skupina boje = skupina výpravy s rozkazem „útočit na vše“, šik pět v řadě
 * po 2 m jako tažení) proti lidem hloučků cíle (`spotDefenders` – síla ze stavu domovské vsi
 * cíle, jezdec z fakt na koni, každý hlouček stojí u svého místa). Běží-li už boj výpravy s týmž
 * cílem na téže mapě (cíl boje, nebo host mezi napadenými – Úloha A6), skupina se do něj přidá;
 * útok na hosta mezi útočníky
 * vlastního boje se zahodí (návrh Clauda – spojenec se nestane nepřítelem uprostřed boje); jinak nový boj (`nextId`), útok na rod cíle (`attacks` – válka prvním
 * bojem, Rozhodnutí plánu 11) a cílové výpravě záměr `engaged` v tomto taktu (Rozhodnutí plánu 9).
 * Nikdo k boji (zranění, cíl bez lidí ve vsi) – útok skončí.
 */
function openFight(
  s: JourneyState,
  p: JourneyParty,
  cell: GridCell,
  spots: readonly Spot[],
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  const t = p.attack as PartyTarget;
  const home = homeVillage(s, ctx);
  if (home === null) return;
  const field = fieldOf(s, cell, ctx);
  const attackers = attackersOf(s, p, home, cell, field, (id) => homeVillage(s, ctx, id));
  const running = (s.fights ?? []).find(
    (f) =>
      sameCell(f.cell, cell) &&
      f.battle.outcome === 'ongoing' &&
      (sameTarget(f.target, t) || (f.guests ?? []).some((g) => sameTarget(g, t))),
  );
  const ally = running?.guests?.some((g) => sameTarget(g, t) && g.side === 'attack') ?? false;
  if (attackers.length === 0 || ally) {
    endAttack(s, p, out);
    return;
  }
  delete p.joining;
  if (running) joinOwnFight(running, p, attackers);
  else {
    const defenders = targetDefenders(s, t, spots, field, ctx);
    if (defenders.length === 0) {
      endAttack(s, p, out);
      return;
    }
    newFight(s, p, t, cell, attackers, defenders, tick, out);
  }
  stopRest(s, p, out);
  p.arrivedTick = null;
  standApart(s, p);
  if (t.personId !== undefined) {
    const people = new Set(attackers.map((a) => a.member));
    chooseFoe(
      s,
      s.members.filter((m) => people.has(m.ref.personId) && !isCaptive(m)),
      { journeyId: t.journeyId, personId: t.personId },
    );
  }
}

/**
 * Lidé cíle `t` z hloučků `spots` do boje na bojišti `field` (`spotDefenders` – síla ze stavu
 * domovské vsi cíle); domovská ves zanikla – nikdo, nenačtená – `MissingData`.
 */
function targetDefenders(
  s: JourneyState,
  t: PartyTarget,
  spots: readonly Spot[],
  field: BattleField,
  ctx: TickContext,
): Defender[] {
  const targetHome = ctx.world.villageAt(t.villageId, s.day);
  if (targetHome === null && !ctx.world.villageGone?.(t.villageId)) {
    throw new MissingData([], [t.villageId]);
  }
  return targetHome ? spotDefenders(targetHome, spots, s.day, field) : [];
}

/** Skupina `p` se přidá k běžícímu boji výpravy `fight` s útočníky `attackers`. Mutuje boj. */
function joinOwnFight(fight: JourneyFight, p: JourneyParty, attackers: BattleAttacker[]): void {
  const extra = openBattle({
    attackers,
    defenders: [],
    groups: [{ id: p.id, order: 'attack-all' as const, holdAt: null }],
    commander: null,
    deputy: null,
    liveCommand: false,
  });
  const ids = new Set(extra.fighters.map((f) => f.id));
  const b = fight.battle;
  b.fighters = [...b.fighters.filter((f) => !ids.has(f.id)), ...extra.fighters];
  b.groups = [...b.groups.filter((g) => g.side !== 'attack' || g.id !== p.id), ...extra.groups];
  fight.parties.push(p.id);
}

/**
 * Nový boj skupiny `p` s cílem `t` na mapě `cell` (`nextId`): útok na rod cíle (`attacks` – válka
 * prvním bojem), cílové výpravě `engaged` v tomto taktu a hráči cíle `party-attacked`. Mutuje stav.
 */
function newFight(
  s: JourneyState,
  p: JourneyParty,
  t: PartyTarget,
  cell: GridCell,
  attackers: readonly BattleAttacker[],
  defenders: readonly Defender[],
  tick: number,
  out: TickOut,
): JourneyFight {
  const battle = openBattle({
    attackers,
    defenders,
    groups: [{ id: p.id, order: 'attack-all' as const, holdAt: null }],
    commander: null,
    deputy: null,
    liveCommand: false,
  });
  battle.openTick = tick;
  const target = cloneData(t);
  delete target.personId;
  const fight: JourneyFight = {
    id: s.nextId++,
    target,
    cell: { ...cell },
    battle,
    parties: [p.id],
    openedTick: tick,
  };
  (s.fights ??= []).push(fight);
  (out.attacks ??= []).push({
    defenderHouseId: t.houseId,
    defenderVillageId: t.villageId,
    day: s.day,
  });
  (out.fightCommands ??= []).push({
    journeyId: t.journeyId,
    tick,
    body: { kind: 'engaged', party: t.partyId, by: { journeyId: s.id, fightId: fight.id } },
  });
  // ves reaguje (Rozhodnutí plánu 13): hráč napadené skupiny se to dozví – jméno rodu doplní worker
  out.notices.push({
    playerId: t.playerId,
    kind: 'party-attacked',
    payload: { villageId: t.villageId, houseId: s.houseId },
    gameDay: s.day,
  });
  return fight;
}

/** Jak dopadlo otevření boje u dveří kostela (`openDoorFight`). */
export type DoorFightStart = 'fight' | 'no-attackers' | 'no-defenders';

/**
 * Boj u vyražených dveří kostela (plán 2026-12-10-church-attack – Rozhodnutí plánu 6, Úloha 9;
 * `church-door-fight.ts`): skupina `p` (útok na kostel – `attack` zůstává) bojuje s lidmi skupiny
 * `t` v kostele (fakta `presence` – hloučky na dveřích) jako v boji skupin – její živí nezranění lidé
 * na mapě `cell` (`attackersOf`) proti lidem hloučků (`targetDefenders`); boj nese dveře `door` (fronta před
 * každým taktem – `doorQueue`). Běží-li už boj výpravy u týchž dveří s týmž cílem, skupina se do něj
 * přidá. Nikdo k boji – `no-attackers`; nikdo z lidí v kostele nemůže bojovat (ranění) –
 * `no-defenders` (boj se neotevře); jinak `fight`. Mutuje stav.
 */
export function openDoorFight(
  s: JourneyState,
  p: JourneyParty,
  t: PartyTarget,
  cell: GridCell,
  presence: PartyPresence,
  door: DoorSeat,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): DoorFightStart {
  const home = homeVillage(s, ctx);
  if (home === null) return 'no-attackers';
  const field = fieldOf(s, cell, ctx);
  const attackers = attackersOf(s, p, home, cell, field, (id) => homeVillage(s, ctx, id));
  if (attackers.length === 0) return 'no-attackers';
  const running = (s.fights ?? []).find(
    (f) =>
      f.door !== undefined &&
      sameCell(f.cell, cell) &&
      f.battle.outcome === 'ongoing' &&
      sameTarget(f.target, t),
  );
  if (running) joinOwnFight(running, p, attackers);
  else {
    const defenders = targetDefenders(s, t, spotsOf(presence, cell), field, ctx);
    if (defenders.length === 0) return 'no-defenders';
    const fight = newFight(s, p, t, cell, attackers, defenders, tick, out);
    fight.door = { ...door, at: { ...door.at } };
  }
  delete p.joining;
  stopRest(s, p, out);
  p.arrivedTick = null;
  standApart(s, p);
  return 'fight';
}

/**
 * Útočníci skupiny `p` do boje na mapě `cell`: živí nezranění lidé bez zajatců (nebojují – Úloha 4
 * plánu 2026-12-08-captives-forest-herds), kteří jsou ve stavu domovské vsi (`member` = id osoby), silou `fightStrength` (jezdec se svým koněm – `riderHorse`); šik po
 * hloučcích – pět v řadě po 2 m (`rankSpot` jako tažení). Střelci Stráže (`guardAt`) stojí, kde je
 * šik postavil (`standAt`).
 */
export function attackersOf(
  s: JourneyState,
  p: JourneyParty,
  home: VillageState,
  cell: GridCell,
  field: BattleField,
  villageOf?: (villageId: string) => VillageState | null,
): BattleAttacker[] {
  const groups = new Map(s.groups.map((g) => [g.id, g]));
  const people = new Map(home.people.map((x) => [x.id, x]));
  const rank = new Map<number, number>();
  const out: BattleAttacker[] = [];
  for (const m of s.members) {
    const g = groups.get(m.group);
    if (!g || g.party !== p.id || m.status !== 'active' || m.wounded || isCaptive(m)) continue;
    // člověk jiné vsi – síla a kůň z jeho vsi (Úloha B9)
    const villageId = memberHomeId(s, m);
    const own = villageId === s.home.villageId ? home : (villageOf?.(villageId) ?? null);
    const person =
      own === home ? people.get(m.ref.personId) : own?.people.find((x) => x.id === m.ref.personId);
    if (!own || !person || !sameCell(g.cell, cell)) continue;
    const horse = m.mounted ? (riderHorse(own, person.id, m.horseId, s.day)?.horse ?? null) : null;
    const { strength, line, bowSkill, bowStrength, armed } = memberFightStrength(
      m,
      own,
      person,
      s.day,
      horse,
    );
    // luk a toulec nese člověk výpravy (archery.md – Pravidla 1; plán luku – Úloha 5a)
    const kit = attackerBow(m);
    const bow = kit.bow ?? line;
    const k = rank.get(g.id) ?? 0;
    rank.set(g.id, k + 1);
    const pos = rankSpot(field.grid, g.pos, k);
    out.push({
      member: person.id,
      group: p.id,
      line,
      mounted: m.mounted,
      strength,
      ...(bowSkill !== undefined ? { bowSkill } : {}),
      ...(bowStrength !== undefined ? { bowStrength } : {}),
      ...kit,
      health: m.health,
      pos,
      // Stráž: střelec hlídané místo neopustí (archery.md – Pravidla 3)
      ...(bow && p.guardAt !== undefined ? { standAt: { ...pos } } : {}),
      ...(armed ? { armed } : {}),
    });
  }
  return out;
}

/** Bojiště: mřížka pochodu mapy v den taktu, bez opevnění (jako boj s hlídkou). */
export function fieldOf(s: JourneyState, cell: GridCell, ctx: TickContext): BattleField {
  const map = ctx.world.landscapeOf(cell);
  if (map === null) throw new MissingData([{ ...cell }], []);
  return {
    grid: gridOf(cell, s.day, ctx),
    geo: map.landscape,
    forts: [],
    day: s.day,
    hoursPerTick: hoursPerTick(ctx.world.clock),
  };
}

/**
 * Takt boje: boj bez skupin výpravy (všechny odešly rozkazem či napadením – `leaveFights`) skončí
 * `withdrawn` bez taktu boje. Jinak boj přijme skupiny jiných výprav, které se k němu přidávají
 * (`admitGuests`), bojovníci, jejichž člověk už v boji není, odejdou (`dropStrays`),
 * řízení podle kliku na člověka skončí s jeho pádem (`releaseChosen`), u dveří kostela fronta
 * (`doorQueue`; obránci vyšli z kostela – `leaveDoor`), `battleTick` s náhodou
 * `fight:<id>`, propis útočníků (`syncAttackers`). Rozhodnutý boj skončí (`endFight`). Vrátí, zda
 * byly ztráty.
 */
function battleStep(
  s: JourneyState,
  fight: JourneyFight,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): boolean {
  const b = fight.battle;
  if (b.outcome === 'ongoing' && fight.parties.length === 0) b.outcome = 'withdrawn';
  let losses = false;
  if (b.outcome === 'ongoing') {
    const field = fieldOf(s, fight.cell, ctx);
    admitGuests(s, fight, tick, field, ctx, out);
    dropStrays(s, fight);
    releaseChosen(b);
    // boj u dveří kostela (Úloha 9): obránci vyšli (hořící střecha) – fronta zmizí, jinak fronta
    if (fight.door !== undefined) {
      if (doorHeld(fight, allPresencesOn(fight.cell, ctx))) doorQueue(b);
      else leaveDoor(fight);
    }
    battleTick(b, field, tickRandom(s.seed, tick, `fight:${fight.id}`));
    losses = syncAttackers(s, fight, out);
  }
  if (b.outcome !== 'ongoing' && endFight(s, fight, ctx, out)) losses = true;
  return losses;
}

/**
 * Hosté boje (groups.md, bod 30; Úloha A6): skupina jiné výpravy na mapě boje, která se k němu
 * přidává (`PartyPresence.joining` na tento boj) a v boji ještě není, vstoupí na svou stranu – její
 * lidé z fakt (hloučky na mapě boje, v šiku na mřížce bojiště `field`) silou ze stavu domovské vsi
 * (`spotDefenders` jako obránci;
 * jezdec na koni silou jezdce a `mounted` na obou stranách – groups.md, bod 25), bojovníci
 * `j:<výprava>:<id osoby>` ve vlastní skupině boje (útočníci s rozkazem „útočit na vše“). Její
 * výprava dostane `engaged` v tomto taktu (`side` u útočníků). Domovská ves zanikla, nikdo zdravý – nic; ves nenačtená – `MissingData`.
 */
function admitGuests(
  s: JourneyState,
  fight: JourneyFight,
  tick: number,
  field: BattleField,
  ctx: TickContext,
  out: TickOut,
): void {
  for (const x of presencesOn(fight.cell, ctx)) {
    const j = x.joining;
    if (j === undefined || !sameFight(j, { journeyId: s.id, fightId: fight.id })) continue;
    if (sameTarget(fight.target, x) || (fight.guests ?? []).some((g) => sameTarget(g, x))) continue;
    const home = ctx.world.villageAt(x.villageId, s.day);
    if (home === null) {
      if (ctx.world.villageGone?.(x.villageId)) continue;
      throw new MissingData([], [x.villageId]);
    }
    const men = spotDefenders(home, spotsOf(x, fight.cell), s.day, field);
    if (men.length === 0) continue;
    const group = -((fight.guests?.length ?? 0) + 1);
    const added =
      j.side === 'attack'
        ? openBattle({
            attackers: men.map((d) => ({
              member: d.personId,
              group,
              line: d.line,
              ...(d.bow !== d.line ? { bow: d.bow } : {}),
              ...(d.quiver !== undefined ? { quiver: d.quiver } : {}),
              mounted: d.mounted === true,
              strength: d.strength,
              ...(d.bowSkill !== undefined ? { bowSkill: d.bowSkill } : {}),
              ...(d.bowStrength !== undefined ? { bowStrength: d.bowStrength } : {}),
              health: WAR.combat.health,
              pos: d.pos,
              ...(d.armed ? { armed: d.armed } : {}),
            })),
            defenders: [],
            groups: [{ id: group, order: 'attack-all', holdAt: null }],
            commander: null,
            deputy: null,
            liveCommand: false,
          })
        : openBattle({
            attackers: [],
            defenders: men.map((d) => ({ ...d, houseGroup: group })),
            groups: [],
            commander: null,
            deputy: null,
            liveCommand: false,
          });
    for (const f of added.fighters) f.id = `j:${x.journeyId}:${f.ref}`;
    fight.battle.fighters.push(...added.fighters);
    fight.battle.groups.push(...added.groups);
    const { journeyId, partyId, playerId, houseId, villageId } = x;
    const guest: FightGuest = {
      journeyId,
      partyId,
      playerId,
      houseId,
      villageId,
      side: j.side,
      group,
    };
    (fight.guests ??= []).push(guest);
    (out.fightCommands ??= []).push({
      journeyId,
      tick,
      body: {
        kind: 'engaged',
        party: partyId,
        by: { journeyId: s.id, fightId: fight.id },
        ...(j.side === 'attack' ? { side: 'attack' as const } : {}),
      },
    });
  }
}

/** Živí lidé výpravy ve skupinách boje (bez zajatců) – podle id bojovníka. */
function fightingPeople(s: JourneyState, fight: FightBody): Set<string> {
  const parties = new Set(fight.parties);
  const partyOfGroup = new Map(s.groups.map((g) => [g.id, g.party]));
  return new Set(
    s.members
      .filter(
        (m) =>
          m.status === 'active' && !isCaptive(m) && parties.has(partyOfGroup.get(m.group) ?? -1),
      )
      .map((m) => `a:${m.ref.personId}`),
  );
}

/**
 * Bojovník útoku výpravy (`a:`), jehož člověk ve skupině boje už není (zemřel doma – `homeDay`,
 * odešel rozkazem), v boji dál nejedná – je pryč z bojiště (`fled`). Hosty boje vede jejich výprava
 * až po propuštění – zůstávají.
 */
export function dropStrays(s: JourneyState, fight: FightBody): void {
  const on = fightingPeople(s, fight);
  for (const f of fight.battle.fighters) {
    if (f.side !== 'attack' || !f.id.startsWith('a:') || on.has(f.id)) continue;
    if (f.state === 'down' || f.state === 'fled') continue;
    f.state = 'fled';
    f.aim = null;
    f.chosen = null;
    f.goal = null;
    f.controlled = false;
  }
}

/**
 * Bojovník řízený klikem na člověka (`chooseFoe`; obránce a host – `defend`, Úloha B6), jehož cíl už
 * nebojuje (leží, utekl), bojuje zase sám – útočník podle rozkazu skupiny („útočit na vše“), obránce
 * podle postoje.
 */
export function releaseChosen(b: BattleState): void {
  const byId = new Map(b.fighters.map((f) => [f.id, f]));
  for (const f of b.fighters) {
    if (!f.controlled) continue;
    const foe = f.chosen === null ? undefined : byId.get(f.chosen);
    if (foe && inFight(foe)) continue;
    f.controlled = false;
    f.chosen = null;
    f.goal = null;
  }
}

/**
 * Propis útočníků po taktu boje (Rozhodnutí plánu 6; jako `syncStrikers` u lovu): hlouček člověka
 * stojí na místě jeho bojovníka, zdraví podle boje; ležící zabitý je `fallen`, raněný `wounded`
 * – domovská ves dostane `journey-casualty` s `by: 'army'` jednou za člověka.
 */
export function syncAttackers(s: JourneyState, fight: FightBody, out: TickOut): boolean {
  const on = fightingPeople(s, fight);
  const fighters = new Map(fight.battle.fighters.map((f) => [f.id, f]));
  const groups = new Map(s.groups.map((g) => [g.id, g]));
  let losses = false;
  for (const m of s.members) {
    const id = `a:${m.ref.personId}`;
    const f = fighters.get(id);
    const g = groups.get(m.group);
    if (!f || !g || !on.has(id) || isCaptive(m)) continue;
    if (g.pos.x !== f.pos.x || g.pos.z !== f.pos.z) g.pos = { x: f.pos.x, z: f.pos.z };
    m.health = f.health;
    // toulec – výstřel ubírá, sbírání přidává (archery.md – Pravidla 1 a 5)
    if (f.bow) setMemberQuiver(m, quiverOf(f));
    if (f.state !== 'down') continue;
    if (f.killed) m.status = 'fallen';
    else if (!m.wounded) {
      m.wounded = true;
      m.woundedDay ??= s.day;
    } else continue;
    losses = true;
    out.events.push({
      villageId: memberHomeId(s, m),
      day: s.day,
      ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
      body: {
        kind: 'journey-casualty',
        journeyId: s.id,
        personId: m.ref.personId,
        outcome: f.killed ? 'dead' : 'wounded',
        by: 'army',
      },
    });
  }
  return losses;
}

/**
 * Po boji (archery.md – Pravidla 5.4; `sweepField`): strana, která bojiště drží, doplní toulce svých
 * střelců na nohou a vezme zbytek šípů a luky padlých obou stran. Toulce bojovníků výpravy (`a:`) se
 * propíšou na její lidi; drží-li bojiště útok, kořist nese výprava (`lootArms`). Vrátí, co strana
 * sebrala (běží-li boj, null). Vzdaný přijde o luk a toulec (`yielded` false – výprava končí a
 * nikoho nezajme, vzdaní si je nechají). Mutuje stav i boj – podruhé už nic nezbyde.
 */
export function sweepOwn(s: JourneyState, fight: FightBody, yielded = true): FieldSweep | null {
  const sweep = sweepField(fight.battle, yielded);
  if (sweep === null) return null;
  const on = fightingPeople(s, fight);
  const fighters = new Map(fight.battle.fighters.map((f) => [f.id, f]));
  for (const m of s.members) {
    const id = `a:${m.ref.personId}`;
    const f = fighters.get(id);
    if (f && f.bow && on.has(id) && !isCaptive(m)) setMemberQuiver(m, quiverOf(f));
  }
  if (sweep.side === 'attack') addLootArms(s, sweep);
  return sweep;
}

/**
 * Konec boje (Rozhodnutí plánu 7): boj ze stavu zmizí a napadená výprava dostane ztráty a propuštění
 * (`releaseTarget` – i se zajetím vzdaných, Úloha 4 plánu 2026-12-08-captives-forest-herds).
 * Útočníci zlomení (`defenders`) – skupiny boje jdou domů (`turnHome`). Boj u dveří kostela
 * vyhraný (Úloha 9) – skupina z kostela je poražená (`beatAtDoor`) a útok na kostel jde dál (kořist
 * a zapálení – `approachChurch`); u obydlí (Úloha 5 plánu Dobývání budov) je poražená v
 * `JourneyState.doors` a útok skončí. Jinak (vyhráli, nebo boj skončil bez nich) zaútočí na další skupinu
 * rodu ve válce v dohledu (`nextTarget`), nebo stojí a po `JOURNEY.waitDays` jdou domů. Vrátí, zda
 * někdo z výpravy odešel do zajetí (`afterLosses`).
 */
function endFight(s: JourneyState, fight: JourneyFight, ctx: TickContext, out: TickOut): boolean {
  s.fights = (s.fights ?? []).filter((f) => f !== fight);
  const yielded = releaseTarget(s, fight, out, ctx);
  if (fight.door !== undefined && fight.battle.outcome === 'attackers') beatAtDoor(s, fight);
  for (const p of s.parties.filter((x) => fight.parties.includes(x.id))) {
    if (fight.battle.outcome === 'defenders') {
      turnHome(s, p);
      continue;
    }
    if (fight.door !== undefined && p.attack?.kind === 'church') continue;
    // obydlí: poražení jsou v `doors`, budova je k dispozici – muži u dveří nic nenaloží (`enter`)
    if (fight.door !== undefined && p.attack?.kind === 'building') {
      endAttack(s, p, out);
      continue;
    }
    // Stráž, která útočila sama, další cíl nehledá – vrátí se na místo (`endAttack`)
    const next = p.guardAt !== undefined ? null : nextTarget(s, p, fight, ctx);
    if (next) p.attack = next;
    else endAttack(s, p, out);
  }
  return yielded;
}

/**
 * Výprava útočníka končí (lidé doma či padlí, domovská ves zanikla) uprostřed boje (Úloha A2): boje
 * skončí (`withdrawn`) a napadené výpravy dostanou ztráty a propuštění
 * (`releaseTarget`) – jinak by jejich skupiny stály `engaged` navždy. Bez bojů nic.
 */
export function abandonFights(s: JourneyState, out: TickOut): void {
  for (const fight of s.fights ?? []) {
    if (fight.battle.outcome === 'ongoing') fight.battle.outcome = 'withdrawn';
    // výprava končí – nikoho nezajme, vzdaní odejdou se svými (Úloha 4, návrh Clauda)
    releaseTarget(s, fight, out, null);
  }
  delete s.fights;
  // nájezd na ves bez výpravy (zaniklá domovská ves) skončí bez výsledku – kořist propadne (Úloha B4)
  delete s.raids;
  // přepadení karavany skončí – karavana jede dál (stála do konce boje; Úloha B14)
  for (const raid of s.caravanRaids ?? []) {
    if (raid.battle === undefined) continue;
    delete raid.battle;
    raid.to ??= raid.from;
  }
}

/**
 * Záměry napadené výpravě po konci boje (groups.md – Rozhodnutí plánu 7; Úloha A2), oba v taktu
 * konce: ztráty obránců (`army-losses` – ležící zabití `fallen`, ostatní ležící `wounded`, zajatí
 * `captured`; `turnHome`, vyhráli-li útočníci – obránci zlomení) a propuštění (`released`) s místem,
 * kde obránci stáli (`standingPlace`). Obojí nese boj (`by`) – ves ztráty použije jednou, propuštění
 * platí jen pro skupinu napadenou tímto bojem. Totéž dostane každý host boje (Úloha A6) za své
 * bojovníky – domů jde, prohrála-li jeho strana; cíl první, hosté v pořadí přijetí.
 * Zajetí (groups.md, řádek 39; Úloha 4 plánu 2026-12-08-captives-forest-herds) – jen s `ctx` (konec
 * boje, ne konec výpravy): kdo se vzdal útočníkům, je zajatec této výpravy (`takeCaptives` – ves
 * věznitele je ves prvního hloučku skupin boje; boj bez skupin nikoho nezajme), kdo se vzdal
 * obráncům (vlastní lidé `a:` i hosté útočníků), přejde zajatcem k hráči cíle (`out.adoptions`) –
 * u sebe zmizí. Vrátí, zda z výpravy někdo odešel do zajetí.
 */
function releaseTarget(
  s: JourneyState,
  fight: JourneyFight,
  out: TickOut,
  ctx: TickContext | null,
): boolean {
  const t = fight.target;
  const b = fight.battle;
  // bojiště (archery.md – Pravidla 5.4): toulce a kořist té straně, která ho drží
  const sweep = sweepOwn(s, fight, ctx !== null);
  const field = sweep?.side === 'defend' ? { arrows: sweep.arrows, bows: sweep.bows } : null;
  const holder =
    fight.parties.length === 0 ? undefined : s.groups.find((g) => fight.parties.includes(g.party));
  const capture: Capture | null =
    ctx === null
      ? null
      : { ctx, captorVillageId: holder ? groupHome(s, holder).villageId : null, given: [] };
  const targetMen = b.fighters.filter((f) => f.side === 'defend' && f.id.startsWith('d:'));
  releaseParty(s, fight, t, 'defend', targetMen, b.outcome === 'attackers', capture, out, field);
  for (const g of fight.guests ?? []) {
    const men = b.fighters.filter((f) => f.side === g.side && f.group === g.group);
    const lost = g.side === 'attack' ? b.outcome === 'defenders' : b.outcome === 'attackers';
    releaseParty(s, fight, g, g.side, men, lost, capture, out, null);
  }
  if (capture === null) return false;
  const own = yieldOwn(s, fight, capture.ctx, capture.given);
  giveToTarget(s, fight, capture.given, out);
  return own;
}

/** Zajetí na konci boje – svět taktu, ves věznitele (null – nikdo nezajme) a zajatí pro cíl. */
interface Capture {
  ctx: TickContext;
  captorVillageId: string | null;
  /** Kdo se vzdal obráncům – přejde k hráči cíle (`giveToTarget`); vlastní člověk s jídlem. */
  given: (TakenPerson & { foodKg?: number })[];
}

/**
 * Ztráty a propuštění skupiny `party` jiné výpravy (strana `side`) z bojovníků `men` (oba v taktu
 * konce); vzdaní se zajmou (`capture` – `seizeYielded`) a jsou `captured`. Ztráty nesou toulce lidí
 * s lukem (`quivers`) a kořist bojiště `field`, drží-li ho obrana (cíl – hosté obrany doplní jen
 * toulce; archery.md – Pravidla 5.4).
 */
function releaseParty(
  s: JourneyState,
  fight: JourneyFight,
  party: Pick<FightGuest, 'journeyId' | 'partyId' | 'playerId' | 'houseId' | 'villageId'>,
  side: BattleSide,
  men: readonly Fighter[],
  turnHome: boolean,
  capture: Capture | null,
  out: TickOut,
  field: LootArms | null,
): void {
  const by = { journeyId: s.id, fightId: fight.id };
  const down = men.filter((f) => f.state === 'down');
  const quivers = quiversOf(men);
  const captured = capture === null ? [] : seizeYielded(s, fight, party, side, men, capture, out);
  const taken = new Set(captured);
  (out.fightCommands ??= []).push(
    {
      journeyId: party.journeyId,
      tick: s.tick,
      body: {
        kind: 'army-losses',
        party: party.partyId,
        fallen: down.filter((f) => f.killed).map((f) => f.ref),
        wounded: down.filter((f) => !f.killed).map((f) => f.ref),
        ...(captured.length > 0 ? { captured } : {}),
        turnHome,
        by,
        ...(quivers ? { quivers } : {}),
        ...(field && (field.arrows > 0 || field.bows > 0) ? { field } : {}),
      },
    },
    {
      journeyId: party.journeyId,
      tick: s.tick,
      body: {
        kind: 'released',
        party: party.partyId,
        by: { ...by },
        at: standingPlace(
          men.filter((f) => !taken.has(f.ref)),
          fight.cell,
        ),
      },
    },
  );
}

/**
 * Vzdaní bojovníci `men` skupiny `party` jiné výpravy na straně `side` (Úloha 4): osoba ze stavu
 * jejich vsi ke dni boje, dvorec vsi z fakt (`PartyPresence.home`; bez něj ani bez vsi nikdo).
 * Vzdaní útočníkům jsou zajatci této výpravy (`takeCaptives` na místě, kde stojí; boj bez skupin
 * výpravy nikoho nezajme), vzdaní obráncům jdou k hráči cíle (`Capture.given`). Vrátí čísla zajatých.
 */
function seizeYielded(
  s: JourneyState,
  fight: JourneyFight,
  party: Pick<FightGuest, 'journeyId' | 'partyId' | 'playerId' | 'houseId' | 'villageId'>,
  side: BattleSide,
  men: readonly Fighter[],
  capture: Capture,
  out: TickOut,
): number[] {
  const yielded = men.filter((f) => f.surrendered === true && f.state !== 'down');
  if (yielded.length === 0) return [];
  if (side === 'defend' && capture.captorVillageId === null) return [];
  // i lidé v kostele – boj u dveří (Úloha 9)
  const facts = allPresencesOn(fight.cell, capture.ctx).find(
    (x) => x.journeyId === party.journeyId && x.partyId === party.partyId,
  );
  const village = facts?.home === undefined ? null : homeVillage(s, capture.ctx, party.villageId);
  if (facts?.home === undefined || village === null) return [];
  const home = {
    villageId: party.villageId,
    playerId: party.playerId,
    houseId: party.houseId,
    home: structuredClone(facts.home),
  };
  const people = new Map(village.people.map((p) => [p.id, p]));
  const taken: TakenPerson[] = [];
  for (const f of yielded) {
    const person = people.get(f.ref);
    if (person === undefined) continue;
    taken.push({
      person,
      home,
      cell: { ...fight.cell },
      pos: { x: f.pos.x, z: f.pos.z },
      health: f.health,
    });
  }
  if (side === 'defend') takeCaptives(s, taken, capture.captorVillageId!, s.tick, out);
  else capture.given.push(...taken);
  return taken.map((x) => x.person.id);
}

/**
 * Vlastní lidé boje, kteří se vzdali obráncům (Úloha 4): přejdou k hráči cíle (`Capture.given`)
 * s osobou ze stavu své vsi a u sebe zmizí bez události smrti. Vrátí, zda takový byl.
 */
function yieldOwn(
  s: JourneyState,
  fight: JourneyFight,
  ctx: TickContext,
  given: Capture['given'],
): boolean {
  const on = fightingPeople(s, fight);
  const fighters = new Map(fight.battle.fighters.map((f) => [f.id, f]));
  const groups = new Map(s.groups.map((g) => [g.id, g]));
  const gone = new Set<JourneyMember>();
  for (const m of s.members) {
    const id = `a:${m.ref.personId}`;
    const f = fighters.get(id);
    const g = groups.get(m.group);
    if (!f || !g || !on.has(id) || isCaptive(m)) continue;
    if (f.surrendered !== true || f.state === 'down') continue;
    const villageId = memberHomeId(s, m);
    const person = homeVillage(s, ctx, villageId)?.people.find((p) => p.id === m.ref.personId);
    if (person === undefined) continue;
    given.push({
      person,
      home: {
        villageId,
        playerId: s.playerId,
        houseId: s.houseId,
        home: structuredClone(homeOf(s, villageId)),
      },
      cell: { ...g.cell },
      pos: { x: f.pos.x, z: f.pos.z },
      health: f.health,
      ...(m.foodKg === undefined ? {} : { foodKg: m.foodKg }),
    });
    gone.add(m);
  }
  if (gone.size === 0) return false;
  s.members = s.members.filter((m) => !gone.has(m));
  return true;
}

/**
 * Vzdaní obráncům `given` přejdou zajatci k hráči cíle boje (groups.md, řádek 39; Úloha 4): předání
 * (`out.adoptions` – výprava hráče cíle a vsi cíle; stojí na místě prvního z nich, čekají jako každý
 * bez rozkazu), věznitel je ves cíle; jejich vsi se to dozví hned od této výpravy (`captives-taken`).
 */
function giveToTarget(
  s: JourneyState,
  fight: JourneyFight,
  given: Capture['given'],
  out: TickOut,
): void {
  const t = fight.target;
  giveCaptives(s, given, t, `yield:${s.id}:${fight.id}`, out);
}

/**
 * Kde obránci stáli na konci boje: místo živého obránce (i raněného) nejbližšího průměru jejich poloh
 * – průměr sám může padnout do neprůchodné buňky (návrh Clauda); při shodě první. Nikdo živý – null.
 */
function standingPlace(
  defenders: readonly Fighter[],
  cell: GridCell,
): { cell: GridCell; pos: Pos } | null {
  const living = defenders.filter((f) => f.state !== 'down' || !f.killed);
  if (living.length === 0) return null;
  let x = 0;
  let z = 0;
  for (const f of living) {
    x += f.pos.x;
    z += f.pos.z;
  }
  const mid = { x: x / living.length, z: z / living.length };
  let best = living[0]!;
  for (const f of living) if (dist2(mid, f.pos) < dist2(mid, best.pos)) best = f;
  return { cell: { ...cell }, pos: { x: best.pos.x, z: best.pos.z } };
}

/**
 * Další cíl po vyhraném boji: skupina jiné výpravy z rodu ve válce s rodem výpravy
 * (`enemyHouses`), kterou vidí některý hlouček skupiny na mapě boje – nejbližší (při shodě první
 * z fakt); bojuje-li jinde, útok se k tomu boji přidá (groups.md, bod 30). Cíl ani hosté
 * skončeného boje to nejsou. Žádná – null.
 */
function nextTarget(
  s: JourneyState,
  p: JourneyParty,
  fight: JourneyFight,
  ctx: TickContext,
): PartyTarget | null {
  const enemies = ctx.world.enemyHouses;
  if (enemies === undefined || enemies.size === 0) return null;
  const cell = fight.cell;
  const grid = gridOf(cell, s.day, ctx);
  const own = mannedGroups(s, p).filter((g) => sameCell(g.cell, cell));
  let best: PartyPresence | null = null;
  let bestD = Infinity;
  for (const x of presencesOn(cell, ctx)) {
    if (x.journeyId === s.id || !enemies.has(x.houseId)) continue;
    if (sameTarget(fight.target, x) || (fight.guests ?? []).some((g) => sameTarget(g, x))) {
      continue;
    }
    for (const spot of spotsOf(x, cell)) {
      for (const g of own) {
        const d = dist2(g.pos, spot.pos);
        if (d < bestD && inSight(grid, g.pos, spot.pos)) {
          best = x;
          bestD = d;
        }
      }
    }
  }
  if (best === null) return null;
  const { journeyId, partyId, playerId, houseId, villageId } = best;
  return { kind: 'party', journeyId, partyId, playerId, houseId, villageId };
}

/** Hlouček cíle nejblíž místu `from` (při shodě první). */
function nearest(from: Pos, spots: readonly Spot[]): Spot {
  let best = spots[0]!;
  for (const x of spots) if (dist2(from, x.pos) < dist2(from, best.pos)) best = x;
  return best;
}

const samePos = (a: Pos, b: Pos): boolean => a.x === b.x && a.z === b.z;
